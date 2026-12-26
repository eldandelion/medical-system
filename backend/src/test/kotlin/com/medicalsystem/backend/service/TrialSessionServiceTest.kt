package com.medicalsystem.backend.service

import com.medicalsystem.backend.client.MistClientPort
import com.medicalsystem.backend.config.ControlNpcTurn
import com.medicalsystem.backend.config.ControlPresetOption
import com.medicalsystem.backend.config.ControlRepracticeStep
import com.medicalsystem.backend.config.ControlScriptScenario
import com.medicalsystem.backend.config.MistClientProperties
import com.medicalsystem.backend.config.TrialScriptCatalog
import com.medicalsystem.backend.dto.TrialSessionReportRequestDto
import com.medicalsystem.backend.dto.TrialSessionRepracticeRequestDto
import com.medicalsystem.backend.dto.TrialSessionStartRequestDto
import com.medicalsystem.backend.dto.TrialSessionTurnRequestDto
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionReportEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialSessionReportJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.client.MistChatMetadata
import com.medicalsystem.backend.client.MistChatResult
import com.medicalsystem.backend.client.MistUpstreamException
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.eq
import org.mockito.kotlin.isNull
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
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
import org.mockito.kotlin.mock
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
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
class TrialSessionServiceTest {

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
    @Mock private lateinit var scriptCatalog: TrialScriptCatalog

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

    private val sampleScripts = listOf(
        ControlScriptScenario(
            dayNumber = 2,
            practiceNumber = 1,
            theme = "主题一：表达边界",
            title = "小组分工拒绝超额任务",
            scenarioContext = "组长临时把额外 PPT 交给你，而你今晚还要赶实验报告。",
            fixedPrompt = "先肯定合作意愿，再明确说明今晚的时间限制。",
            npcTurns = listOf(ControlNpcTurn(1, "组长", "今晚能帮我把这部分也做了吗？")),
            presetReplyOptions = listOf(ControlPresetOption("p1", 1, "礼貌拒绝", "我很想帮忙，但今晚实验报告截止。")),
            fixedChecklist = listOf("表达了合作意愿", "说清了客观限制", "给出了可替代方案"),
            repracticeSteps = listOf(ControlRepracticeStep(1, "重新说一遍你的边界"))
        ),
        ControlScriptScenario(
            dayNumber = 4,
            practiceNumber = 2,
            theme = "主题二：发起求助",
            title = "向导师说明进度困难",
            scenarioContext = "实验数据异常，你需要向导师申请两天延期。",
            fixedPrompt = "先陈述事实，再提出具体求助。",
            npcTurns = listOf(ControlNpcTurn(1, "导师", "这周进度怎么样？")),
            presetReplyOptions = listOf(ControlPresetOption("p2", 1, "直接求助", "数据有异常，想请您帮忙看看。")),
            fixedChecklist = listOf("清晰陈述问题", "提出具体时间请求"),
            repracticeSteps = listOf(ControlRepracticeStep(1, "精简开场陈述"))
        ),
        ControlScriptScenario(
            dayNumber = 6,
            practiceNumber = 3,
            theme = "主题三：回应质疑",
            title = "答辩中回应评委提问",
            scenarioContext = "评委质疑样本量不足，你需要平和回应。",
            fixedPrompt = "先承认局限，再说明后续计划。",
            npcTurns = listOf(ControlNpcTurn(1, "评委", "你们的样本量是不是偏少？")),
            presetReplyOptions = listOf(ControlPresetOption("p3", 1, "平和回应", "确实有限，我们计划在下一阶段扩充。")),
            fixedChecklist = listOf("没有防御反击", "承认现有局限", "给出改进计划"),
            repracticeSteps = listOf(ControlRepracticeStep(1, "保持语气平稳重说"))
        )
    )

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
            strictDayLock = false,
            pushZone = "Asia/Shanghai",
            clock = fixedClock
        )
    }

    @Test
    fun `getTimeline returns scenarioContext and fixedChecklist for MIST and hides controlScript`() {
        val studentId = 101L
        val studyCode = "MIST-101"
        val enrollment = TrialEnrollmentEntity(
            id = 1L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val mistSession = TrialPracticeSessionEntity(
            id = 11L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(mistSession))
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        assertEquals(TrialArm.MIST, timeline.trialArm)
        assertEquals(3, timeline.practiceSlots.size)

        timeline.practiceSlots.forEachIndexed { index, slot ->
            assertEquals(sampleScripts[index].scenarioContext, slot.scenarioContext)
            assertEquals(sampleScripts[index].fixedChecklist, slot.fixedChecklist)
        }

        val mistSlotSession = timeline.practiceSlots[0].session
        assertNotNull(mistSlotSession)
        assertNull(mistSlotSession!!.controlScript)
    }

    @Test
    fun `getTimeline returns scenarioContext and fixedChecklist for CONTROL arm`() {
        val studentId = 202L
        val studyCode = "CTRL-202"
        val enrollment = TrialEnrollmentEntity(
            id = 2L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.CONTROL,
            startDate = today.minusDays(2),
            active = true
        )
        val controlSession = TrialPracticeSessionEntity(
            id = 22L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.CONTROL,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(controlSession))
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        assertEquals(TrialArm.CONTROL, timeline.trialArm)
        assertEquals(3, timeline.practiceSlots.size)

        timeline.practiceSlots.forEachIndexed { index, slot ->
            assertEquals(sampleScripts[index].scenarioContext, slot.scenarioContext)
            assertEquals(sampleScripts[index].fixedChecklist, slot.fixedChecklist)
        }

        val controlSlotSession = timeline.practiceSlots[0].session
        assertNotNull(controlSlotSession)
        assertNotNull(controlSlotSession!!.controlScript)
    }

    @Test
    fun `recordRepractice increments repracticeCount and saves repracticeOutcome when session is ABANDONED`() {
        val studentId = 303L
        val sessionId = 33L
        val abandonedSession = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-303",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ABANDONED,
            repracticeCount = 1
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(abandonedSession))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(
            practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
                any(),
                any(),
                any()
            )
        ).thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(),
                any(),
                any(),
                any()
            )
        ).thenReturn(emptyList())

        val result = service.recordRepractice(
            studentId = studentId,
            sessionId = sessionId,
            request = TrialSessionRepracticeRequestDto(repracticeOutcome = "IMPROVED")
        )

        assertEquals(2, result.repracticeCount)
        assertEquals("IMPROVED", result.repracticeOutcome)
        assertEquals(TrialSessionState.ABANDONED, result.state)
        verify(sessionRepository).saveAndFlush(abandonedSession)
    }

    @Test
    fun `recordRepractice rejects SKIPPED session with ConflictException ERROR_SESSION_NOT_ACTIVE`() {
        val studentId = 404L
        val sessionId = 44L
        val skippedSession = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-404",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.SKIPPED,
            repracticeCount = 0
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(skippedSession))

        val ex = assertThrows(ConflictException::class.java) {
            service.recordRepractice(
                studentId = studentId,
                sessionId = sessionId,
                request = TrialSessionRepracticeRequestDto(repracticeOutcome = "IMPROVED")
            )
        }

        assertEquals(TrialSessionService.ERROR_SESSION_NOT_ACTIVE, ex.message)
        verify(sessionRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `getTimeline populates postSessionAssessment for Day 2, Day 4, Day 6 with COMPLETED, PENDING, and null when unassigned`() {
        val studentId = 505L
        val studyCode = "MIST-505"
        val enrollment = TrialEnrollmentEntity(
            id = 5L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(6),
            active = true
        )
        val student = mock<StudentEntity>()
        val user = mock<UserEntity>()

        val day2Completed = AssessmentAssignmentEntity(
            id = 9001L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_post_session_check",
            status = AssessmentStatus.COMPLETED,
            trialTimepoint = "DAY_2"
        )
        val day4Pending = AssessmentAssignmentEntity(
            id = 9002L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_post_session_check",
            status = AssessmentStatus.PENDING,
            trialTimepoint = "DAY_4"
        )
        // Deliberately include an unrelated scale on DAY_6 to verify we filter by scaleCode
        val day6Unrelated = AssessmentAssignmentEntity(
            id = 9003L,
            student = student,
            assignedByUser = user,
            batteryCode = "lsas_sr",
            status = AssessmentStatus.COMPLETED,
            trialTimepoint = "DAY_6"
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId))
            .thenReturn(listOf(day2Completed, day4Pending, day6Unrelated))

        val timeline = service.getTimeline(studentId)

        assertEquals(3, timeline.practiceSlots.size)

        val day2Post = timeline.practiceSlots[0].postSessionAssessment
        assertNotNull(day2Post)
        assertEquals("DAY_2", day2Post!!.timepoint)
        assertEquals("trial_post_session_check", day2Post.scaleCode)
        assertEquals(9001L, day2Post.assignmentId)
        assertEquals(AssessmentStatus.COMPLETED, day2Post.status)

        val day4Post = timeline.practiceSlots[1].postSessionAssessment
        assertNotNull(day4Post)
        assertEquals("DAY_4", day4Post!!.timepoint)
        assertEquals("trial_post_session_check", day4Post.scaleCode)
        assertEquals(9002L, day4Post.assignmentId)
        assertEquals(AssessmentStatus.PENDING, day4Post.status)

        // Day 6 has no trial_post_session_check assignment
        assertNull(timeline.practiceSlots[2].postSessionAssessment)
    }

    @Test
    fun `getTimeline leaves postSessionAssessment null for all practice slots when unassigned`() {
        val studentId = 606L
        val enrollment = TrialEnrollmentEntity(
            id = 6L,
            studentId = studentId,
            studyCode = "CTRL-606",
            trialArm = TrialArm.CONTROL,
            startDate = today.minusDays(2),
            active = true
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        timeline.practiceSlots.forEach { slot ->
            assertNull(slot.postSessionAssessment)
        }
    }

    @Test
    fun `getTimeline matches postSessionAssessment scaleCode case-insensitively and populates Day 6`() {
        val studentId = 707L
        val enrollment = TrialEnrollmentEntity(
            id = 7L,
            studentId = studentId,
            studyCode = "MIST-707",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(6),
            active = true
        )
        val student = mock<StudentEntity>()
        val user = mock<UserEntity>()

        val day6Completed = AssessmentAssignmentEntity(
            id = 9006L,
            student = student,
            assignedByUser = user,
            batteryCode = "TRIAL_POST_SESSION_CHECK",
            status = AssessmentStatus.COMPLETED,
            trialTimepoint = "DAY_6"
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(listOf(day6Completed))

        val timeline = service.getTimeline(studentId)

        assertNull(timeline.practiceSlots[0].postSessionAssessment)
        assertNull(timeline.practiceSlots[1].postSessionAssessment)
        val day6Post = timeline.practiceSlots[2].postSessionAssessment
        assertNotNull(day6Post)
        assertEquals("DAY_6", day6Post!!.timepoint)
        assertEquals("trial_post_session_check", day6Post.scaleCode)
        assertEquals(9006L, day6Post.assignmentId)
        assertEquals(AssessmentStatus.COMPLETED, day6Post.status)
    }

    @Test
    fun `getTimeline skips creating endpoint assignments when duplicate rows already exist`() {
        val studentId = 808L
        val enrollment = TrialEnrollmentEntity(
            id = 8L,
            studentId = studentId,
            studyCode = "MIST-808",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(7),
            active = true
        )
        val student = mock<StudentEntity>()
        val user = mock<UserEntity>()

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(studentRepository.findById(studentId)).thenReturn(Optional.of(student))
        whenever(userRepository.findById(studentId)).thenReturn(Optional.of(user))
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        for (code in TrialSessionService.ENDPOINT_SCALE_CODES) {
            whenever(
                assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                    studentId,
                    code,
                    TrialCandidateService.TIMEPOINT_ENDPOINT
                )
            ).thenReturn(
                listOf(
                    AssessmentAssignmentEntity(
                        id = 1001L,
                        student = student,
                        assignedByUser = user,
                        batteryCode = code,
                        status = AssessmentStatus.PENDING,
                        trialTimepoint = TrialCandidateService.TIMEPOINT_ENDPOINT
                    ),
                    AssessmentAssignmentEntity(
                        id = 1002L,
                        student = student,
                        assignedByUser = user,
                        batteryCode = code,
                        status = AssessmentStatus.PENDING,
                        trialTimepoint = TrialCandidateService.TIMEPOINT_ENDPOINT
                    )
                )
            )
        }

        val timeline = service.getTimeline(studentId)

        assertEquals(true, timeline.endpointUnlocked)
        verify(assignmentJpaRepository, never()).save(any<AssessmentAssignmentEntity>())
    }

    @Test
    fun `getTimeline returns ABANDONED session on practice slot when no newer session exists`() {
        val studentId = 909L
        val studyCode = "MIST-909"
        val enrollment = TrialEnrollmentEntity(
            id = 9L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val abandonedSession = TrialPracticeSessionEntity(
            id = 91L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ABANDONED
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(abandonedSession))
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        val slotSession = timeline.practiceSlots[0].session
        assertNotNull(slotSession)
        assertEquals(91L, slotSession!!.id)
        assertEquals(TrialSessionState.ABANDONED, slotSession.state)
        assertNull(timeline.practiceSlots[1].session)
        assertNull(timeline.practiceSlots[2].session)
    }

    @Test
    fun `getTimeline returns newer ACTIVE or COMPLETED session when preceded by ABANDONED session`() {
        val studentId = 910L
        val studyCode = "MIST-910"
        val enrollment = TrialEnrollmentEntity(
            id = 10L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(4),
            active = true
        )
        val olderAbandonedP1 = TrialPracticeSessionEntity(
            id = 101L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today.minusDays(2),
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ABANDONED
        )
        val newerActiveP1 = TrialPracticeSessionEntity(
            id = 102L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today.minusDays(2),
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE
        )
        val olderAbandonedP2 = TrialPracticeSessionEntity(
            id = 103L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 4,
            practiceNumber = 2,
            sessionDate = today,
            scenarioTitle = sampleScripts[1].title,
            state = TrialSessionState.ABANDONED
        )
        val newerCompletedP2 = TrialPracticeSessionEntity(
            id = 104L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 4,
            practiceNumber = 2,
            sessionDate = today,
            scenarioTitle = sampleScripts[1].title,
            state = TrialSessionState.COMPLETED
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(olderAbandonedP1, newerActiveP1, olderAbandonedP2, newerCompletedP2))
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        val slot1Session = timeline.practiceSlots[0].session
        assertNotNull(slot1Session)
        assertEquals(102L, slot1Session!!.id)
        assertEquals(TrialSessionState.ACTIVE, slot1Session.state)

        val slot2Session = timeline.practiceSlots[1].session
        assertNotNull(slot2Session)
        assertEquals(104L, slot2Session!!.id)
        assertEquals(TrialSessionState.COMPLETED, slot2Session.state)
    }

    @Test
    fun `startSession links explicit rootSessionId and increments attemptNumber`() {
        val studentId = 1101L
        val studyCode = "MIST-1101"
        val enrollment = TrialEnrollmentEntity(
            id = 11L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val rootSession = TrialPracticeSessionEntity(
            id = 500L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = null,
            attemptNumber = 1
        )
        val secondAttempt = TrialPracticeSessionEntity(
            id = 501L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = 500L,
            attemptNumber = 2
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(secondAttempt)
        whenever(sessionRepository.findById(501L)).thenReturn(Optional.of(secondAttempt))
        whenever(sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(studentId, 1))
            .thenReturn(listOf(secondAttempt, rootSession))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { invocation ->
            val entity = invocation.arguments[0] as TrialPracticeSessionEntity
            TrialPracticeSessionEntity(
                id = 502L,
                studentId = entity.studentId,
                studyCode = entity.studyCode,
                trialArm = entity.trialArm,
                trialDay = entity.trialDay,
                practiceNumber = entity.practiceNumber,
                sessionDate = entity.sessionDate,
                scenarioTitle = entity.scenarioTitle,
                state = entity.state,
                rootSessionId = entity.rootSessionId,
                attemptNumber = entity.attemptNumber
            )
        }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(500L))
            .thenReturn(emptyList())

        val result = service.startSession(
            studentId = studentId,
            request = TrialSessionStartRequestDto(
                practiceNumber = 1,
                forceNew = true,
                rootSessionId = 501L
            )
        )

        assertEquals(502L, result.id)
        assertEquals(500L, result.rootSessionId)
        assertEquals(3, result.attemptNumber)
        assertEquals(emptyList<Any>(), result.reports)
    }

    @Test
    fun `startSession auto-links previous same-day session when forceNew is true and rootSessionId is null`() {
        val studentId = 1102L
        val studyCode = "MIST-1102"
        val enrollment = TrialEnrollmentEntity(
            id = 12L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val priorCompleted = TrialPracticeSessionEntity(
            id = 600L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = null,
            attemptNumber = 1
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(priorCompleted)
        whenever(sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(studentId, 1))
            .thenReturn(listOf(priorCompleted))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { invocation ->
            val entity = invocation.arguments[0] as TrialPracticeSessionEntity
            TrialPracticeSessionEntity(
                id = 601L,
                studentId = entity.studentId,
                studyCode = entity.studyCode,
                trialArm = entity.trialArm,
                trialDay = entity.trialDay,
                practiceNumber = entity.practiceNumber,
                sessionDate = entity.sessionDate,
                scenarioTitle = entity.scenarioTitle,
                state = entity.state,
                rootSessionId = entity.rootSessionId,
                attemptNumber = entity.attemptNumber
            )
        }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(600L))
            .thenReturn(emptyList())

        val result = service.startSession(
            studentId = studentId,
            request = TrialSessionStartRequestDto(
                practiceNumber = 1,
                forceNew = true,
                rootSessionId = null
            )
        )

        assertEquals(601L, result.id)
        assertEquals(600L, result.rootSessionId)
        assertEquals(2, result.attemptNumber)
    }

    @Test
    fun `startSession rejects explicit rootSessionId belonging to another student`() {
        val studentId = 1103L
        val otherStudentId = 9999L
        val enrollment = TrialEnrollmentEntity(
            id = 13L,
            studentId = studentId,
            studyCode = "MIST-1103",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val otherStudentSession = TrialPracticeSessionEntity(
            id = 700L,
            studentId = otherStudentId,
            studyCode = "MIST-9999",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(null)
        whenever(sessionRepository.findById(700L)).thenReturn(Optional.of(otherStudentSession))

        val ex = assertThrows(ForbiddenException::class.java) {
            service.startSession(
                studentId = studentId,
                request = TrialSessionStartRequestDto(
                    practiceNumber = 1,
                    forceNew = true,
                    rootSessionId = 700L
                )
            )
        }

        assertEquals(TrialSessionService.ERROR_ACCESS_DENIED, ex.message)
        verify(sessionRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `startSession rejects explicit rootSessionId with mismatched practiceNumber`() {
        val studentId = 1104L
        val enrollment = TrialEnrollmentEntity(
            id = 14L,
            studentId = studentId,
            studyCode = "MIST-1104",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(4),
            active = true
        )
        val practice2Session = TrialPracticeSessionEntity(
            id = 710L,
            studentId = studentId,
            studyCode = "MIST-1104",
            trialArm = TrialArm.MIST,
            trialDay = 4,
            practiceNumber = 2,
            sessionDate = today,
            scenarioTitle = sampleScripts[1].title,
            state = TrialSessionState.COMPLETED
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(null)
        whenever(sessionRepository.findById(710L)).thenReturn(Optional.of(practice2Session))

        assertThrows(ValidationException::class.java) {
            service.startSession(
                studentId = studentId,
                request = TrialSessionStartRequestDto(
                    practiceNumber = 1,
                    forceNew = true,
                    rootSessionId = 710L
                )
            )
        }

        verify(sessionRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `requestReport creates separate TrialSessionReportEntity per attempt without overwriting earlier report`() {
        val studentId = 1201L
        val studyCode = "MIST-1201"
        val mapper = jacksonObjectMapper()
        val transcriptJson = """[{"turnNumber":1,"userText":"你好","npcText":"你好呀","timestamp":"2026-06-10T10:00:00"}]"""

        val attempt2Session = TrialPracticeSessionEntity(
            id = 802L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-attempt-2",
            transcriptJson = transcriptJson,
            rootSessionId = 801L,
            attemptNumber = 2
        )
        val attempt1Report = TrialSessionReportEntity(
            id = 1L,
            sessionId = 801L,
            rootSessionId = 801L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 1,
            mistConversationId = "conv-attempt-1",
            reportJson = """{"summary":"attempt 1 report"}""",
            createdAt = Instant.parse("2026-06-10T02:00:00Z")
        )
        val mistReportNode = mapper.readTree("""{"summary":"attempt 2 report"}""")

        whenever(sessionRepository.findById(802L)).thenReturn(Optional.of(attempt2Session))
        whenever(sessionRepository.findByIdForUpdate(802L)).thenReturn(Optional.of(attempt2Session))
        whenever(reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(802L)).thenReturn(emptyList())
        whenever(
            mistClient.sendChatMessage(
                custom = eq(3),
                title = isNull(),
                query = isNull(),
                conversationId = eq("conv-attempt-2"),
                userAlias = eq(studyCode),
                idempotencyKey = any()
            )
        ).thenReturn(
            MistChatResult(
                conversationId = "conv-attempt-2",
                messageId = "msg-2",
                data = mistReportNode,
                metadata = MistChatMetadata()
            )
        )

        val savedReportCaptor = argumentCaptor<TrialSessionReportEntity>()
        val attempt2Report = TrialSessionReportEntity(
            id = 2L,
            sessionId = 802L,
            rootSessionId = 801L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 2,
            mistConversationId = "conv-attempt-2",
            reportJson = """{"summary":"attempt 2 report"}""",
            createdAt = Instant.parse("2026-06-10T04:00:00Z")
        )
        whenever(reportRepository.saveAndFlush(savedReportCaptor.capture())).thenReturn(attempt2Report)
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(801L))
            .thenReturn(listOf(attempt1Report, attempt2Report))
        whenever(
            practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any())
        ).thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())

        val result = service.requestReport(studentId, 802L, TrialSessionReportRequestDto())

        assertEquals(TrialSessionState.COMPLETED, result.state)
        assertEquals(801L, result.rootSessionId)
        assertEquals(2, result.attemptNumber)
        assertEquals("attempt 2 report", result.report?.get("summary"))

        val persistedReport = savedReportCaptor.firstValue
        assertEquals(802L, persistedReport.sessionId)
        assertEquals(801L, persistedReport.rootSessionId)
        assertEquals(2, persistedReport.attemptNumber)
        assertEquals("conv-attempt-2", persistedReport.mistConversationId)

        assertEquals(2, result.reports.size)
        assertEquals(1, result.reports[0].attemptNumber)
        assertEquals(801L, result.reports[0].sessionId)
        assertEquals("attempt 1 report", result.reports[0].report["summary"])
        assertEquals(2, result.reports[1].attemptNumber)
        assertEquals(802L, result.reports[1].sessionId)
        assertEquals("attempt 2 report", result.reports[1].report["summary"])
    }

    @Test
    fun `requestReport is idempotent for same sessionId and does not call MIST or insert duplicate row`() {
        val studentId = 1202L
        val studyCode = "MIST-1202"
        val existingReport = TrialSessionReportEntity(
            id = 10L,
            sessionId = 810L,
            rootSessionId = 810L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 1,
            mistConversationId = "conv-existing",
            reportJson = """{"summary":"cached report"}""",
            createdAt = Instant.parse("2026-06-10T03:00:00Z")
        )
        val completedSession = TrialPracticeSessionEntity(
            id = 810L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            mistConversationId = "conv-existing",
            reportJson = """{"summary":"cached report"}""",
            rootSessionId = null,
            attemptNumber = 1
        )

        whenever(sessionRepository.findById(810L)).thenReturn(Optional.of(completedSession))
        whenever(sessionRepository.findByIdForUpdate(810L)).thenReturn(Optional.of(completedSession))
        whenever(reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(810L)).thenReturn(listOf(existingReport))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(810L))
            .thenReturn(listOf(existingReport))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(
            practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any())
        ).thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())

        val result = service.requestReport(studentId, 810L, TrialSessionReportRequestDto())

        verify(mistClient, never()).sendChatMessage(any(), any(), any(), any(), any(), any())
        verify(reportRepository, never()).saveAndFlush(any())
        assertEquals(1, result.reports.size)
        assertEquals("cached report", result.reports[0].report["summary"])
    }

    @Test
    fun `getTimeline returns reports ordered by attemptNumber and preserves postMood and postBurden from earlier attempt`() {
        val studentId = 1301L
        val studyCode = "MIST-1301"
        val enrollment = TrialEnrollmentEntity(
            id = 15L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val attempt1 = TrialPracticeSessionEntity(
            id = 950L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = null,
            attemptNumber = 1,
            postMood = 7,
            postBurden = 3
        )
        val attempt2 = TrialPracticeSessionEntity(
            id = 951L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = 950L,
            attemptNumber = 2,
            postMood = null,
            postBurden = null
        )
        val report1 = TrialSessionReportEntity(
            id = 21L,
            sessionId = 950L,
            rootSessionId = 950L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 1,
            reportJson = """{"summary":"r1"}""",
            createdAt = Instant.parse("2026-06-10T01:00:00Z")
        )
        val report2 = TrialSessionReportEntity(
            id = 22L,
            sessionId = 951L,
            rootSessionId = 950L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 2,
            reportJson = """{"summary":"r2"}""",
            createdAt = Instant.parse("2026-06-10T02:00:00Z")
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(attempt1, attempt2))
        whenever(reportRepository.findByRootSessionIdInOrderByAttemptNumberAscCreatedAtAscIdAsc(listOf(950L)))
            .thenReturn(listOf(report1, report2))
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        val slotSession = timeline.practiceSlots[0].session
        assertNotNull(slotSession)
        assertEquals(951L, slotSession!!.id)
        assertEquals(950L, slotSession.rootSessionId)
        assertEquals(2, slotSession.attemptNumber)
        assertEquals(7, slotSession.postMood)
        assertEquals(3, slotSession.postBurden)
        assertEquals(2, slotSession.reports.size)
        assertEquals(1, slotSession.reports[0].attemptNumber)
        assertEquals(2, slotSession.reports[1].attemptNumber)
    }

    @Test
    fun `startSession rejects explicit rootSessionId with cross-arm, cross-studyCode, or SKIPPED state`() {
        val studentId = 1401L
        val enrollment = TrialEnrollmentEntity(
            id = 16L,
            studentId = studentId,
            studyCode = "MIST-1401",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val crossArmRoot = TrialPracticeSessionEntity(
            id = 720L,
            studentId = studentId,
            studyCode = "MIST-1401",
            trialArm = TrialArm.CONTROL,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED
        )
        val crossStudyCodeRoot = TrialPracticeSessionEntity(
            id = 721L,
            studentId = studentId,
            studyCode = "MIST-OTHER",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED
        )
        val skippedRoot = TrialPracticeSessionEntity(
            id = 722L,
            studentId = studentId,
            studyCode = "MIST-1401",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.SKIPPED
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(null)

        for (invalidRoot in listOf(crossArmRoot, crossStudyCodeRoot, skippedRoot)) {
            whenever(sessionRepository.findById(invalidRoot.id!!)).thenReturn(Optional.of(invalidRoot))
            val ex = assertThrows(ValidationException::class.java) {
                service.startSession(
                    studentId = studentId,
                    request = TrialSessionStartRequestDto(
                        practiceNumber = 1,
                        forceNew = true,
                        rootSessionId = invalidRoot.id
                    )
                )
            }
            assertEquals(TrialSessionService.ERROR_ROOT_SESSION_MISMATCH, ex.message)
        }

        verify(sessionRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `startSession fallback ignores SKIPPED, cross-arm, and cross-studyCode sessions`() {
        val studentId = 1402L
        val enrollment = TrialEnrollmentEntity(
            id = 17L,
            studentId = studentId,
            studyCode = "MIST-1402",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val skipped = TrialPracticeSessionEntity(
            id = 730L,
            studentId = studentId,
            studyCode = "MIST-1402",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.SKIPPED
        )
        val crossArm = TrialPracticeSessionEntity(
            id = 731L,
            studentId = studentId,
            studyCode = "MIST-1402",
            trialArm = TrialArm.CONTROL,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED
        )
        val crossStudyCode = TrialPracticeSessionEntity(
            id = 732L,
            studentId = studentId,
            studyCode = "MIST-OTHER",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(skipped)
        whenever(sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(studentId, 1))
            .thenReturn(listOf(skipped, crossArm, crossStudyCode))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { invocation ->
            val entity = invocation.arguments[0] as TrialPracticeSessionEntity
            TrialPracticeSessionEntity(
                id = 733L,
                studentId = entity.studentId,
                studyCode = entity.studyCode,
                trialArm = entity.trialArm,
                trialDay = entity.trialDay,
                practiceNumber = entity.practiceNumber,
                sessionDate = entity.sessionDate,
                scenarioTitle = entity.scenarioTitle,
                state = entity.state,
                rootSessionId = entity.rootSessionId,
                attemptNumber = entity.attemptNumber
            )
        }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(733L))
            .thenReturn(emptyList())

        val result = service.startSession(
            studentId = studentId,
            request = TrialSessionStartRequestDto(
                practiceNumber = 1,
                forceNew = true,
                rootSessionId = null
            )
        )

        assertEquals(733L, result.id)
        assertEquals(733L, result.rootSessionId)
        assertEquals(1, result.attemptNumber)
    }

    @Test
    fun `startSession and requestReport resolve effective postMood and postBurden from sibling attempts`() {
        val studentId = 1501L
        val studyCode = "MIST-1501"
        val enrollment = TrialEnrollmentEntity(
            id = 18L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val attempt1 = TrialPracticeSessionEntity(
            id = 980L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = null,
            attemptNumber = 1,
            postMood = 8,
            postBurden = 2
        )
        val attempt2 = TrialPracticeSessionEntity(
            id = 981L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            rootSessionId = 980L,
            attemptNumber = 2,
            reportJson = """{"summary":"cached"}""",
            postMood = null,
            postBurden = null
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId, 1, TrialSessionState.ABANDONED
            )
        ).thenReturn(attempt2)
        whenever(sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(studentId, 1))
            .thenReturn(listOf(attempt2, attempt1))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(980L))
            .thenReturn(emptyList())

        val started = service.startSession(
            studentId = studentId,
            request = TrialSessionStartRequestDto(practiceNumber = 1)
        )
        assertEquals(8, started.postMood)
        assertEquals(2, started.postBurden)

        whenever(sessionRepository.findById(981L)).thenReturn(Optional.of(attempt2))
        whenever(sessionRepository.findByIdForUpdate(981L)).thenReturn(Optional.of(attempt2))
        whenever(reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(981L)).thenReturn(emptyList())
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(
            practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any())
        ).thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())

        val reported = service.requestReport(studentId, 981L, TrialSessionReportRequestDto())
        assertEquals(8, reported.postMood)
        assertEquals(2, reported.postBurden)
        verify(sessionRepository).findByIdForUpdate(981L)
    }

    @Test
    fun `getTimeline includes bfne_12 in baseline and endpoint assessments and creates it on Day 7`() {
        val studentId = 1601L
        val enrollment = TrialEnrollmentEntity(
            id = 19L,
            studentId = studentId,
            studyCode = "MIST-1601",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(7),
            active = true
        )
        val student = mock<StudentEntity>()
        val user = mock<UserEntity>()

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(studentRepository.findById(studentId)).thenReturn(Optional.of(student))
        whenever(userRepository.findById(studentId)).thenReturn(Optional.of(user))
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())
        for (code in TrialSessionService.ENDPOINT_SCALE_CODES) {
            whenever(
                assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                    studentId,
                    code,
                    TrialCandidateService.TIMEPOINT_ENDPOINT
                )
            ).thenReturn(emptyList())
        }
        whenever(assignmentJpaRepository.save(any<AssessmentAssignmentEntity>())).thenAnswer { it.arguments[0] }

        val timeline = service.getTimeline(studentId)

        assertEquals(true, timeline.endpointUnlocked)
        assertEquals(
            listOf("lsas_sr", "comm_self_efficacy", "bfne_12", "trial_baseline_covariates"),
            timeline.baselineAssessments.map { it.scaleCode }
        )
        assertEquals(
            listOf("lsas_sr", "comm_self_efficacy", "bfne_12", "trial_endpoint_feedback"),
            timeline.endpointAssessments.map { it.scaleCode }
        )

        val savedCaptor = argumentCaptor<AssessmentAssignmentEntity>()
        verify(assignmentJpaRepository, org.mockito.kotlin.times(TrialSessionService.ENDPOINT_SCALE_CODES.size))
            .save(savedCaptor.capture())
        val savedCodes = savedCaptor.allValues.map { it.batteryCode }
        org.junit.jupiter.api.Assertions.assertTrue(savedCodes.contains("bfne_12"))
        org.junit.jupiter.api.Assertions.assertTrue(
            savedCaptor.allValues.all { it.trialTimepoint == TrialCandidateService.TIMEPOINT_ENDPOINT }
        )
    }

    @Test
    fun `getTimeline does not mark Day 1 baseline scales completed when only Day 7 endpoint assignments exist`() {
        val studentId = 1699L
        val user = mock<UserEntity>()
        val student = mock<StudentEntity>()
        val enrollment = TrialEnrollmentEntity(
            id = 699L,
            studentId = studentId,
            studyCode = "MIST-1699",
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(7),
            active = true
        )
        val endpointAssignments = listOf("lsas_sr", "comm_self_efficacy", "bfne_12").mapIndexed { idx, code ->
            AssessmentAssignmentEntity(
                id = 900L + idx,
                student = student,
                assignedByUser = user,
                batteryCode = code,
                status = com.medicalsystem.backend.model.AssessmentStatus.COMPLETED,
                trialTimepoint = TrialCandidateService.TIMEPOINT_ENDPOINT
            )
        }

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(studentRepository.findById(studentId)).thenReturn(Optional.of(student))
        whenever(userRepository.findById(studentId)).thenReturn(Optional.of(user))
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(endpointAssignments)
        for (code in TrialSessionService.ENDPOINT_SCALE_CODES) {
            whenever(
                assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                    studentId,
                    code,
                    TrialCandidateService.TIMEPOINT_ENDPOINT
                )
            ).thenReturn(endpointAssignments.filter { it.batteryCode == code })
        }
        whenever(assignmentJpaRepository.save(any<AssessmentAssignmentEntity>())).thenAnswer { it.arguments[0] }

        val timeline = service.getTimeline(studentId)

        val baselineByCode = timeline.baselineAssessments.associateBy { it.scaleCode }
        for (code in listOf("lsas_sr", "comm_self_efficacy", "bfne_12", "trial_baseline_covariates")) {
            assertNull(baselineByCode[code]?.assignmentId)
            assertNull(baselineByCode[code]?.status)
        }
        val endpointByCode = timeline.endpointAssessments.associateBy { it.scaleCode }
        for (code in listOf("lsas_sr", "comm_self_efficacy", "bfne_12")) {
            assertEquals(com.medicalsystem.backend.model.AssessmentStatus.COMPLETED, endpointByCode[code]?.status)
        }
    }

    @Test
    fun `submitTurn replay with existing idempotencyKey returns session without calling mist or appending duplicate turn`() {
        val studentId = 1701L
        val sessionId = 7701L
        val idempotencyKey = "idem-turn-1"
        val existingTranscript = jacksonObjectMapper().writeValueAsString(
            listOf(
                mapOf(
                    "turnNumber" to 1,
                    "userText" to "你好，今晚实验报告截止。",
                    "npcText" to "那我们明天再对齐。",
                    "idempotencyKey" to idempotencyKey,
                    "timestamp" to "2026-06-10T12:00:00"
                )
            )
        )
        val session = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1701",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-1701",
            transcriptJson = existingTranscript
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(sessionId))
            .thenReturn(emptyList())

        val result = service.submitTurn(
            studentId = studentId,
            sessionId = sessionId,
            request = TrialSessionTurnRequestDto(
                userText = "你好，今晚实验报告截止。",
                idempotencyKey = idempotencyKey
            )
        )

        assertEquals(1, result.transcript.size)
        assertEquals(1, result.transcript[0].turnNumber)
        verify(mistClient, never()).sendChatMessage(
            any(),
            any(),
            any(),
            any(),
            any(),
            any()
        )
        verify(sessionRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `submitTurn does not append duplicate turn when idempotencyKey appears before write tx`() {
        val studentId = 1702L
        val sessionId = 7702L
        val idempotencyKey = "idem-race-1"
        val initialSession = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1702",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-1702",
            transcriptJson = "[]"
        )
        val committedSession = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1702",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-1702",
            transcriptJson = jacksonObjectMapper().writeValueAsString(
                listOf(
                    mapOf(
                        "turnNumber" to 1,
                        "userText" to "我今晚要赶报告。",
                        "npcText" to "好的，理解。",
                        "idempotencyKey" to idempotencyKey,
                        "timestamp" to "2026-06-10T12:01:00"
                    )
                )
            )
        )

        // First read sees empty transcript; second read (write tx, locked) sees key already committed
        whenever(sessionRepository.findById(sessionId))
            .thenReturn(Optional.of(initialSession))
        whenever(sessionRepository.findByIdForUpdate(sessionId))
            .thenReturn(Optional.of(committedSession))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(sessionId))
            .thenReturn(emptyList())
        val upstreamKeyCaptor = argumentCaptor<String>()
        whenever(
            mistClient.sendChatMessage(
                custom = eq(1),
                title = isNull(),
                query = eq("我今晚要赶报告。"),
                conversationId = eq("conv-1702"),
                userAlias = eq("MIST-1702"),
                idempotencyKey = upstreamKeyCaptor.capture()
            )
        ).thenReturn(
            MistChatResult(
                conversationId = "conv-1702",
                messageId = "msg-1",
                data = jacksonObjectMapper().readTree("""{"bot":"好的，理解。","轮次":1}"""),
                metadata = MistChatMetadata()
            )
        )

        val result = service.submitTurn(
            studentId = studentId,
            sessionId = sessionId,
            request = TrialSessionTurnRequestDto(
                userText = "我今晚要赶报告。",
                idempotencyKey = idempotencyKey
            )
        )

        assertEquals(1, result.transcript.size)
        verify(sessionRepository).findByIdForUpdate(sessionId)
        verify(sessionRepository, never()).saveAndFlush(any())
        val sentKey = upstreamKeyCaptor.firstValue
        org.junit.jupiter.api.Assertions.assertTrue(sentKey.length in 1..128)
        org.junit.jupiter.api.Assertions.assertNotEquals(idempotencyKey, sentKey)
    }

    @Test
    fun `submitTurn rejects invalid idempotencyKey containing CRLF, control chars, or exceeding 128 chars`() {
        val invalidKeys = listOf(
            "bad\r\nkey",
            "bad\u0000key",
            "bad key with spaces",
            "中文键",
            "a".repeat(129)
        )

        for (invalidKey in invalidKeys) {
            val ex = assertThrows(ValidationException::class.java) {
                service.submitTurn(
                    studentId = 1703L,
                    sessionId = 7703L,
                    request = TrialSessionTurnRequestDto(
                        userText = "你好",
                        idempotencyKey = invalidKey
                    )
                )
            }
            assertEquals("INVALID_IDEMPOTENCY_KEY", ex.message)
        }

        verify(sessionRepository, never()).findById(any())
        verify(mistClient, never()).sendChatMessage(any(), any(), any(), any(), any(), any())
    }

    @Test
    fun `submitTurn throws ConflictException when idempotencyKey is reused with different userText`() {
        val studentId = 1704L
        val sessionId = 7704L
        val idempotencyKey = "idem-conflict-1"
        val existingTranscript = jacksonObjectMapper().writeValueAsString(
            listOf(
                mapOf(
                    "turnNumber" to 1,
                    "userText" to "原始消息",
                    "npcText" to "回复",
                    "idempotencyKey" to idempotencyKey,
                    "timestamp" to "2026-06-10T12:00:00"
                )
            )
        )
        val session = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1704",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-1704",
            transcriptJson = existingTranscript
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])

        val ex = assertThrows(ConflictException::class.java) {
            service.submitTurn(
                studentId = studentId,
                sessionId = sessionId,
                request = TrialSessionTurnRequestDto(
                    userText = "被篡改的新消息",
                    idempotencyKey = idempotencyKey
                )
            )
        }

        assertEquals("IDEMPOTENCY_KEY_CONFLICT", ex.message)
        verify(mistClient, never()).sendChatMessage(any(), any(), any(), any(), any(), any())
        verify(sessionRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `submitTurn forwards session-scoped 64-char hex idempotencyKey to mistClient and stores raw key`() {
        val studentId = 1705L
        val sessionId = 7705L
        val rawKey = "client-key-abc_123"
        val session = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1705",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-1705",
            transcriptJson = "[]"
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session))
        whenever(sessionRepository.findByIdForUpdate(sessionId)).thenReturn(Optional.of(session))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(
            practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any())
        ).thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(sessionId))
            .thenReturn(emptyList())

        val upstreamKeyCaptor = argumentCaptor<String>()
        whenever(
            mistClient.sendChatMessage(
                custom = eq(1),
                title = isNull(),
                query = eq("测试消息"),
                conversationId = eq("conv-1705"),
                userAlias = eq("MIST-1705"),
                idempotencyKey = upstreamKeyCaptor.capture()
            )
        ).thenReturn(
            MistChatResult(
                conversationId = "conv-1705",
                messageId = "msg-5",
                data = jacksonObjectMapper().readTree("""{"bot":"收到","轮次":1}"""),
                metadata = MistChatMetadata()
            )
        )

        val result = service.submitTurn(
            studentId = studentId,
            sessionId = sessionId,
            request = TrialSessionTurnRequestDto(
                userText = "测试消息",
                idempotencyKey = rawKey
            )
        )

        val sentKey = upstreamKeyCaptor.firstValue
        org.junit.jupiter.api.Assertions.assertTrue(sentKey.matches(Regex("^[0-9a-f]{64}$")))
        org.junit.jupiter.api.Assertions.assertNotEquals(rawKey, sentKey)
        assertEquals(rawKey, result.transcript[0].idempotencyKey)
        verify(sessionRepository).findByIdForUpdate(sessionId)
    }

    @Test
    fun `classifySubmitTurnError classifies model_timeout as timeout`() {
        val modelTimeout = MistUpstreamException(
            statusCode = 502,
            code = "model_timeout",
            message = "upstream model timed out"
        )
        assertEquals("timeout", service.classifySubmitTurnError(modelTimeout))
    }

    @Test
    fun `MistClientProperties defaults requestTimeoutMs to 180000`() {
        val props = MistClientProperties()
        assertEquals(180_000L, props.requestTimeoutMs)
    }

    @Test
    fun `requestReport preserves array report_json as items map on both session and report DTOs`() {
        val studentId = 1801L
        val sessionId = 8801L
        val existingTranscript = jacksonObjectMapper().writeValueAsString(
            listOf(
                mapOf(
                    "turnNumber" to 1,
                    "userText" to "我今晚要赶实验报告",
                    "npcText" to "好的我理解",
                    "timestamp" to "2026-06-10T12:00:00"
                )
            )
        )
        val arrayJson = """[{"strengths_01":"表达了合作意愿"},{"dimension":"boundary","score":4}]"""
        val arrayNode = jacksonObjectMapper().readTree(arrayJson)
        val session = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1801",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.ACTIVE,
            mistConversationId = "conv-1801",
            transcriptJson = existingTranscript
        )
        val savedReports = mutableListOf<TrialSessionReportEntity>()

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session))
        whenever(sessionRepository.findByIdForUpdate(sessionId)).thenReturn(Optional.of(session))
        whenever(reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(sessionId)).thenAnswer { savedReports.toList() }
        whenever(reportRepository.saveAndFlush(any())).thenAnswer { invocation ->
            val entity = invocation.arguments[0] as TrialSessionReportEntity
            val persisted = TrialSessionReportEntity(
                id = 9801L,
                sessionId = entity.sessionId,
                rootSessionId = entity.rootSessionId,
                studentId = entity.studentId,
                studyCode = entity.studyCode,
                trialArm = entity.trialArm,
                trialDay = entity.trialDay,
                practiceNumber = entity.practiceNumber,
                attemptNumber = entity.attemptNumber,
                mistConversationId = entity.mistConversationId,
                reportJson = entity.reportJson,
                createdAt = entity.createdAt
            )
            savedReports.add(persisted)
            persisted
        }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(sessionId))
            .thenAnswer { savedReports.toList() }
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any()))
            .thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())
        whenever(
            mistClient.sendChatMessage(
                custom = eq(3),
                title = isNull(),
                query = isNull(),
                conversationId = eq("conv-1801"),
                userAlias = eq("MIST-1801"),
                idempotencyKey = any()
            )
        ).thenReturn(
            MistChatResult(
                conversationId = "conv-1801",
                messageId = "msg-report-1",
                data = arrayNode,
                metadata = MistChatMetadata()
            )
        )

        val result = service.requestReport(studentId, sessionId, TrialSessionReportRequestDto())

        val expectedMap = mapOf(
            "items" to listOf(
                mapOf("strengths_01" to "表达了合作意愿"),
                mapOf("dimension" to "boundary", "score" to 4)
            )
        )
        assertEquals(expectedMap, result.report)
        assertEquals(1, result.reports.size)
        assertEquals(expectedMap, result.reports[0].report)
    }

    @Test
    fun `requestReport parses object report_json as flat map`() {
        val studentId = 1802L
        val sessionId = 8802L
        val objectJson = """{"mode":"CONTROL_SCRIPT_SUMMARY","completedTurns":2}"""
        val session = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1802",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            mistConversationId = "conv-1802",
            transcriptJson = "[]",
            reportJson = objectJson
        )
        val reportEntity = TrialSessionReportEntity(
            id = 9802L,
            sessionId = sessionId,
            rootSessionId = sessionId,
            studentId = studentId,
            studyCode = "MIST-1802",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 1,
            mistConversationId = "conv-1802",
            reportJson = objectJson
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session))
        whenever(sessionRepository.findByIdForUpdate(sessionId)).thenReturn(Optional.of(session))
        whenever(reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(sessionId)).thenReturn(listOf(reportEntity))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(sessionId))
            .thenReturn(listOf(reportEntity))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any()))
            .thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())

        val result = service.requestReport(studentId, sessionId, TrialSessionReportRequestDto())

        val expected = mapOf("mode" to "CONTROL_SCRIPT_SUMMARY", "completedTurns" to 2)
        assertEquals(expected, result.report)
        assertEquals(expected, result.reports[0].report)
    }

    @Test
    fun `requestReport returns null report without throwing when report_json is malformed`() {
        val studentId = 1803L
        val sessionId = 8803L
        val malformedJson = "{not valid json"
        val session = TrialPracticeSessionEntity(
            id = sessionId,
            studentId = studentId,
            studyCode = "MIST-1803",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            state = TrialSessionState.COMPLETED,
            mistConversationId = "conv-1803",
            transcriptJson = "[]",
            reportJson = malformedJson
        )
        val reportEntity = TrialSessionReportEntity(
            id = 9803L,
            sessionId = sessionId,
            rootSessionId = sessionId,
            studentId = studentId,
            studyCode = "MIST-1803",
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            attemptNumber = 1,
            mistConversationId = "conv-1803",
            reportJson = malformedJson
        )

        whenever(sessionRepository.findById(sessionId)).thenReturn(Optional.of(session))
        whenever(sessionRepository.findByIdForUpdate(sessionId)).thenReturn(Optional.of(session))
        whenever(reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(sessionId)).thenReturn(listOf(reportEntity))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(sessionId))
            .thenReturn(listOf(reportEntity))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(any(), any(), any()))
            .thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(), any(), any(), any()
            )
        ).thenReturn(emptyList())

        val result = service.requestReport(studentId, sessionId, TrialSessionReportRequestDto())

        assertNull(result.report)
        assertEquals(emptyMap<String, Any?>(), result.reports[0].report)
    }

    @Test
    fun `getTimeline reports dailyMeasureAvailable false when rawDaysSinceStart is 8 and todayDailyMeasure is null`() {
        val studentId = 1901L
        val studyCode = "MIST-1901"
        val enrollment = TrialEnrollmentEntity(
            id = 1901L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(8),
            active = true
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        assertEquals(7, timeline.currentTrialDay)
        assertTrue(timeline.endpointUnlocked)
        assertNull(timeline.todayDailyMeasure)
        assertFalse(timeline.dailyMeasureAvailable)
    }

    @Test
    fun `getTimeline reports dailyMeasureAvailable false when rawDaysSinceStart is 0 and todayDailyMeasure is null`() {
        val studentId = 1902L
        val studyCode = "MIST-1902"
        val enrollment = TrialEnrollmentEntity(
            id = 1902L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today,
            active = true
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        assertNull(timeline.todayDailyMeasure)
        assertFalse(timeline.dailyMeasureAvailable)
    }

    @Test
    fun `getTimeline reports dailyMeasureAvailable true when rawDaysSinceStart is 3 and todayDailyMeasure is null`() {
        val studentId = 1903L
        val studyCode = "MIST-1903"
        val enrollment = TrialEnrollmentEntity(
            id = 1903L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(3),
            active = true
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        assertEquals(3, timeline.currentTrialDay)
        assertNull(timeline.todayDailyMeasure)
        assertTrue(timeline.dailyMeasureAvailable)
    }

    @Test
    fun `getTimeline reports dailyMeasureAvailable true when rawDaysSinceStart is 8 and todayDailyMeasure exists`() {
        val studentId = 1904L
        val studyCode = "MIST-1904"
        val enrollment = TrialEnrollmentEntity(
            id = 1904L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(8),
            active = true
        )
        val todayMeasure = DailyShortMeasureEntity(
            id = 19040L,
            studentId = studentId,
            enrollmentId = enrollment.id!!,
            logDate = today,
            trialDay = 7,
            trialArm = TrialArm.MIST,
            studyCode = studyCode
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId))
            .thenReturn(listOf(todayMeasure))
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)

        assertEquals(7, timeline.currentTrialDay)
        assertTrue(timeline.endpointUnlocked)
        assertNotNull(timeline.todayDailyMeasure)
        assertTrue(timeline.dailyMeasureAvailable)
    }

    @Test
    fun `getTimeline returns summed repracticeCount across root and repractice sessions`() {
        val studentId = 2001L
        val studyCode = "MIST-2001"
        val enrollment = TrialEnrollmentEntity(
            id = 2001L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val rootSession = TrialPracticeSessionEntity(
            id = 10L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            rootSessionId = null,
            attemptNumber = 1,
            state = TrialSessionState.COMPLETED,
            repracticeCount = 1,
            createdAt = today.atTime(2, 0),
            updatedAt = today.atTime(2, 10)
        )
        val repracticeSession = TrialPracticeSessionEntity(
            id = 11L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            rootSessionId = 10L,
            attemptNumber = 2,
            state = TrialSessionState.ACTIVE,
            repracticeCount = 0,
            createdAt = today.atTime(3, 0),
            updatedAt = today.atTime(3, 5)
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(rootSession, repracticeSession))
        whenever(reportRepository.findByRootSessionIdInOrderByAttemptNumberAscCreatedAtAscIdAsc(listOf(10L)))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)
        val slotSession = timeline.practiceSlots[0].session

        assertNotNull(slotSession)
        assertEquals(11L, slotSession!!.id)
        assertEquals(10L, slotSession.rootSessionId)
        assertEquals(2, slotSession.attemptNumber)
        assertEquals(1, slotSession.repracticeCount)
    }

    @Test
    fun `startSession forceNew returns summed repracticeCount from root session group`() {
        val studentId = 2002L
        val studyCode = "MIST-2002"
        val enrollment = TrialEnrollmentEntity(
            id = 2002L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            startDate = today.minusDays(2),
            active = true
        )
        val rootSession = TrialPracticeSessionEntity(
            id = 10L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            rootSessionId = null,
            attemptNumber = 1,
            state = TrialSessionState.COMPLETED,
            repracticeCount = 1,
            createdAt = today.atTime(2, 0),
            updatedAt = today.atTime(2, 10)
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)).thenReturn(enrollment)
        whenever(
            sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId,
                1,
                TrialSessionState.ABANDONED
            )
        ).thenReturn(rootSession)
        whenever(sessionRepository.findById(10L)).thenReturn(Optional.of(rootSession))
        whenever(sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(studentId, 1))
            .thenReturn(listOf(rootSession))
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { invocation ->
            val entity = invocation.getArgument<TrialPracticeSessionEntity>(0)
            entity.copyWithIdForTest(11L)
        }
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(10L))
            .thenReturn(emptyList())

        val created = service.startSession(
            studentId = studentId,
            request = TrialSessionStartRequestDto(
                practiceNumber = 1,
                forceNew = true,
                rootSessionId = 10L
            )
        )

        assertEquals(11L, created.id)
        assertEquals(10L, created.rootSessionId)
        assertEquals(2, created.attemptNumber)
        assertEquals(1, created.repracticeCount)
    }

    @Test
    fun `recordRepractice on attempt 2 returns summed repracticeCount across root and attempt 2`() {
        val studentId = 2003L
        val studyCode = "MIST-2003"
        val rootSession = TrialPracticeSessionEntity(
            id = 10L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            rootSessionId = null,
            attemptNumber = 1,
            state = TrialSessionState.COMPLETED,
            repracticeCount = 1,
            createdAt = today.atTime(2, 0),
            updatedAt = today.atTime(2, 10)
        )
        val attempt2 = TrialPracticeSessionEntity(
            id = 11L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.MIST,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = sampleScripts[0].title,
            rootSessionId = 10L,
            attemptNumber = 2,
            state = TrialSessionState.COMPLETED,
            repracticeCount = 0,
            createdAt = today.atTime(3, 0),
            updatedAt = today.atTime(3, 10)
        )

        whenever(sessionRepository.findById(11L)).thenReturn(Optional.of(attempt2))
        whenever(sessionRepository.saveAndFlush(any())).thenAnswer { it.arguments[0] }
        whenever(
            practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
                any(),
                any(),
                any()
            )
        ).thenReturn(null)
        whenever(
            sessionRepository.findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                any(),
                any(),
                any(),
                any()
            )
        ).thenReturn(listOf(rootSession, attempt2))
        whenever(sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(studentId, 1))
            .thenReturn(listOf(attempt2, rootSession))
        whenever(reportRepository.findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(10L))
            .thenReturn(emptyList())

        val result = service.recordRepractice(
            studentId = studentId,
            sessionId = 11L,
            request = TrialSessionRepracticeRequestDto(repracticeOutcome = "IMPROVED")
        )

        assertEquals(11L, result.id)
        assertEquals(1, attempt2.repracticeCount)
        assertEquals(2, result.repracticeCount)
    }

    @Test
    fun `getTimeline keeps repracticeCount null for CONTROL static reading arm`() {
        val studentId = 2004L
        val studyCode = "CTRL-2004"
        val enrollment = TrialEnrollmentEntity(
            id = 2004L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.CONTROL,
            startDate = today.minusDays(2),
            active = true
        )
        val controlSession = TrialPracticeSessionEntity(
            id = 20L,
            studentId = studentId,
            studyCode = studyCode,
            trialArm = TrialArm.CONTROL,
            trialDay = 2,
            practiceNumber = 1,
            sessionDate = today,
            scenarioTitle = "静态阅读任务一",
            rootSessionId = null,
            attemptNumber = 1,
            state = TrialSessionState.ACTIVE,
            repracticeCount = 2
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)).thenReturn(enrollment)
        whenever(sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId))
            .thenReturn(listOf(controlSession))
        whenever(reportRepository.findByRootSessionIdInOrderByAttemptNumberAscCreatedAtAscIdAsc(listOf(20L)))
            .thenReturn(emptyList())
        whenever(scriptCatalog.getAllControlScripts()).thenReturn(sampleScripts)
        whenever(scriptCatalog.getControlScriptByPractice(1)).thenReturn(sampleScripts[0])
        whenever(behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)).thenReturn(emptyList())
        whenever(assignmentJpaRepository.findByStudentId(studentId)).thenReturn(emptyList())

        val timeline = service.getTimeline(studentId)
        val slotSession = timeline.practiceSlots[0].session

        assertNotNull(slotSession)
        assertNull(slotSession!!.repracticeCount)
    }

    private fun TrialPracticeSessionEntity.copyWithIdForTest(newId: Long): TrialPracticeSessionEntity {
        val field = TrialPracticeSessionEntity::class.java.getDeclaredField("id")
        field.isAccessible = true
        field.set(this, newId)
        return this
    }
}
