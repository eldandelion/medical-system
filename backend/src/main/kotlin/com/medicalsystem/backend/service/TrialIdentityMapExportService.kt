package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialIdentityMapExportPayloadDto
import com.medicalsystem.backend.dto.TrialIdentityMapRowDto
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * Exports the blind-code to real student identity mapping table.
 *
 * Kept strictly isolated from [TrialExportService] so anonymized research exports
 * never carry PII or student IDs. Every invocation writes an independent audit record
 * via [ResearchAccessAuditService].
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialIdentityMapExportService(
    private val candidateRepository: TrialCandidateJpaRepository,
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val researchSubjectRepository: ResearchSubjectRepository,
    private val researchIdentityMapRepository: ResearchIdentityMapRepository,
    private val behavioralTaskRepository: BehavioralTaskJpaRepository,
    private val studentJpaRepository: StudentJpaRepository,
    private val userJpaRepository: UserJpaRepository,
    private val researchAccessAuditService: ResearchAccessAuditService,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    companion object {
        private val ZONE_SHANGHAI = ZoneId.of("Asia/Shanghai")
        private val CSV_HEADERS = listOf(
            "studyCode",
            "aliasDisplay",
            "active",
            "status",
            "trialArm",
            "transferOrder",
            "baselineBlindToken",
            "endpointBlindToken",
            "studentId",
            "studentNumber",
            "studentName",
            "gender",
            "college",
            "major",
            "degreeLevel",
            "phone",
            "email"
        )
    }

    private data class ParticipantRef(
        val studentId: Long?,
        val studyCode: String?
    )

    private fun now(): LocalDateTime = LocalDateTime.now(clock.withZone(ZONE_SHANGHAI))

    @Transactional(readOnly = true)
    fun exportJson(operatorId: Long): TrialIdentityMapExportPayloadDto {
        val subjects = researchSubjectRepository.findAll()
        val identityMaps = researchIdentityMapRepository.findAll()
        val candidates = candidateRepository.findAll()
        val enrollments = trialEnrollmentRepository.findAll()
        val tasks = behavioralTaskRepository.findAll()

        val subjectByStudyCode = subjects.associateBy { it.studyCode }
        val studentIdByStudyCode = identityMaps.associate { it.studyCode to it.studentId }
        val studyCodeByStudentId = identityMaps.associate { it.studentId to it.studyCode }
        val candidateByStudentId = candidates.associateBy { it.studentId }
        val candidateByStudyCode = candidates.mapNotNull { c -> c.studyCode?.let { it to c } }.toMap()
        val enrollmentByStudyCode = enrollments.groupBy { it.studyCode }
        val enrollmentByStudentId = enrollments.groupBy { it.studentId }
        val tasksByStudyCode = tasks.filter { !it.studyCode.isNullOrBlank() }.groupBy { it.studyCode!! }
        val tasksByStudentId = tasks.groupBy { it.studentId }

        val refs = buildParticipantRefs(
            subjects = subjects.map { it.studyCode },
            candidates = candidates,
            enrollments = enrollments,
            studentIdByStudyCode = studentIdByStudyCode,
            studyCodeByStudentId = studyCodeByStudentId
        )

        val studentIds = refs.mapNotNull { it.studentId }.toSet()
        val studentsById = if (studentIds.isEmpty()) {
            emptyMap()
        } else {
            studentJpaRepository.findAllWithIdentityByIdIn(studentIds).associateBy { it.id }
        }
        val usersById = if (studentIds.isEmpty()) {
            emptyMap()
        } else {
            userJpaRepository.findAllById(studentIds).associateBy { it.id }
        }

        val rows = refs.map { ref ->
            val subject = ref.studyCode?.let { subjectByStudyCode[it] }
            val candidate = ref.studentId?.let { candidateByStudentId[it] }
                ?: ref.studyCode?.let { candidateByStudyCode[it] }
            val enrollment = resolveLatestEnrollment(ref, enrollmentByStudyCode, enrollmentByStudentId)
            val participantTasks = resolveTasks(ref, tasksByStudyCode, tasksByStudentId)
            val student = ref.studentId?.let { studentsById[it] }
            val user = ref.studentId?.let { usersById[it] }

            val baselineToken = participantTasks
                .firstOrNull { it.timepoint == BehavioralTaskTimepoint.BASELINE }
                ?.blindToken
            val endpointToken = participantTasks
                .firstOrNull { it.timepoint == BehavioralTaskTimepoint.ENDPOINT }
                ?.blindToken

            TrialIdentityMapRowDto(
                studyCode = ref.studyCode,
                aliasDisplay = subject?.aliasDisplay ?: candidate?.aliasDisplay,
                active = subject?.active ?: enrollment?.active,
                status = candidate?.status?.name,
                trialArm = (enrollment?.trialArm ?: candidate?.trialArm)?.name,
                transferOrder = candidate?.transferOrder,
                baselineBlindToken = baselineToken,
                endpointBlindToken = endpointToken,
                studentId = ref.studentId,
                studentNumber = student?.studentNumber,
                studentName = student?.name ?: user?.name,
                gender = student?.demographics?.gender?.name,
                college = student?.major?.college?.name,
                major = student?.major?.name,
                degreeLevel = student?.degreeLevel?.name,
                phone = user?.phone ?: student?.demographics?.contactNumber,
                email = user?.email?.value ?: student?.demographics?.email
            )
        }

        researchAccessAuditService.record(
            operatorId = operatorId,
            operation = ResearchAuditOperation.EXPORT_IDENTITY_MAP,
            studyCode = null,
            targetStudentId = null,
            found = rows.isNotEmpty()
        )

        return TrialIdentityMapExportPayloadDto(
            generatedAt = now().toString(),
            totalRows = rows.size,
            rows = rows
        )
    }

    @Transactional(readOnly = true)
    fun exportCsv(operatorId: Long): String {
        val payload = exportJson(operatorId)
        val sb = StringBuilder(TrialExportService.UTF8_BOM)
        sb.append(CSV_HEADERS.joinToString(",")).append("\r\n")
        payload.rows.forEach { row ->
            val cells = listOf(
                formatCsvCellValue(row.studyCode, neutralizeFormula = true),
                formatCsvCellValue(row.aliasDisplay, neutralizeFormula = true),
                formatCsvCellValue(row.active?.toString(), neutralizeFormula = false),
                formatCsvCellValue(row.status, neutralizeFormula = false),
                formatCsvCellValue(row.trialArm, neutralizeFormula = false),
                formatCsvCellValue(row.transferOrder, neutralizeFormula = true),
                formatCsvCellValue(row.baselineBlindToken, neutralizeFormula = true),
                formatCsvCellValue(row.endpointBlindToken, neutralizeFormula = true),
                formatCsvCellValue(row.studentId?.toString(), neutralizeFormula = false),
                formatCsvCellValue(row.studentNumber, neutralizeFormula = true),
                formatCsvCellValue(row.studentName, neutralizeFormula = true),
                formatCsvCellValue(row.gender, neutralizeFormula = false),
                formatCsvCellValue(row.college, neutralizeFormula = true),
                formatCsvCellValue(row.major, neutralizeFormula = true),
                formatCsvCellValue(row.degreeLevel, neutralizeFormula = true),
                formatCsvCellValue(row.phone, neutralizeFormula = true),
                formatCsvCellValue(row.email, neutralizeFormula = true)
            )
            sb.append(cells.joinToString(",")).append("\r\n")
        }
        return sb.toString()
    }

    private fun buildParticipantRefs(
        subjects: List<String>,
        candidates: List<TrialCandidateEntity>,
        enrollments: List<TrialEnrollmentEntity>,
        studentIdByStudyCode: Map<String, Long>,
        studyCodeByStudentId: Map<Long, String>
    ): List<ParticipantRef> {
        val indexByStudyCode = mutableMapOf<String, Int>()
        val indexByStudentId = mutableMapOf<Long, Int>()
        val refs = mutableListOf<ParticipantRef>()

        fun addRef(studentId: Long?, studyCode: String?) {
            val resolvedCode = studyCode ?: studentId?.let { studyCodeByStudentId[it] }
            val resolvedStudent = studentId ?: resolvedCode?.let { studentIdByStudyCode[it] }
            val existingIdx = (resolvedCode?.let { indexByStudyCode[it] })
                ?: (resolvedStudent?.let { indexByStudentId[it] })
            if (existingIdx != null) {
                val existing = refs[existingIdx]
                val mergedStudent = existing.studentId ?: resolvedStudent
                val mergedCode = existing.studyCode ?: resolvedCode
                refs[existingIdx] = ParticipantRef(studentId = mergedStudent, studyCode = mergedCode)
                if (mergedCode != null) indexByStudyCode[mergedCode] = existingIdx
                if (mergedStudent != null) indexByStudentId[mergedStudent] = existingIdx
                return
            }
            val newIdx = refs.size
            refs.add(ParticipantRef(studentId = resolvedStudent, studyCode = resolvedCode))
            if (resolvedCode != null) indexByStudyCode[resolvedCode] = newIdx
            if (resolvedStudent != null) indexByStudentId[resolvedStudent] = newIdx
        }

        subjects.forEach { code -> addRef(studentIdByStudyCode[code], code) }
        candidates.forEach { candidate -> addRef(candidate.studentId, candidate.studyCode) }
        enrollments.forEach { enrollment -> addRef(enrollment.studentId, enrollment.studyCode) }

        return refs.sortedWith(
            compareBy<ParticipantRef, String?>(nullsLast()) { it.studyCode }
                .thenBy(nullsLast()) { it.studentId }
        )
    }

    private fun resolveLatestEnrollment(
        ref: ParticipantRef,
        enrollmentByStudyCode: Map<String, List<TrialEnrollmentEntity>>,
        enrollmentByStudentId: Map<Long, List<TrialEnrollmentEntity>>
    ): TrialEnrollmentEntity? {
        val list = ref.studyCode?.let { enrollmentByStudyCode[it] }.takeUnless { it.isNullOrEmpty() }
            ?: ref.studentId?.let { enrollmentByStudentId[it] }
            .orEmpty()
        return list.firstOrNull { it.active } ?: list.maxByOrNull { it.startDate }
    }

    private fun resolveTasks(
        ref: ParticipantRef,
        tasksByStudyCode: Map<String, List<BehavioralTaskEntity>>,
        tasksByStudentId: Map<Long, List<BehavioralTaskEntity>>
    ): List<BehavioralTaskEntity> {
        val byCode = ref.studyCode?.let { tasksByStudyCode[it] }
        if (!byCode.isNullOrEmpty()) return byCode
        return ref.studentId?.let { tasksByStudentId[it] }.orEmpty()
    }
}
