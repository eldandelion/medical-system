package com.medicalsystem.backend.service

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.dto.SubmitAssessmentRequest
import com.medicalsystem.backend.dto.TrialAssessmentPrepareResponseDto
import com.medicalsystem.backend.dto.TrialAssessmentSubmitResponseDto
import com.medicalsystem.backend.dto.TrialCandidateSummaryDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialFunnelSummaryDto
import com.medicalsystem.backend.dto.TrialOnboardingStatusDto
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralTaskStatus
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialRandomizationSlotEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.mapper.AssessmentMapper.toDetailsDto
import com.medicalsystem.backend.model.AssessmentAssignment
import com.medicalsystem.backend.model.AssessmentScoringEngine
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.BatteryId
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialRandomizationSlotJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.security.SecureRandom
import java.time.Clock
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlin.random.Random
import kotlin.random.asKotlinRandom

@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialCandidateService(
    private val candidateRepository: TrialCandidateJpaRepository,
    private val slotRepository: TrialRandomizationSlotJpaRepository,
    private val studentRepository: StudentJpaRepository,
    private val userRepository: UserJpaRepository,
    private val assignmentJpaRepository: AssessmentAssignmentJpaRepository,
    private val catalogLoader: AssessmentCatalogLoader,
    private val assessmentService: AssessmentService,
    private val researchSubjectService: ResearchSubjectService,
    private val trialDailyPushService: TrialDailyPushService,
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val researchIdentityMapRepository: ResearchIdentityMapRepository? = null,
    private val transactionManager: PlatformTransactionManager? = null,
    @Value("\${mist.daily-push.zone:Asia/Shanghai}") private val pushZone: String = "Asia/Shanghai",
    private val clock: Clock = Clock.systemDefaultZone(),
    private val behavioralTaskRepository: BehavioralTaskJpaRepository? = null,
    private val trialPracticeSessionRepository: TrialPracticeSessionJpaRepository? = null
) {
    companion object {
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"
        const val ERROR_USER_NOT_FOUND = "USER_NOT_FOUND"
        const val ERROR_CANDIDATE_NOT_FOUND = "TRIAL_CANDIDATE_NOT_FOUND"
        const val ERROR_ACCESS_DENIED = "TRIAL_ACCESS_DENIED"
        const val ERROR_ASSESSMENT_NOT_FOUND = "ASSESSMENT_NOT_FOUND"
        const val ERROR_INVALID_LSAS_ASSIGNMENT = "INVALID_LSAS_ASSIGNMENT"
        const val ERROR_LSAS_NOT_COMPLETED = "LSAS_NOT_COMPLETED"
        const val ERROR_CONSENT_REQUIRED = "TRIAL_CONSENT_REQUIRED"
        const val ERROR_LSAS_THRESHOLD_NOT_MET = "TRIAL_LSAS_THRESHOLD_NOT_MET"
        const val ERROR_BASELINE_COVARIATES_INCOMPLETE = "TRIAL_BASELINE_COVARIATES_INCOMPLETE"
        const val ERROR_DAY1_TASK_INCOMPLETE = "TRIAL_DAY1_BEHAVIORAL_TASK_INCOMPLETE"
        const val ERROR_BFNE_12_INCOMPLETE = "TRIAL_BFNE_12_INCOMPLETE"
        const val ERROR_CANDIDATE_NOT_ELIGIBLE = "TRIAL_CANDIDATE_NOT_ELIGIBLE"
        const val ERROR_ALREADY_RANDOMIZED = "TRIAL_ALREADY_RANDOMIZED"
        const val ERROR_INVALID_TIMEPOINT = "INVALID_TRIAL_TIMEPOINT"
        const val ERROR_SCALE_NOT_FOUND = "SCALE_NOT_FOUND"
        const val ERROR_SCALE_ALREADY_COMPLETED = "SCALE_ALREADY_COMPLETED"

        const val SCALE_LSAS_SR = "lsas_sr"
        const val SCALE_COMM_SELF_EFFICACY = "comm_self_efficacy"
        const val SCALE_BFNE_12 = "bfne_12"
        const val SCALE_BASELINE_COVARIATES = "trial_baseline_covariates"

        const val TIMEPOINT_BASELINE = "BASELINE"
        const val TIMEPOINT_DAY_2 = "DAY_2"
        const val TIMEPOINT_DAY_4 = "DAY_4"
        const val TIMEPOINT_DAY_6 = "DAY_6"
        const val TIMEPOINT_ENDPOINT = "ENDPOINT"
        const val TIMEPOINT_DAY_14 = "DAY_14"

        val VALID_TIMEPOINTS = setOf(
            TIMEPOINT_BASELINE,
            TIMEPOINT_DAY_2,
            TIMEPOINT_DAY_4,
            TIMEPOINT_DAY_6,
            TIMEPOINT_ENDPOINT,
            TIMEPOINT_DAY_14
        )

        private val BLOCK_SIZES = listOf(4, 6)
        private val POST_RANDOMIZATION_STATUSES = setOf(
            TrialCandidateStatus.RANDOMIZED,
            TrialCandidateStatus.ACTIVE,
            TrialCandidateStatus.COMPLETED
        )
        private val TERMINAL_OR_POST_RANDOMIZATION = setOf(
            TrialCandidateStatus.RANDOMIZED,
            TrialCandidateStatus.ACTIVE,
            TrialCandidateStatus.DROPPED_OUT,
            TrialCandidateStatus.COMPLETED
        )
    }

    private val pushZoneId: ZoneId = ZoneId.of(pushZone)
    private val objectMapper: ObjectMapper = jacksonObjectMapper()
    private val mapTypeRef = object : TypeReference<Map<String, Any>>() {}
    private val randomizationLock = Any()
    internal var random: Random = SecureRandom().asKotlinRandom()

    private fun now(): LocalDateTime = LocalDateTime.now(clock.withZone(pushZoneId))
    private fun today(): LocalDate = LocalDate.now(clock.withZone(pushZoneId))

    private fun <T> executeInTransaction(block: () -> T): T {
        val tm = transactionManager ?: return block()
        return TransactionTemplate(tm).execute { block() }!!
    }

    private fun requireStudentExists(studentId: Long) {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
    }

    @Transactional(readOnly = true)
    fun getMyOnboardingState(studentId: Long): TrialOnboardingStatusDto {
        requireStudentExists(studentId)
        val candidate = candidateRepository.findByStudentId(studentId)
            ?: return TrialOnboardingStatusDto()
        val commSelfEfficacyCompleted = candidate.baselineCovariatesCompleted ||
            hasCompletedBaselineScale(studentId, SCALE_COMM_SELF_EFFICACY)
        val bfne12Completed = hasCompletedBaselineScale(studentId, SCALE_BFNE_12)
        val day1BehavioralTaskCompleted = hasCompletedDay1BehavioralTask(candidate)
        return candidate.toOnboardingStatusDto(
            commSelfEfficacyCompleted = commSelfEfficacyCompleted,
            bfne12Completed = bfne12Completed,
            day1BehavioralTaskCompleted = day1BehavioralTaskCompleted
        )
    }

    private fun hasCompletedDay1BehavioralTask(candidate: TrialCandidateEntity): Boolean {
        if (candidate.day1BehavioralTaskCompleted) return true
        val taskRepo = behavioralTaskRepository ?: return false
        return taskRepo.findByStudentIdAndTimepoint(
            candidate.studentId,
            BehavioralTaskTimepoint.BASELINE
        )?.status == BehavioralTaskStatus.SUBMITTED
    }

    private fun hasCompletedBaselineScale(studentId: Long, batteryCode: String): Boolean {
        return assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId,
            batteryCode,
            TIMEPOINT_BASELINE
        ).any { it.status == AssessmentStatus.COMPLETED }
    }

    @Transactional
    fun recordConsent(
        studentId: Long,
        accepted: Boolean,
        consentVersion: String? = null
    ): TrialOnboardingStatusDto {
        requireStudentExists(studentId)
        val currentTime = now()
        val normalizedVersion = consentVersion?.trim()?.takeIf { it.isNotEmpty() }
        val existing = candidateRepository.findByStudentId(studentId)

        if (existing == null) {
            val created = candidateRepository.save(
                TrialCandidateEntity(
                    studentId = studentId,
                    status = TrialCandidateStatus.CONSENTED,
                    consentAccepted = accepted,
                    consentedAt = if (accepted) currentTime else null,
                    consentVersion = normalizedVersion,
                    createdAt = currentTime,
                    updatedAt = currentTime
                )
            )
            return created.toOnboardingStatusDto()
        }

        if (!accepted && existing.status in setOf(
                TrialCandidateStatus.RANDOMIZED,
                TrialCandidateStatus.ACTIVE,
                TrialCandidateStatus.COMPLETED
            )
        ) {
            throw ConflictException(ERROR_ALREADY_RANDOMIZED)
        }

        if (accepted) {
            existing.consentAccepted = true
            if (existing.consentedAt == null) {
                existing.consentedAt = currentTime
            }
            if (normalizedVersion != null) {
                existing.consentVersion = normalizedVersion
            }
            if (existing.status == TrialCandidateStatus.CONSENTED) {
                existing.status = TrialCandidateStatus.CONSENTED
            }
        } else {
            existing.consentAccepted = false
            existing.consentedAt = null
            if (normalizedVersion != null) {
                existing.consentVersion = normalizedVersion
            }
        }
        existing.updatedAt = currentTime
        return candidateRepository.save(existing).toOnboardingStatusDto()
    }

    @Transactional
    fun recordScreeningFromLsas(studentId: Long, lsasAssignmentId: Long? = null): TrialOnboardingStatusDto {
        requireStudentExists(studentId)

        val assignment = if (lsasAssignmentId != null) {
            val found = assignmentJpaRepository.findById(lsasAssignmentId)
                .orElseThrow { NotFoundException(ERROR_ASSESSMENT_NOT_FOUND) }
            if (found.student.id != studentId) {
                throw ForbiddenException(ERROR_ACCESS_DENIED)
            }
            if (!found.batteryCode.equals(SCALE_LSAS_SR, ignoreCase = true)) {
                throw ValidationException(ERROR_INVALID_LSAS_ASSIGNMENT)
            }
            if (found.status != AssessmentStatus.COMPLETED) {
                throw ValidationException(ERROR_LSAS_NOT_COMPLETED)
            }
            found
        } else {
            val completedLsas = assignmentJpaRepository.findByStudentIdAndStatus(studentId, AssessmentStatus.COMPLETED)
                .filter { it.batteryCode.equals(SCALE_LSAS_SR, ignoreCase = true) }
            completedLsas.filter { it.trialTimepoint == TIMEPOINT_BASELINE }
                .maxByOrNull { it.completedAt ?: it.assignedAt }
                ?: completedLsas.maxByOrNull { it.completedAt ?: it.assignedAt }
                ?: throw NotFoundException(ERROR_LSAS_NOT_COMPLETED)
        }

        val answersMap: Map<String, Any> = assignment.answersJson?.takeIf { it.isNotBlank() }?.let { json ->
            objectMapper.readValue(json, mapTypeRef)
        } ?: emptyMap()

        val details = AssessmentScoringEngine.scoreLsasDetails(answersMap)
        val currentTime = now()
        val nextStatus = TrialCandidateStatus.BASELINE_PENDING

        val candidate = candidateRepository.findByStudentId(studentId)
            ?: TrialCandidateEntity(
                studentId = studentId,
                status = nextStatus,
                createdAt = currentTime,
                updatedAt = currentTime
            )

        candidate.lsasTotalScore = details.totalScore
        candidate.lsasFearScore = details.fearScore
        candidate.lsasAvoidanceScore = details.avoidanceScore
        candidate.meetsLsasThreshold = details.meetsThreshold38
        candidate.lsasAssignmentId = assignment.id

        if (candidate.status !in TERMINAL_OR_POST_RANDOMIZATION &&
            candidate.status != TrialCandidateStatus.DEFERRED
        ) {
            candidate.status = nextStatus
        }
        candidate.updatedAt = currentTime

        return candidateRepository.save(candidate).toOnboardingStatusDto()
    }

    @Transactional
    fun markBaselineCovariatesCompleted(studentId: Long): TrialOnboardingStatusDto {
        requireStudentExists(studentId)
        val currentTime = now()
        val candidate = candidateRepository.findByStudentId(studentId)
            ?: TrialCandidateEntity(
                studentId = studentId,
                status = TrialCandidateStatus.CONSENTED,
                createdAt = currentTime,
                updatedAt = currentTime
            )
        candidate.baselineCovariatesCompleted = true
        candidate.updatedAt = currentTime
        return candidateRepository.save(candidate).toOnboardingStatusDto()
    }

    @Transactional
    fun markDay1BehavioralTaskCompleted(studentId: Long): TrialOnboardingStatusDto {
        requireStudentExists(studentId)
        val currentTime = now()
        val candidate = candidateRepository.findByStudentId(studentId)
            ?: TrialCandidateEntity(
                studentId = studentId,
                status = TrialCandidateStatus.CONSENTED,
                createdAt = currentTime,
                updatedAt = currentTime
            )
        candidate.day1BehavioralTaskCompleted = true
        candidate.updatedAt = currentTime
        return candidateRepository.save(candidate).toOnboardingStatusDto()
    }

    fun randomizeEligibleStudent(
        studentId: Long,
        startDateOverride: LocalDate? = null
    ): TrialOnboardingStatusDto {
        requireStudentExists(studentId)

        val initial = candidateRepository.findByStudentId(studentId)
        if (initial != null && (initial.status == TrialCandidateStatus.RANDOMIZED || initial.status == TrialCandidateStatus.ACTIVE)) {
            return initial.toOnboardingStatusDto()
        }

        validateEligibilityForRandomization(initial)

        val subject = researchSubjectService.enroll(studentId)
        val currentDate = today()
        val effectiveStartDate = startDateOverride ?: currentDate.minusDays(1)

        var shouldDispatchToday = false
        val savedDto = synchronized(randomizationLock) {
            executeInTransaction {
                val lockedCandidate = candidateRepository.findByStudentId(studentId)
                    ?: throw NotFoundException(ERROR_CANDIDATE_NOT_FOUND)

                if (lockedCandidate.status == TrialCandidateStatus.RANDOMIZED ||
                    lockedCandidate.status == TrialCandidateStatus.ACTIVE
                ) {
                    return@executeInTransaction lockedCandidate.toOnboardingStatusDto()
                }

                validateEligibilityForRandomization(lockedCandidate)

                val candidatePk = lockedCandidate.id ?: studentId
                val transferOrder = resolveOrAssignTransferOrder(lockedCandidate)
                val slot = allocateNextSlotLocked(candidatePk, transferOrder)

                val enrollment = trialDailyPushService.enroll(
                    TrialEnrollRequestDto(
                        studentId = studentId,
                        studyCode = subject.studyCode,
                        trialArm = slot.trialArm,
                        startDate = effectiveStartDate
                    )
                )

                val timestamp = now()
                lockedCandidate.day1BehavioralTaskCompleted = true
                lockedCandidate.status = TrialCandidateStatus.ACTIVE
                lockedCandidate.studyCode = subject.studyCode
                lockedCandidate.aliasDisplay = subject.aliasDisplay
                lockedCandidate.trialArm = slot.trialArm
                lockedCandidate.enrollmentId = enrollment.id
                lockedCandidate.randomizedAt = timestamp
                lockedCandidate.updatedAt = timestamp

                shouldDispatchToday = ChronoUnit.DAYS.between(effectiveStartDate, currentDate) == 1L
                candidateRepository.saveAndFlush(lockedCandidate).toOnboardingStatusDto()
            }
        }

        if (shouldDispatchToday) {
            trialDailyPushService.dispatchTodayForStudent(studentId)
        }

        return savedDto
    }

    fun randomizeCandidate(
        studyCodeOrStudentId: String,
        startDateOverride: LocalDate? = null
    ): TrialCandidateSummaryDto {
        val candidate = findCandidateByIdentifier(studyCodeOrStudentId)
        randomizeEligibleStudent(candidate.studentId, startDateOverride)
        val updated = candidateRepository.findByStudentId(candidate.studentId)
            ?: throw NotFoundException(ERROR_CANDIDATE_NOT_FOUND)
        return updated.toSummaryDto()
    }

    @Transactional(readOnly = true)
    fun getFunnelSummary(): TrialFunnelSummaryDto {
        val candidates = candidateRepository.findAllByOrderByCreatedAtDesc()
        val countsByStatus = TrialCandidateStatus.entries.associateWith { status ->
            candidates.count { it.status == status }.toLong()
        }
        return TrialFunnelSummaryDto(
            totalCandidates = candidates.size.toLong(),
            countsByStatus = countsByStatus,
            mistCount = candidates.count { it.trialArm == TrialArm.MIST }.toLong(),
            controlCount = candidates.count { it.trialArm == TrialArm.CONTROL }.toLong()
        )
    }

    @Transactional(readOnly = true)
    fun listCandidates(): List<TrialCandidateSummaryDto> {
        val candidates = candidateRepository.findAllByOrderByCreatedAtDesc()
        val therapyReviewStudentIds = assignmentJpaRepository
            .findByStatusAndBatteryCodeIn(AssessmentStatus.COMPLETED, listOf(SCALE_BASELINE_COVARIATES))
            .filter { assignment ->
                val answers = parseBase7Answers(assignment.answersJson) ?: return@filter false
                AssessmentScoringEngine.base7RequiresTherapyReview(answers)
            }
            .map { it.student.id }
            .toSet()
        return candidates.map { candidate ->
            candidate.toSummaryDto(base7NeedsTherapyReview = candidate.studentId in therapyReviewStudentIds)
        }
    }

    @Transactional
    fun deferCandidate(
        studentIdOrStudyCode: String,
        reason: String? = null
    ): TrialCandidateSummaryDto {
        val candidate = findCandidateByIdentifier(studentIdOrStudyCode)
        val timestamp = now()
        candidate.status = TrialCandidateStatus.DEFERRED
        candidate.deferralReason = reason?.trim()?.takeIf { it.isNotEmpty() }
        candidate.deferredAt = timestamp
        candidate.updatedAt = timestamp
        return candidateRepository.save(candidate).toSummaryDto()
    }

    @Transactional
    fun markDropout(
        studyCode: String,
        reason: String? = null,
        stage: String? = null
    ): TrialCandidateSummaryDto {
        val candidate = findCandidateByIdentifier(studyCode)
        val timestamp = now()
        candidate.status = TrialCandidateStatus.DROPPED_OUT
        candidate.dropoutReason = reason?.trim()?.takeIf { it.isNotEmpty() }
        candidate.dropoutStage = stage?.trim()?.takeIf { it.isNotEmpty() }
        candidate.droppedAt = timestamp
        candidate.updatedAt = timestamp

        candidate.enrollmentId?.let { enrollmentId ->
            trialEnrollmentRepository.findById(enrollmentId).ifPresent { enrollment ->
                if (enrollment.active) {
                    enrollment.active = false
                    trialEnrollmentRepository.save(enrollment)
                }
            }
        }
        trialEnrollmentRepository.findByStudentIdAndActiveTrue(candidate.studentId)?.let { activeEnrollment ->
            activeEnrollment.active = false
            trialEnrollmentRepository.save(activeEnrollment)
        }

        return candidateRepository.save(candidate).toSummaryDto()
    }

    @Transactional
    fun withdrawConsent(studentId: Long, reason: String? = null): TrialOnboardingStatusDto {
        requireStudentExists(studentId)
        val candidate = candidateRepository.findByStudentId(studentId)
            ?: throw NotFoundException(ERROR_CANDIDATE_NOT_FOUND)
        val timestamp = now()
        candidate.consentAccepted = false
        candidate.status = TrialCandidateStatus.DROPPED_OUT
        candidate.dropoutReason = reason?.trim()?.takeIf { it.isNotEmpty() }
        candidate.dropoutStage = candidate.dropoutStage ?: "CONSENT_WITHDRAWN"
        candidate.droppedAt = timestamp
        candidate.updatedAt = timestamp

        candidate.enrollmentId?.let { enrollmentId ->
            trialEnrollmentRepository.findById(enrollmentId).ifPresent { enrollment ->
                if (enrollment.active) {
                    enrollment.active = false
                    trialEnrollmentRepository.save(enrollment)
                }
            }
        }
        trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)?.let { activeEnrollment ->
            activeEnrollment.active = false
            trialEnrollmentRepository.save(activeEnrollment)
        }

        trialPracticeSessionRepository
            ?.findByStudentIdAndTrialArmAndState(studentId, TrialArm.CONTROL, TrialSessionState.ACTIVE)
            ?.forEach { activeSession ->
                activeSession.state = TrialSessionState.PAUSED
                activeSession.updatedAt = timestamp
                trialPracticeSessionRepository.save(activeSession)
            }

        return candidateRepository.save(candidate).toOnboardingStatusDto()
    }

    @Transactional
    fun prepareTrialAssessment(
        studentId: Long,
        timepoint: String,
        code: String
    ): TrialAssessmentPrepareResponseDto {
        val normalizedTimepoint = normalizeTimepoint(timepoint)
        val scale = catalogLoader.getScaleDetail(code)
            ?: throw NotFoundException(ERROR_SCALE_NOT_FOUND)

        val assignment = resolveOrCreatePendingAssignment(studentId, scale.batteryCode, normalizedTimepoint)
        val assignerName = assignment.assignedByUser.name
        val domainModel = AssessmentAssignment(
            id = assignment.id,
            studentId = studentId,
            assignedByUserId = assignment.assignedByUser.id,
            batteryCode = BatteryId(assignment.batteryCode),
            status = assignment.status,
            assignedAt = assignment.assignedAt,
            completedAt = assignment.completedAt,
            dueDate = assignment.dueDate,
            trialTimepoint = assignment.trialTimepoint
        )

        return TrialAssessmentPrepareResponseDto(
            assignmentId = assignment.id!!,
            timepoint = normalizedTimepoint,
            scaleCode = scale.batteryCode,
            status = assignment.status,
            assessment = scale.toDetailsDto(domainModel, assignerName)
        )
    }

    fun submitTrialAssessment(
        studentId: Long,
        timepoint: String,
        code: String,
        answers: Any?,
        currentUser: User? = null
    ): TrialAssessmentSubmitResponseDto {
        val normalizedTimepoint = normalizeTimepoint(timepoint)
        val scale = catalogLoader.getScaleDetail(code)
            ?: throw NotFoundException(ERROR_SCALE_NOT_FOUND)

        val (assignmentId, submitUser) = executeInTransaction {
            val assignment = resolveOrCreatePendingAssignment(studentId, scale.batteryCode, normalizedTimepoint)
            val user = currentUser ?: run {
                val u = assignment.assignedByUser
                User(
                    id = u.id,
                    name = u.name,
                    email = u.email,
                    role = u.role,
                    status = u.status,
                    phone = u.phone
                )
            }
            assignment.id!! to user
        }

        val submission = assessmentService.submitAssessment(
            assignmentId = assignmentId,
            request = SubmitAssessmentRequest(answers = answers),
            currentUser = submitUser
        )

        if (scale.batteryCode.equals(SCALE_LSAS_SR, ignoreCase = true) && normalizedTimepoint == TIMEPOINT_BASELINE) {
            recordScreeningFromLsas(studentId, assignmentId)
        } else if (scale.batteryCode.equals(SCALE_BASELINE_COVARIATES, ignoreCase = true) && normalizedTimepoint == TIMEPOINT_BASELINE) {
            markBaselineCovariatesCompleted(studentId)
        }

        return TrialAssessmentSubmitResponseDto(
            success = submission.success,
            assignmentId = submission.assignmentId,
            timepoint = normalizedTimepoint,
            scaleCode = scale.batteryCode,
            status = submission.status,
            totalQuestionsAnswered = submission.totalQuestionsAnswered,
            completedAt = submission.completedAt,
            onboarding = getMyOnboardingState(studentId)
        )
    }

    fun normalizeTimepoint(raw: String): String {
        val normalized = raw.trim().uppercase().replace("-", "_")
        val canonical = when (normalized) {
            "DAY2" -> TIMEPOINT_DAY_2
            "DAY4" -> TIMEPOINT_DAY_4
            "DAY6" -> TIMEPOINT_DAY_6
            "DAY14" -> TIMEPOINT_DAY_14
            else -> normalized
        }
        if (canonical !in VALID_TIMEPOINTS) {
            throw ValidationException(ERROR_INVALID_TIMEPOINT)
        }
        return canonical
    }

    private fun resolveOrCreatePendingAssignment(
        studentId: Long,
        batteryCode: String,
        normalizedTimepoint: String
    ): AssessmentAssignmentEntity {
        val existing = assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId,
            batteryCode,
            normalizedTimepoint
        )
        if (existing.any { it.status == AssessmentStatus.COMPLETED || it.status == AssessmentStatus.SKIPPED }) {
            throw ConflictException(ERROR_SCALE_ALREADY_COMPLETED)
        }
        existing.firstOrNull { it.status == AssessmentStatus.PENDING }?.let { return it }

        val student = studentRepository.findById(studentId)
            .orElseThrow { NotFoundException(ERROR_STUDENT_NOT_FOUND) }
        val userEntity = userRepository.findById(studentId)
            .orElseThrow { NotFoundException(ERROR_USER_NOT_FOUND) }

        val created = AssessmentAssignmentEntity(
            student = student,
            assignedByUser = userEntity,
            batteryCode = batteryCode,
            status = AssessmentStatus.PENDING,
            assignedAt = now(),
            trialTimepoint = normalizedTimepoint
        )
        return assignmentJpaRepository.saveAndFlush(created)
    }

    private fun validateEligibilityForRandomization(candidate: TrialCandidateEntity?) {
        if (candidate == null || !candidate.consentAccepted) {
            throw ValidationException(ERROR_CONSENT_REQUIRED)
        }
        if (candidate.status in setOf(
                TrialCandidateStatus.DEFERRED,
                TrialCandidateStatus.DROPPED_OUT,
                TrialCandidateStatus.COMPLETED
            )
        ) {
            throw ConflictException(ERROR_CANDIDATE_NOT_ELIGIBLE)
        }
        if (candidate.meetsLsasThreshold == null &&
            candidate.lsasTotalScore == null &&
            candidate.lsasAssignmentId == null
        ) {
            throw ValidationException(ERROR_LSAS_NOT_COMPLETED)
        }
        if (!candidate.baselineCovariatesCompleted) {
            throw ValidationException(ERROR_BASELINE_COVARIATES_INCOMPLETE)
        }
        if (!hasCompletedDay1BehavioralTask(candidate)) {
            throw ValidationException(ERROR_DAY1_TASK_INCOMPLETE)
        }
        if (candidate.status !in POST_RANDOMIZATION_STATUSES &&
            !hasCompletedBaselineScale(candidate.studentId, SCALE_BFNE_12)
        ) {
            throw ValidationException(ERROR_BFNE_12_INCOMPLETE)
        }
    }

    private fun resolveOrAssignTransferOrder(candidate: TrialCandidateEntity): String {
        val existing = candidate.transferOrder?.trim()?.uppercase()
        if (existing == "AB" || existing == "BA") return existing

        val pool = candidateRepository.findAll()
        val abCount = pool.count { it.transferOrder == "AB" }
        val baCount = pool.count { it.transferOrder == "BA" }
        val chosen = if (abCount <= baCount) "AB" else "BA"
        candidate.transferOrder = chosen
        return chosen
    }

    private fun allocateNextSlotLocked(candidateId: Long, transferOrder: String): TrialRandomizationSlotEntity {
        var nextSlot = slotRepository.findFirstByTransferOrderAndAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc(
            transferOrder
        ) ?: slotRepository.findFirstByAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc()
            ?.takeIf { it.transferOrder == null }

        if (nextSlot == null) {
            val nextBlockIndex = (slotRepository.findTopByOrderByBlockIndexDesc()?.blockIndex ?: 0) + 1
            val blockSize = BLOCK_SIZES[random.nextInt(BLOCK_SIZES.size)]
            val half = blockSize / 2
            val shuffledArms = (List(half) { TrialArm.MIST } + List(half) { TrialArm.CONTROL }).shuffled(random)
            val createdAt = now()
            val slotsToCreate = shuffledArms.mapIndexed { idx, arm ->
                TrialRandomizationSlotEntity(
                    blockIndex = nextBlockIndex,
                    blockSize = blockSize,
                    slotIndex = idx,
                    trialArm = arm,
                    transferOrder = transferOrder,
                    createdAt = createdAt
                )
            }
            val savedSlots = slotRepository.saveAll(slotsToCreate)
            nextSlot = savedSlots.firstOrNull()
                ?: slotRepository.findFirstByTransferOrderAndAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc(
                    transferOrder
                )!!
        }

        nextSlot.assignedCandidateId = candidateId
        nextSlot.assignedAt = now()
        return slotRepository.saveAndFlush(nextSlot)
    }

    private fun findCandidateByIdentifier(identifier: String): TrialCandidateEntity {
        val trimmed = identifier.trim()
        if (trimmed.isEmpty()) {
            throw NotFoundException(ERROR_CANDIDATE_NOT_FOUND)
        }
        val normalizedCode = trimmed.uppercase()
        candidateRepository.findByStudyCode(normalizedCode)?.let { return it }

        trimmed.toLongOrNull()?.let { studentId ->
            candidateRepository.findByStudentId(studentId)?.let { return it }
        }

        researchIdentityMapRepository?.findByStudyCode(normalizedCode)?.let { mapping ->
            candidateRepository.findByStudentId(mapping.studentId)?.let { return it }
        }

        throw NotFoundException(ERROR_CANDIDATE_NOT_FOUND)
    }

    private fun TrialCandidateEntity.toOnboardingStatusDto(
        commSelfEfficacyCompleted: Boolean = baselineCovariatesCompleted,
        bfne12Completed: Boolean = false,
        day1BehavioralTaskCompleted: Boolean = this.day1BehavioralTaskCompleted
    ) = TrialOnboardingStatusDto(
        status = status,
        consentAccepted = consentAccepted,
        consentedAt = consentedAt,
        consentVersion = consentVersion,
        lsasTotalScore = lsasTotalScore,
        lsasFearScore = lsasFearScore,
        lsasAvoidanceScore = lsasAvoidanceScore,
        meetsLsasThreshold = meetsLsasThreshold,
        lsasAssignmentId = lsasAssignmentId,
        commSelfEfficacyCompleted = commSelfEfficacyCompleted,
        bfne12Completed = bfne12Completed,
        baselineCovariatesCompleted = baselineCovariatesCompleted,
        day1BehavioralTaskCompleted = day1BehavioralTaskCompleted,
        eligibleForRandomization = consentAccepted &&
            (meetsLsasThreshold != null || lsasTotalScore != null || lsasAssignmentId != null) &&
            baselineCovariatesCompleted &&
            day1BehavioralTaskCompleted &&
            (bfne12Completed || status in POST_RANDOMIZATION_STATUSES) &&
            status !in setOf(
                TrialCandidateStatus.DEFERRED,
                TrialCandidateStatus.DROPPED_OUT,
                TrialCandidateStatus.COMPLETED
            ),
        studyCode = studyCode,
        aliasDisplay = aliasDisplay,
        trialArm = trialArm,
        enrollmentId = enrollmentId,
        randomizedAt = randomizedAt,
        deferralReason = deferralReason,
        deferredAt = deferredAt,
        dropoutReason = dropoutReason,
        dropoutStage = dropoutStage,
        droppedAt = droppedAt
    )

    private fun parseBase7Answers(json: String?): Map<String, Any?>? {
        if (json.isNullOrBlank()) return null
        return runCatching { objectMapper.readValue(json, mapTypeRef) }.getOrNull()
    }

    private fun TrialCandidateEntity.toSummaryDto(base7NeedsTherapyReview: Boolean = false) = TrialCandidateSummaryDto(
        studyCode = studyCode,
        aliasDisplay = aliasDisplay,
        status = status,
        trialArm = trialArm,
        lsasTotalScore = lsasTotalScore,
        meetsLsasThreshold = meetsLsasThreshold,
        baselineCovariatesCompleted = baselineCovariatesCompleted,
        day1BehavioralTaskCompleted = day1BehavioralTaskCompleted,
        base7NeedsTherapyReview = base7NeedsTherapyReview,
        deferralReason = deferralReason,
        dropoutReason = dropoutReason,
        dropoutStage = dropoutStage,
        consentedAt = consentedAt,
        randomizedAt = randomizedAt,
        deferredAt = deferredAt,
        droppedAt = droppedAt,
        createdAt = createdAt,
        updatedAt = updatedAt
    )
}
