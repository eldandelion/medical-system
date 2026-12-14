package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.util.UUID

/**
 * Research alias & identity-mapping service.
 *
 * Trial views interact strictly with research aliases (aliasDisplay / studyCode);
 * identity resolution (studyCode <-> studentId) is isolated, role-gated, and
 * durably audited via [ResearchAccessAuditService].
 *
 * Role matrix:
 * - [ENROLL_ROLES] & [RESOLVE_ROLES]: HEAD_COUNSELLOR, TRIAL_ADMIN
 *   (TEACHER, DOCTOR, SYSTEM_ADMIN, and STUDENT are intentionally excluded/blinded).
 * - [LIST_ROLES]: TEACHER, HEAD_COUNSELLOR, TRIAL_ADMIN
 *   (DOCTOR, SYSTEM_ADMIN, and STUDENT are excluded).
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class ResearchSubjectService(
    private val subjectRepository: ResearchSubjectRepository,
    private val identityMapRepository: ResearchIdentityMapRepository,
    private val studentRepository: StudentJpaRepository,
    private val auditService: ResearchAccessAuditService,
    transactionManager: PlatformTransactionManager
) {
    private val enrollTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
    }

    private val lookupTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
        isReadOnly = true
    }

    companion object {
        const val EXTERNAL_OPERATOR_ID = 0L
        const val ERROR_UNAUTHORIZED = "UNAUTHORIZED"
        const val ERROR_ACCESS_DENIED = "RESEARCH_ACCESS_DENIED"
        const val ERROR_RESEARCH_SUBJECT_NOT_FOUND = "RESEARCH_SUBJECT_NOT_FOUND"
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"
        const val ERROR_ENROLL_CONFLICT = "RESEARCH_ENROLL_CONFLICT"

        private const val ALIAS_PREFIX = "S-"
        private const val STUDY_CODE_PREFIX = "SUB-"
        private const val STUDY_CODE_HEX_LENGTH = 12
        private const val MAX_ENROLL_ATTEMPTS = 10

        /**
         * Roles allowed to resolve studyCode <-> studentId (audited de-anonymization).
         * Allowed: HEAD_COUNSELLOR, TRIAL_ADMIN.
         * Excluded/blinded: TEACHER, DOCTOR, SYSTEM_ADMIN, STUDENT.
         */
        val RESOLVE_ROLES = setOf(UserRole.HEAD_COUNSELLOR, UserRole.TRIAL_ADMIN)

        /**
         * Roles allowed to enroll students into research aliases.
         * Allowed: HEAD_COUNSELLOR, TRIAL_ADMIN.
         * Excluded/blinded: TEACHER, DOCTOR, SYSTEM_ADMIN, STUDENT.
         */
        val ENROLL_ROLES = setOf(UserRole.HEAD_COUNSELLOR, UserRole.TRIAL_ADMIN)

        /**
         * Roles allowed to list alias-only subject views (no studentId exposed).
         * Allowed: TEACHER, HEAD_COUNSELLOR, TRIAL_ADMIN.
         * Excluded/blinded: DOCTOR, SYSTEM_ADMIN, STUDENT.
         */
        val LIST_ROLES = setOf(UserRole.TEACHER, UserRole.HEAD_COUNSELLOR, UserRole.TRIAL_ADMIN)

        fun normalizeStudyCode(studyCode: String): String = studyCode.trim().uppercase()

        fun formatAliasDisplay(seq: Int): String = "$ALIAS_PREFIX%03d".format(seq)
    }

    /**
     * Enrolls a student into the trial, assigning the next numeric alias sequence
     * and creating the separate identity map row.
     *
     * Idempotent: re-enrolling an already enrolled student returns the existing alias.
     * Concurrent unique constraint races are resolved via REQUIRES_NEW retries and
     * idempotent re-reads so HTTP 500 is never leaked.
     */
    fun enroll(studentId: Long, note: String? = null): ResearchSubjectDto {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }

        lookupTransaction.execute { findExistingDto(studentId) }?.let { return it }

        repeat(MAX_ENROLL_ATTEMPTS) {
            try {
                return enrollTransaction.execute {
                    findExistingDto(studentId)?.let { return@execute it }

                    val nextSeq = (subjectRepository.findMaxAliasSeq() ?: 0) + 1
                    val aliasDisplay = formatAliasDisplay(nextSeq)
                    val studyCode = generateStudyCode()

                    val subject = subjectRepository.saveAndFlush(
                        ResearchSubjectEntity(
                            studyCode = studyCode,
                            aliasSeq = nextSeq,
                            aliasDisplay = aliasDisplay,
                            note = note
                        )
                    )
                    identityMapRepository.saveAndFlush(
                        ResearchIdentityMapEntity(studyCode = studyCode, studentId = studentId)
                    )
                    toDto(subject)
                } ?: throw ConflictException(ERROR_ENROLL_CONFLICT)
            } catch (_: DataIntegrityViolationException) {
                lookupTransaction.execute { findExistingDto(studentId) }?.let { return it }
            }
        }

        throw ConflictException(ERROR_ENROLL_CONFLICT)
    }

    /**
     * Resolves studyCode -> studentId. Both hits and misses are durably audited.
     */
    fun resolveToStudent(studyCode: String, operator: User): Long {
        requireRoles(operator, RESOLVE_ROLES)
        val normalizedCode = normalizeStudyCode(studyCode)
        val mapping = lookupTransaction.execute {
            identityMapRepository.findByStudyCode(normalizedCode)
        }
        auditService.record(
            operatorId = operator.id,
            operation = ResearchAuditOperation.RESOLVE_TO_STUDENT,
            studyCode = normalizedCode,
            targetStudentId = mapping?.studentId,
            found = mapping != null
        )
        if (mapping == null) {
            throw NotFoundException(ERROR_RESEARCH_SUBJECT_NOT_FOUND)
        }
        return mapping.studentId
    }

    /**
     * Resolves studyCode -> studentId for an authenticated external system (e.g. MIST).
     * Requires an active research subject; both hits and misses are durably audited.
     */
    fun resolveToStudentForExternalSystem(studyCode: String): Long {
        val normalizedCode = normalizeStudyCode(studyCode)
        val (mapping, subject) = lookupTransaction.execute {
            val foundMapping = identityMapRepository.findByStudyCode(normalizedCode)
            val foundSubject = foundMapping?.let { subjectRepository.findByStudyCode(it.studyCode) }
            foundMapping to foundSubject
        }
        val activeMapping = mapping != null && subject != null && subject.active
        auditService.record(
            operatorId = EXTERNAL_OPERATOR_ID,
            operation = ResearchAuditOperation.RESOLVE_TO_STUDENT_EXTERNAL,
            studyCode = normalizedCode,
            targetStudentId = mapping?.studentId,
            found = activeMapping
        )
        if (mapping == null || subject == null || !subject.active) {
            throw NotFoundException(ERROR_RESEARCH_SUBJECT_NOT_FOUND)
        }
        return mapping.studentId
    }

    /**
     * Reverse-resolves studentId -> alias DTO. Both hits and misses are durably audited.
     */
    fun resolveToAlias(studentId: Long, operator: User): ResearchSubjectDto {
        requireRoles(operator, RESOLVE_ROLES)
        val (mapping, subject) = lookupTransaction.execute {
            val foundMapping = identityMapRepository.findByStudentId(studentId)
            val foundSubject = foundMapping?.let { subjectRepository.findByStudyCode(it.studyCode) }
            foundMapping to foundSubject
        } ?: (null to null)
        val found = mapping != null && subject != null
        auditService.record(
            operatorId = operator.id,
            operation = ResearchAuditOperation.RESOLVE_TO_ALIAS,
            studyCode = mapping?.studyCode,
            targetStudentId = studentId,
            found = found
        )
        if (mapping == null || subject == null) {
            throw NotFoundException(ERROR_RESEARCH_SUBJECT_NOT_FOUND)
        }
        return toDto(subject)
    }

    /**
     * Returns alias-only subject list ordered numerically by aliasSeq (never exposes studentId).
     */
    @Transactional(readOnly = true)
    fun listSubjects(): List<ResearchSubjectDto> =
        subjectRepository.findAllByOrderByAliasSeqAsc().map { toDto(it) }

    private fun findExistingDto(studentId: Long): ResearchSubjectDto? {
        val existing = identityMapRepository.findByStudentId(studentId) ?: return null
        val subject = subjectRepository.findByStudyCode(existing.studyCode)
            ?: throw NotFoundException(ERROR_RESEARCH_SUBJECT_NOT_FOUND)
        return toDto(subject)
    }

    private fun generateStudyCode(): String =
        STUDY_CODE_PREFIX + UUID.randomUUID().toString().replace("-", "").substring(0, STUDY_CODE_HEX_LENGTH).uppercase()

    private fun toDto(subject: ResearchSubjectEntity) = ResearchSubjectDto(
        studyCode = subject.studyCode,
        aliasDisplay = subject.aliasDisplay,
        active = subject.active,
        enrolledAt = subject.enrolledAt,
        note = subject.note
    )

    private fun requireRoles(user: User, allowed: Set<UserRole>) {
        if (user.role !in allowed) {
            throw ForbiddenException(ERROR_ACCESS_DENIED)
        }
    }
}
