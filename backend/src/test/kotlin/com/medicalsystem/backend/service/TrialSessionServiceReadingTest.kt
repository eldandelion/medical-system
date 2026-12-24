package com.medicalsystem.backend.service

import com.medicalsystem.backend.client.MistClientPort
import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.config.TrialScriptCatalog
import com.medicalsystem.backend.dto.TrialReadingEventRequestDto
import com.medicalsystem.backend.dto.TrialReadingEventType
import com.medicalsystem.backend.dto.TrialSessionAction
import com.medicalsystem.backend.dto.TrialSessionCoachingRequestDto
import com.medicalsystem.backend.dto.TrialSessionReportRequestDto
import com.medicalsystem.backend.dto.TrialSessionRepracticeRequestDto
import com.medicalsystem.backend.dto.TrialSessionStartRequestDto
import com.medicalsystem.backend.dto.TrialSessionStateRequestDto
import com.medicalsystem.backend.dto.TrialSessionTurnRequestDto
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.exception.AssessmentValidationException
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.AssessmentScoringEngine
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialRandomizationSlotJpaRepository
import com.medicalsystem.backend.repository.TrialReadingEventJpaRepository
import com.medicalsystem.backend.repository.TrialSessionReportJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.whenever
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.TransactionStatus
import org.springframework.transaction.support.SimpleTransactionStatus
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Optional

@ExtendWith(MockitoExtension::class)
class TrialSessionServiceReadingTest {

    @Mock private lateinit var sessionRepository: TrialPracticeSessionJpaRepository
    @Mock private lateinit var reportRepository: TrialSessionReportJpaRepository
    @Mock private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository
    @Mock private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository
    @Mock private lateinit var candidateRepository: TrialCandidateJpaRepository
    @Mock private lateinit var studentRepository: StudentJpaRepository
    @Mock private lateinit var userRepository: UserJpaRepository
    @Mock private lateinit var assignmentJpaRepository: AssessmentAssignmentJpaRepository
    @Mock private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository
    @Mock private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository
    @Mock private lateinit var mistClient: MistClientPort
    @Mock private lateinit var externalRiskEventService: ExternalRiskEventService
    @Mock private lateinit var readingEventRepository: TrialReadingEventJpaRepository

    private val scriptCatalog = TrialScriptCatalog().apply { load() }

    private val transactionManager = object : PlatformTransactionManager {
        override fun getTransaction(definition: TransactionDefinition?): TransactionStatus =
            SimpleTransactionStatus()

        override fun commit(status: TransactionStatus) {}
        override fun rollback(status: TransactionStatus) {}
    }

    private val zoneId = ZoneId.of("Asia/Shanghai")
    private val fixedClock = Clock.fixed(Instant.parse("2026-06-10T04:00:00Z"), zoneId)
    private val today = LocalDate.now(fixedClock)

    private lateinit var service: TrialSessionService

    @BeforeEach
    fun setUp() {
        service = TrialSessionService(
            sessionRepository = sessionRepository,
            reportRepository = reportRepository,
            practiceLogRepository = practiceLogRepository,
            trialEnrollmentRepository = trialEnrollmentRepository,
            candidateRepository = candidateRepository,
            studentRepository = studentRepository,
            userRepository = userRepository,
            assignmentJpaRepository = assignmentJpaRepository,
            dailyShortMeasureRepository = dailyShortMeasureRepository,
            behavioralTaskRepository = behavioralTaskRepository,
            mistClient = mistClient,
            externalRiskEventService = externalRiskEventService,
            scriptCatalog = scriptCatalog,
            transactionManager = transactionManager,
            strictDayLock = true,
            pushZone = "Asia/Shanghai",
            clock = fixedClock,
            readingEventRepository = readingEventRepository
        )
    }

    private fun controlEnrollment(daysAgo: Long = 2) = TrialEnrollmentEntity(
        id = 10L,
        studentId = 100L,
        studyCode = "SUB-READ-001",
        trialArm = TrialArm.CONTROL,
        startDate = today.minusDays(daysAgo),
        active = true
    )

    private fun controlSession(
        id: Long = 1L,
        practiceNumber: Int = 1,
        state: TrialSessionState = TrialSessionState.ACTIVE,
        viewedPagesJson: String = "[]",
        activeDeviceToken: String? = "tok-device-1"
    ): TrialPracticeSessionEntity {
        val spec = scriptCatalog.getStaticReadingSessionByPractice(practiceNumber)!!
        return TrialPracticeSessionEntity(
            id = id,
            studentId = 100L,
            studyCode = "SUB-READ-001",
            trialArm = TrialArm.CONTROL,
            trialDay = spec.dayNumber,
            practiceNumber = practiceNumber,
            sessionDate = today,
            scenarioTitle = spec.title,
            state = state,
            taskCode = spec.taskCode,
            materialVersion = "manual-7p-r1",
            viewedPagesJson = viewedPagesJson,
            currentPage = spec.pageNumbers.first(),
            activeDeviceToken = activeDeviceToken
        )
    }

    @Test
    fun `timeline hides raw reading page bodies on locked days and exposes them on unlocked days`() {
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(controlEnrollment(daysAgo = 2))
        whenever(candidateRepository.findByStudentId(100L)).thenReturn(null)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(100L)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(100L)).thenReturn(emptyList())
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(100L)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(100L)).thenReturn(emptyList())

        val timeline = service.getTimeline(100L)
        assertEquals(3, timeline.practiceSlots.size)

        val d2Slot = timeline.practiceSlots[0]
        assertTrue(d2Slot.unlocked)
        assertNotNull(d2Slot.readingSlot)
        assertEquals("READ_D2", d2Slot.readingSlot!!.taskCode)
        assertEquals(3, d2Slot.readingSlot!!.pages.size)

        val d4Slot = timeline.practiceSlots[1]
        assertFalse(d4Slot.unlocked)
        assertNotNull(d4Slot.readingSlot)
        assertEquals("READ_D4", d4Slot.readingSlot!!.taskCode)
        assertTrue(d4Slot.readingSlot!!.pages.isEmpty(), "Locked day must not expose raw page bodies")
    }

    @Test
    fun `startSession enforces strictDayLock for CONTROL reading arm`() {
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(100L)).thenReturn(controlEnrollment(daysAgo = 2))

        assertThrows(ForbiddenException::class.java) {
            service.startSession(100L, TrialSessionStartRequestDto(practiceNumber = 2))
        }
        verifyNoInteractions(mistClient)
    }

    @Test
    fun `cross-arm guards block dialogue coaching report and repractice on CONTROL with 409 and zero MistClient calls`() {
        val session = controlSession()
        whenever(sessionRepository.findById(1L)).thenReturn(Optional.of(session))

        val turnEx = assertThrows(ConflictException::class.java) {
            service.submitTurn(100L, 1L, TrialSessionTurnRequestDto(userText = "hello"))
        }
        assertEquals(TrialSessionService.ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM, turnEx.message)

        val coachEx = assertThrows(ConflictException::class.java) {
            service.requestCoaching(100L, 1L, TrialSessionCoachingRequestDto())
        }
        assertEquals(TrialSessionService.ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM, coachEx.message)

        val reportEx = assertThrows(ConflictException::class.java) {
            service.requestReport(100L, 1L, TrialSessionReportRequestDto())
        }
        assertEquals(TrialSessionService.ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM, reportEx.message)

        val repracticeEx = assertThrows(ConflictException::class.java) {
            service.recordRepractice(100L, 1L, TrialSessionRepracticeRequestDto())
        }
        assertEquals(TrialSessionService.ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM, repracticeEx.message)

        verifyNoInteractions(mistClient)
    }

    @Test
    fun `recordReadingEvent rejects non-CONTROL arm with 409`() {
        val mistSession = TrialPracticeSessionEntity(
            id = 99L,
            studentId = 100L,
            studyCode = "SUB-MIST-001",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = "MIST"
        )
        whenever(sessionRepository.findByIdForUpdate(99L)).thenReturn(Optional.of(mistSession))

        val ex = assertThrows(ConflictException::class.java) {
            service.recordReadingEvent(
                100L,
                99L,
                TrialReadingEventRequestDto(eventId = "ev-1", eventType = TrialReadingEventType.PAGE_VIEW, pageNumber = 1)
            )
        }
        assertEquals(TrialSessionService.ERROR_READING_ONLY_FOR_CONTROL_ARM, ex.message)
    }

    @Test
    fun `recordReadingEvent rejects unassigned page number with 403`() {
        val session = controlSession(practiceNumber = 1) // assigned 1,2,3
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(session))
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-bad-page")).thenReturn(false)

        val ex = assertThrows(ForbiddenException::class.java) {
            service.recordReadingEvent(
                100L,
                1L,
                TrialReadingEventRequestDto(eventId = "ev-bad-page", eventType = TrialReadingEventType.PAGE_VIEW, pageNumber = 4)
            )
        }
        assertEquals(TrialSessionService.ERROR_READING_PAGE_NOT_ASSIGNED, ex.message)
    }

    @Test
    fun `recordReadingEvent deduplicates viewed pages enforces completion gate and syncs READING log with null turns and repractice`() {
        val session = controlSession(practiceNumber = 2, viewedPagesJson = "[4]") // assigned 4, 5
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(session))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(any())).thenReturn(emptyList())
        whenever(readingEventRepository.existsBySessionIdAndEventId(any(), any())).thenReturn(false)
        whenever(readingEventRepository.save(any())).thenAnswer { it.arguments[0] }
        whenever(practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any())).thenReturn(null)
        val logCaptor = argumentCaptor<PracticeSessionLogEntity>()
        whenever(practiceLogRepository.saveAndFlush(logCaptor.capture())).thenAnswer { it.arguments[0] }

        // Duplicate view of page 4 stays deduplicated
        val afterDup = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-dup-4",
                eventType = TrialReadingEventType.PAGE_VIEW,
                pageNumber = 4,
                visibleSec = 1850,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(listOf(4), afterDup.readingSession!!.viewedPages)
        assertEquals(TrialSessionState.ACTIVE, afterDup.state) // Never auto-complete at 30 min!
        assertNull(afterDup.repracticeCount)

        // COMPLETE without confirmed=true fails 400
        assertThrows(ValidationException::class.java) {
            service.recordReadingEvent(
                100L,
                1L,
                TrialReadingEventRequestDto(eventId = "ev-comp-unconf", eventType = TrialReadingEventType.COMPLETE, confirmed = false)
            )
        }

        // COMPLETE with confirmed=true but missing page 5 fails 409
        assertThrows(ConflictException::class.java) {
            service.recordReadingEvent(
                100L,
                1L,
                TrialReadingEventRequestDto(eventId = "ev-comp-incomp", eventType = TrialReadingEventType.COMPLETE, confirmed = true)
            )
        }

        // View page 5
        val after5 = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-view-5",
                eventType = TrialReadingEventType.PAGE_VIEW,
                pageNumber = 5,
                visibleSec = 2000,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(listOf(4, 5), after5.readingSession!!.viewedPages)

        // COMPLETE succeeds now
        val completed = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-comp-ok",
                eventType = TrialReadingEventType.COMPLETE,
                confirmed = true,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(TrialSessionState.COMPLETED, completed.state)
        assertTrue(completed.readingSession!!.readingConfirmed)
        assertNotNull(completed.readingSession!!.completedAt)

        val savedLog = logCaptor.lastValue
        assertEquals(PracticeLogSource.READING, savedLog.source)
        assertNull(savedLog.effectiveTurns)
        assertNull(savedLog.repracticeCount)
    }

    @Test
    fun `EARLY_END transitions to ABANDONED with completedAt and idempotent eventId does not mutate state`() {
        val session = controlSession(state = TrialSessionState.ACTIVE)
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(session))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(any())).thenReturn(emptyList())
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-early")).thenReturn(false)
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-dup")).thenReturn(true)
        whenever(readingEventRepository.save(any())).thenAnswer { it.arguments[0] }

        // Duplicate eventId ignored without mutation
        val dupResult = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-dup",
                eventType = TrialReadingEventType.HEARTBEAT,
                visibleSec = 9999,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(0, dupResult.activeSeconds)
        verify(readingEventRepository, never()).save(any())

        // EARLY_END marks ABANDONED
        val ended = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-early",
                eventType = TrialReadingEventType.EARLY_END,
                visibleSec = 120,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(TrialSessionState.ABANDONED, ended.state)
        assertNotNull(ended.readingSession!!.completedAt)
    }

    @Test
    fun `single active timer ignores visibleSec from mismatched device token and rotates token on RESUME`() {
        val session = controlSession(state = TrialSessionState.PAUSED, activeDeviceToken = "tok-old")
        val otherActive = controlSession(id = 2L, practiceNumber = 2, state = TrialSessionState.ACTIVE, activeDeviceToken = "tok-other")
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(session))
        whenever(sessionRepository.findByStudentIdAndTrialArmAndState(100L, TrialArm.CONTROL, TrialSessionState.ACTIVE))
            .thenReturn(listOf(otherActive))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(any())).thenReturn(emptyList())
        whenever(readingEventRepository.existsBySessionIdAndEventId(any(), any())).thenReturn(false)
        whenever(readingEventRepository.save(any())).thenAnswer { it.arguments[0] }

        // Mismatched token heartbeat ignores visibleSec
        val ignored = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-stale-hb",
                eventType = TrialReadingEventType.HEARTBEAT,
                visibleSec = 500,
                deviceSessionToken = "tok-wrong"
            )
        )
        assertEquals(0, ignored.activeSeconds)

        // RESUME auto-pauses other active reading session and rotates token
        val resumed = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-resume",
                eventType = TrialReadingEventType.RESUME,
                deviceSessionToken = "tok-old"
            )
        )
        assertEquals(TrialSessionState.ACTIVE, resumed.state)
        assertEquals(TrialSessionState.PAUSED, otherActive.state)
        assertNotEquals("tok-old", resumed.readingSession!!.activeDeviceToken)
    }

    @Test
    fun `post_session catalog validation allows partial answers enforces 0-10 range and exclusive 没有`() {
        val loader = AssessmentCatalogLoader()
        loader.loadCatalog()
        val scale = loader.getScaleDetail("post_session")
        assertNotNull(scale)
        assertTrue(scale!!.noPrefill)

        // Empty / partial allowed
        AssessmentScoringEngine.validateAnswers(scale, emptyMap())
        AssessmentScoringEngine.validateAnswers(scale, mapOf("mood_now" to 7))
        AssessmentScoringEngine.validateAnswers(scale, mapOf("difficulty" to listOf("没有")))
        AssessmentScoringEngine.validateAnswers(
            scale,
            mapOf("difficulty" to listOf("其他"), "difficulty_other" to "需要休息")
        )

        // Out of range 0..10 fails
        assertThrows(AssessmentValidationException::class.java) {
            AssessmentScoringEngine.validateAnswers(scale, mapOf("mood_now" to 11))
        }
        assertThrows(AssessmentValidationException::class.java) {
            AssessmentScoringEngine.validateAnswers(scale, mapOf("burden" to -1))
        }

        // 没有 mutually exclusive with others
        assertThrows(AssessmentValidationException::class.java) {
            AssessmentScoringEngine.validateAnswers(scale, mapOf("difficulty" to listOf("没有", "文字难懂")))
        }
    }

    @Test
    fun `withdrawConsent sets DROPPED_OUT deactivates enrollment and pauses active reading session`() {
        val candidateRepo: TrialCandidateJpaRepository = org.mockito.kotlin.mock()
        val slotRepo: TrialRandomizationSlotJpaRepository = org.mockito.kotlin.mock()
        val studentRepo: StudentJpaRepository = org.mockito.kotlin.mock()
        val userRepo: UserJpaRepository = org.mockito.kotlin.mock()
        val assignmentRepo: AssessmentAssignmentJpaRepository = org.mockito.kotlin.mock()
        val catalogLoader: AssessmentCatalogLoader = org.mockito.kotlin.mock()
        val assessmentService: AssessmentService = org.mockito.kotlin.mock()
        val researchSubjectService: ResearchSubjectService = org.mockito.kotlin.mock()
        val dailyPushService: TrialDailyPushService = org.mockito.kotlin.mock()
        val enrollmentRepo: TrialEnrollmentJpaRepository = org.mockito.kotlin.mock()

        val candidateService = TrialCandidateService(
            candidateRepository = candidateRepo,
            slotRepository = slotRepo,
            studentRepository = studentRepo,
            userRepository = userRepo,
            assignmentJpaRepository = assignmentRepo,
            catalogLoader = catalogLoader,
            assessmentService = assessmentService,
            researchSubjectService = researchSubjectService,
            trialDailyPushService = dailyPushService,
            trialEnrollmentRepository = enrollmentRepo,
            clock = fixedClock,
            trialPracticeSessionRepository = sessionRepository
        )

        val enrollment = controlEnrollment()
        val candidate = TrialCandidateEntity(
            id = 5L,
            studentId = 100L,
            status = TrialCandidateStatus.ACTIVE,
            consentAccepted = true,
            studyCode = "SUB-READ-001",
            trialArm = TrialArm.CONTROL,
            enrollmentId = 10L
        )
        val activeSession = controlSession(state = TrialSessionState.ACTIVE)

        whenever(studentRepo.existsById(100L)).thenReturn(true)
        whenever(candidateRepo.findByStudentId(100L)).thenReturn(candidate)
        whenever(candidateRepo.save(any())).thenAnswer { it.arguments[0] }
        whenever(enrollmentRepo.findById(10L)).thenReturn(Optional.of(enrollment))
        whenever(enrollmentRepo.findByStudentIdAndActiveTrue(100L)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdAndTrialArmAndState(100L, TrialArm.CONTROL, TrialSessionState.ACTIVE))
            .thenReturn(listOf(activeSession))

        val result = candidateService.withdrawConsent(100L, "太忙了")
        assertFalse(result.consentAccepted)
        assertEquals(TrialCandidateStatus.DROPPED_OUT, result.status)
        assertEquals("太忙了", result.dropoutReason)
        assertFalse(enrollment.active)
        assertEquals(TrialSessionState.PAUSED, activeSession.state)
    }

    @Test
    fun `updateState with COMPLETE on CONTROL session throws ConflictException and never writes MIST practice log`() {
        val session = controlSession(state = TrialSessionState.ACTIVE)
        whenever(sessionRepository.findById(1L)).thenReturn(Optional.of(session))

        val ex = assertThrows(ConflictException::class.java) {
            service.updateState(
                100L,
                1L,
                TrialSessionStateRequestDto(action = TrialSessionAction.COMPLETE)
            )
        }
        assertEquals(TrialSessionService.ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM, ex.message)
        assertEquals(TrialSessionState.ACTIVE, session.state)
        verify(practiceLogRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `non-COMPLETED reading events do not create PracticeSessionLogEntity while COMPLETE does`() {
        val session = controlSession(practiceNumber = 2, viewedPagesJson = "[4]") // assigned 4, 5
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(session))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(any())).thenReturn(emptyList())
        whenever(readingEventRepository.existsBySessionIdAndEventId(any(), any())).thenReturn(false)
        whenever(readingEventRepository.save(any())).thenAnswer { it.arguments[0] }

        service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-pv-5",
                eventType = TrialReadingEventType.PAGE_VIEW,
                pageNumber = 5,
                visibleSec = 60,
                deviceSessionToken = "tok-device-1"
            )
        )
        service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-pause",
                eventType = TrialReadingEventType.PAUSE,
                pauseSec = 10,
                deviceSessionToken = "tok-device-1"
            )
        )
        service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-resume-back",
                eventType = TrialReadingEventType.RESUME,
                deviceSessionToken = "tok-device-1"
            )
        )
        verify(practiceLogRepository, never()).saveAndFlush(any())

        // SKIP on a separate active session must also NOT write a practice log
        val skipSession = controlSession(id = 2L, practiceNumber = 2, state = TrialSessionState.ACTIVE)
        whenever(sessionRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(skipSession))
        service.recordReadingEvent(
            100L,
            2L,
            TrialReadingEventRequestDto(
                eventId = "ev-skip",
                eventType = TrialReadingEventType.SKIP,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(TrialSessionState.SKIPPED, skipSession.state)

        // EARLY_END on a separate active session must also NOT write a practice log
        val earlySession = controlSession(id = 3L, practiceNumber = 2, state = TrialSessionState.ACTIVE)
        whenever(sessionRepository.findByIdForUpdate(3L)).thenReturn(Optional.of(earlySession))
        service.recordReadingEvent(
            100L,
            3L,
            TrialReadingEventRequestDto(
                eventId = "ev-early-end",
                eventType = TrialReadingEventType.EARLY_END,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(TrialSessionState.ABANDONED, earlySession.state)
        verify(practiceLogRepository, never()).saveAndFlush(any())

        // COMPLETE writes exactly one READING log with null turns and repractice
        whenever(practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any())).thenReturn(null)
        val logCaptor = argumentCaptor<PracticeSessionLogEntity>()
        whenever(practiceLogRepository.saveAndFlush(logCaptor.capture())).thenAnswer { it.arguments[0] }

        service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-complete",
                eventType = TrialReadingEventType.COMPLETE,
                confirmed = true,
                deviceSessionToken = session.activeDeviceToken
            )
        )
        assertEquals(1, logCaptor.allValues.size)
        val savedLog = logCaptor.lastValue
        assertEquals(PracticeLogSource.READING, savedLog.source)
        assertNull(savedLog.effectiveTurns)
        assertNull(savedLog.repracticeCount)
    }

    @Test
    fun `terminal reading session allows idempotent retry of COMPLETE but rejects new mutating events with 409`() {
        val completed = controlSession(state = TrialSessionState.COMPLETED, viewedPagesJson = "[1,2,3]")
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(completed))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(any())).thenReturn(emptyList())
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-complete-1")).thenReturn(true)
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-skip-new")).thenReturn(false)
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-early-new")).thenReturn(false)

        // (a) Idempotent retry of COMPLETE with same eventId succeeds
        val retryResult = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-complete-1",
                eventType = TrialReadingEventType.COMPLETE,
                confirmed = true,
                deviceSessionToken = "tok-device-1"
            )
        )
        assertEquals(TrialSessionState.COMPLETED, retryResult.state)

        // (b) New SKIP / EARLY_END on COMPLETED session throws 409
        val skipEx = assertThrows(ConflictException::class.java) {
            service.recordReadingEvent(
                100L,
                1L,
                TrialReadingEventRequestDto(
                    eventId = "ev-skip-new",
                    eventType = TrialReadingEventType.SKIP,
                    deviceSessionToken = "tok-device-1"
                )
            )
        }
        assertEquals(TrialSessionService.ERROR_READING_SESSION_ALREADY_ENDED, skipEx.message)

        val earlyEx = assertThrows(ConflictException::class.java) {
            service.recordReadingEvent(
                100L,
                1L,
                TrialReadingEventRequestDto(
                    eventId = "ev-early-new",
                    eventType = TrialReadingEventType.EARLY_END,
                    deviceSessionToken = "tok-device-1"
                )
            )
        }
        assertEquals(TrialSessionService.ERROR_READING_SESSION_ALREADY_ENDED, earlyEx.message)
        assertEquals(TrialSessionState.COMPLETED, completed.state)
    }

    @Test
    fun `stale deviceSessionToken does not mutate timers pauseSec waitSec viewedPages or state`() {
        val session = controlSession(practiceNumber = 1, state = TrialSessionState.ACTIVE, viewedPagesJson = "[1]", activeDeviceToken = "tok-current")
        whenever(sessionRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(session))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(any())).thenReturn(emptyList())
        whenever(readingEventRepository.existsBySessionIdAndEventId(1L, "ev-stale-mut")).thenReturn(false)

        val result = service.recordReadingEvent(
            100L,
            1L,
            TrialReadingEventRequestDto(
                eventId = "ev-stale-mut",
                eventType = TrialReadingEventType.PAUSE,
                pageNumber = 2,
                visibleSec = 500,
                pauseSec = 45,
                waitSec = 15,
                deviceSessionToken = "tok-stale"
            )
        )

        assertEquals(TrialSessionState.ACTIVE, result.state)
        assertEquals(0, result.activeSeconds)
        assertEquals(0, result.readingSession!!.pauseSeconds)
        assertEquals(0, result.technicalIssueSeconds)
        assertEquals(listOf(1), result.readingSession!!.viewedPages)
        verify(sessionRepository, never()).saveAndFlush(any())
        verify(readingEventRepository, never()).save(any())
    }

    @Test
    fun `startSession initializes viewedPages with the first assigned page for CONTROL reading arm`() {
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(100L))
            .thenReturn(controlEnrollment(daysAgo = 2))
        whenever(
            sessionRepository.findByStudentIdAndTrialArmAndState(
                100L,
                TrialArm.CONTROL,
                TrialSessionState.ACTIVE
            )
        ).thenReturn(emptyList())
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { invocation ->
            val entity = invocation.arguments[0] as TrialPracticeSessionEntity
            TrialPracticeSessionEntity(
                id = 501L,
                studentId = entity.studentId,
                studyCode = entity.studyCode,
                trialArm = entity.trialArm,
                trialDay = entity.trialDay,
                practiceNumber = entity.practiceNumber,
                sessionDate = entity.sessionDate,
                scenarioTitle = entity.scenarioTitle,
                state = entity.state,
                rootSessionId = entity.rootSessionId,
                attemptNumber = entity.attemptNumber,
                taskCode = entity.taskCode,
                materialVersion = entity.materialVersion,
                viewedPagesJson = entity.viewedPagesJson,
                currentPage = entity.currentPage,
                pauseSeconds = entity.pauseSeconds,
                readingConfirmed = entity.readingConfirmed,
                activeDeviceToken = entity.activeDeviceToken
            )
        }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(501L))
            .thenReturn(emptyList())

        val started = service.startSession(100L, TrialSessionStartRequestDto(practiceNumber = 1))

        assertEquals(1, started.readingSession?.currentPage)
        assertEquals(listOf(1), started.readingSession?.viewedPages)
    }
}
