package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralBlindRatingEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.NotificationEntity
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.ScaleDraftEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialRandomizationSlotEntity
import com.medicalsystem.backend.entity.TrialReadingEventEntity
import com.medicalsystem.backend.entity.TrialSessionReportEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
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
import com.medicalsystem.backend.repository.UserJpaRepository
import jakarta.persistence.EntityManager
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.TestPropertySource
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.LocalDateTime

@SpringBootTest(properties = ["spring.datasource.url=jdbc:h2:mem:trial_devtools_test;DB_CLOSE_DELAY=-1"])
@TestPropertySource(properties = ["trial.dev-tools.enabled=true"])
@Transactional
class TrialDevToolsServiceIntegrationTest {

    @Autowired
    private lateinit var trialDevToolsService: TrialDevToolsService

    @Autowired
    private lateinit var entityManager: EntityManager

    @Autowired
    private lateinit var userRepository: UserJpaRepository

    @Autowired
    private lateinit var studentRepository: StudentJpaRepository

    @Autowired
    private lateinit var collegeRepository: CollegeJpaRepository

    @Autowired
    private lateinit var majorRepository: MajorJpaRepository

    @Autowired
    private lateinit var enrollmentRepository: TrialEnrollmentJpaRepository

    @Autowired
    private lateinit var candidateRepository: TrialCandidateJpaRepository

    @Autowired
    private lateinit var slotRepository: TrialRandomizationSlotJpaRepository

    @Autowired
    private lateinit var practiceSessionRepository: TrialPracticeSessionJpaRepository

    @Autowired
    private lateinit var readingEventRepository: TrialReadingEventJpaRepository

    @Autowired
    private lateinit var sessionReportRepository: TrialSessionReportJpaRepository

    @Autowired
    private lateinit var practiceSessionLogRepository: PracticeSessionLogJpaRepository

    @Autowired
    private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository

    @Autowired
    private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository

    @Autowired
    private lateinit var behavioralBlindRatingRepository: BehavioralBlindRatingJpaRepository

    @Autowired
    private lateinit var assignmentRepository: AssessmentAssignmentJpaRepository

    @Autowired
    private lateinit var scaleDraftRepository: ScaleDraftJpaRepository

    @Autowired
    private lateinit var notificationRepository: NotificationJpaRepository

    @Autowired
    private lateinit var researchIdentityMapRepository: ResearchIdentityMapRepository

    @Autowired
    private lateinit var researchSubjectRepository: ResearchSubjectRepository

    private data class SeededStudent(
        val student: StudentEntity,
        val studyCode: String,
        val slotId: Long,
        val sessionId: Long,
        val baselineTaskId: Long,
        val nonTrialAssignmentId: Long,
        val otherNotificationId: Long
    )

    private fun seedStudent(suffix: String, aliasSeq: Int, blockIndex: Int, slotIndex: Int, arm: TrialArm): SeededStudent {
        val studyCode = "SUB-DEVTEST-$suffix"
        val user = userRepository.save(
            UserEntity(
                name = "Student $suffix",
                role = UserRole.STUDENT,
                email = EmailAddress("devtest_${suffix.lowercase()}@univ.edu.cn"),
                status = AccountStatus.ACTIVE
            )
        )
        val college = collegeRepository.findAll().firstOrNull()
            ?: collegeRepository.save(CollegeEntity(name = "DevTest College"))
        val major = majorRepository.findAll().firstOrNull()
            ?: majorRepository.save(MajorEntity(name = "DevTest Major", college = college))
        val student = studentRepository.save(
            StudentEntity(
                id = user.id,
                studentNumber = "2026DEV$suffix",
                name = "Student $suffix",
                major = major,
                enrollmentDate = LocalDate.of(2025, 9, 1)
            )
        )
        val studentId = student.id

        val subject = researchSubjectRepository.save(
            ResearchSubjectEntity(
                studyCode = studyCode,
                aliasSeq = aliasSeq,
                aliasDisplay = "S-%03d".format(aliasSeq)
            )
        )
        researchIdentityMapRepository.save(
            ResearchIdentityMapEntity(studyCode = subject.studyCode, studentId = studentId)
        )
        val enrollment = enrollmentRepository.save(
            TrialEnrollmentEntity(
                studentId = studentId,
                studyCode = studyCode,
                trialArm = arm,
                startDate = LocalDate.of(2026, 12, 1),
                active = true
            )
        )
        val candidate = candidateRepository.save(
            TrialCandidateEntity(
                studentId = studentId,
                status = TrialCandidateStatus.ACTIVE,
                consentAccepted = true,
                studyCode = studyCode,
                aliasDisplay = subject.aliasDisplay,
                trialArm = arm,
                enrollmentId = enrollment.id
            )
        )
        val slot = slotRepository.save(
            TrialRandomizationSlotEntity(
                blockIndex = blockIndex,
                blockSize = 4,
                slotIndex = slotIndex,
                trialArm = arm,
                transferOrder = "AB",
                assignedCandidateId = candidate.id,
                assignedAt = LocalDateTime.of(2026, 12, 1, 10, 0)
            )
        )
        val session = practiceSessionRepository.save(
            TrialPracticeSessionEntity(
                studentId = studentId,
                studyCode = studyCode,
                trialArm = arm,
                trialDay = 1,
                practiceNumber = 1,
                sessionDate = LocalDate.of(2026, 12, 1),
                scenarioTitle = "Test Scenario $suffix"
            )
        )
        readingEventRepository.save(
            TrialReadingEventEntity(
                sessionId = session.id!!,
                eventId = "evt-$suffix-1",
                eventType = "PAGE_VIEW",
                pageNumber = 1,
                visibleSec = 10
            )
        )
        sessionReportRepository.save(
            TrialSessionReportEntity(
                sessionId = session.id!!,
                rootSessionId = session.id!!,
                studentId = studentId,
                studyCode = studyCode,
                trialArm = arm,
                trialDay = 1,
                practiceNumber = 1,
                attemptNumber = 1,
                reportJson = "{}"
            )
        )
        practiceSessionLogRepository.save(
            PracticeSessionLogEntity(
                studyCode = studyCode,
                sessionDate = LocalDate.of(2026, 12, 1),
                practiceNumber = 1,
                activeSeconds = 120,
                effectiveTurns = 3,
                repracticeCount = 0,
                hadTechnicalIssue = false,
                issueSeconds = 0,
                source = PracticeLogSource.MIST
            )
        )
        dailyShortMeasureRepository.save(
            DailyShortMeasureEntity(
                studentId = studentId,
                enrollmentId = enrollment.id!!,
                logDate = LocalDate.of(2026, 12, 1),
                trialDay = 1,
                trialArm = arm,
                studyCode = studyCode
            )
        )
        val baselineTask = behavioralTaskRepository.save(
            BehavioralTaskEntity(
                blindToken = "BLIND-BASE-$suffix",
                studentId = studentId,
                studyCode = studyCode,
                trialArm = arm,
                timepoint = BehavioralTaskTimepoint.BASELINE,
                scenarioCode = "S1",
                turn1UserText = "hello",
                turn1NpcReply = "hi"
            )
        )
        val endpointTask = behavioralTaskRepository.save(
            BehavioralTaskEntity(
                blindToken = "BLIND-END-$suffix",
                studentId = studentId,
                studyCode = studyCode,
                trialArm = arm,
                timepoint = BehavioralTaskTimepoint.ENDPOINT,
                scenarioCode = "S2",
                turn1UserText = "bye",
                turn1NpcReply = "cya"
            )
        )
        behavioralBlindRatingRepository.save(
            BehavioralBlindRatingEntity(
                taskId = baselineTask.id!!,
                blindToken = baselineTask.blindToken,
                raterUserId = 9001L,
                raterSlot = 1,
                criterion1Score = 1,
                criterion2Score = 1,
                totalScore = 2
            )
        )
        behavioralBlindRatingRepository.save(
            BehavioralBlindRatingEntity(
                taskId = endpointTask.id!!,
                blindToken = endpointTask.blindToken,
                raterUserId = 9001L,
                raterSlot = 1,
                criterion1Score = 2,
                criterion2Score = 1,
                totalScore = 3
            )
        )
        assignmentRepository.save(
            AssessmentAssignmentEntity(
                student = student,
                assignedByUser = user,
                batteryCode = "lsas_sr",
                trialTimepoint = "BASELINE"
            )
        )
        val nonTrialAssignment = assignmentRepository.save(
            AssessmentAssignmentEntity(
                student = student,
                assignedByUser = user,
                batteryCode = "phq9",
                trialTimepoint = null
            )
        )
        scaleDraftRepository.save(
            ScaleDraftEntity(studentId = studentId, scaleCode = "lsas_sr", answersJson = "{}", clientUpdatedAt = 1L)
        )
        scaleDraftRepository.save(
            ScaleDraftEntity(studentId = studentId, scaleCode = "phq9", answersJson = "{}", clientUpdatedAt = 1L)
        )
        notificationRepository.save(
            NotificationEntity(
                userId = studentId,
                messageCode = NotificationMessageCode.DAILY_LOG_REMINDER,
                payload = "{}",
                actionType = NotificationActionType.OPEN_DAILY_MEASURE
            )
        )
        val otherNotification = notificationRepository.save(
            NotificationEntity(
                userId = studentId,
                messageCode = NotificationMessageCode.REFERRAL_SUBMITTED_STUDENT,
                payload = "{}",
                actionType = NotificationActionType.VIEW_RECORDS
            )
        )

        return SeededStudent(
            student = student,
            studyCode = studyCode,
            slotId = slot.id!!,
            sessionId = session.id!!,
            baselineTaskId = baselineTask.id!!,
            nonTrialAssignmentId = nonTrialAssignment.id!!,
            otherNotificationId = otherNotification.id
        )
    }

    @Test
    fun `resetting Student A wipes all trial data for A, preserves non-trial assignment and slot, leaves Student B untouched`() {
        val a = seedStudent("A", aliasSeq = 101, blockIndex = 90, slotIndex = 0, arm = TrialArm.MIST)
        val b = seedStudent("B", aliasSeq = 102, blockIndex = 90, slotIndex = 1, arm = TrialArm.CONTROL)
        val aId = a.student.id
        val bId = b.student.id

        val response = trialDevToolsService.resetProgress(aId)
        entityManager.flush()
        entityManager.clear()

        assertTrue(response.reset)
        assertEquals(aId, response.studentId)
        assertEquals(a.studyCode, response.studyCode)
        assertEquals(TrialArm.MIST, response.trialArm)
        assertEquals(1, response.deletedCounts.readingEvents)
        assertEquals(1, response.deletedCounts.sessionReports)
        assertEquals(1, response.deletedCounts.practiceSessions)
        assertEquals(1, response.deletedCounts.practiceSessionLogs)
        assertEquals(1, response.deletedCounts.dailyShortMeasures)
        assertEquals(2, response.deletedCounts.behavioralTasks)
        assertEquals(2, response.deletedCounts.behavioralBlindRatings)
        assertEquals(1, response.deletedCounts.trialAssignments)
        assertEquals(1, response.deletedCounts.scaleDrafts)
        assertEquals(1, response.deletedCounts.dailyMeasureNotifications)
        assertEquals(1, response.deletedCounts.randomizationSlotsReleased)
        assertEquals(1, response.deletedCounts.enrollments)
        assertEquals(1, response.deletedCounts.candidates)
        assertEquals(1, response.deletedCounts.identityMappings)
        assertEquals(1, response.deletedCounts.researchSubjects)

        // Student A trial data is gone
        assertTrue(readingEventRepository.findBySessionIdOrderByCreatedAtAscIdAsc(a.sessionId).isEmpty())
        assertTrue(sessionReportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(a.sessionId).isEmpty())
        assertTrue(practiceSessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(aId).isEmpty())
        assertTrue(practiceSessionLogRepository.findAllByStudyCode(a.studyCode).isEmpty())
        assertTrue(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(aId).isEmpty())
        assertTrue(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(aId).isEmpty())
        assertTrue(behavioralBlindRatingRepository.findByTaskIdOrderByRaterSlotAsc(a.baselineTaskId).isEmpty())
        assertTrue(enrollmentRepository.findByStudentId(aId).isEmpty())
        assertNull(candidateRepository.findByStudentId(aId))
        assertNull(researchIdentityMapRepository.findByStudentId(aId))
        assertNull(researchSubjectRepository.findByStudyCode(a.studyCode))
        assertTrue(scaleDraftRepository.findByStudentIdAndScaleCode(aId, "lsas_sr").isEmpty)

        // Student A non-trial data and unrelated notifications are preserved
        val aAssignments = assignmentRepository.findByStudentId(aId)
        assertEquals(1, aAssignments.size)
        assertEquals(a.nonTrialAssignmentId, aAssignments.first().id)
        assertTrue(scaleDraftRepository.findByStudentIdAndScaleCode(aId, "phq9").isPresent)
        val aNotifications = notificationRepository.findAllByUserIdOrderByCreatedAtDesc(aId)
        assertEquals(1, aNotifications.size)
        assertEquals(a.otherNotificationId, aNotifications.first().id)

        // Student A's randomization slot still exists and is unassigned
        val slotA = slotRepository.findById(a.slotId).orElse(null)
        assertNotNull(slotA)
        assertNull(slotA.assignedCandidateId)
        assertNull(slotA.assignedAt)

        // Student B is completely untouched
        assertEquals(1, readingEventRepository.findBySessionIdOrderByCreatedAtAscIdAsc(b.sessionId).size)
        assertEquals(1, sessionReportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(b.sessionId).size)
        assertEquals(1, practiceSessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(bId).size)
        assertEquals(1, practiceSessionLogRepository.findAllByStudyCode(b.studyCode).size)
        assertEquals(1, dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(bId).size)
        assertEquals(2, behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(bId).size)
        assertEquals(1, behavioralBlindRatingRepository.findByTaskIdOrderByRaterSlotAsc(b.baselineTaskId).size)
        assertEquals(2, assignmentRepository.findByStudentId(bId).size)
        assertTrue(scaleDraftRepository.findByStudentIdAndScaleCode(bId, "lsas_sr").isPresent)
        assertEquals(2, notificationRepository.findAllByUserIdOrderByCreatedAtDesc(bId).size)
        assertNotNull(slotRepository.findById(b.slotId).orElse(null)?.assignedCandidateId)
        assertEquals(1, enrollmentRepository.findByStudentId(bId).size)
        assertNotNull(candidateRepository.findByStudentId(bId))
        assertNotNull(researchIdentityMapRepository.findByStudentId(bId))
        assertNotNull(researchSubjectRepository.findByStudyCode(b.studyCode))

        // Verify Student A can cleanly re-enroll / re-create identity & candidate rows with zero unique-constraint errors
        val reSubject = researchSubjectRepository.saveAndFlush(
            ResearchSubjectEntity(
                studyCode = a.studyCode,
                aliasSeq = 101,
                aliasDisplay = "S-101"
            )
        )
        researchIdentityMapRepository.saveAndFlush(
            ResearchIdentityMapEntity(studyCode = reSubject.studyCode, studentId = aId)
        )
        val reEnrollment = enrollmentRepository.saveAndFlush(
            TrialEnrollmentEntity(
                studentId = aId,
                studyCode = reSubject.studyCode,
                trialArm = TrialArm.CONTROL,
                startDate = LocalDate.of(2026, 12, 2),
                active = true
            )
        )
        val reCandidate = candidateRepository.saveAndFlush(
            TrialCandidateEntity(
                studentId = aId,
                status = TrialCandidateStatus.CONSENTED,
                consentAccepted = true,
                studyCode = reSubject.studyCode,
                aliasDisplay = reSubject.aliasDisplay,
                trialArm = TrialArm.CONTROL,
                enrollmentId = reEnrollment.id
            )
        )
        entityManager.flush()
        assertNotNull(reCandidate.id)
        assertNotNull(reEnrollment.id)
    }
}
