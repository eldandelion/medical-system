package com.medicalsystem.backend.integration

import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.controller.TrialPracticeLogController
import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestRequest
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.security.MockAuthenticationFilter
import com.medicalsystem.backend.service.TrialPracticeLogService
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext
import org.springframework.http.MediaType
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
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
        "spring.datasource.url=jdbc:h2:mem:trial_practice_log_integration_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class TrialPracticeLogIntegrationTest {

    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var mockAuthenticationFilter: MockAuthenticationFilter

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var researchSubjectRepository: ResearchSubjectRepository

    @Autowired
    private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository

    @Autowired
    private lateinit var supportLogRepository: SupportContactLogJpaRepository

    private lateinit var mockMvc: MockMvc
    private val objectMapper = jacksonObjectMapper().registerModule(JavaTimeModule())
    private val seq = AtomicLong(System.nanoTime())

    private lateinit var trialAdmin: UserEntity
    private lateinit var systemAdmin: UserEntity
    private lateinit var headCounsellor: UserEntity
    private lateinit var teacher: UserEntity
    private lateinit var doctor: UserEntity
    private lateinit var student: UserEntity
    private val createdUsers = mutableListOf<UserEntity>()

    private val day1: LocalDate = LocalDate.of(2025, 3, 1)

    @BeforeEach
    fun setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()

        practiceLogRepository.deleteAll()
        supportLogRepository.deleteAll()
        researchSubjectRepository.deleteAll()

        val sfx = seq.incrementAndGet()
        trialAdmin = persistUser("TrialAdmin-$sfx", UserRole.TRIAL_ADMIN, "ta-log-$sfx@hosp.org")
        systemAdmin = persistUser("SysAdmin-$sfx", UserRole.SYSTEM_ADMIN, "sys-log-$sfx@univ.edu.cn")
        headCounsellor = persistUser("HC-$sfx", UserRole.HEAD_COUNSELLOR, "hc-log-$sfx@univ.edu.cn")
        teacher = persistUser("Teacher-$sfx", UserRole.TEACHER, "teacher-log-$sfx@univ.edu.cn")
        doctor = persistUser("Doctor-$sfx", UserRole.DOCTOR, "doc-log-$sfx@hosp.org")
        student = persistUser("Student-$sfx", UserRole.STUDENT, "stu-log-$sfx@univ.edu.cn")

        researchSubjectRepository.save(
            ResearchSubjectEntity(studyCode = "SUB-001", aliasSeq = 1, aliasDisplay = "S-001")
        )
    }

    @AfterEach
    fun tearDown() {
        practiceLogRepository.deleteAll()
        supportLogRepository.deleteAll()
        researchSubjectRepository.deleteAll()
        createdUsers.forEach { runCatching { userJpaRepository.deleteById(it.id) } }
        createdUsers.clear()
    }

    private fun persistUser(name: String, role: UserRole, email: String): UserEntity {
        val saved = userJpaRepository.save(
            UserEntity(
                name = name,
                role = role,
                email = EmailAddress(email),
                status = AccountStatus.ACTIVE
            )
        )
        createdUsers.add(saved)
        return saved
    }

    private fun authHeader(user: UserEntity) = "Bearer mock-token-${user.id}"

    private fun sampleBulkPayload(studyCode: String = "SUB-001") = objectMapper.writeValueAsString(
        PracticeLogBulkIngestRequest(
            listOf(
                PracticeLogIngestRequest(
                    studyCode = studyCode,
                    sessionDate = day1,
                    practiceNumber = 1,
                    activeSeconds = 600,
                    effectiveTurns = 4,
                    repracticeCount = 0,
                    hadTechnicalIssue = false,
                    issueSeconds = 0,
                    source = PracticeLogSource.MIST
                )
            )
        )
    )

    private fun sampleSupportPayload(studyCode: String = "SUB-001", minutes: Int = 20) = objectMapper.writeValueAsString(
        SupportContactLogRequest(
            studyCode = studyCode,
            contactDate = day1,
            minutes = minutes,
            category = SupportCategory.TECHNICAL,
            note = "Session guidance"
        )
    )

    @Test
    fun `unauthenticated requests return 401 across all trial practice log endpoints`() {
        mockMvc.perform(
            post("/api/research/practice-logs")
                .contentType(MediaType.APPLICATION_JSON)
                .content(sampleBulkPayload())
        )
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_UNAUTHORIZED))

        mockMvc.perform(
            post("/api/research/support-logs")
                .contentType(MediaType.APPLICATION_JSON)
                .content(sampleSupportPayload())
        )
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_UNAUTHORIZED))

        mockMvc.perform(get("/api/research/support-logs/totals").param("studyCode", "SUB-001"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_UNAUTHORIZED))

        mockMvc.perform(get("/api/research/trial/progress"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_UNAUTHORIZED))
    }

    @Test
    fun `role matrix enforces 403 for excluded roles and allows TRIAL_ADMIN and SYSTEM_ADMIN`() {
        listOf(teacher, doctor, student, headCounsellor).forEach { forbiddenUser ->
            mockMvc.perform(
                post("/api/research/practice-logs")
                    .header("Authorization", authHeader(forbiddenUser))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(sampleBulkPayload())
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_ACCESS_DENIED))

            mockMvc.perform(
                post("/api/research/support-logs")
                    .header("Authorization", authHeader(forbiddenUser))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(sampleSupportPayload())
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_ACCESS_DENIED))

            mockMvc.perform(
                get("/api/research/support-logs/totals")
                    .param("studyCode", "SUB-001")
                    .header("Authorization", authHeader(forbiddenUser))
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_ACCESS_DENIED))

            mockMvc.perform(
                get("/api/research/trial/progress")
                    .header("Authorization", authHeader(forbiddenUser))
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialPracticeLogController.ERROR_ACCESS_DENIED))
        }

        listOf(trialAdmin, systemAdmin).forEach { allowedUser ->
            mockMvc.perform(
                post("/api/research/practice-logs")
                    .header("Authorization", authHeader(allowedUser))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(sampleBulkPayload())
            )
                .andExpect(status().isOk)

            mockMvc.perform(
                post("/api/research/support-logs")
                    .header("Authorization", authHeader(allowedUser))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(sampleSupportPayload())
            )
                .andExpect(status().isCreated)

            mockMvc.perform(
                get("/api/research/support-logs/totals")
                    .param("studyCode", "SUB-001")
                    .header("Authorization", authHeader(allowedUser))
            )
                .andExpect(status().isOk)

            mockMvc.perform(
                get("/api/research/trial/progress")
                    .header("Authorization", authHeader(allowedUser))
            )
                .andExpect(status().isOk)
        }
    }

    @Test
    fun `bean validation enforces nested practice-log items, empty logs, support minutes, and blank studyCode`() {
        // practiceNumber=0
        val badPracticeNum = objectMapper.writeValueAsString(
            PracticeLogBulkIngestRequest(
                listOf(
                    PracticeLogIngestRequest(
                        studyCode = "SUB-001",
                        sessionDate = day1,
                        practiceNumber = 0,
                        activeSeconds = 600,
                        effectiveTurns = 4
                    )
                )
            )
        )
        mockMvc.perform(
            post("/api/research/practice-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(badPracticeNum)
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details['logs[0].practiceNumber']").exists())

        // negative activeSeconds
        val negativeActive = objectMapper.writeValueAsString(
            PracticeLogBulkIngestRequest(
                listOf(
                    PracticeLogIngestRequest(
                        studyCode = "SUB-001",
                        sessionDate = day1,
                        practiceNumber = 1,
                        activeSeconds = -5,
                        effectiveTurns = 4
                    )
                )
            )
        )
        mockMvc.perform(
            post("/api/research/practice-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(negativeActive)
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details['logs[0].activeSeconds']").exists())

        // empty logs
        mockMvc.perform(
            post("/api/research/practice-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"logs": []}""")
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details.logs").exists())

        // minutes=0
        mockMvc.perform(
            post("/api/research/support-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(sampleSupportPayload(minutes = 0))
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details.minutes").exists())

        // blank studyCode on /support-logs/totals
        mockMvc.perform(
            get("/api/research/support-logs/totals")
                .param("studyCode", "   ")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogService.ERROR_INVALID_STUDY_CODE))
    }

    @Test
    fun `unknown studyCode returns 404 across practice-logs, support-logs, and support-logs totals`() {
        mockMvc.perform(
            post("/api/research/practice-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(sampleBulkPayload("SUB-UNKNOWN"))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogService.ERROR_RESEARCH_SUBJECT_NOT_FOUND))

        mockMvc.perform(
            post("/api/research/support-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(sampleSupportPayload("SUB-UNKNOWN"))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogService.ERROR_RESEARCH_SUBJECT_NOT_FOUND))

        mockMvc.perform(
            get("/api/research/support-logs/totals")
                .param("studyCode", "SUB-UNKNOWN")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(TrialPracticeLogService.ERROR_RESEARCH_SUBJECT_NOT_FOUND))
    }

    @Test
    fun `upsert idempotency, alias resolution, and totalIssueSeconds in trial progress`() {
        val firstPayload = objectMapper.writeValueAsString(
            PracticeLogBulkIngestRequest(
                listOf(
                    PracticeLogIngestRequest(
                        studyCode = "sub-001",
                        sessionDate = day1,
                        practiceNumber = 1,
                        activeSeconds = 600,
                        effectiveTurns = 4,
                        repracticeCount = 0,
                        hadTechnicalIssue = true,
                        issueSeconds = 45
                    )
                )
            )
        )
        mockMvc.perform(
            post("/api/research/practice-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(firstPayload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.accepted").value(1))
            .andExpect(jsonPath("$.upserted").value(0))

        val updatedPayload = objectMapper.writeValueAsString(
            PracticeLogBulkIngestRequest(
                listOf(
                    PracticeLogIngestRequest(
                        studyCode = "SUB-001",
                        sessionDate = day1,
                        practiceNumber = 1,
                        activeSeconds = 900,
                        effectiveTurns = 6,
                        repracticeCount = 2,
                        hadTechnicalIssue = true,
                        issueSeconds = 90
                    )
                )
            )
        )
        mockMvc.perform(
            post("/api/research/practice-logs")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(updatedPayload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.accepted").value(1))
            .andExpect(jsonPath("$.upserted").value(1))

        mockMvc.perform(
            post("/api/research/support-logs")
                .header("Authorization", authHeader(systemAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(sampleSupportPayload("sub-001", minutes = 25))
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.studyCode").value("SUB-001"))

        mockMvc.perform(
            get("/api/research/support-logs/totals")
                .param("studyCode", "sub-001")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studyCode").value("SUB-001"))
            .andExpect(jsonPath("$.totalMinutes").value(25))
            .andExpect(jsonPath("$.byCategory.TECHNICAL").value(25))
            .andExpect(jsonPath("$.byCategory.length()").value(1))

        mockMvc.perform(
            get("/api/research/trial/progress")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].studyCode").value("SUB-001"))
            .andExpect(jsonPath("$[0].aliasDisplay").value("S-001"))
            .andExpect(jsonPath("$[0].practicesCompleted").value(1))
            .andExpect(jsonPath("$[0].totalActiveMinutes").value(15))
            .andExpect(jsonPath("$[0].totalSupportMinutes").value(25))
            .andExpect(jsonPath("$[0].totalIssueSeconds").value(90))
            .andExpect(jsonPath("$[0].totalEffectiveTurns").value(6))
            .andExpect(jsonPath("$[0].totalRepracticeCount").value(2))
            .andExpect(jsonPath("$[0].flags.hadTechnicalIssue").value(true))
            .andExpect(jsonPath("$[0].flags.extraSupportLogged").value(true))
    }
}

@SpringBootTest(
    properties = [
        "research.enabled=false",
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:trial_practice_log_disabled_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class TrialPracticeLogDisabledIntegrationTest {

    @Autowired
    private lateinit var applicationContext: ApplicationContext

    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var mockAuthenticationFilter: MockAuthenticationFilter

    @Test
    fun `when research enabled is false, trial practice log controller and service are absent and endpoints return 404`() {
        assertTrue(applicationContext.getBeansOfType(TrialPracticeLogController::class.java).isEmpty())
        assertTrue(applicationContext.getBeansOfType(TrialPracticeLogService::class.java).isEmpty())

        val mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()

        mockMvc.perform(
            get("/api/research/trial/progress")
                .header("Authorization", "Bearer mock-token-998")
        ).andExpect(status().isNotFound)
    }
}
