package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDevResetDeletedCountsDto
import com.medicalsystem.backend.dto.TrialDevResetProgressResponseDto
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.NotificationJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.ScaleDraftJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialRandomizationSlotJpaRepository
import com.medicalsystem.backend.repository.TrialReadingEventJpaRepository
import com.medicalsystem.backend.repository.TrialSessionReportJpaRepository
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@ConditionalOnProperty(
    name = ["trial.dev-tools.enabled"],
    havingValue = "true",
    matchIfMissing = false
)
class TrialDevToolsService(
    private val studentRepository: StudentJpaRepository,
    private val enrollmentRepository: TrialEnrollmentJpaRepository,
    private val candidateRepository: TrialCandidateJpaRepository,
    private val slotRepository: TrialRandomizationSlotJpaRepository,
    private val practiceSessionRepository: TrialPracticeSessionJpaRepository,
    private val readingEventRepository: TrialReadingEventJpaRepository,
    private val sessionReportRepository: TrialSessionReportJpaRepository,
    private val practiceSessionLogRepository: PracticeSessionLogJpaRepository,
    private val dailyShortMeasureRepository: DailyShortMeasureJpaRepository,
    private val behavioralTaskRepository: BehavioralTaskJpaRepository,
    private val behavioralBlindRatingRepository: BehavioralBlindRatingJpaRepository,
    private val assignmentRepository: AssessmentAssignmentJpaRepository,
    private val scaleDraftRepository: ScaleDraftJpaRepository,
    private val notificationRepository: NotificationJpaRepository,
    private val researchIdentityMapRepository: ResearchIdentityMapRepository,
    private val researchSubjectRepository: ResearchSubjectRepository
) {
    private val logger = LoggerFactory.getLogger(TrialDevToolsService::class.java)

    companion object {
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"

        val STANDARD_TRIAL_SCALE_CODES = setOf(
            "lsas_sr",
            "comm_self_efficacy",
            "bfne_12",
            "trial_baseline_covariates",
            "post_session",
            "trial_post_session_check",
            "trial_endpoint_feedback"
        )
    }

    @Transactional
    fun resetProgress(studentId: Long): TrialDevResetProgressResponseDto {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }

        val activeEnrollment = enrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)
        val enrollments = enrollmentRepository.findByStudentId(studentId)
        val candidate = candidateRepository.findByStudentId(studentId)
        val sessions = practiceSessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId)
        val identityMapping = researchIdentityMapRepository.findByStudentId(studentId)

        val studyCodes = buildSet {
            enrollments.forEach { add(it.studyCode) }
            candidate?.studyCode?.let { add(it) }
            sessions.forEach { add(it.studyCode) }
            identityMapping?.studyCode?.let { add(it) }
        }.filter { it.isNotBlank() }.toSet()
        val primaryStudyCode = activeEnrollment?.studyCode
            ?: enrollments.firstOrNull()?.studyCode
            ?: candidate?.studyCode
            ?: identityMapping?.studyCode
            ?: sessions.firstOrNull()?.studyCode
        val primaryTrialArm = activeEnrollment?.trialArm
            ?: enrollments.firstOrNull()?.trialArm
            ?: candidate?.trialArm

        val sessionIds = sessions.mapNotNull { it.id }
        val readingEventsDeleted = if (sessionIds.isNotEmpty()) {
            readingEventRepository.deleteBySessionIdIn(sessionIds)
        } else {
            0
        }
        val sessionReportsDeleted = sessionReportRepository.deleteByStudentId(studentId)
        val practiceSessionsDeleted = practiceSessionRepository.deleteByStudentId(studentId)
        val practiceSessionLogsDeleted = if (studyCodes.isNotEmpty()) {
            practiceSessionLogRepository.deleteByStudyCodeIn(studyCodes)
        } else {
            0
        }
        val dailyShortMeasuresDeleted = dailyShortMeasureRepository.deleteByStudentId(studentId)

        val behavioralTasks = behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)
        val taskIds = behavioralTasks.mapNotNull { it.id }
        val behavioralBlindRatingsDeleted = if (taskIds.isNotEmpty()) {
            behavioralBlindRatingRepository.deleteByTaskIdIn(taskIds)
        } else {
            0
        }
        val behavioralTasksDeleted = behavioralTaskRepository.deleteByStudentId(studentId)

        val trialAssignments = assignmentRepository.findByStudentId(studentId)
            .filter { it.trialTimepoint != null }
        val draftScaleCodes = STANDARD_TRIAL_SCALE_CODES + trialAssignments.map { it.batteryCode }
        if (trialAssignments.isNotEmpty()) {
            assignmentRepository.deleteAll(trialAssignments)
        }
        val scaleDraftsDeleted = scaleDraftRepository.deleteByStudentIdAndScaleCodeIn(studentId, draftScaleCodes)
        val dailyMeasureNotificationsDeleted = notificationRepository.deleteByUserIdAndActionType(
            studentId,
            NotificationActionType.OPEN_DAILY_MEASURE
        )

        var slotsReleased = 0
        val candidateId = candidate?.id
        if (candidateId != null) {
            val assignedSlots = slotRepository.findByAssignedCandidateId(candidateId)
            assignedSlots.forEach { slot ->
                slot.assignedCandidateId = null
                slot.assignedAt = null
                slotRepository.save(slot)
            }
            slotsReleased = assignedSlots.size
        }

        val enrollmentsDeleted = enrollments.size
        if (enrollments.isNotEmpty()) {
            enrollmentRepository.deleteAll(enrollments)
        }

        val candidatesDeleted = if (candidate != null) {
            candidateRepository.delete(candidate)
            1
        } else {
            0
        }

        val identityMappingsDeleted = if (identityMapping != null) {
            researchIdentityMapRepository.delete(identityMapping)
            researchIdentityMapRepository.flush()
            1
        } else {
            0
        }

        var researchSubjectsDeleted = 0
        studyCodes.forEach { code ->
            if (researchIdentityMapRepository.findByStudyCode(code) == null) {
                val subject = researchSubjectRepository.findByStudyCode(code)
                if (subject != null) {
                    researchSubjectRepository.delete(subject)
                    researchSubjectsDeleted++
                }
            }
        }

        val counts = TrialDevResetDeletedCountsDto(
            readingEvents = readingEventsDeleted,
            sessionReports = sessionReportsDeleted,
            practiceSessions = practiceSessionsDeleted,
            practiceSessionLogs = practiceSessionLogsDeleted,
            dailyShortMeasures = dailyShortMeasuresDeleted,
            behavioralTasks = behavioralTasksDeleted,
            behavioralBlindRatings = behavioralBlindRatingsDeleted,
            trialAssignments = trialAssignments.size,
            scaleDrafts = scaleDraftsDeleted,
            dailyMeasureNotifications = dailyMeasureNotificationsDeleted,
            randomizationSlotsReleased = slotsReleased,
            enrollments = enrollmentsDeleted,
            candidates = candidatesDeleted,
            identityMappings = identityMappingsDeleted,
            researchSubjects = researchSubjectsDeleted
        )

        logger.warn(
            "DEV_TRIAL_RESET studentId={} studyCode={} counts={}",
            studentId,
            primaryStudyCode,
            counts
        )

        return TrialDevResetProgressResponseDto(
            reset = true,
            studentId = studentId,
            studyCode = primaryStudyCode,
            trialArm = primaryTrialArm,
            deletedCounts = counts
        )
    }
}
