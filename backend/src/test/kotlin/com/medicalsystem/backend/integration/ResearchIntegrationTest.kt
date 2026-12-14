package com.medicalsystem.backend.integration

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.controller.ResearchController
import com.medicalsystem.backend.dto.ResearchEnrollRequest
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
import com.medicalsystem.backend.repository.ResearchAccessAuditRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.security.MockAuthenticationFilter
import com.medicalsystem.backend.service.ResearchAccessAuditService
import com.medicalsystem.backend.service.ResearchSubjectService
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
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
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/**
 * Full-stack MockMvc + H2 JPA integration tests for the research alias & audit layer.
 *
 * Deliberately NOT @Transactional at the test class level so REQUIRES_NEW transactions
 * (audit persistence on misses and concurrent enrollment retries) commit independently
 * and can be asserted directly against H2.
 */
@SpringBootTest(
    properties = [
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:research_integration_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ResearchIntegrationTest {

    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var mockAuthenticationFilter: MockAuthenticationFilter

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var subjectRepository: ResearchSubjectRepository

    @Autowired
    private lateinit var identityMapRepository: ResearchIdentityMapRepository

    @Autowired
    private lateinit var auditRepository: ResearchAccessAuditRepository

    @Autowired
    private lateinit var researchSubjectService: ResearchSubjectService

    private lateinit var mockMvc: MockMvc
    private val objectMapper = jacksonObjectMapper()
    private val seq = AtomicLong(System.nanoTime())

    private lateinit var trialAdmin: UserEntity
    private lateinit var headCounsellor: UserEntity
    private lateinit var teacher: UserEntity
    private lateinit var doctor: UserEntity
    private lateinit var systemAdmin: UserEntity
    private lateinit var studentUser1: UserEntity
    private lateinit var studentUser2: UserEntity
    private lateinit var student1: StudentEntity
    private lateinit var student2: StudentEntity

    private val createdUsers = mutableListOf<UserEntity>()
    private val createdStudents = mutableListOf<StudentEntity>()

    @BeforeEach
    fun setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()

        val sfx = seq.incrementAndGet()
        val college = collegeJpaRepository.findAll().firstOrNull()
            ?: collegeJpaRepository.save(CollegeEntity(name = "Research College $sfx"))
        val major = majorJpaRepository.findAll().firstOrNull()
            ?: majorJpaRepository.save(MajorEntity(name = "Research Major $sfx", college = college))

        trialAdmin = persistUser("TrialAdmin-$sfx", UserRole.TRIAL_ADMIN, "ta-$sfx@hosp.org")
        headCounsellor = persistUser("HC-$sfx", UserRole.HEAD_COUNSELLOR, "hc-$sfx@univ.edu.cn")
        teacher = persistUser("Teacher-$sfx", UserRole.TEACHER, "teacher-$sfx@univ.edu.cn")
        doctor = persistUser("Doctor-$sfx", UserRole.DOCTOR, "doc-$sfx@hosp.org")
        systemAdmin = persistUser("SysAdmin-$sfx", UserRole.SYSTEM_ADMIN, "sys-$sfx@univ.edu.cn")
        studentUser1 = persistUser("Student1-$sfx", UserRole.STUDENT, "stu1-$sfx@univ.edu.cn")
        studentUser2 = persistUser("Student2-$sfx", UserRole.STUDENT, "stu2-$sfx@univ.edu.cn")

        student1 = persistStudent(studentUser1, "STU_RES_1_$sfx", major)
        student2 = persistStudent(studentUser2, "STU_RES_2_$sfx", major)
    }

    @AfterEach
    fun tearDown() {
        auditRepository.deleteAll()
        identityMapRepository.deleteAll()
        subjectRepository.deleteAll()
        createdStudents.forEach { runCatching { studentJpaRepository.deleteById(it.id) } }
        createdUsers.forEach { runCatching { userJpaRepository.deleteById(it.id) } }
        createdStudents.clear()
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

    private fun authHeader(user: UserEntity) = "Bearer mock-token-${user.id}"

    @Test
    fun `unauthenticated requests return 401 across all research endpoints`() {
        mockMvc.perform(
            post("/api/research/subjects")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(ResearchEnrollRequest(studentId = student1.id)))
        )
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_UNAUTHORIZED))

        mockMvc.perform(get("/api/research/subjects"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_UNAUTHORIZED))

        mockMvc.perform(get("/api/research/resolve/SUB-ANY"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_UNAUTHORIZED))
    }

    @Test
    fun `role matrix enforces 403 for excluded roles on enroll, list, and resolve`() {
        val enrollPayload = objectMapper.writeValueAsString(ResearchEnrollRequest(studentId = student1.id))

        listOf(studentUser1, doctor, systemAdmin, teacher).forEach { forbiddenUser ->
            mockMvc.perform(
                post("/api/research/subjects")
                    .header("Authorization", authHeader(forbiddenUser))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(enrollPayload)
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_ACCESS_DENIED))

            mockMvc.perform(
                get("/api/research/resolve/SUB-ANY")
                    .header("Authorization", authHeader(forbiddenUser))
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_ACCESS_DENIED))
        }

        listOf(studentUser1, doctor, systemAdmin).forEach { forbiddenUser ->
            mockMvc.perform(
                get("/api/research/subjects")
                    .header("Authorization", authHeader(forbiddenUser))
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_ACCESS_DENIED))
        }

        mockMvc.perform(
            get("/api/research/subjects")
                .header("Authorization", authHeader(teacher))
        )
            .andExpect(status().isOk)
    }

    @Test
    fun `enroll validates request payload and rejects nonexistent studentId with 404`() {
        mockMvc.perform(
            post("/api/research/subjects")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"studentId": 0, "note": "invalid"}""")
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details.studentId").exists())

        val oversizedNote = "a".repeat(256)
        mockMvc.perform(
            post("/api/research/subjects")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(ResearchEnrollRequest(studentId = student1.id, note = oversizedNote)))
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details.note").exists())

        mockMvc.perform(
            post("/api/research/subjects")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(ResearchEnrollRequest(studentId = 99999999L)))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_STUDENT_NOT_FOUND))
    }

    @Test
    fun `end-to-end enroll, idempotency, alias-only list, and audited hit resolution`() {
        val enrollResult = mockMvc.perform(
            post("/api/research/subjects")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(ResearchEnrollRequest(studentId = student1.id, note = "MIST-A")))
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.aliasDisplay").value("S-001"))
            .andExpect(jsonPath("$.active").value(true))
            .andExpect(jsonPath("$.note").value("MIST-A"))
            .andExpect(jsonPath("$.studentId").doesNotExist())
            .andReturn()

        val enrollBody = enrollResult.response.contentAsString
        assertFalse(enrollBody.contains("studentId"))
        val studyCode = objectMapper.readTree(enrollBody).get("studyCode").asText()
        assertTrue(studyCode.startsWith("SUB-"))

        // Idempotent re-enrollment returns the exact same studyCode & aliasDisplay
        mockMvc.perform(
            post("/api/research/subjects")
                .header("Authorization", authHeader(headCounsellor))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(ResearchEnrollRequest(studentId = student1.id)))
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.studyCode").value(studyCode))
            .andExpect(jsonPath("$.aliasDisplay").value("S-001"))

        assertEquals(1, subjectRepository.count())
        assertEquals(1, identityMapRepository.count())

        // Teacher can list subjects (alias-only, never exposes studentId)
        val listBody = mockMvc.perform(
            get("/api/research/subjects")
                .header("Authorization", authHeader(teacher))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].studyCode").value(studyCode))
            .andExpect(jsonPath("$[0].aliasDisplay").value("S-001"))
            .andReturn()
            .response.contentAsString
        assertFalse(listBody.contains("studentId"))

        // Resolve with lowercase input normalizes and writes hit audit
        mockMvc.perform(
            get("/api/research/resolve/${studyCode.lowercase()}")
                .header("Authorization", authHeader(headCounsellor))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studyCode").value(studyCode))
            .andExpect(jsonPath("$.studentId").value(student1.id))

        val audits = auditRepository.findByStudyCodeOrderByAccessedAtDesc(studyCode)
        assertEquals(1, audits.size)
        assertEquals(headCounsellor.id, audits[0].operatorId)
        assertEquals(ResearchAuditOperation.RESOLVE_TO_STUDENT, audits[0].operation)
        assertEquals(student1.id, audits[0].targetStudentId)
        assertTrue(audits[0].found)
    }

    @Test
    fun `unknown studyCode resolution returns 404 while durably persisting miss audit in H2`() {
        mockMvc.perform(
            get("/api/research/resolve/sub-ghost")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(ResearchSubjectService.ERROR_RESEARCH_SUBJECT_NOT_FOUND))

        val missAudits = auditRepository.findByStudyCodeOrderByAccessedAtDesc("SUB-GHOST")
        assertEquals(1, missAudits.size)
        val miss = missAudits[0]
        assertEquals(trialAdmin.id, miss.operatorId)
        assertEquals(ResearchAuditOperation.RESOLVE_TO_STUDENT, miss.operation)
        assertEquals("SUB-GHOST", miss.studyCode)
        assertNull(miss.targetStudentId)
        assertFalse(miss.found)
    }

    @Test
    fun `resolveToAlias persists both hit and miss audits in H2`() {
        val enrolled = researchSubjectService.enroll(student1.id)
        val operator = User(
            id = headCounsellor.id,
            name = headCounsellor.name,
            email = headCounsellor.email,
            role = UserRole.HEAD_COUNSELLOR,
            status = AccountStatus.ACTIVE
        )

        val aliasDto = researchSubjectService.resolveToAlias(student1.id, operator)
        assertEquals(enrolled.studyCode, aliasDto.studyCode)

        assertThrows(NotFoundException::class.java) {
            researchSubjectService.resolveToAlias(student2.id, operator)
        }

        val audits = auditRepository.findByOperatorIdOrderByAccessedAtDesc(headCounsellor.id)
        assertEquals(2, audits.size)
        val missAudit = audits.first { !it.found }
        val hitAudit = audits.first { it.found }

        assertEquals(ResearchAuditOperation.RESOLVE_TO_ALIAS, missAudit.operation)
        assertNull(missAudit.studyCode)
        assertEquals(student2.id, missAudit.targetStudentId)

        assertEquals(ResearchAuditOperation.RESOLVE_TO_ALIAS, hitAudit.operation)
        assertEquals(enrolled.studyCode, hitAudit.studyCode)
        assertEquals(student1.id, hitAudit.targetStudentId)
    }

    @Test
    fun `listSubjects orders numerically by aliasSeq across S-009, S-010, S-999, S-1000`() {
        subjectRepository.save(ResearchSubjectEntity(studyCode = "SUB-999", aliasSeq = 999, aliasDisplay = "S-999"))
        subjectRepository.save(ResearchSubjectEntity(studyCode = "SUB-9", aliasSeq = 9, aliasDisplay = "S-009"))
        subjectRepository.save(ResearchSubjectEntity(studyCode = "SUB-10", aliasSeq = 10, aliasDisplay = "S-010"))

        val enrolled = researchSubjectService.enroll(student1.id)
        assertEquals("S-1000", enrolled.aliasDisplay)

        mockMvc.perform(
            get("/api/research/subjects")
                .header("Authorization", authHeader(teacher))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].aliasDisplay").value("S-009"))
            .andExpect(jsonPath("$[1].aliasDisplay").value("S-010"))
            .andExpect(jsonPath("$[2].aliasDisplay").value("S-999"))
            .andExpect(jsonPath("$[3].aliasDisplay").value("S-1000"))
    }

    @Test
    fun `concurrent enrollments for distinct students resolve races without HTTP 500`() {
        val pool = Executors.newFixedThreadPool(2)
        val ready = CountDownLatch(2)
        val start = CountDownLatch(1)
        try {
            val f1 = pool.submit(Callable {
                ready.countDown()
                start.await(5, TimeUnit.SECONDS)
                researchSubjectService.enroll(student1.id)
            })
            val f2 = pool.submit(Callable {
                ready.countDown()
                start.await(5, TimeUnit.SECONDS)
                researchSubjectService.enroll(student2.id)
            })

            assertTrue(ready.await(5, TimeUnit.SECONDS))
            start.countDown()

            val d1 = f1.get(10, TimeUnit.SECONDS)
            val d2 = f2.get(10, TimeUnit.SECONDS)

            assertNotNull(d1.studyCode)
            assertNotNull(d2.studyCode)
            assertEquals(setOf("S-001", "S-002"), setOf(d1.aliasDisplay, d2.aliasDisplay))
            assertEquals(2, subjectRepository.count())
            assertEquals(2, identityMapRepository.count())
        } finally {
            pool.shutdownNow()
        }
    }
}

@SpringBootTest(
    properties = [
        "research.enabled=false",
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:research_disabled_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ResearchDisabledIntegrationTest {

    @Autowired
    private lateinit var applicationContext: ApplicationContext

    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var mockAuthenticationFilter: MockAuthenticationFilter

    @Test
    fun `when research enabled is false, research controller and services are absent and endpoint returns 404`() {
        assertTrue(applicationContext.getBeansOfType(ResearchController::class.java).isEmpty())
        assertTrue(applicationContext.getBeansOfType(ResearchSubjectService::class.java).isEmpty())
        assertTrue(applicationContext.getBeansOfType(ResearchAccessAuditService::class.java).isEmpty())

        val mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()

        mockMvc.perform(
            get("/api/research/subjects")
                .header("Authorization", "Bearer mock-token-998")
        ).andExpect(status().isNotFound)
    }
}
