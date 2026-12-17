package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDailyLogDto
import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialDailyMeasureDefinitionDto
import com.medicalsystem.backend.dto.TrialDailyMeasureItemDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.dto.TrialStudentResultsDto
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.DailyShortMeasureContent
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * Trial cohort management + daily short-measure (每日情绪/社交情境短测) dispatch.
 *
 * Trial protocol: day 1-7, one ~30-second 4-item short measure per evening (PROTOCOL_20261207_v1).
 * - Missed days are NOT back-filled (logged and skipped).
 * - One measure per student per calendar date (DB unique constraint + batch existence check).
 * - trial day N = days between startDate and the target date (startDate+1 is day 1).
 */
@Service
class TrialDailyPushService(
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val dailyShortMeasureRepository: DailyShortMeasureJpaRepository,
    private val studentRepository: StudentJpaRepository,
    private val notificationService: NotificationService,
    transactionManager: PlatformTransactionManager,
    @Value("\${mist.daily-push.zone:Asia/Shanghai}") private val pushZone: String,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    private val logger = LoggerFactory.getLogger(TrialDailyPushService::class.java)
    private val pushZoneId: ZoneId = ZoneId.of(pushZone)

    private val dispatchTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
    }

    companion object {
        const val FIRST_TRIAL_DAY = 1
        const val LAST_TRIAL_DAY = 7

        const val ERROR_UNAUTHORIZED = "UNAUTHORIZED"
        const val ERROR_ACCESS_DENIED = "TRIAL_ACCESS_DENIED"
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"
        const val ERROR_ENROLLMENT_NOT_FOUND = "TRIAL_ENROLLMENT_NOT_FOUND"
        const val ERROR_ENROLLMENT_CONFLICT = "TRIAL_ENROLLMENT_CONFLICT"
        const val ERROR_MEASURE_NOT_FOUND = "DAILY_MEASURE_NOT_FOUND"
        const val ERROR_EMPTY_ANSWERS = "DAILY_LOG_EMPTY_ANSWERS"
        const val ERROR_ANSWER_OUT_OF_RANGE = "DAILY_LOG_ANSWER_OUT_OF_RANGE"
        const val ERROR_CONDITIONAL_ANSWERS_FORBIDDEN = "CONDITIONAL_ANSWERS_FORBIDDEN_WITHOUT_OPPORTUNITY"

        private const val ITEM_Q1 = "q1"
        private const val ITEM_Q4 = "q4"

        private const val PAYLOAD_DAY_NUMBER = "dayNumber"
        private const val PAYLOAD_MEASURE_ID = "measureId"
        private const val PAYLOAD_STUDY_CODE = "studyCode"
        private const val PAYLOAD_MEASURE_VERSION = "measureVersion"

        private val ITEMS_BY_ID = DailyShortMeasureContent.ITEMS.associateBy { it.id }
    }

    // ---------- cohort management ----------

    @Transactional
    fun enroll(request: TrialEnrollRequestDto): TrialEnrollmentDto {
        if (!studentRepository.existsById(request.studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
        if (trialEnrollmentRepository.existsByStudentIdAndActiveTrue(request.studentId)) {
            throw ConflictException(ERROR_ENROLLMENT_CONFLICT)
        }
        val enrollment = trialEnrollmentRepository.save(
            TrialEnrollmentEntity(
                studentId = request.studentId,
                studyCode = request.studyCode.trim(),
                trialArm = request.trialArm,
                startDate = request.startDate
            )
        )
        return enrollment.toDto()
    }

    /**
     * Enrolls and dispatches today's short measure in one transaction (the self-calls below
     * share this method's transaction), so a dispatch failure rolls the enrollment back
     * instead of leaving an active enrollment that makes retries fail with 409.
     */
    @Transactional
    fun enrollAndDispatchToday(request: TrialEnrollRequestDto): TrialEnrollmentDto {
        val enrollment = enroll(request)
        dispatchTodayForStudent(enrollment.studentId)
        return enrollment
    }

    @Transactional
    fun unenroll(enrollmentId: Long): TrialEnrollmentDto {
        val enrollment = trialEnrollmentRepository.findById(enrollmentId)
            .orElseThrow { NotFoundException(ERROR_ENROLLMENT_NOT_FOUND) }
        enrollment.active = false
        return trialEnrollmentRepository.save(enrollment).toDto()
    }

    // ---------- daily dispatch ----------

    data class DailyPushSummary(
        val pushed: Int,
        val skippedAlreadyAssigned: Int,
        val skippedOutsideWindow: Int,
        val skippedInactive: Int = 0,
        val failed: Int = 0
    )

    /**
     * Dispatches today's short measure for every active enrollment whose trial day is in 1..7.
     * `clock` is injectable for deterministic tests; production uses the configured push timezone.
     * Each student's dispatch runs in an isolated REQUIRES_NEW transaction so one failure
     * does not roll back the nightly batch and no outer connection is held across commits.
     */
    fun runDailyPush(): DailyPushSummary = runDailyPush(clock)

    fun runDailyPush(clock: Clock): DailyPushSummary {
        val today = LocalDate.now(clock.withZone(pushZoneId))
        var pushed = 0
        var skippedAssigned = 0
        var skippedWindow = 0
        var failed = 0

        val activeEnrollments = trialEnrollmentRepository.findAllByActiveTrue()
        val inactiveCount = (trialEnrollmentRepository.count() - activeEnrollments.size).coerceAtLeast(0L)
        val alreadyAssignedStudentIds = if (activeEnrollments.isEmpty()) {
            emptySet()
        } else {
            dailyShortMeasureRepository.findStudentIdsByLogDate(today)
        }

        for (enrollment in activeEnrollments) {
            val trialDay = ChronoUnit.DAYS.between(enrollment.startDate, today)
            if (trialDay < FIRST_TRIAL_DAY || trialDay > LAST_TRIAL_DAY) {
                logger.info("Trial push skipped (outside 1-7 window): student={} day={}", enrollment.studentId, trialDay)
                skippedWindow++
                continue
            }
            if (enrollment.studentId in alreadyAssignedStudentIds) {
                logger.info("Trial push skipped (already assigned): student={} date={}", enrollment.studentId, today)
                skippedAssigned++
                continue
            }
            runCatching {
                dispatchTransaction.execute {
                    createShortMeasure(enrollment, today, trialDay.toInt())
                }
            }.onSuccess {
                pushed++
            }.onFailure { ex ->
                failed++
                logger.error(
                    "Trial push failed: student={} enrollment={} date={}",
                    enrollment.studentId, enrollment.id, today, ex
                )
            }
        }
        return DailyPushSummary(pushed, skippedAssigned, skippedWindow, inactiveCount.toInt(), failed)
    }

    /**
     * Dispatches today's short measure for a single active student if their trial day is in 1..7
     * and today's measure has not yet been assigned. Idempotent via (student_id, log_date).
     */
    @Transactional
    fun dispatchTodayForStudent(studentId: Long): Boolean {
        val today = LocalDate.now(clock.withZone(pushZoneId))
        val enrollment = trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId) ?: return false
        val trialDay = ChronoUnit.DAYS.between(enrollment.startDate, today)
        if (trialDay < FIRST_TRIAL_DAY || trialDay > LAST_TRIAL_DAY) {
            return false
        }
        if (dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, today) != null) {
            return false
        }
        createShortMeasure(enrollment, today, trialDay.toInt())
        return true
    }

    private fun createShortMeasure(enrollment: TrialEnrollmentEntity, logDate: LocalDate, trialDay: Int) {
        val measure = dailyShortMeasureRepository.save(
            DailyShortMeasureEntity(
                measureVersion = DailyShortMeasureContent.MEASURE_VERSION,
                studentId = enrollment.studentId,
                enrollmentId = enrollment.id!!,
                logDate = logDate,
                trialDay = trialDay,
                trialArm = enrollment.trialArm,
                studyCode = enrollment.studyCode
            )
        )
        notificationService.createNotification(
            userId = enrollment.studentId,
            messageCode = NotificationMessageCode.DAILY_LOG_REMINDER,
            payload = mapOf(
                PAYLOAD_DAY_NUMBER to trialDay,
                PAYLOAD_MEASURE_ID to (measure.id ?: 0L),
                PAYLOAD_STUDY_CODE to enrollment.studyCode,
                PAYLOAD_MEASURE_VERSION to DailyShortMeasureContent.MEASURE_VERSION
            ),
            actionType = NotificationActionType.OPEN_DAILY_MEASURE,
            actionTargetId = measure.id
        )
        logger.info("Trial short measure dispatched: student={} day={} date={}", enrollment.studentId, trialDay, logDate)
    }

    // ---------- measure definition (PROTOCOL_20261207_v1) ----------

    fun getDailyMeasureDefinition(): TrialDailyMeasureDefinitionDto = TrialDailyMeasureDefinitionDto(
        measureVersion = DailyShortMeasureContent.MEASURE_VERSION,
        items = DailyShortMeasureContent.ITEMS.map {
            TrialDailyMeasureItemDto(
                id = it.id, scope = it.scope, prompt = it.prompt, type = it.type.name,
                min = it.min, max = it.max, anchors = it.anchors,
                conditionalOn = it.conditionalOn
            )
        },
        countingGuidance = DailyShortMeasureContent.COUNTING_GUIDANCE,
        guidance = DailyShortMeasureContent.PUSH_GUIDANCE
    )

    // ---------- student queries & answer ingestion ----------

    @Transactional(readOnly = true)
    fun getTodayMeasure(studentId: Long): TrialDailyLogDto? {
        val today = LocalDate.now(clock.withZone(pushZoneId))
        return dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, today)?.toDto()
    }

    @Transactional(readOnly = true)
    fun getHistory(studentId: Long): List<TrialDailyLogDto> {
        return dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId).map { it.toDto() }
    }

    /**
     * Validates and stores answers for the target date's daily short measure (4-item protocol).
     * Requires at least q1MoodScore or q2HadOpportunity.
     * Conditional answers (q3Avoided / q4TensionScore) are forbidden when q2HadOpportunity == false.
     * Idempotent merge on (student_id, log_date): omitted (null) fields preserve prior answers,
     * unless q2HadOpportunity is set to false, which clears q3Avoided and q4TensionScore.
     */
    @Transactional
    fun submitDailyLog(
        studentId: Long,
        logDate: LocalDate?,
        request: TrialDailyLogSubmitDto
    ): TrialDailyLogDto {
        val effectiveLogDate = logDate ?: LocalDate.now(clock.withZone(pushZoneId))
        if (request.q1MoodScore == null && request.q2HadOpportunity == null) {
            throw ValidationException(ERROR_EMPTY_ANSWERS)
        }
        validateRange(ITEM_Q1, request.q1MoodScore)
        validateRange(ITEM_Q4, request.q4TensionScore)
        if (request.q2HadOpportunity == false && (request.q3Avoided != null || request.q4TensionScore != null)) {
            throw ValidationException(ERROR_CONDITIONAL_ANSWERS_FORBIDDEN)
        }

        val measure = dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, effectiveLogDate)
            ?: throw NotFoundException(ERROR_MEASURE_NOT_FOUND)

        if (request.q2HadOpportunity == null && measure.q2HadOpportunity == false &&
            (request.q3Avoided != null || request.q4TensionScore != null)
        ) {
            throw ValidationException(ERROR_CONDITIONAL_ANSWERS_FORBIDDEN)
        }

        request.q1MoodScore?.let { measure.q1MoodScore = it }
        request.q2HadOpportunity?.let { measure.q2HadOpportunity = it }
        if (measure.q2HadOpportunity == false) {
            measure.q3Avoided = null
            measure.q4TensionScore = null
        } else {
            request.q3Avoided?.let { measure.q3Avoided = it }
            request.q4TensionScore?.let { measure.q4TensionScore = it }
        }
        measure.measureVersion = DailyShortMeasureContent.MEASURE_VERSION
        measure.status = DailyMeasureStatus.COMPLETED
        measure.answeredAt = LocalDateTime.now(clock.withZone(pushZoneId))
        return dailyShortMeasureRepository.save(measure).toDto()
    }

    private fun validateRange(itemId: String, value: Int?) {
        if (value == null) return
        val item = ITEMS_BY_ID.getValue(itemId)
        if (value < item.min || value > item.max) {
            throw ValidationException(ERROR_ANSWER_OUT_OF_RANGE)
        }
    }

    // ---------- researcher results ----------

    @Transactional(readOnly = true)
    fun getTrialResults(studyCode: String): TrialResultsDto {
        val normalizedStudyCode = studyCode.trim()
        val enrollments = trialEnrollmentRepository.findByStudyCode(normalizedStudyCode)
        val measuresByEnrollment = dailyShortMeasureRepository.findByStudyCode(normalizedStudyCode)
            .groupBy { it.enrollmentId }
        val students = enrollments.map { enrollment ->
            val logs = measuresByEnrollment[enrollment.id].orEmpty().sortedBy { it.logDate }
            val opportunityAnsweredDays = logs.count {
                it.status == DailyMeasureStatus.COMPLETED && it.q2HadOpportunity == true
            }.toLong()
            val avoidedOpportunityDays = logs.count {
                it.status == DailyMeasureStatus.COMPLETED && it.q2HadOpportunity == true && it.q3Avoided == true
            }.toLong()
            val noOpportunityDays = logs.count {
                it.status == DailyMeasureStatus.COMPLETED && it.q2HadOpportunity == false
            }.toLong()
            val missedDays = logs.count { it.status == DailyMeasureStatus.ASSIGNED }.toLong()
            val avoidanceRate = if (opportunityAnsweredDays > 0) {
                avoidedOpportunityDays.toDouble() / opportunityAnsweredDays
            } else {
                null
            }
            TrialStudentResultsDto(
                studentId = enrollment.studentId,
                studyCode = enrollment.studyCode,
                trialArm = enrollment.trialArm,
                startDate = enrollment.startDate,
                active = enrollment.active,
                assignedCount = logs.size.toLong(),
                completedCount = logs.count { it.status == DailyMeasureStatus.COMPLETED }.toLong(),
                logs = logs.map { it.toDto() },
                avoidanceRate = avoidanceRate,
                avoidedOpportunityDays = avoidedOpportunityDays,
                opportunityAnsweredDays = opportunityAnsweredDays,
                noOpportunityDays = noOpportunityDays,
                missedDays = missedDays
            )
        }
        return TrialResultsDto(studyCode = normalizedStudyCode, students = students)
    }

    private fun TrialEnrollmentEntity.toDto() = TrialEnrollmentDto(
        id = id!!, studentId = studentId, studyCode = studyCode,
        trialArm = trialArm, startDate = startDate, active = active
    )

    private fun DailyShortMeasureEntity.toDto() = TrialDailyLogDto(
        id = id!!,
        studentId = studentId,
        trialDay = trialDay,
        logDate = logDate,
        trialArm = trialArm,
        status = status,
        measureVersion = measureVersion,
        q1MoodScore = q1MoodScore,
        q2HadOpportunity = q2HadOpportunity,
        q3Avoided = q3Avoided,
        q4TensionScore = q4TensionScore,
        answeredAt = answeredAt
    )
}
