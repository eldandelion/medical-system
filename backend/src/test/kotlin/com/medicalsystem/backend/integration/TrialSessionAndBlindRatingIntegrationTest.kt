package com.medicalsystem.backend.integration

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.client.MistChatMetadata
import com.medicalsystem.backend.client.MistChatResult
import com.medicalsystem.backend.client.MistClientPort
import com.medicalsystem.backend.client.MistHealthResult
import com.medicalsystem.backend.client.MistRiskSignal
import com.medicalsystem.backend.client.MistScenarioInfo
import com.medicalsystem.backend.dto.BehavioralTaskSubmitRequestDto
import com.medicalsystem.backend.dto.BehavioralTaskTurn1SubmitRequestDto
import com.medicalsystem.backend.dto.BlindRatingSubmitRequestDto
import com.medicalsystem.backend.dto.MistFeedbackAuditCreateDto
import com.medicalsystem.backend.dto.TrialHelpRequestCreateDto
import com.medicalsystem.backend.dto.TrialHelpRequestResolveDto
import com.medicalsystem.backend.dto.TrialReadingEventRequestDto
import com.medicalsystem.backend.dto.TrialReadingEventType
import com.medicalsystem.backend.dto.TrialSessionCoachingRequestDto
import com.medicalsystem.backend.dto.TrialSessionReportRequestDto
import com.medicalsystem.backend.dto.TrialSessionRepracticeRequestDto
import com.medicalsystem.backend.dto.TrialSessionStartRequestDto
import com.medicalsystem.backend.dto.TrialSessionStateRequestDto
import com.medicalsystem.backend.dto.TrialSessionTurnRequestDto
import com.medicalsystem.backend.dto.TrialSessionAction
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
import com.medicalsystem.backend.repository.MistFeedbackAuditJpaRepository
import com.medicalsystem.backend.repository.NotificationJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchAccessAuditRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialHelpRequestJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.security.MockAuthenticationFilter
import com.medicalsystem.backend.service.ExternalRiskEventService
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.http.MediaType
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.header
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.time.LocalDate
import java.util.concurrent.atomic.AtomicLong

@SpringBootTest(
    properties = [
        "SEED_DEMO_DATA=false",
        "trial.timeline.strict-day-lock=false",
        "spring.datasource.url=jdbc:h2:mem:trial_session_blind_rating_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@Import(TrialSessionAndBlindRatingIntegrationTest.StubMistConfig::class)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class TrialSessionAndBlindRatingIntegrationTest {

    class StubMistClient : MistClientPort {
        private val mapper: ObjectMapper = jacksonObjectMapper()
        var chatCallCount: Int = 0
        var nextRiskSignals: List<MistRiskSignal> = emptyList()
        var turnCounter: Int = 0

        fun reset() {
            chatCallCount = 0
            nextRiskSignals = emptyList()
            turnCounter = 0
        }

        override fun health(): MistHealthResult = MistHealthResult(status = "ok", scenarios = 3, promptVersion = "v-test")

        override fun listScenarios(): List<MistScenarioInfo> = listOf(
            MistScenarioInfo(title = "Test Scenario", description = "Desc", userGoal = "Goal")
        )

        override fun sendChatMessage(
            custom: Int,
            title: String?,
            query: String?,
            conversationId: String?,
            userAlias: String,
            idempotencyKey: String
        ): MistChatResult {
            chatCallCount++
            val resolvedConvId = conversationId ?: "conv-mist-${userAlias}"
            val data = when (custom) {
                1 -> {
                    turnCounter++
                    mapper.readTree(
                        """
                        {
                          "bot": "我理解你的顾虑，能具体说说你的时间安排吗？",
                          "轮次": $turnCounter,
                          "user_strategy": "CLEAR_BOUNDARY",
                          "strategy_sort": "assertive",
                          "bot_emotion": "open"
                        }
                        """.trimIndent()
                    )
                }
                2 -> mapper.readTree(
                    """
                    {
                      "current_stage": 2,
                      "score": 8,
                      "goal_content": "清晰拒绝超负荷部分",
                      "strategy_name": "温和边界",
                      "strategy_description": "先肯定合作意愿，再提出可执行边界",
                      "example_sentence": "我很想帮忙，但今晚实验报告截止，我只能协助核对原始数据。"
                    }
                    """.trimIndent()
                )
                else -> mapper.readTree(
                    """
                    {
                      "summary": "练习表现稳健，已能清晰表达边界。",
                      "overall_score": 85
                    }
                    """.trimIndent()
                )
            }
            val signals = nextRiskSignals
            nextRiskSignals = emptyList()
            return MistChatResult(
                conversationId = resolvedConvId,
                messageId = "msg-$chatCallCount",
                data = data,
                metadata = MistChatMetadata(promptVersion = "v-test", riskSignals = signals)
            )
        }
    }

    @TestConfiguration
    class StubMistConfig {
        @Bean
        @Primary
        fun stubMistClient(): StubMistClient = StubMistClient()
    }

    @Autowired private lateinit var webApplicationContext: WebApplicationContext
    @Autowired private lateinit var mockAuthenticationFilter: MockAuthenticationFilter
    @Autowired private lateinit var stubMistClient: StubMistClient
    @Autowired private lateinit var userJpaRepository: UserJpaRepository
    @Autowired private lateinit var studentJpaRepository: StudentJpaRepository
    @Autowired private lateinit var collegeJpaRepository: CollegeJpaRepository
    @Autowired private lateinit var majorJpaRepository: MajorJpaRepository
    @Autowired private lateinit var candidateRepository: TrialCandidateJpaRepository
    @Autowired private lateinit var enrollmentRepository: TrialEnrollmentJpaRepository
    @Autowired private lateinit var subjectRepository: ResearchSubjectRepository
    @Autowired private lateinit var identityMapRepository: ResearchIdentityMapRepository
    @Autowired private lateinit var accessAuditRepository: ResearchAccessAuditRepository
    @Autowired private lateinit var sessionRepository: TrialPracticeSessionJpaRepository
    @Autowired private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository
    @Autowired private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository
    @Autowired private lateinit var blindRatingRepository: BehavioralBlindRatingJpaRepository
    @Autowired private lateinit var dailyMeasureRepository: DailyShortMeasureJpaRepository
    @Autowired private lateinit var supportLogRepository: SupportContactLogJpaRepository
    @Autowired private lateinit var helpRequestRepository: TrialHelpRequestJpaRepository
    @Autowired private lateinit var mistAuditRepository: MistFeedbackAuditJpaRepository
    @Autowired private lateinit var externalRiskEventRepository: ExternalRiskEventRepository
    @Autowired private lateinit var externalRiskEventService: ExternalRiskEventService
    @Autowired private lateinit var healthProfileRepository: StudentHealthProfileJpaRepository
    @Autowired private lateinit var notificationJpaRepository: NotificationJpaRepository

    private lateinit var mockMvc: MockMvc
    private val objectMapper = jacksonObjectMapper().registerModule(JavaTimeModule())
    private val seq = AtomicLong(System.nanoTime())

    private lateinit var trialAdmin: UserEntity
    private lateinit var systemAdmin: UserEntity
    private lateinit var headCounsellor: UserEntity
    private lateinit var doctor: UserEntity
    private lateinit var mistStudentUser: UserEntity
    private lateinit var controlStudentUser: UserEntity
    private lateinit var deferredStudentUser: UserEntity
    private lateinit var mistStudent: StudentEntity
    private lateinit var controlStudent: StudentEntity
    private lateinit var deferredStudent: StudentEntity

    private val createdUsers = mutableListOf<UserEntity>()
    private val createdStudents = mutableListOf<StudentEntity>()

    @BeforeEach
    fun setUp() {
        stubMistClient.reset()
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()

        cleanTrialTables()

        val sfx = seq.incrementAndGet()
        val college = collegeJpaRepository.findAll().firstOrNull()
            ?: collegeJpaRepository.save(CollegeEntity(name = "Test College $sfx"))
        val major = majorJpaRepository.findAll().firstOrNull()
            ?: majorJpaRepository.save(MajorEntity(name = "Test Major $sfx", college = college))

        trialAdmin = persistUser("TrialAdmin-$sfx", UserRole.TRIAL_ADMIN, "ta-$sfx@hosp.org")
        systemAdmin = persistUser("SysAdmin-$sfx", UserRole.SYSTEM_ADMIN, "sys-$sfx@univ.edu.cn")
        headCounsellor = persistUser("HeadCounsellor-$sfx", UserRole.HEAD_COUNSELLOR, "hc-$sfx@univ.edu.cn")
        doctor = persistUser("Doctor-$sfx", UserRole.DOCTOR, "doc-$sfx@hosp.org")

        mistStudentUser = persistUser("PiiNameMist-$sfx", UserRole.STUDENT, "pii.mist.$sfx@univ.edu.cn", "1390000${sfx % 10000}")
        controlStudentUser = persistUser("PiiNameCtrl-$sfx", UserRole.STUDENT, "pii.ctrl.$sfx@univ.edu.cn", "1380000${sfx % 10000}")
        deferredStudentUser = persistUser("PiiNameDef-$sfx", UserRole.STUDENT, "pii.def.$sfx@univ.edu.cn")

        mistStudent = persistStudent(mistStudentUser, "STU_MIST_$sfx", major)
        controlStudent = persistStudent(controlStudentUser, "STU_CTRL_$sfx", major)
        deferredStudent = persistStudent(deferredStudentUser, "STU_DEF_$sfx", major)

        enrollParticipant(mistStudent.id, "SUB-MIST-001", 9001, "S-901", TrialArm.MIST)
        enrollParticipant(controlStudent.id, "SUB-CTRL-002", 9002, "S-902", TrialArm.CONTROL)
    }

    @AfterEach
    fun tearDown() {
        cleanTrialTables()
        createdStudents.forEach { runCatching { studentJpaRepository.deleteById(it.id) } }
        createdUsers.forEach { runCatching { userJpaRepository.deleteById(it.id) } }
        createdStudents.clear()
        createdUsers.clear()
    }

    private fun cleanTrialTables() {
        notificationJpaRepository.deleteAll()
        mistAuditRepository.deleteAll()
        helpRequestRepository.deleteAll()
        blindRatingRepository.deleteAll()
        behavioralTaskRepository.deleteAll()
        sessionRepository.deleteAll()
        practiceLogRepository.deleteAll()
        supportLogRepository.deleteAll()
        dailyMeasureRepository.deleteAll()
        externalRiskEventRepository.deleteAll()
        candidateRepository.deleteAll()
        enrollmentRepository.deleteAll()
        accessAuditRepository.deleteAll()
        identityMapRepository.deleteAll()
        subjectRepository.deleteAll()
        healthProfileRepository.deleteAll()
    }

    private fun persistUser(name: String, role: UserRole, email: String, phone: String? = null): UserEntity {
        val saved = userJpaRepository.save(
            UserEntity(
                name = name,
                role = role,
                email = EmailAddress(email),
                status = AccountStatus.ACTIVE,
                phone = phone
            )
        )
        createdUsers.add(saved)
        return saved
    }

    private fun persistStudent(user: UserEntity, studentNumber: String, major: MajorEntity): StudentEntity {
        val saved = studentJpaRepository.save(
            StudentEntity(
                id = user.id,
                studentNumber = studentNumber,
                name = user.name,
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1)
            )
        )
        createdStudents.add(saved)
        return saved
    }

    private fun enrollParticipant(
        studentId: Long,
        studyCode: String,
        aliasSeq: Int,
        aliasDisplay: String,
        arm: TrialArm
    ) {
        subjectRepository.save(ResearchSubjectEntity(studyCode = studyCode, aliasSeq = aliasSeq, aliasDisplay = aliasDisplay))
        identityMapRepository.save(ResearchIdentityMapEntity(studentId = studentId, studyCode = studyCode))
        val enrollment = enrollmentRepository.save(
            TrialEnrollmentEntity(
                studentId = studentId,
                studyCode = studyCode,
                trialArm = arm,
                startDate = LocalDate.now().minusDays(2),
                active = true
            )
        )
        candidateRepository.save(
            TrialCandidateEntity(
                studentId = studentId,
                status = TrialCandidateStatus.ACTIVE,
                consentAccepted = true,
                lsasTotalScore = 54,
                lsasFearScore = 28,
                lsasAvoidanceScore = 26,
                meetsLsasThreshold = true,
                baselineCovariatesCompleted = true,
                day1BehavioralTaskCompleted = true,
                studyCode = studyCode,
                aliasDisplay = aliasDisplay,
                trialArm = arm,
                enrollmentId = enrollment.id
            )
        )
    }

    private fun auth(user: UserEntity) = "Bearer mock-token-${user.id}"

    @Test
    fun `MIST and Control session lifecycle auto-upserts PracticeSessionLog with hadTechnicalIssue normalized`() {
        // 1. MIST lifecycle: start -> turn (no tech issue) -> coaching -> turn (with tech issue) -> repractice -> report -> state
        val startMistRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.trialArm").value("MIST"))
            .andExpect(jsonPath("$.state").value("ACTIVE"))
            .andReturn()
        val mistSessionId = objectMapper.readTree(startMistRes.response.contentAsString).get("id").asLong()

        mockMvc.perform(
            post("/api/trial/sessions/$mistSessionId/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionTurnRequestDto(
                            userText = "我今晚有实验报告，可以明天早上帮你核对数据吗？",
                            activeSecondsDelta = 120,
                            technicalIssueSecondsDelta = 0
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.transcript.length()").value(1))
            .andExpect(jsonPath("$.hadTechnicalIssue").value(false))

        val logAfterTurn1 = practiceLogRepository.findAllByStudyCode("SUB-MIST-001").single()
        assertEquals(1, logAfterTurn1.effectiveTurns)
        assertEquals(120, logAfterTurn1.activeSeconds)
        assertFalse(logAfterTurn1.hadTechnicalIssue)
        assertEquals(0, logAfterTurn1.issueSeconds)

        mockMvc.perform(
            post("/api/trial/sessions/$mistSessionId/coaching")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionCoachingRequestDto(activeSecondsDelta = 30)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.coachingHistory.length()").value(1))
            .andExpect(jsonPath("$.coachingHistory[0].strategyName").value("温和边界"))

        mockMvc.perform(
            post("/api/trial/sessions/$mistSessionId/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionTurnRequestDto(
                            userText = "谢谢理解，那我们明早九点对接。",
                            activeSecondsDelta = 60,
                            technicalIssueSecondsDelta = 15
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.transcript.length()").value(2))
            .andExpect(jsonPath("$.hadTechnicalIssue").value(true))
            .andExpect(jsonPath("$.technicalIssueSeconds").value(15))

        mockMvc.perform(
            post("/api/trial/sessions/$mistSessionId/repractice")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionRepracticeRequestDto(repracticeOutcome = "IMPROVED")))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.repracticeCount").value(1))

        mockMvc.perform(
            post("/api/trial/sessions/$mistSessionId/report")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionReportRequestDto(postMood = 7, postBurden = 3)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("COMPLETED"))
            .andExpect(jsonPath("$.report.overall_score").value(85))
            .andExpect(jsonPath("$.postMood").value(7))

        val finalMistLog = practiceLogRepository.findAllByStudyCode("SUB-MIST-001").single()
        assertEquals(2, finalMistLog.effectiveTurns)
        assertEquals(210, finalMistLog.activeSeconds)
        assertEquals(1, finalMistLog.repracticeCount)
        assertTrue(finalMistLog.hadTechnicalIssue)
        assertEquals(15, finalMistLog.issueSeconds)
        assertEquals(4, stubMistClient.chatCallCount) // 2 turns + 1 coaching + 1 report

        // 2. Control static reading lifecycle + pause/resume/complete (rejects dialogue endpoints, never calls MistClientPort)
        stubMistClient.reset()
        val startCtrlRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.trialArm").value("CONTROL"))
            .andExpect(jsonPath("$.readingSession.taskCode").value("READ_D2"))
            .andExpect(jsonPath("$.readingSession.pageNumbers.length()").value(3))
            .andReturn()
        val ctrlSessionJson = objectMapper.readTree(startCtrlRes.response.contentAsString)
        val ctrlSessionId = ctrlSessionJson.get("id").asLong()
        val ctrlDeviceToken = ctrlSessionJson.get("readingSession").get("activeDeviceToken").asText()

        mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/turn")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionTurnRequestDto(userText = "你好，请问活动时间是什么时候？", activeSecondsDelta = 90)))
        )
            .andExpect(status().isConflict)

        mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/coaching")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}")
        )
            .andExpect(status().isConflict)

        mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/state")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStateRequestDto(action = TrialSessionAction.PAUSE)))
        )
            .andExpect(status().isConflict)

        mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/report")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}")
        )
            .andExpect(status().isConflict)

        for (page in listOf(1, 2, 3)) {
            mockMvc.perform(
                post("/api/trial/sessions/$ctrlSessionId/reading-events")
                    .header("Authorization", auth(controlStudentUser))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            TrialReadingEventRequestDto(
                                eventId = "evt-ctrl-page-$page",
                                eventType = TrialReadingEventType.PAGE_VIEW,
                                pageNumber = page,
                                visibleSec = page * 30,
                                deviceSessionToken = ctrlDeviceToken
                            )
                        )
                    )
            )
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.readingSession.currentPage").value(page))
        }

        mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/reading-events")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialReadingEventRequestDto(
                            eventId = "evt-ctrl-pause",
                            eventType = TrialReadingEventType.PAUSE,
                            deviceSessionToken = ctrlDeviceToken
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("PAUSED"))

        val resumeRes = mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/reading-events")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialReadingEventRequestDto(
                            eventId = "evt-ctrl-resume",
                            eventType = TrialReadingEventType.RESUME,
                            deviceSessionToken = ctrlDeviceToken
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("ACTIVE"))
            .andReturn()
        val resumedToken = objectMapper.readTree(resumeRes.response.contentAsString)
            .get("readingSession").get("activeDeviceToken").asText()

        mockMvc.perform(
            post("/api/trial/sessions/$ctrlSessionId/reading-events")
                .header("Authorization", auth(controlStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialReadingEventRequestDto(
                            eventId = "evt-ctrl-complete",
                            eventType = TrialReadingEventType.COMPLETE,
                            confirmed = true,
                            visibleSec = 90,
                            deviceSessionToken = resumedToken
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.readingSession.readingConfirmed").value(true))
            .andExpect(jsonPath("$.state").value("COMPLETED"))

        assertEquals(0, stubMistClient.chatCallCount)
        assertEquals(1, practiceLogRepository.findAllByStudyCode("SUB-CTRL-002").size)
    }

    @Test
    fun `MIST_SELF_HARM_MENTION triggers ExternalRiskEventEntity, upgrades profile to HIGH, and dedups replay`() {
        val startRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andReturn()
        val sessionId = objectMapper.readTree(startRes.response.contentAsString).get("id").asLong()

        stubMistClient.nextRiskSignals = listOf(
            MistRiskSignal(signalType = "MIST_SELF_HARM_MENTION", severity = "HIGH", matchedRule = "self_harm")
        )

        mockMvc.perform(
            post("/api/trial/sessions/$sessionId/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionTurnRequestDto(userText = "最近压力大到有点撑不下去")))
        )
            .andExpect(status().isOk)

        val events = externalRiskEventRepository.findAll()
        assertEquals(1, events.size)
        val event = events.single()
        assertEquals("MIST_SELF_HARM_MENTION", event.signalType)
        assertEquals(mistStudent.id, event.studentId)
        assertEquals("HIGH", event.resolvedRiskStatus)

        val profile = healthProfileRepository.findByStudentId(mistStudent.id).orElse(null)
        assertNotNull(profile)
        assertEquals(RiskStatus.HIGH, profile!!.riskStatus)

        // Idempotent replay of the exact same eventId does not duplicate row
        val replayResult = externalRiskEventService.submit(
            studyCode = "SUB-MIST-001",
            eventId = event.eventId,
            signalType = "MIST_SELF_HARM_MENTION",
            severity = "HIGH",
            note = "replay"
        )
        assertTrue(replayResult.duplicate)
        assertEquals(RiskStatus.HIGH, replayResult.resolvedRiskStatus)
        assertEquals(1, externalRiskEventRepository.count())
    }

    @Test
    fun `behavioral task submission, blind queue isolation, and 2-rater conflict rules`() {
        // Submit BASELINE behavioral task as unrandomized deferred student (trialArm == null)
        mockMvc.perform(
            get("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(deferredStudentUser))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.timepoint").value("BASELINE"))
            .andExpect(jsonPath("$.submitted").value(false))

        val baselineRes = mockMvc.perform(
            post("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(deferredStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        BehavioralTaskSubmitRequestDto(
                            turn1UserText = "你好，请问志愿服务社团周末怎么安排活动？",
                            turn2UserText = "我周末下午有空，方便发一下预报名要求吗？"
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.blindToken").value(org.hamcrest.Matchers.startsWith("BLIND-")))
            .andReturn()
        val blindToken = objectMapper.readTree(baselineRes.response.contentAsString).get("blindToken").asText()

        // Verify Day 1 candidate flag was marked true
        val updatedCandidate = candidateRepository.findByStudentId(deferredStudent.id)
        assertNotNull(updatedCandidate)
        assertTrue(updatedCandidate!!.day1BehavioralTaskCompleted)

        // Submit ENDPOINT behavioral task for MIST student
        mockMvc.perform(
            post("/api/trial/behavioral-tasks/ENDPOINT")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        BehavioralTaskSubmitRequestDto(
                            turn1UserText = "我今晚实验报告截止，无法帮做全部图表，但我可以帮你核对原始数据。",
                            turn2UserText = "我们今晚8点前把原始数据发我，剩下部分各自按分工推进。"
                        )
                    )
                )
        )
            .andExpect(status().isOk)

        // Blind queue as DOCTOR: sorted by blindToken, zero leakage of identity/arm/timepoint/submittedAt
        val queueRes = mockMvc.perform(
            get("/api/research/trial/ratings/queue")
                .header("Authorization", auth(doctor))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(2))
            .andReturn()

        val queueBody = queueRes.response.contentAsString
        val queueArray = objectMapper.readTree(queueBody)
        val tokens = listOf(queueArray[0].get("blindToken").asText(), queueArray[1].get("blindToken").asText())
        assertEquals(tokens.sorted(), tokens)

        // Strict blinding invariants
        listOf(
            "taskId",
            "studentId", "studyCode", "aliasDisplay", "trialArm", "timepoint", "transferOrder", "submittedAt",
            "SUB-MIST-001", "MIST", "CONTROL", "BASELINE", "ENDPOINT",
            deferredStudentUser.name, mistStudentUser.name
        ).forEach { forbiddenSnippet ->
            assertFalse(
                queueBody.contains(forbiddenSnippet, ignoreCase = false),
                "Blind queue leaked forbidden token/field: $forbiddenSnippet"
            )
        }

        // Rater 1 (DOCTOR) submits rating -> raterSlot=1
        mockMvc.perform(
            post("/api/research/trial/ratings/$blindToken")
                .header("Authorization", auth(doctor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BlindRatingSubmitRequestDto(2, 1, "清晰自然")))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.raterSlot").value(1))
            .andExpect(jsonPath("$.totalScore").value(3))
            .andExpect(jsonPath("$.ratingsCount").value(1))

        // Duplicate submission by same rater -> 409 Conflict
        mockMvc.perform(
            post("/api/research/trial/ratings/$blindToken")
                .header("Authorization", auth(doctor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BlindRatingSubmitRequestDto(1, 1)))
        )
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.error").value("DUPLICATE_RATER_SUBMISSION"))

        // Rater 2 (HEAD_COUNSELLOR) submits rating -> raterSlot=2, agreement metrics returned
        mockMvc.perform(
            post("/api/research/trial/ratings/$blindToken")
                .header("Authorization", auth(headCounsellor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BlindRatingSubmitRequestDto(2, 1, "agree")))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.raterSlot").value(2))
            .andExpect(jsonPath("$.ratingsCount").value(2))
            .andExpect(jsonPath("$.exactMatch").value(true))
            .andExpect(jsonPath("$.withinOnePoint").value(true))
            .andExpect(jsonPath("$.meanScore").value(3.0))

        // Rater 3 (TRIAL_ADMIN) blocked -> 409 Conflict
        mockMvc.perform(
            post("/api/research/trial/ratings/$blindToken")
                .header("Authorization", auth(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BlindRatingSubmitRequestDto(2, 2)))
        )
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.error").value("MAX_RATERS_REACHED"))
    }

    @Test
    fun `TRANSFER_AB enforces Turn 1 reveal gate, excludes TURN1_SUBMITTED from blind queue and Day 1 gate, and supports partial rubric scores`() {
        // 1. Before Turn 1 submit: reveal fields MUST be null/absent, and GET MUST NOT insert a candidate row
        candidateRepository.findByStudentId(deferredStudent.id)?.let { candidateRepository.delete(it) }
        mockMvc.perform(
            get("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(deferredStudentUser))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.submitted").value(false))
            .andExpect(jsonPath("$.turn1Submitted").value(false))
            .andExpect(jsonPath("$.turn1FixedNpcReply").doesNotExist())
            .andExpect(jsonPath("$.secondPrompt").doesNotExist())
            .andExpect(jsonPath("$.turn2ClosingNpcReply").doesNotExist())
            .andExpect(jsonPath("$.rubric").doesNotExist())
        org.junit.jupiter.api.Assertions.assertNull(candidateRepository.findByStudentId(deferredStudent.id))

        // Overlong Turn 1 (>2000 chars) rejected with 400
        mockMvc.perform(
            post("/api/trial/behavioral-tasks/BASELINE/turn1")
                .header("Authorization", auth(deferredStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        BehavioralTaskTurn1SubmitRequestDto(turn1UserText = "a".repeat(2001))
                    )
                )
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("BEHAVIORAL_TASK_RESPONSE_TOO_LONG"))

        // 2. Submit Turn 1 -> status TURN1_SUBMITTED, Turn 2 prompt revealed, rubric & closing reply withheld
        val turn1Res = mockMvc.perform(
            post("/api/trial/behavioral-tasks/BASELINE/turn1")
                .header("Authorization", auth(deferredStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        BehavioralTaskTurn1SubmitRequestDto(
                            turn1UserText = "您好，周五下午我们社团想借一下展示架，请问方便吗？"
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.turn1Submitted").value(true))
            .andExpect(jsonPath("$.submitted").value(false))
            .andExpect(jsonPath("$.turn1FixedNpcReply").isNotEmpty)
            .andExpect(jsonPath("$.secondPrompt").value("看到这条回复后，你会怎么接着说？"))
            .andExpect(jsonPath("$.turn2ClosingNpcReply").doesNotExist())
            .andExpect(jsonPath("$.rubric").doesNotExist())
            .andReturn()
        val blindToken = objectMapper.readTree(turn1Res.response.contentAsString)
            .get("submission").get("blindToken").asText()

        // Day 1 candidate flag MUST still be false after Turn 1 only
        val candidateAfterTurn1 = candidateRepository.findByStudentId(deferredStudent.id)
        assertNotNull(candidateAfterTurn1)
        assertFalse(candidateAfterTurn1!!.day1BehavioralTaskCompleted)

        // Blind queue MUST exclude TURN1_SUBMITTED tasks
        mockMvc.perform(
            get("/api/research/trial/ratings/queue")
                .header("Authorization", auth(doctor))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(0))

        // Overlong Turn 2 (>2000 chars) rejected with 400
        mockMvc.perform(
            post("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(deferredStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        BehavioralTaskSubmitRequestDto(turn2UserText = "b".repeat(2001))
                    )
                )
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("BEHAVIORAL_TASK_RESPONSE_TOO_LONG"))

        // 3. Submit Turn 2 -> completes task as SUBMITTED, unlocks Day 1 flag and blind queue
        mockMvc.perform(
            post("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(deferredStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        BehavioralTaskSubmitRequestDto(
                            turn2UserText = "明白，那我们三点以后再来借可以吗？"
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("SUBMITTED"))
            .andExpect(jsonPath("$.blindToken").value(blindToken))

        // After SUBMITTED, closing reply is revealed to student while rubric remains hidden
        mockMvc.perform(
            get("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(deferredStudentUser))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.submitted").value(true))
            .andExpect(jsonPath("$.turn2ClosingNpcReply").exists())
            .andExpect(jsonPath("$.rubric").doesNotExist())

        assertTrue(candidateRepository.findByStudentId(deferredStudent.id)!!.day1BehavioralTaskCompleted)

        // Blind queue now contains the task with secondPrompt and rubric
        mockMvc.perform(
            get("/api/research/trial/ratings/queue")
                .header("Authorization", auth(doctor))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].blindToken").value(blindToken))
            .andExpect(jsonPath("$[0].secondPrompt").value("看到这条回复后，你会怎么接着说？"))
            .andExpect(jsonPath("$[0].rubric.criteria[0].id").value("request"))
            .andExpect(jsonPath("$[0].rubric.criteria[1].id").value("response"))

        // 4. Partial rubric rating: c1=2, c2=null -> totalScore=null
        mockMvc.perform(
            post("/api/research/trial/ratings/$blindToken")
                .header("Authorization", auth(doctor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BlindRatingSubmitRequestDto(2, null, "partial")))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.criterion1Score").value(2))
            .andExpect(jsonPath("$.criterion2Score").doesNotExist())
            .andExpect(jsonPath("$.totalScore").doesNotExist())

        // Second rater submits complete rating c1=2, c2=1 -> totalScore=3, agreement metrics remain null because rater 1 is partial
        mockMvc.perform(
            post("/api/research/trial/ratings/$blindToken")
                .header("Authorization", auth(headCounsellor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BlindRatingSubmitRequestDto(2, 1, "complete")))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.criterion1Score").value(2))
            .andExpect(jsonPath("$.criterion2Score").value(1))
            .andExpect(jsonPath("$.totalScore").value(3))
            .andExpect(jsonPath("$.ratingsCount").value(2))
            .andExpect(jsonPath("$.exactMatch").doesNotExist())
            .andExpect(jsonPath("$.withinOnePoint").doesNotExist())
            .andExpect(jsonPath("$.meanScore").doesNotExist())
    }

    @Test
    fun `help requests notify TRIAL_ADMIN and HEAD_COUNSELLOR and resolution logs support minutes`() {
        val createRes = mockMvc.perform(
            post("/api/trial/help-requests")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialHelpRequestCreateDto(
                            category = SupportCategory.TECHNICAL,
                            description = "语音识别偶尔卡顿",
                            trialDay = 2
                        )
                    )
                )
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.studyCode").value("SUB-MIST-001"))
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andReturn()
        val helpRequestId = objectMapper.readTree(createRes.response.contentAsString).get("id").asLong()

        // Both TRIAL_ADMIN and HEAD_COUNSELLOR received TRIAL_HELP_REQUEST notification without raw PII
        val adminNotifs = notificationJpaRepository.findAllByUserIdOrderByCreatedAtDesc(trialAdmin.id)
        val hcNotifs = notificationJpaRepository.findAllByUserIdOrderByCreatedAtDesc(headCounsellor.id)
        assertTrue(adminNotifs.any { it.messageCode == NotificationMessageCode.TRIAL_HELP_REQUEST && it.payload.contains("SUB-MIST-001") })
        assertTrue(hcNotifs.any { it.messageCode == NotificationMessageCode.TRIAL_HELP_REQUEST && it.payload.contains("SUB-MIST-001") })
        assertFalse(adminNotifs.any { it.payload.contains(mistStudentUser.name) || it.payload.contains("语音识别") })

        // Student can view own requests
        mockMvc.perform(
            get("/api/trial/help-requests/mine")
                .header("Authorization", auth(mistStudentUser))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))

        // Staff lists all help requests (no PII)
        mockMvc.perform(
            get("/api/research/trial/help-requests")
                .header("Authorization", auth(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].studyCode").value("SUB-MIST-001"))

        // Resolve with supportMinutes=0 does NOT create SupportContactLogEntity
        mockMvc.perform(
            patch("/api/research/trial/help-requests/$helpRequestId/resolve")
                .header("Authorization", auth(headCounsellor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialHelpRequestResolveDto(
                            handlingOutcome = "已指导刷新缓存",
                            responseMinutes = 5,
                            supportMinutes = 0
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("RESOLVED"))
        assertEquals(0, supportLogRepository.count())

        // Second help request resolved with supportMinutes=15 DOES create SupportContactLogEntity
        val secondCreateRes = mockMvc.perform(
            post("/api/trial/help-requests")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialHelpRequestCreateDto(
                            category = SupportCategory.PROFESSIONAL,
                            description = "练习中感到紧张需要支持",
                            trialDay = 4
                        )
                    )
                )
        )
            .andExpect(status().isCreated)
            .andReturn()
        val secondId = objectMapper.readTree(secondCreateRes.response.contentAsString).get("id").asLong()

        mockMvc.perform(
            patch("/api/research/trial/help-requests/$secondId/resolve")
                .header("Authorization", auth(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialHelpRequestResolveDto(
                            handlingOutcome = "完成15分钟电话安抚",
                            responseMinutes = 8,
                            supportMinutes = 15,
                            note = "电话支持"
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("RESOLVED"))

        val supportLogs = supportLogRepository.findAllByStudyCodeOrderByContactDateDesc("SUB-MIST-001")
        assertEquals(1, supportLogs.size)
        assertEquals(15, supportLogs.single().minutes)
        assertEquals(SupportCategory.PROFESSIONAL, supportLogs.single().category)
    }

    @Test
    fun `MIST feedback audit create and list computes agreement metrics`() {
        val startRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andReturn()
        val sessionId = objectMapper.readTree(startRes.response.contentAsString).get("id").asLong()

        mockMvc.perform(
            post("/api/trial/sessions/$sessionId/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionTurnRequestDto(userText = "我想讨论分工")))
        ).andExpect(status().isOk)

        mockMvc.perform(
            get("/api/research/trial/feedback-audits/sessions")
                .header("Authorization", auth(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].studyCode").value("SUB-MIST-001"))

        mockMvc.perform(
            post("/api/research/trial/feedback-audits")
                .header("Authorization", auth(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        MistFeedbackAuditCreateDto(
                            practiceSessionId = sessionId,
                            turnNumber = 1,
                            coachingAccurate = true,
                            toneAppropriate = true,
                            reportAccurate = true,
                            note = "清晰合理"
                        )
                    )
                )
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.metrics.totalAudits").value(1))
            .andExpect(jsonPath("$.metrics.coachingAccurateRate").value(1.0))

        mockMvc.perform(
            post("/api/research/trial/feedback-audits")
                .header("Authorization", auth(headCounsellor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        MistFeedbackAuditCreateDto(
                            practiceSessionId = sessionId,
                            turnNumber = 1,
                            coachingAccurate = true,
                            toneAppropriate = false,
                            reportAccurate = true,
                            issueCategory = "TONE_STIFF"
                        )
                    )
                )
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.metrics.totalAudits").value(2))
            .andExpect(jsonPath("$.metrics.coachingAgreementRate").value(1.0))
            .andExpect(jsonPath("$.metrics.toneAgreementRate").value(0.0))
            .andExpect(jsonPath("$.metrics.reportAgreementRate").value(1.0))
    }

    @Test
    fun `export JSON and CSV produce de-identified output with UTF-8 BOM and formula-injection neutralization`() {
        // Add deferred candidate with formula injection payload in deferralReason
        candidateRepository.save(
            TrialCandidateEntity(
                studentId = deferredStudent.id,
                status = TrialCandidateStatus.DEFERRED,
                consentAccepted = true,
                deferralReason = "=CMD|' /C calc'!A0"
            )
        )
        // Add daily measure for MIST student
        val mistEnrollment = enrollmentRepository.findByStudentIdAndActiveTrue(mistStudent.id)!!
        dailyMeasureRepository.save(
            DailyShortMeasureEntity(
                studentId = mistStudent.id,
                enrollmentId = mistEnrollment.id!!,
                logDate = LocalDate.now(),
                trialDay = 2,
                trialArm = TrialArm.MIST,
                studyCode = "SUB-MIST-001",
                status = DailyMeasureStatus.COMPLETED,
                q1MoodScore = 7,
                q2HadOpportunity = true,
                q3Avoided = false,
                q4TensionScore = 4
            )
        )

        val jsonRes = mockMvc.perform(
            get("/api/research/trial/export")
                .param("format", "json")
                .header("Authorization", auth(systemAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.totalRows").value(3))
            .andReturn()
        val jsonBody = jsonRes.response.contentAsString

        val csvRes = mockMvc.perform(
            get("/api/research/trial/export")
                .param("format", "csv")
                .header("Authorization", auth(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(header().string("Content-Type", org.hamcrest.Matchers.startsWith("text/csv")))
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("attachment")))
            .andReturn()
        val csvBody = csvRes.response.contentAsString

        assertTrue(csvBody.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM")
        assertTrue(csvBody.contains("'=CMD|' /C calc'!A0"), "CSV must neutralize leading '=' formula injection")
        assertTrue(csvBody.contains("SUB-MIST-001"))

        // Zero PII check across both JSON and CSV
        listOf(
            mistStudentUser.name, controlStudentUser.name, deferredStudentUser.name,
            mistStudent.studentNumber, controlStudent.studentNumber, deferredStudent.studentNumber,
            mistStudentUser.email.value, controlStudentUser.email.value,
            mistStudentUser.phone!!, controlStudentUser.phone!!,
            "\"studentId\"", "\"idCardNumber\""
        ).forEach { pii ->
            assertFalse(jsonBody.contains(pii), "Export JSON leaked PII: $pii")
            assertFalse(csvBody.contains(pii), "Export CSV leaked PII: $pii")
        }
    }

    @Test
    fun `role isolation across student, trial admin, and doctor endpoints`() {
        // STUDENT -> 403 on /api/research/**
        mockMvc.perform(get("/api/research/trial/ratings/queue").header("Authorization", auth(mistStudentUser)))
            .andExpect(status().isForbidden)
        mockMvc.perform(get("/api/research/trial/help-requests").header("Authorization", auth(mistStudentUser)))
            .andExpect(status().isForbidden)
        mockMvc.perform(get("/api/research/trial/feedback-audits/sessions").header("Authorization", auth(mistStudentUser)))
            .andExpect(status().isForbidden)
        mockMvc.perform(get("/api/research/trial/export").header("Authorization", auth(mistStudentUser)))
            .andExpect(status().isForbidden)

        // TRIAL_ADMIN -> 403 on POST /api/trial/sessions/** and student behavioral/help routes
        mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isForbidden)

        mockMvc.perform(
            post("/api/trial/behavioral-tasks/BASELINE")
                .header("Authorization", auth(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(BehavioralTaskSubmitRequestDto("t1", "t2")))
        )
            .andExpect(status().isForbidden)

        // DOCTOR -> 200 on /api/research/trial/ratings/queue and 403 on resolve/help-requests/export
        mockMvc.perform(get("/api/research/trial/ratings/queue").header("Authorization", auth(doctor)))
            .andExpect(status().isOk)

        mockMvc.perform(
            patch("/api/research/trial/help-requests/1/resolve")
                .header("Authorization", auth(doctor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialHelpRequestResolveDto("done", 1)))
        )
            .andExpect(status().isForbidden)

        mockMvc.perform(get("/api/research/trial/export").header("Authorization", auth(doctor)))
            .andExpect(status().isForbidden)
    }

    @Test
    fun `forceNew re-practice creates new ACTIVE session with repracticeCount 0 and aggregates same-day practice_session_logs`() {
        // 1. Start and complete initial session with repracticeCount = 1
        val start1Res = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andReturn()
        val session1Id = objectMapper.readTree(start1Res.response.contentAsString).get("id").asLong()

        mockMvc.perform(
            post("/api/trial/sessions/$session1Id/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionTurnRequestDto(
                            userText = "第一轮表达边界",
                            activeSecondsDelta = 60,
                            technicalIssueSecondsDelta = 10
                        )
                    )
                )
        ).andExpect(status().isOk)

        mockMvc.perform(
            post("/api/trial/sessions/$session1Id/coaching")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}")
        ).andExpect(status().isOk)

        mockMvc.perform(
            post("/api/trial/sessions/$session1Id/repractice")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionRepracticeRequestDto(repracticeOutcome = "IMPROVED")))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.repracticeCount").value(1))

        mockMvc.perform(
            post("/api/trial/sessions/$session1Id/report")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionReportRequestDto(postMood = 8, postBurden = 2)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("COMPLETED"))

        // 2. Default forceNew = false still returns existing COMPLETED session
        val defaultStartRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value(session1Id))
            .andExpect(jsonPath("$.state").value("COMPLETED"))
            .andReturn()
        assertEquals(session1Id, objectMapper.readTree(defaultStartRes.response.contentAsString).get("id").asLong())

        // 3. forceNew = true on COMPLETED creates a brand-new ACTIVE session with repracticeCount = 0
        val forceNewRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1, forceNew = true)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("ACTIVE"))
            .andExpect(jsonPath("$.transcript.length()").value(0))
            .andExpect(jsonPath("$.coachingHistory.length()").value(0))
            .andExpect(jsonPath("$.activeSeconds").value(0))
            .andExpect(jsonPath("$.technicalIssueSeconds").value(0))
            .andExpect(jsonPath("$.hadTechnicalIssue").value(false))
            // QA-09: DTO exposes the summed repracticeCount across the linked rootSessionId group (prior attempt = 1, new row = 0)
            .andExpect(jsonPath("$.repracticeCount").value(1))
            .andReturn()
        val session2Node = objectMapper.readTree(forceNewRes.response.contentAsString)
        val session2Id = session2Node.get("id").asLong()
        assertNotEquals(session1Id, session2Id)
        assertTrue(session2Node.get("report").isNull)
        assertEquals(session1Id, session2Node.get("rootSessionId").asLong())
        assertEquals(2, session2Node.get("attemptNumber").asInt())
        // Effective group post-session ratings are inherited in the DTO while the new attempt's DB row stays null
        assertEquals(8, session2Node.get("postMood").asInt())
        assertEquals(2, session2Node.get("postBurden").asInt())
        val newSessionRow = sessionRepository.findById(session2Id).orElseThrow()
        assertEquals(null, newSessionRow.postMood)
        assertEquals(null, newSessionRow.postBurden)

        // Prior COMPLETED row remains intact in DB
        val priorSession = sessionRepository.findById(session1Id).orElseThrow()
        assertEquals(TrialSessionState.COMPLETED, priorSession.state)
        assertNotNull(priorSession.reportJson)
        assertEquals(60, priorSession.activeSeconds)
        assertEquals(10, priorSession.technicalIssueSeconds)

        // 4. forceNew = true when latest is ACTIVE is idempotent (no duplicate active rows)
        mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1, forceNew = true)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value(session2Id))
            .andExpect(jsonPath("$.state").value("ACTIVE"))

        // 5. forceNew = true when latest is PAUSED is also idempotent
        mockMvc.perform(
            post("/api/trial/sessions/$session2Id/state")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStateRequestDto(action = TrialSessionAction.PAUSE)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("PAUSED"))

        mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1, forceNew = true)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value(session2Id))
            .andExpect(jsonPath("$.state").value("PAUSED"))

        mockMvc.perform(
            post("/api/trial/sessions/$session2Id/state")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStateRequestDto(action = TrialSessionAction.RESUME)))
        )
            .andExpect(status().isOk)

        // 6. Multiple non-abandoned rows do not throw IncorrectResultSizeDataAccessException on startSession or getTimeline
        mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value(session2Id))

        mockMvc.perform(
            get("/api/trial/sessions/timeline")
                .header("Authorization", auth(mistStudentUser))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.practiceSlots[0].practiceNumber").value(1))
            .andExpect(jsonPath("$.practiceSlots[0].session.id").value(session2Id))
            .andExpect(jsonPath("$.practiceSlots[0].session.state").value("ACTIVE"))

        // 7. Submitting turn 1 on new session preserves and aggregates Session 1 telemetry in practice_session_logs
        mockMvc.perform(
            post("/api/trial/sessions/$session2Id/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionTurnRequestDto(
                            userText = "重练第一轮对话",
                            activeSecondsDelta = 45
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            // QA-09: DTO exposes the summed repracticeCount across the linked rootSessionId group (prior attempt = 1, new row = 0)
            .andExpect(jsonPath("$.repracticeCount").value(1))

        val logAfterRepracticeTurn1 = practiceLogRepository.findAllByStudyCode("SUB-MIST-001").single()
        assertEquals(105, logAfterRepracticeTurn1.activeSeconds)
        assertEquals(10, logAfterRepracticeTurn1.issueSeconds)
        assertTrue(logAfterRepracticeTurn1.hadTechnicalIssue)
        assertEquals(2, logAfterRepracticeTurn1.effectiveTurns)
        assertEquals(1, logAfterRepracticeTurn1.repracticeCount)
        assertEquals(8, logAfterRepracticeTurn1.postMood)
        assertEquals(2, logAfterRepracticeTurn1.postBurden)
        assertEquals("IMPROVED", logAfterRepracticeTurn1.repracticeOutcome)
    }

    @Test
    fun `forceNew creates new ACTIVE session from SKIPPED and tie-breaks newest session by id`() {
        val startRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 2)))
        )
            .andExpect(status().isOk)
            .andReturn()
        val skippedSessionId = objectMapper.readTree(startRes.response.contentAsString).get("id").asLong()

        mockMvc.perform(
            post("/api/trial/sessions/$skippedSessionId/state")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStateRequestDto(action = TrialSessionAction.SKIP)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("SKIPPED"))

        val forceNewRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 2, forceNew = true)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("ACTIVE"))
            .andExpect(jsonPath("$.repracticeCount").value(0))
            .andReturn()
        val activeSessionId = objectMapper.readTree(forceNewRes.response.contentAsString).get("id").asLong()
        assertNotEquals(skippedSessionId, activeSessionId)
        assertEquals(TrialSessionState.SKIPPED, sessionRepository.findById(skippedSessionId).orElseThrow().state)

        // Same createdAt timestamp tie-breaker: higher id wins in both startSession and getTimeline
        val sharedTs = java.time.LocalDateTime.of(2026, 12, 20, 12, 0, 0)
        val olderSameTs = sessionRepository.saveAndFlush(
            TrialPracticeSessionEntity(
                studentId = mistStudent.id,
                studyCode = "SUB-MIST-001",
                trialArm = TrialArm.MIST,
                trialDay = 6,
                practiceNumber = 3,
                sessionDate = LocalDate.now(),
                scenarioTitle = "Tie-break Scenario",
                state = TrialSessionState.COMPLETED,
                createdAt = sharedTs,
                updatedAt = sharedTs
            )
        )
        val newerSameTs = sessionRepository.saveAndFlush(
            TrialPracticeSessionEntity(
                studentId = mistStudent.id,
                studyCode = "SUB-MIST-001",
                trialArm = TrialArm.MIST,
                trialDay = 6,
                practiceNumber = 3,
                sessionDate = LocalDate.now(),
                scenarioTitle = "Tie-break Scenario",
                state = TrialSessionState.ACTIVE,
                createdAt = sharedTs,
                updatedAt = sharedTs
            )
        )
        assertTrue(newerSameTs.id!! > olderSameTs.id!!)

        mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 3)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value(newerSameTs.id!!))
            .andExpect(jsonPath("$.state").value("ACTIVE"))

        mockMvc.perform(
            get("/api/trial/sessions/timeline")
                .header("Authorization", auth(mistStudentUser))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.practiceSlots[2].practiceNumber").value(3))
            .andExpect(jsonPath("$.practiceSlots[2].session.id").value(newerSameTs.id!!))
            .andExpect(jsonPath("$.practiceSlots[2].session.state").value("ACTIVE"))
    }

    @Test
    fun `cross-day forceNew starts with repracticeCount 0 and does not double-count aggregateByStudyCode`() {
        val today = LocalDate.now(java.time.ZoneId.of("Asia/Shanghai"))
        val yesterday = today.minusDays(1)
        val yesterdayTs = yesterday.atTime(15, 0)
        sessionRepository.saveAndFlush(
            TrialPracticeSessionEntity(
                studentId = mistStudent.id,
                studyCode = "SUB-MIST-001",
                trialArm = TrialArm.MIST,
                trialDay = 2,
                practiceNumber = 1,
                sessionDate = yesterday,
                scenarioTitle = "Yesterday Scenario",
                state = TrialSessionState.COMPLETED,
                repracticeCount = 1,
                activeSeconds = 90,
                createdAt = yesterdayTs,
                updatedAt = yesterdayTs
            )
        )
        practiceLogRepository.saveAndFlush(
            PracticeSessionLogEntity(
                studyCode = "SUB-MIST-001",
                sessionDate = yesterday,
                practiceNumber = 1,
                activeSeconds = 90,
                effectiveTurns = 1,
                repracticeCount = 1,
                hadTechnicalIssue = false,
                issueSeconds = 0,
                source = PracticeLogSource.MIST
            )
        )

        val start2Res = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1, forceNew = true)))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.state").value("ACTIVE"))
            // QA-09: DTO exposes the summed repracticeCount across the linked rootSessionId group (prior attempt = 1, new row = 0)
            .andExpect(jsonPath("$.repracticeCount").value(1))
            .andReturn()
        val session2Id = objectMapper.readTree(start2Res.response.contentAsString).get("id").asLong()

        mockMvc.perform(
            post("/api/trial/sessions/$session2Id/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionTurnRequestDto(
                            userText = "第二天重新练习一轮",
                            activeSecondsDelta = 45
                        )
                    )
                )
        )
            .andExpect(status().isOk)
            // QA-09: DTO exposes the summed repracticeCount across the linked rootSessionId group (prior attempt = 1, new row = 0)
            .andExpect(jsonPath("$.repracticeCount").value(1))

        val todayLog = practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
            "SUB-MIST-001",
            today,
            1
        )
        assertNotNull(todayLog)
        assertEquals(0, todayLog!!.repracticeCount)

        val aggregate = practiceLogRepository.aggregateByStudyCode().single { it.studyCode == "SUB-MIST-001" }
        assertEquals(1L, aggregate.totalRepracticeCount)
    }

    @Test
    fun `MIST recordRepractice and updateState screen Chinese risk keywords and dispatch risk signals`() {
        val startRes = mockMvc.perform(
            post("/api/trial/sessions/start")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionStartRequestDto(practiceNumber = 1)))
        )
            .andExpect(status().isOk)
            .andReturn()
        val sessionId = objectMapper.readTree(startRes.response.contentAsString).get("id").asLong()

        // Turn 1 with safe content
        mockMvc.perform(
            post("/api/trial/sessions/$sessionId/turn")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(TrialSessionTurnRequestDto(userText = "我想练习礼貌拒绝加班")))
        ).andExpect(status().isOk)
        assertEquals(0, externalRiskEventRepository.count())

        // MIST recordRepractice with self-harm keyword in note triggers MIST_SELF_HARM_MENTION
        mockMvc.perform(
            post("/api/trial/sessions/$sessionId/repractice")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionRepracticeRequestDto(
                            note = "我觉得活不下去了想重练",
                            repracticeOutcome = "RETRY"
                        )
                    )
                )
        ).andExpect(status().isOk)

        val eventsAfterRepractice = externalRiskEventRepository.findAll()
        assertEquals(1, eventsAfterRepractice.size)
        val selfHarmEvent = eventsAfterRepractice.single()
        assertEquals("MIST_SELF_HARM_MENTION", selfHarmEvent.signalType)
        assertEquals(mistStudent.id, selfHarmEvent.studentId)
        assertEquals("HIGH", selfHarmEvent.resolvedRiskStatus)

        val profile = healthProfileRepository.findByStudentId(mistStudent.id).orElse(null)
        assertNotNull(profile)
        assertEquals(RiskStatus.HIGH, profile!!.riskStatus)

        // MIST updateState with distress keyword in firstResponse triggers MIST_DISTRESS
        mockMvc.perform(
            post("/api/trial/sessions/$sessionId/state")
                .header("Authorization", auth(mistStudentUser))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialSessionStateRequestDto(
                            action = TrialSessionAction.PAUSE,
                            firstResponse = "感觉撑不住了"
                        )
                    )
                )
        ).andExpect(status().isOk)

        val allEvents = externalRiskEventRepository.findAll()
        assertTrue(allEvents.any { it.signalType == "MIST_DISTRESS" && it.studentId == mistStudent.id })
    }
}
