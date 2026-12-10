package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDailyLogDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.dto.TrialStudentResultsDto
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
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
                studentId = enrollment.studentId,
                enrollmentId = enrollment.id!!,
                logDate = logDate,
                trialDay = trialDay,
                trialArm = enrollment.trialArm,
                studyCode = enrollment.studyCode
            )
        )
        val text = "【试验第${trialDay}天】请花30-60秒完成今日短测：总体心情（0-10）；若今日有交往机会，请记录尝试/回避及该次紧张程度（0-10）。"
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
        status = status, moodScore = moodScore, hadOpportunity = hadOpportunity,
        tried = tried, tensionScore = tensionScore
    )
}
