package com.medicalsystem.backend.service

import com.medicalsystem.backend.client.MistClientPort
import com.medicalsystem.backend.config.ControlNpcTurn
import com.medicalsystem.backend.config.ControlPresetOption
import com.medicalsystem.backend.config.ControlRepracticeStep
import com.medicalsystem.backend.config.ControlScriptScenario
import com.medicalsystem.backend.config.TrialScriptCatalog
import com.medicalsystem.backend.dto.TrialSessionRepracticeRequestDto
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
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
}
