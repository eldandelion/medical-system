package com.medicalsystem.backend.service

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.dto.MistAuditAgreementMetricsDto
import com.medicalsystem.backend.dto.MistAuditSessionDto
import com.medicalsystem.backend.dto.MistFeedbackAuditCreateDto
import com.medicalsystem.backend.dto.MistFeedbackAuditDto
import com.medicalsystem.backend.dto.MistFeedbackAuditResponseDto
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.dto.TrialHelpRequestCreateDto
import com.medicalsystem.backend.dto.TrialHelpRequestDto
import com.medicalsystem.backend.dto.TrialHelpRequestResolveDto
import com.medicalsystem.backend.dto.TrialSessionCoachingEntryDto
import com.medicalsystem.backend.dto.TrialSessionTranscriptTurnDto
import com.medicalsystem.backend.entity.MistFeedbackAuditEntity
import com.medicalsystem.backend.entity.TrialHelpRequestEntity
import com.medicalsystem.backend.entity.TrialHelpRequestStatus
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.MistFeedbackAuditJpaRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialHelpRequestJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDateTime
import java.time.ZoneId

@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialHelpAndAuditService(
    private val helpRequestRepository: TrialHelpRequestJpaRepository,
    private val mistAuditRepository: MistFeedbackAuditJpaRepository,
    private val sessionRepository: TrialPracticeSessionJpaRepository,
    private val candidateRepository: TrialCandidateJpaRepository,
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val researchSubjectRepository: ResearchSubjectRepository,
    private val studentRepository: StudentJpaRepository,
    private val userRepository: UserJpaRepository,
    private val notificationService: NotificationService,
    private val trialPracticeLogService: TrialPracticeLogService,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    companion object {
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"
        const val ERROR_HELP_DESCRIPTION_REQUIRED = "HELP_DESCRIPTION_REQUIRED"
        const val ERROR_INVALID_TRIAL_DAY = "INVALID_TRIAL_DAY"
        const val ERROR_HELP_REQUEST_NOT_FOUND = "HELP_REQUEST_NOT_FOUND"
        const val ERROR_HANDLING_OUTCOME_REQUIRED = "HANDLING_OUTCOME_REQUIRED"
        const val ERROR_INVALID_RESPONSE_MINUTES = "INVALID_RESPONSE_MINUTES"
        const val ERROR_INVALID_SUPPORT_MINUTES = "INVALID_SUPPORT_MINUTES"
        const val ERROR_SESSION_NOT_FOUND = "TRIAL_SESSION_NOT_FOUND"
        const val ERROR_ACCESS_DENIED = "TRIAL_ACCESS_DENIED"
        const val ERROR_INVALID_TURN_NUMBER = "INVALID_TURN_NUMBER"

        private val ZONE_SHANGHAI = ZoneId.of("Asia/Shanghai")
    }

    private val objectMapper: ObjectMapper = jacksonObjectMapper()
    private val transcriptListType = object : TypeReference<List<TrialSessionTranscriptTurnDto>>() {}
    private val coachingListType = object : TypeReference<List<TrialSessionCoachingEntryDto>>() {}
    private val reportMapType = object : TypeReference<Map<String, Any?>>() {}

    private fun now(): LocalDateTime = LocalDateTime.now(clock.withZone(ZONE_SHANGHAI))

    @Transactional
    fun submitHelpRequest(studentId: Long, req: TrialHelpRequestCreateDto): TrialHelpRequestDto {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
        val cleanDesc = req.description.trim()
        if (cleanDesc.isEmpty()) {
            throw ValidationException(ERROR_HELP_DESCRIPTION_REQUIRED)
        }
        if (req.trialDay != null && req.trialDay !in 1..7) {
            throw ValidationException(ERROR_INVALID_TRIAL_DAY)
        }

        val ownedSession = req.sessionId?.let { sid ->
            val session = sessionRepository.findById(sid)
                .orElseThrow { NotFoundException(ERROR_SESSION_NOT_FOUND) }
            if (session.studentId != studentId) {
                throw ForbiddenException(ERROR_ACCESS_DENIED)
            }
            session
        }

        val enrollment = trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)
            ?: trialEnrollmentRepository.findByStudentId(studentId).maxByOrNull { it.startDate }
        val candidate = candidateRepository.findByStudentId(studentId)
        val studyCode = ownedSession?.studyCode ?: enrollment?.studyCode ?: candidate?.studyCode
        val effectiveTrialDay = req.trialDay ?: ownedSession?.trialDay
        val timestamp = now()

        val saved = helpRequestRepository.saveAndFlush(
            TrialHelpRequestEntity(
                studentId = studentId,
                studyCode = studyCode,
                trialDay = effectiveTrialDay,
                sessionId = req.sessionId,
                category = req.category,
                description = cleanDesc,
                status = TrialHelpRequestStatus.OPEN,
                createdAt = timestamp
            )
        )

        val payload = buildMap<String, Any> {
            put("studyCode", studyCode ?: "")
            put("category", req.category.name)
            if (effectiveTrialDay != null) {
                put("trialDay", effectiveTrialDay)
            }
            put("helpRequestId", saved.id!!)
        }

        val staffRecipients = (
            userRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.TRIAL_ADMIN,
                AccountStatus.ACTIVE
            ) + userRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
            ).distinctBy { it.id }

        for (staff in staffRecipients) {
            notificationService.createNotification(
                userId = staff.id,
                messageCode = NotificationMessageCode.TRIAL_HELP_REQUEST,
                payload = payload,
                actionType = NotificationActionType.NONE
            )
        }

        val aliasDisplay = studyCode?.let { researchSubjectRepository.findByStudyCode(it)?.aliasDisplay }
        return saved.toDto(aliasDisplay)
    }

    @Transactional(readOnly = true)
    fun listMyHelpRequests(studentId: Long): List<TrialHelpRequestDto> {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
        val requests = helpRequestRepository.findByStudentIdOrderByCreatedAtDesc(studentId)
        val studyCodes = requests.mapNotNull { it.studyCode }.distinct()
        val aliasByCode = if (studyCodes.isNotEmpty()) {
            researchSubjectRepository.findAllByStudyCodeIn(studyCodes).associate { it.studyCode to it.aliasDisplay }
        } else {
            emptyMap()
        }
        return requests.map { it.toDto(it.studyCode?.let(aliasByCode::get)) }
    }

    @Transactional(readOnly = true)
    fun listAllHelpRequests(): List<TrialHelpRequestDto> {
        val requests = helpRequestRepository.findAllByOrderByCreatedAtDesc()
        val studyCodes = requests.mapNotNull { it.studyCode }.distinct()
        val aliasByCode = if (studyCodes.isNotEmpty()) {
            researchSubjectRepository.findAllByStudyCodeIn(studyCodes).associate { it.studyCode to it.aliasDisplay }
        } else {
            emptyMap()
        }
        return requests.map { it.toDto(it.studyCode?.let(aliasByCode::get)) }
    }

    @Transactional
    fun resolveHelpRequest(id: Long, staffId: Long, req: TrialHelpRequestResolveDto): TrialHelpRequestDto {
        val entity = helpRequestRepository.findById(id)
            .orElseThrow { NotFoundException(ERROR_HELP_REQUEST_NOT_FOUND) }

        val cleanOutcome = req.handlingOutcome.trim()
        if (cleanOutcome.isEmpty()) {
            throw ValidationException(ERROR_HANDLING_OUTCOME_REQUIRED)
        }
        val resolvedResponseMinutes = req.responseMinutes ?: 0
        if (resolvedResponseMinutes < 0) {
            throw ValidationException(ERROR_INVALID_RESPONSE_MINUTES)
        }
        if (req.supportMinutes != null && req.supportMinutes !in 0..1440) {
            throw ValidationException(ERROR_INVALID_SUPPORT_MINUTES)
        }

        entity.status = TrialHelpRequestStatus.RESOLVED
        entity.resolvedAt = now()
        entity.handledByStaffId = staffId
        entity.handlingOutcome = cleanOutcome
        entity.responseMinutes = resolvedResponseMinutes

        val saved = helpRequestRepository.saveAndFlush(entity)

        val supportMinutes = req.supportMinutes
        val studyCode = saved.studyCode
        if (supportMinutes != null && supportMinutes in 1..1440 && !studyCode.isNullOrBlank()) {
            val supportNote = req.note?.trim()?.takeIf { it.isNotEmpty() } ?: cleanOutcome
            trialPracticeLogService.createSupportLog(
                request = SupportContactLogRequest(
                    studyCode = studyCode,
                    contactDate = saved.createdAt.toLocalDate(),
                    minutes = supportMinutes,
                    category = saved.category,
                    note = supportNote.take(1024)
                ),
                staffId = staffId
            )
        }

        val aliasDisplay = studyCode?.let { researchSubjectRepository.findByStudyCode(it)?.aliasDisplay }
        return saved.toDto(aliasDisplay)
    }

    @Transactional(readOnly = true)
    fun listMistSessionsForAudit(): List<MistAuditSessionDto> {
        val mistSessions = sessionRepository.findAllByOrderByUpdatedAtDesc()
            .filter { it.trialArm == TrialArm.MIST }
        if (mistSessions.isEmpty()) return emptyList()

        val studyCodes = mistSessions.map { it.studyCode }.distinct()
        val aliasByCode = researchSubjectRepository.findAllByStudyCodeIn(studyCodes)
            .associate { it.studyCode to it.aliasDisplay }
        val auditsBySessionId = mistAuditRepository.findAllByOrderByAuditedAtDesc()
            .groupBy { it.practiceSessionId }

        return mistSessions.map { session ->
            val sid = session.id!!
            MistAuditSessionDto(
                sessionId = sid,
                studyCode = session.studyCode,
                aliasDisplay = aliasByCode[session.studyCode] ?: session.studyCode,
                trialDay = session.trialDay,
                practiceNumber = session.practiceNumber,
                sessionDate = session.sessionDate,
                scenarioTitle = session.scenarioTitle,
                state = session.state,
                transcript = parseTranscript(session.transcriptJson),
                coachingHistory = parseCoachingHistory(session.coachingHistoryJson),
                report = parseReportNode(session.reportJson),
                audits = auditsBySessionId[sid].orEmpty().map { it.toDto() }
            )
        }
    }

    @Transactional
    fun saveFeedbackAudit(
        sessionId: Long,
        auditorStaffId: Long,
        req: MistFeedbackAuditCreateDto
    ): MistFeedbackAuditResponseDto {
        val session = sessionRepository.findById(sessionId)
            .orElseThrow { NotFoundException(ERROR_SESSION_NOT_FOUND) }
        if (req.turnNumber != null && req.turnNumber < 1) {
            throw ValidationException(ERROR_INVALID_TURN_NUMBER)
        }

        val saved = mistAuditRepository.saveAndFlush(
            MistFeedbackAuditEntity(
                practiceSessionId = session.id!!,
                studyCode = session.studyCode,
                auditorStaffId = auditorStaffId,
                turnNumber = req.turnNumber,
                coachingAccurate = req.coachingAccurate,
                toneAppropriate = req.toneAppropriate,
                reportAccurate = req.reportAccurate,
                issueCategory = req.issueCategory?.trim()?.takeIf { it.isNotEmpty() }?.take(64),
                note = req.note?.trim()?.takeIf { it.isNotEmpty() }?.take(1024),
                auditedAt = now()
            )
        )

        val allAudits = mistAuditRepository.findAllByOrderByAuditedAtDesc()
        return MistFeedbackAuditResponseDto(
            audit = saved.toDto(),
            metrics = computeMetrics(allAudits)
        )
    }

    private fun computeMetrics(audits: List<MistFeedbackAuditEntity>): MistAuditAgreementMetricsDto {
        val coachingValues = audits.mapNotNull { it.coachingAccurate }
        val toneValues = audits.mapNotNull { it.toneAppropriate }
        val reportValues = audits.mapNotNull { it.reportAccurate }

        return MistAuditAgreementMetricsDto(
            totalAudits = audits.size.toLong(),
            coachingAccurateRate = coachingValues.takeIf { it.isNotEmpty() }?.let { list ->
                list.count { it }.toDouble() / list.size
            },
            toneAppropriateRate = toneValues.takeIf { it.isNotEmpty() }?.let { list ->
                list.count { it }.toDouble() / list.size
            },
            reportAccurateRate = reportValues.takeIf { it.isNotEmpty() }?.let { list ->
                list.count { it }.toDouble() / list.size
            },
            coachingAgreementRate = computeDimensionAgreement(audits) { it.coachingAccurate },
            toneAgreementRate = computeDimensionAgreement(audits) { it.toneAppropriate },
            reportAgreementRate = computeDimensionAgreement(audits) { it.reportAccurate }
        )
    }

    private fun computeDimensionAgreement(
        audits: List<MistFeedbackAuditEntity>,
        selector: (MistFeedbackAuditEntity) -> Boolean?
    ): Double? {
        val grouped = audits.groupBy { it.practiceSessionId to it.turnNumber }
        var comparableGroups = 0
        var agreedGroups = 0
        for (group in grouped.values) {
            val distinctAuditorValues = group.groupBy { it.auditorStaffId }
                .mapNotNull { (_, entries) -> selector(entries.first()) }
            if (distinctAuditorValues.size >= 2) {
                comparableGroups++
                if (distinctAuditorValues.distinct().size == 1) {
                    agreedGroups++
                }
            }
        }
        return if (comparableGroups > 0) agreedGroups.toDouble() / comparableGroups else null
    }

    private fun parseTranscript(json: String): List<TrialSessionTranscriptTurnDto> {
        if (json.isBlank()) return emptyList()
        return runCatching { objectMapper.readValue(json, transcriptListType) }.getOrDefault(emptyList())
    }

    private fun parseCoachingHistory(json: String): List<TrialSessionCoachingEntryDto> {
        if (json.isBlank()) return emptyList()
        return runCatching { objectMapper.readValue(json, coachingListType) }.getOrDefault(emptyList())
    }

    private fun parseReportNode(json: String?): Map<String, Any?>? {
        if (json.isNullOrBlank()) return null
        return runCatching { objectMapper.readValue(json, reportMapType) }.getOrNull()
    }

    private fun TrialHelpRequestEntity.toDto(aliasDisplay: String?) = TrialHelpRequestDto(
        id = id!!,
        studyCode = studyCode,
        aliasDisplay = aliasDisplay,
        trialDay = trialDay,
        sessionId = sessionId,
        category = category,
        description = description,
        status = status,
        handlingOutcome = handlingOutcome,
        responseMinutes = responseMinutes,
        handledByStaffId = handledByStaffId,
        createdAt = createdAt,
        resolvedAt = resolvedAt
    )

    private fun MistFeedbackAuditEntity.toDto() = MistFeedbackAuditDto(
        id = id!!,
        practiceSessionId = practiceSessionId,
        studyCode = studyCode,
        auditorStaffId = auditorStaffId,
        turnNumber = turnNumber,
        coachingAccurate = coachingAccurate,
        toneAppropriate = toneAppropriate,
        reportAccurate = reportAccurate,
        issueCategory = issueCategory,
        note = note,
        auditedAt = auditedAt
    )
}
