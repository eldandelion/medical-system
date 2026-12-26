package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialRandomizationSlotEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.UserRole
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
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.argThat
import org.mockito.kotlin.eq
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.LocalDate
import java.time.LocalDateTime

@ExtendWith(MockitoExtension::class)
class TrialDevToolsServiceTest {

    @Mock
    private lateinit var studentRepository: StudentJpaRepository

    @Mock
    private lateinit var enrollmentRepository: TrialEnrollmentJpaRepository

    @Mock
    private lateinit var candidateRepository: TrialCandidateJpaRepository

    @Mock
    private lateinit var slotRepository: TrialRandomizationSlotJpaRepository

    @Mock
    private lateinit var practiceSessionRepository: TrialPracticeSessionJpaRepository

    @Mock
    private lateinit var readingEventRepository: TrialReadingEventJpaRepository

    @Mock
    private lateinit var sessionReportRepository: TrialSessionReportJpaRepository

    @Mock
    private lateinit var practiceSessionLogRepository: PracticeSessionLogJpaRepository

    @Mock
    private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository

    @Mock
    private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository

    @Mock
    private lateinit var behavioralBlindRatingRepository: BehavioralBlindRatingJpaRepository

    @Mock
    private lateinit var assignmentRepository: AssessmentAssignmentJpaRepository

    @Mock
    private lateinit var scaleDraftRepository: ScaleDraftJpaRepository

    @Mock
    private lateinit var notificationRepository: NotificationJpaRepository

    @Mock
    private lateinit var researchIdentityMapRepository: ResearchIdentityMapRepository

    @Mock
    private lateinit var researchSubjectRepository: ResearchSubjectRepository

    @InjectMocks
    private lateinit var service: TrialDevToolsService

    private val studentId = 42L
    private val studyCode = "SUB-ABCDEF123456"

    private fun stubStudentAndUser(): Pair<UserEntity, StudentEntity> {
        val user = UserEntity(
            id = studentId,
            name = "Test Student",
            role = UserRole.STUDENT,
            email = EmailAddress("s42@univ.edu.cn")
        )
        val college = CollegeEntity(id = 1L, name = "College")
        val major = MajorEntity(id = 1L, name = "CS", college = college)
        val student = StudentEntity(
            id = studentId,
            studentNumber = "20260042",
            name = "Test Student",
            major = major,
            enrollmentDate = LocalDate.of(2025, 9, 1)
        )
        return user to student
    }

    @Test
    fun `happy path Option B wipes all trial data, preserves non-trial assignments, and unassigns slot`() {
        val (user, student) = stubStudentAndUser()
        val activeEnrollment = TrialEnrollmentEntity(
            id = 10L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = LocalDate.of(2026, 12, 1),
            active = true
        )
        val candidate = TrialCandidateEntity(
            id = 20L,
            studentId = studentId,
            status = TrialCandidateStatus.ACTIVE,
            consentAccepted = true,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            enrollmentId = 10L
        )
        val slot = TrialRandomizationSlotEntity(
            id = 30L,
            blockIndex = 1,
            blockSize = 4,
            slotIndex = 0,
            trialArm = TrialArm.MIST,
            assignedCandidateId = 20L,
            assignedAt = LocalDateTime.of(2026, 12, 1, 9, 0)
        )
        val session = TrialPracticeSessionEntity(
            id = 100L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 1,
            practiceNumber = 1,
            sessionDate = LocalDate.of(2026, 12, 1),
            scenarioTitle = "Scenario"
        )
        val baselineTask = BehavioralTaskEntity(
            id = 200L,
            blindToken = "BLIND-BASE1",
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            timepoint = BehavioralTaskTimepoint.BASELINE,
            scenarioCode = "S1",
            turn1UserText = "hi",
            turn1NpcReply = "hello"
        )
        val endpointTask = BehavioralTaskEntity(
            id = 201L,
            blindToken = "BLIND-END1",
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            timepoint = BehavioralTaskTimepoint.ENDPOINT,
            scenarioCode = "S2",
            turn1UserText = "hi",
            turn1NpcReply = "hello"
        )
        val trialAssignment = AssessmentAssignmentEntity(
            id = 300L,
            student = student,
            assignedByUser = user,
            batteryCode = "custom_trial_scale",
            trialTimepoint = "BASELINE"
        )
        val nonTrialAssignment = AssessmentAssignmentEntity(
            id = 301L,
            student = student,
            assignedByUser = user,
            batteryCode = "phq9",
            trialTimepoint = null
        )
        val identityMap = ResearchIdentityMapEntity(id = 400L, studyCode = studyCode, studentId = studentId)
        val researchSubject = ResearchSubjectEntity(
            id = 500L,
            studyCode = studyCode,
            aliasSeq = 1,
            aliasDisplay = "S-001"
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(enrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(activeEnrollment)
        whenever(enrollmentRepository.findByStudentId(studentId)).thenReturn(listOf(activeEnrollment))
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(practiceSessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(session))
        whenever(researchIdentityMapRepository.findByStudentId(studentId)).thenReturn(identityMap)
        whenever(readingEventRepository.deleteBySessionIdIn(listOf(100L))).thenReturn(3)
        whenever(sessionReportRepository.deleteByStudentId(studentId)).thenReturn(1)
        whenever(practiceSessionRepository.deleteByStudentId(studentId)).thenReturn(1)
        whenever(practiceSessionLogRepository.deleteByStudyCodeIn(setOf(studyCode))).thenReturn(2)
        whenever(dailyShortMeasureRepository.deleteByStudentId(studentId)).thenReturn(4)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId))
            .thenReturn(listOf(baselineTask, endpointTask))
        whenever(behavioralBlindRatingRepository.deleteByTaskIdIn(listOf(200L, 201L))).thenReturn(2)
        whenever(behavioralTaskRepository.deleteByStudentId(studentId)).thenReturn(2)
        whenever(assignmentRepository.findByStudentId(studentId))
            .thenReturn(listOf(trialAssignment, nonTrialAssignment))
        whenever(scaleDraftRepository.deleteByStudentIdAndScaleCodeIn(any(), any())).thenReturn(3)
        whenever(notificationRepository.deleteByUserIdAndActionType(studentId, NotificationActionType.OPEN_DAILY_MEASURE))
            .thenReturn(5)
        whenever(slotRepository.findByAssignedCandidateId(20L)).thenReturn(listOf(slot))
        whenever(researchIdentityMapRepository.findByStudyCode(studyCode)).thenReturn(null)
        whenever(researchSubjectRepository.findByStudyCode(studyCode)).thenReturn(researchSubject)

        val result = service.resetProgress(studentId)

        assertTrue(result.reset)
        assertEquals(studentId, result.studentId)
        assertEquals(studyCode, result.studyCode)
        assertEquals(TrialArm.MIST, result.trialArm)
        assertEquals(3, result.deletedCounts.readingEvents)
        assertEquals(1, result.deletedCounts.sessionReports)
        assertEquals(1, result.deletedCounts.practiceSessions)
        assertEquals(2, result.deletedCounts.practiceSessionLogs)
        assertEquals(4, result.deletedCounts.dailyShortMeasures)
        assertEquals(2, result.deletedCounts.behavioralTasks)
        assertEquals(2, result.deletedCounts.behavioralBlindRatings)
        assertEquals(1, result.deletedCounts.trialAssignments)
        assertEquals(3, result.deletedCounts.scaleDrafts)
        assertEquals(5, result.deletedCounts.dailyMeasureNotifications)
        assertEquals(1, result.deletedCounts.randomizationSlotsReleased)
        assertEquals(1, result.deletedCounts.enrollments)
        assertEquals(1, result.deletedCounts.candidates)
        assertEquals(1, result.deletedCounts.identityMappings)
        assertEquals(1, result.deletedCounts.researchSubjects)

        verify(assignmentRepository).deleteAll(argThat<Iterable<AssessmentAssignmentEntity>> {
            val list = toList()
            list.size == 1 && list.first().id == 300L
        })
        verify(scaleDraftRepository).deleteByStudentIdAndScaleCodeIn(
            eq(studentId),
            argThat {
                containsAll(
                    setOf(
                        "custom_trial_scale",
                        "lsas_sr",
                        "comm_self_efficacy",
                        "bfne_12",
                        "trial_baseline_covariates",
                        "post_session",
                        "trial_post_session_check",
                        "trial_endpoint_feedback"
                    )
                )
            }
        )
        assertNull(slot.assignedCandidateId)
        assertNull(slot.assignedAt)
        verify(slotRepository).save(slot)
        verify(slotRepository, never()).delete(any())
        verify(enrollmentRepository).deleteAll(listOf(activeEnrollment))
        verify(candidateRepository).delete(candidate)
        verify(researchIdentityMapRepository).delete(identityMap)
        verify(researchSubjectRepository).delete(researchSubject)
    }

    @Test
    fun `partial onboarding without active enrollment still resets candidate and trial data`() {
        val candidate = TrialCandidateEntity(
            id = 25L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true
        )
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(enrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(null)
        whenever(enrollmentRepository.findByStudentId(studentId)).thenReturn(emptyList())
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(practiceSessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(researchIdentityMapRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(sessionReportRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(practiceSessionRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(dailyShortMeasureRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(behavioralTaskRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(assignmentRepository.findByStudentId(studentId)).thenReturn(emptyList())
        whenever(scaleDraftRepository.deleteByStudentIdAndScaleCodeIn(any(), any())).thenReturn(2)
        whenever(notificationRepository.deleteByUserIdAndActionType(studentId, NotificationActionType.OPEN_DAILY_MEASURE))
            .thenReturn(0)
        whenever(slotRepository.findByAssignedCandidateId(25L)).thenReturn(emptyList())

        val result = service.resetProgress(studentId)

        assertTrue(result.reset)
        assertNull(result.studyCode)
        assertNull(result.trialArm)
        assertEquals(2, result.deletedCounts.scaleDrafts)
        assertEquals(1, result.deletedCounts.candidates)
        assertEquals(0, result.deletedCounts.enrollments)
        verify(candidateRepository).delete(candidate)
        verify(readingEventRepository, never()).deleteBySessionIdIn(any())
        verify(practiceSessionLogRepository, never()).deleteByStudyCodeIn(any())
        verify(behavioralBlindRatingRepository, never()).deleteByTaskIdIn(any())
    }

    @Test
    fun `missing student throws NotFoundException`() {
        whenever(studentRepository.existsById(999L)).thenReturn(false)

        val ex = assertThrows(NotFoundException::class.java) {
            service.resetProgress(999L)
        }
        assertNotNull(ex.message)
    }

    @Test
    fun `second idempotent reset returns all zero counts`() {
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(enrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(null)
        whenever(enrollmentRepository.findByStudentId(studentId)).thenReturn(emptyList())
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(practiceSessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(researchIdentityMapRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(sessionReportRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(practiceSessionRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(dailyShortMeasureRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(behavioralTaskRepository.deleteByStudentId(studentId)).thenReturn(0)
        whenever(assignmentRepository.findByStudentId(studentId)).thenReturn(emptyList())
        whenever(scaleDraftRepository.deleteByStudentIdAndScaleCodeIn(any(), any())).thenReturn(0)
        whenever(notificationRepository.deleteByUserIdAndActionType(studentId, NotificationActionType.OPEN_DAILY_MEASURE))
            .thenReturn(0)

        val result = service.resetProgress(studentId)

        assertTrue(result.reset)
        assertNull(result.studyCode)
        assertNull(result.trialArm)
        assertEquals(0, result.deletedCounts.readingEvents)
        assertEquals(0, result.deletedCounts.sessionReports)
        assertEquals(0, result.deletedCounts.practiceSessions)
        assertEquals(0, result.deletedCounts.practiceSessionLogs)
        assertEquals(0, result.deletedCounts.dailyShortMeasures)
        assertEquals(0, result.deletedCounts.behavioralTasks)
        assertEquals(0, result.deletedCounts.behavioralBlindRatings)
        assertEquals(0, result.deletedCounts.trialAssignments)
        assertEquals(0, result.deletedCounts.scaleDrafts)
        assertEquals(0, result.deletedCounts.dailyMeasureNotifications)
        assertEquals(0, result.deletedCounts.randomizationSlotsReleased)
        assertEquals(0, result.deletedCounts.enrollments)
        assertEquals(0, result.deletedCounts.candidates)
        assertEquals(0, result.deletedCounts.identityMappings)
        assertEquals(0, result.deletedCounts.researchSubjects)
    }
}
