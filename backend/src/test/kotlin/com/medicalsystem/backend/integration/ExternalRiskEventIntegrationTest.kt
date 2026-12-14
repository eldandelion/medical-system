package com.medicalsystem.backend.integration

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.controller.ExternalRiskEventController.ExternalRiskEventRequest
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.HeadCounsellorEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.SchoolDepartmentEntity
import com.medicalsystem.backend.entity.SchoolEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.StudentHealthProfileEntity
import com.medicalsystem.backend.entity.TeacherEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.HeadCounsellorJpaRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
import com.medicalsystem.backend.repository.NotificationJpaRepository
import com.medicalsystem.backend.repository.ReferralJpaRepository
import com.medicalsystem.backend.repository.ResearchAccessAuditRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.SchoolDepartmentJpaRepository
import com.medicalsystem.backend.repository.SchoolJpaRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TeacherJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.security.ExternalApiKeyFilter
import com.medicalsystem.backend.security.MockAuthenticationFilter
import com.medicalsystem.backend.service.ClinicalRiskEvaluator
import com.medicalsystem.backend.service.NotificationService
import com.medicalsystem.backend.service.ReferralService
import com.medicalsystem.backend.service.ResearchSubjectService
import com.medicalsystem.backend.exception.ConflictException
import jakarta.servlet.Filter
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.doThrow
import org.mockito.kotlin.whenever
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.core.annotation.AnnotationAwareOrderComparator
import org.springframework.http.MediaType
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.context.WebApplicationContext
import java.net.URI
import java.time.LocalDate
import java.util.concurrent.atomic.AtomicLong

/**
 * Full-stack MockMvc + H2 JPA integration tests for POST /api/external/risk-events
 * and end-to-end risk elevation, notification, and auto-referral behavior.
 */
@SpringBootTest(
    properties = [
        "medical.external.api-key=test-external-secret",
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:external_risk_integration_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ExternalRiskEventIntegrationTest {

    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var mockAuthenticationFilter: MockAuthenticationFilter

    @Autowired
    private lateinit var externalApiKeyFilter: ExternalApiKeyFilter

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var headCounsellorJpaRepository: HeadCounsellorJpaRepository

    @Autowired
    private lateinit var teacherJpaRepository: TeacherJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Autowired
    private lateinit var studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository

    @Autowired
    private lateinit var schoolJpaRepository: SchoolJpaRepository

    @Autowired
    private lateinit var schoolDepartmentJpaRepository: SchoolDepartmentJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var researchSubjectRepository: ResearchSubjectRepository

    @Autowired
    private lateinit var researchIdentityMapRepository: ResearchIdentityMapRepository

    @Autowired
    private lateinit var researchAccessAuditRepository: ResearchAccessAuditRepository

    @Autowired
    private lateinit var externalRiskEventRepository: ExternalRiskEventRepository

    @Autowired
    private lateinit var referralJpaRepository: ReferralJpaRepository

    @Autowired
    private lateinit var notificationJpaRepository: NotificationJpaRepository

    @Autowired
    private lateinit var researchSubjectService: ResearchSubjectService

    @Autowired
    private lateinit var notificationService: NotificationService

    @Autowired
    private lateinit var clinicalRiskEvaluator: ClinicalRiskEvaluator

    @Autowired
    private lateinit var transactionManager: PlatformTransactionManager

    @MockitoSpyBean
    private lateinit var referralService: ReferralService

    private lateinit var mockMvc: MockMvc
    private val objectMapper = jacksonObjectMapper()
    private val seq = AtomicLong(System.nanoTime())

    private lateinit var hcUser: UserEntity
    private lateinit var teacherUser: UserEntity
    private lateinit var studentUser: UserEntity
    private lateinit var studyCode: String

    companion object {
        private const val VALID_API_KEY = "test-external-secret"
    }

    @BeforeEach
    fun setUp() {
        val sortedFilters = mutableListOf<Filter>(mockAuthenticationFilter, externalApiKeyFilter)
        AnnotationAwareOrderComparator.sort(sortedFilters)
        assertTrue(sortedFilters.first() === externalApiKeyFilter)

        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilters<DefaultMockMvcBuilder>(*sortedFilters.toTypedArray())
            .build()

        // FK-safe per-test cleanup
        notificationJpaRepository.deleteAll()
        referralJpaRepository.deleteAll()
        externalRiskEventRepository.deleteAll()
        researchAccessAuditRepository.deleteAll()
        researchIdentityMapRepository.deleteAll()
        researchSubjectRepository.deleteAll()
        studentHealthProfileJpaRepository.deleteAll()
        studentJpaRepository.deleteAll()
        teacherJpaRepository.deleteAll()
        headCounsellorJpaRepository.deleteAll()
        userJpaRepository.deleteAll()

        val sfx = seq.incrementAndGet()
        val school = schoolJpaRepository.findAll().firstOrNull()
            ?: schoolJpaRepository.save(SchoolEntity(name = "Ext School $sfx"))
        val department = schoolDepartmentJpaRepository.findAll().firstOrNull()
            ?: schoolDepartmentJpaRepository.save(SchoolDepartmentEntity(name = "Ext Dept $sfx", school = school))
        val college = collegeJpaRepository.findAll().firstOrNull()
            ?: collegeJpaRepository.save(CollegeEntity(name = "Ext College $sfx"))
        val major = majorJpaRepository.findAll().firstOrNull()
            ?: majorJpaRepository.save(MajorEntity(name = "Ext Major $sfx", college = college))

        hcUser = userJpaRepository.save(
            UserEntity(
                name = "ExtHC-$sfx",
                role = UserRole.HEAD_COUNSELLOR,
                email = EmailAddress("ext-hc-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1381000${sfx.toString().takeLast(4)}"
            )
        )
        headCounsellorJpaRepository.save(
            HeadCounsellorEntity(
                userId = hcUser.id,
                employeeNumber = "HC-EXT-$sfx",
                schoolId = school.id,
                departmentId = department.id
            )
        )

        teacherUser = userJpaRepository.save(
            UserEntity(
                name = "ExtTeacher-$sfx",
                role = UserRole.TEACHER,
                email = EmailAddress("ext-teacher-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1371000${sfx.toString().takeLast(4)}"
            )
        )
        val teacher = teacherJpaRepository.save(
            TeacherEntity(
                userId = teacherUser.id,
                employeeNumber = "TEA-EXT-$sfx",
                college = college
            )
        )

        studentUser = userJpaRepository.save(
            UserEntity(
                name = "ExtStudent-$sfx",
                role = UserRole.STUDENT,
                email = EmailAddress("ext-stu-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1391000${sfx.toString().takeLast(4)}"
            )
        )
        studentJpaRepository.save(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "STU-EXT-$sfx",
                name = studentUser.name,
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                assignedTeacher = teacher
            )
        )
        studentHealthProfileJpaRepository.save(
            StudentHealthProfileEntity(
                studentId = studentUser.id,
                riskStatus = RiskStatus.LOW
            )
        )

        studyCode = researchSubjectService.enroll(studentUser.id).studyCode
    }

    private fun validRequestJson(
        studyCode: String = this.studyCode,
        eventId: String = "evt-${seq.incrementAndGet()}",
        signalType: String = "MIST_DISTRESS",
        severity: String = "MEDIUM",
        note: String? = "distress signal"
    ): String = objectMapper.writeValueAsString(
        ExternalRiskEventRequest(
            studyCode = studyCode,
            eventId = eventId,
            signalType = signalType,
            severity = severity,
            note = note
        )
    )

    @Test
    fun `missing or wrong API key and path-normalization bypass attempts return 401`() {
        val payload = validRequestJson()

        // Missing X-API-Key
        mockMvc.perform(
            post("/api/external/risk-events")
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        ).andExpect(status().isUnauthorized)

        // Wrong X-API-Key
        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, "wrong-secret")
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        ).andExpect(status().isUnauthorized)

        // Path-normalization bypass attempts without valid X-API-Key
        listOf(
            "/api/external;x=1/risk-events",
            "/api//external/risk-events",
            "/api/./external/risk-events",
            "/api/external"
        ).forEach { path ->
            mockMvc.perform(
                post(URI.create(path))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(payload)
            ).andExpect(status().isUnauthorized)

            mockMvc.perform(
                post(URI.create(path))
                    .header(ExternalApiKeyFilter.API_KEY_HEADER, "wrong-secret")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(payload)
            ).andExpect(status().isUnauthorized)
        }
    }

    @Test
    fun `MockAuthenticationFilter does not interfere with X-API-Key enforcement`() {
        // Bearer tokens without X-API-Key still return 401
        mockMvc.perform(
            post("/api/external/risk-events")
                .header("Authorization", "Bearer teacher_token_zhang")
                .contentType(MediaType.APPLICATION_JSON)
                .content(validRequestJson())
        ).andExpect(status().isUnauthorized)

        mockMvc.perform(
            post("/api/external/risk-events")
                .header("Authorization", "Bearer invalid.jwt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(validRequestJson())
        ).andExpect(status().isUnauthorized)

        // Valid X-API-Key without Authorization succeeds with 200
        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(validRequestJson(eventId = "evt-no-auth-${seq.incrementAndGet()}"))
        ).andExpect(status().isOk)

        // Valid X-API-Key with invalid Authorization Bearer token still succeeds with 200
        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .header("Authorization", "Bearer invalid.jwt")
                .contentType(MediaType.APPLICATION_JSON)
                .content(validRequestJson(eventId = "evt-invalid-jwt-${seq.incrementAndGet()}"))
        ).andExpect(status().isOk)
    }

    @Test
    fun `invalid request payloads return 400`() {
        val invalidPayloads = listOf(
            validRequestJson(studyCode = "   "),
            validRequestJson(eventId = "   "),
            validRequestJson(signalType = "MIST_UNKNOWN_SIGNAL"),
            validRequestJson(severity = "CRITICAL"),
            validRequestJson(note = "a".repeat(501))
        )

        invalidPayloads.forEach { body ->
            mockMvc.perform(
                post("/api/external/risk-events")
                    .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body)
            ).andExpect(status().isBadRequest)
        }
    }

    @Test
    fun `unknown or inactive studyCode returns 404 and persists external miss audit`() {
        // Unknown studyCode
        val unknownCode = "SUB-UNKNOWN-${seq.incrementAndGet()}"
        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(validRequestJson(studyCode = unknownCode))
        ).andExpect(status().isNotFound)

        val unknownAudits = researchAccessAuditRepository.findByStudyCodeOrderByAccessedAtDesc(unknownCode)
        assertEquals(1, unknownAudits.size)
        assertEquals(ResearchAuditOperation.RESOLVE_TO_STUDENT_EXTERNAL, unknownAudits[0].operation)
        assertFalse(unknownAudits[0].found)
        assertEquals(0L, unknownAudits[0].operatorId)

        // Inactive studyCode (active = false)
        val subject = researchSubjectRepository.findByStudyCode(studyCode)!!
        subject.active = false
        researchSubjectRepository.saveAndFlush(subject)

        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(validRequestJson(studyCode = studyCode))
        ).andExpect(status().isNotFound)

        val inactiveAudits = researchAccessAuditRepository.findByStudyCodeOrderByAccessedAtDesc(studyCode)
        assertEquals(1, inactiveAudits.size)
        assertEquals(ResearchAuditOperation.RESOLVE_TO_STUDENT_EXTERNAL, inactiveAudits[0].operation)
        assertFalse(inactiveAudits[0].found)
        assertEquals(0L, inactiveAudits[0].operatorId)
    }

    @Test
    fun `duplicate eventId is idempotent and persists a single row`() {
        val eventId = "evt-dup-${seq.incrementAndGet()}"
        val payload = validRequestJson(eventId = eventId, signalType = "MIST_DISTRESS", severity = "MEDIUM")

        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.eventId").value(eventId))
            .andExpect(jsonPath("$.duplicate").value(false))
            .andExpect(jsonPath("$.resolvedRiskStatus").value("MEDIUM"))

        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.eventId").value(eventId))
            .andExpect(jsonPath("$.duplicate").value(true))
            .andExpect(jsonPath("$.resolvedRiskStatus").value("MEDIUM"))

        assertEquals(1L, externalRiskEventRepository.count())
    }

    @Test
    fun `MEDIUM signal elevates profile to MEDIUM, alerts assigned teacher, and creates 0 referrals`() {
        val payload = validRequestJson(signalType = "MIST_DISTRESS", severity = "MEDIUM")

        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.duplicate").value(false))
            .andExpect(jsonPath("$.resolvedRiskStatus").value("MEDIUM"))

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).orElseThrow()
        assertEquals(RiskStatus.MEDIUM, profile.riskStatus)

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.EXTERNAL_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, teacherAlerts.size)

        assertEquals(0, referralJpaRepository.findAll().count { it.studentId == studentUser.id })
    }

    @Test
    fun `HIGH signal elevates profile to HIGH, creates 1 open referral, and sends 1 HC and 1 teacher alert`() {
        val payload = validRequestJson(signalType = "MIST_SELF_HARM_MENTION", severity = "HIGH")

        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.duplicate").value(false))
            .andExpect(jsonPath("$.resolvedRiskStatus").value("HIGH"))

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).orElseThrow()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)

        val referrals = referralJpaRepository.findAll().filter { it.studentId == studentUser.id }
        assertEquals(1, referrals.size)
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)
        assertEquals(RiskStatus.HIGH, referrals[0].riskLevel)

        val hcAlerts = notificationService.getNotificationsForUser(hcUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, hcAlerts.size)

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, teacherAlerts.size)
    }

    @Test
    fun `ClinicalRiskEvaluator high-risk submission creates 1 auto-referral with no duplicate notifications`() {
        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, mapOf("phq9_9" to 1))
        assertEquals(RiskStatus.HIGH, result.riskStatus)

        val referrals = referralJpaRepository.findAll().filter { it.studentId == studentUser.id }
        assertEquals(1, referrals.size)
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)

        val hcAlerts = notificationService.getNotificationsForUser(hcUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, hcAlerts.size)

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, teacherAlerts.size)
    }

    @Test
    fun `HIGH external risk event stays fail-open and delivers notifications when initiateReferral fails`() {
        doThrow(ConflictException("REFERRAL_ALREADY_OPEN"))
            .whenever(referralService)
            .initiateReferral(any(), any())

        val eventId = "evt-fail-open-${seq.incrementAndGet()}"
        val payload = validRequestJson(
            eventId = eventId,
            signalType = "MIST_SELF_HARM_MENTION",
            severity = "HIGH"
        )

        mockMvc.perform(
            post("/api/external/risk-events")
                .header(ExternalApiKeyFilter.API_KEY_HEADER, VALID_API_KEY)
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.eventId").value(eventId))
            .andExpect(jsonPath("$.duplicate").value(false))
            .andExpect(jsonPath("$.resolvedRiskStatus").value("HIGH"))

        val persistedEvent = externalRiskEventRepository.findByEventId(eventId)
        assertTrue(persistedEvent != null, "external risk event must remain persisted")
        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).orElseThrow()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)
        assertEquals(0, referralJpaRepository.findAll().count { it.studentId == studentUser.id })

        val hcAlerts = notificationService.getNotificationsForUser(hcUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, hcAlerts.size)

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, teacherAlerts.size)
    }

    @Test
    fun `outer transactional ClinicalRiskEvaluator commits cleanly without UnexpectedRollbackException when initiateReferral fails`() {
        doThrow(RuntimeException("simulated referral failure"))
            .whenever(referralService)
            .initiateReferral(any(), any())

        val result = TransactionTemplate(transactionManager).execute {
            clinicalRiskEvaluator.evaluateRisk(studentUser.id, mapOf("phq9_9" to 1))
        }!!

        assertEquals(RiskStatus.HIGH, result.riskStatus)

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).orElseThrow()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)
        assertEquals(0, referralJpaRepository.findAll().count { it.studentId == studentUser.id })

        val hcAlerts = notificationService.getNotificationsForUser(hcUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, hcAlerts.size)

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUser.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentUser.id
            }
        assertEquals(1, teacherAlerts.size)
    }
}
