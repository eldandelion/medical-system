package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDailyLogDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.dto.TrialStudentResultsDto
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.model.DailyShortMeasureContent
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialDailyMeasureDefinitionDto
import com.medicalsystem.backend.dto.TrialDailyMeasureItemDto
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * Trial cohort management + daily short-measure (每日情绪/社交情境短测) dispatch.
 *
 * Trial protocol: day 1-7, one 30-60s short measure per evening.
 * - Missed days are NOT back-filled (logged and skipped).
 * - One measure per student per calendar date (DB unique constraint + existence check).
 * - trial day N = days between startDate and the target date (startDate+1 is day 1).
 */
@Service
class TrialDailyPushService(
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val dailyShortMeasureRepository: DailyShortMeasureJpaRepository,
    private val notificationService: NotificationService,
    @Value("\${mist.daily-push.zone:Asia/Shanghai}") private val pushZone: String
) {
    private val logger = LoggerFactory.getLogger(TrialDailyPushService::class.java)

    companion object {
        const val FIRST_TRIAL_DAY = 1
        const val LAST_TRIAL_DAY = 7
    }

    // ---------- cohort management ----------

    @Transactional
    fun enroll(request: TrialEnrollRequestDto): TrialEnrollmentDto {
        val enrollment = trialEnrollmentRepository.save(
            TrialEnrollmentEntity(
                studentId = request.studentId,
                studyCode = request.studyCode,
                trialArm = request.trialArm,
                startDate = request.startDate
            )
        )
        return enrollment.toDto()
    }

    @Transactional
    fun unenroll(enrollmentId: Long): TrialEnrollmentDto {
        val enrollment = trialEnrollmentRepository.findById(enrollmentId)
            .orElseThrow { IllegalArgumentException("Trial enrollment not found: $enrollmentId") }
        enrollment.active = false
        return trialEnrollmentRepository.save(enrollment).toDto()
    }

    // ---------- daily dispatch ----------

    data class DailyPushSummary(val pushed: Int, val skippedAlreadyAssigned: Int, val skippedOutsideWindow: Int, val skippedInactive: Int = 0)

    /**
     * Dispatches today's short measure for every active enrollment whose trial day is in 1..7.
     * `clock` is injectable for deterministic tests; production uses the configured push timezone.
     */
    @Transactional
    fun runDailyPush(clock: Clock = Clock.systemDefaultZone()): DailyPushSummary {
        // The trial day is always resolved in the configured push timezone, not the clock's zone.
        val today = LocalDate.now(clock.withZone(ZoneId.of(pushZone)))
        var pushed = 0
        var skippedAssigned = 0
        var skippedWindow = 0

        val activeEnrollments = trialEnrollmentRepository.findAllByActiveTrue()
        val inactiveCount = trialEnrollmentRepository.count() - activeEnrollments.size

        for (enrollment in activeEnrollments) {
            val trialDay = ChronoUnit.DAYS.between(enrollment.startDate, today)
            if (trialDay < FIRST_TRIAL_DAY || trialDay > LAST_TRIAL_DAY) {
                logger.info("Trial push skipped (outside 1-7 window): student={} day={}", enrollment.studentId, trialDay)
                skippedWindow++
                continue
            }
            if (dailyShortMeasureRepository.existsByStudentIdAndLogDate(enrollment.studentId, today)) {
                logger.info("Trial push skipped (already assigned): student={} date={}", enrollment.studentId, today)
                skippedAssigned++
                continue
            }
            createShortMeasure(enrollment, today, trialDay.toInt())
            pushed++
        }
        return DailyPushSummary(pushed, skippedAssigned, skippedWindow, inactiveCount.toInt())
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
        val text = "【试验第${trialDay}天】请完成今日每日心情记录（${DailyShortMeasureContent.PUSH_GUIDANCE}）：1题此刻心情（0-10）、2题今日状态（0-4）、2题今日社交互动次数。"
        notificationService.createNotification(
            userId = enrollment.studentId,
            messageCode = NotificationMessageCode.DAILY_LOG_REMINDER,
            payload = mapOf(
                "dayNumber" to trialDay,
                "text" to text,
                "measureId" to (measure.id ?: 0L),
                "studyCode" to enrollment.studyCode
            )
        )
        logger.info("Trial short measure dispatched: student={} day={} date={}", enrollment.studentId, trialDay, logDate)
    }

    // ---------- measure definition (official A2a content) ----------

    fun getDailyMeasureDefinition(): TrialDailyMeasureDefinitionDto = TrialDailyMeasureDefinitionDto(
        measureVersion = DailyShortMeasureContent.MEASURE_VERSION,
        items = DailyShortMeasureContent.ITEMS.map {
            TrialDailyMeasureItemDto(
                id = it.id, scope = it.scope, prompt = it.prompt, type = it.type.name,
                min = it.min, max = it.max, anchors = it.anchors
            )
        },
        countingGuidance = DailyShortMeasureContent.COUNTING_GUIDANCE,
        guidance = DailyShortMeasureContent.PUSH_GUIDANCE
    )

    // ---------- answer ingestion ----------

    /**
     * Validates and stores answers for today's daily short measure (A2a 5-item set).
     * Partial submits are allowed (all 5 nullable) but at least one answer is required.
     * Idempotent upsert on (student_id, log_date): resubmitting overwrites the same row.
     */
    @Transactional
    fun submitDailyLog(studentId: Long, logDate: LocalDate, request: TrialDailyLogSubmitDto): TrialDailyLogDto {
        val answers = listOf(
            "q1" to request.q1MoodScore,
            "q2" to request.q2Anhedonia,
            "q3" to request.q3LowMood,
            "q4" to request.q4SocialInteractions,
            "q5" to request.q5AvoidedExchanges
        )
        if (answers.all { it.second == null }) {
            throw IllegalArgumentException("At least one answer is required")
        }
        for ((itemId, value) in answers) {
            if (value == null) continue
            val item = DailyShortMeasureContent.ITEMS.first { it.id == itemId }
            if (value < item.min || value > item.max) {
                throw IllegalArgumentException("Answer out of range for $itemId: must be between ${item.min} and ${item.max}")
            }
        }
        val measure = dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, logDate)
            ?: throw IllegalArgumentException("No daily measure assigned for student $studentId on $logDate")
        measure.q1MoodScore = request.q1MoodScore
        measure.q2Anhedonia = request.q2Anhedonia
        measure.q3LowMood = request.q3LowMood
        measure.q4SocialInteractions = request.q4SocialInteractions
        measure.q5AvoidedExchanges = request.q5AvoidedExchanges
        measure.status = "COMPLETED"
        measure.answeredAt = java.time.LocalDateTime.now(java.time.Clock.systemDefaultZone())
        return dailyShortMeasureRepository.save(measure).toDto()
    }

    // ---------- researcher results ----------

    @Transactional(readOnly = true)
    fun getTrialResults(studyCode: String): TrialResultsDto {
        val enrollments = trialEnrollmentRepository.findByStudyCode(studyCode)
        val measures = dailyShortMeasureRepository.findByStudyCode(studyCode).groupBy { it.studentId }
        val students = enrollments.map { enrollment ->
            val logs = measures[enrollment.studentId].orEmpty().sortedBy { it.logDate }
            TrialStudentResultsDto(
                studentId = enrollment.studentId,
                studyCode = enrollment.studyCode,
                trialArm = enrollment.trialArm,
                startDate = enrollment.startDate,
                active = enrollment.active,
                assignedCount = logs.size.toLong(),
                completedCount = logs.count { it.status == "COMPLETED" }.toLong(),
                logs = logs.map { it.toDto() }
            )
        }
        return TrialResultsDto(studyCode = studyCode, students = students)
    }

    private fun TrialEnrollmentEntity.toDto() = TrialEnrollmentDto(
        id = id!!, studentId = studentId, studyCode = studyCode,
        trialArm = trialArm, startDate = startDate, active = active
    )

    private fun DailyShortMeasureEntity.toDto() = TrialDailyLogDto(
        studentId = studentId, trialDay = trialDay, logDate = logDate, trialArm = trialArm,
        status = status, measureVersion = measureVersion,
        q1MoodScore = q1MoodScore, q2Anhedonia = q2Anhedonia, q3LowMood = q3LowMood,
        q4SocialInteractions = q4SocialInteractions, q5AvoidedExchanges = q5AvoidedExchanges
    )
}
