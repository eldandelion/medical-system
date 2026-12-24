package com.medicalsystem.backend.integration

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.DailyShortMeasureContent
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
import com.medicalsystem.backend.repository.NotificationJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.security.MockAuthenticationFilter
import com.medicalsystem.backend.service.NotificationService
import com.medicalsystem.backend.service.TrialDailyPushService
import jakarta.servlet.ServletException
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.anyOrNull
import org.mockito.kotlin.doThrow
import org.mockito.kotlin.eq
import org.mockito.kotlin.whenever
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.atomic.AtomicLong

/**
 * Full-stack MockMvc + H2 JPA integration tests for the MIST trial daily push
 * and daily short measure endpoints.
 */
@SpringBootTest(
    properties = [
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:trial_daily_measure_integration_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class TrialDailyMeasureIntegrationTest {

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
    private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository

    @Autowired
    private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository

    @Autowired
    private lateinit var notificationJpaRepository: NotificationJpaRepository

    @MockitoSpyBean
    private lateinit var notificationService: NotificationService

    @Autowired
    private lateinit var trialDailyPushService: TrialDailyPushService

    private lateinit var mockMvc: MockMvc
    private val objectMapper = jacksonObjectMapper().registerModule(JavaTimeModule())
    private val seq = AtomicLong(System.nanoTime())

    private lateinit var trialAdmin: UserEntity
    private lateinit var systemAdmin: UserEntity
    private lateinit var teacher: UserEntity
    private lateinit var doctor: UserEntity
    private lateinit var headCounsellor: UserEntity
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
            ?: collegeJpaRepository.save(CollegeEntity(name = "Trial College $sfx"))
        val major = majorJpaRepository.findAll().firstOrNull()
            ?: majorJpaRepository.save(MajorEntity(name = "Trial Major $sfx", college = college))

        trialAdmin = persistUser("TrialAdmin-$sfx", UserRole.TRIAL_ADMIN, "ta-$sfx@hosp.org")
        systemAdmin = persistUser("SysAdmin-$sfx", UserRole.SYSTEM_ADMIN, "sys-$sfx@univ.edu.cn")
        teacher = persistUser("Teacher-$sfx", UserRole.TEACHER, "teacher-$sfx@univ.edu.cn")
        doctor = persistUser("Doctor-$sfx", UserRole.DOCTOR, "doc-$sfx@hosp.org")
        headCounsellor = persistUser("HC-$sfx", UserRole.HEAD_COUNSELLOR, "hc-$sfx@univ.edu.cn")
        studentUser1 = persistUser("Student1-$sfx", UserRole.STUDENT, "stu1-$sfx@univ.edu.cn")
        studentUser2 = persistUser("Student2-$sfx", UserRole.STUDENT, "stu2-$sfx@univ.edu.cn")

        student1 = persistStudent(studentUser1, "STU_TRIAL_1_$sfx", major)
        student2 = persistStudent(studentUser2, "STU_TRIAL_2_$sfx", major)
    }

    @AfterEach
    fun tearDown() {
        notificationJpaRepository.deleteAll()
        dailyShortMeasureRepository.deleteAll()
        trialEnrollmentRepository.deleteAll()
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
    fun `GET definition enforces 401, 403 for non-allowed roles, and 200 for student and admins`() {
        mockMvc.perform(get("/api/trial/daily-measure/definition"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_UNAUTHORIZED))

        listOf(teacher, doctor, headCounsellor).forEach { forbidden ->
            mockMvc.perform(
                get("/api/trial/daily-measure/definition")
                    .header("Authorization", authHeader(forbidden))
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_ACCESS_DENIED))
        }

        listOf(studentUser1, trialAdmin, systemAdmin).forEach { allowed ->
            mockMvc.perform(
                get("/api/trial/daily-measure/definition")
                    .header("Authorization", authHeader(allowed))
            )
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.measureVersion").value("DAILY5"))
                .andExpect(jsonPath("$.guidance").value("共5道题，约1分钟"))
                .andExpect(jsonPath("$.items.length()").value(5))
                .andExpect(jsonPath("$.items[0].id").value("mood_now"))
                .andExpect(jsonPath("$.items[0].conditionalOn").doesNotExist())
                .andExpect(jsonPath("$.items[1].id").value("interest_low"))
                .andExpect(jsonPath("$.items[1].conditionalOn").doesNotExist())
                .andExpect(jsonPath("$.items[2].id").value("mood_low"))
                .andExpect(jsonPath("$.items[2].conditionalOn").doesNotExist())
                .andExpect(jsonPath("$.items[3].id").value("participated"))
                .andExpect(jsonPath("$.items[3].conditionalOn").doesNotExist())
                .andExpect(jsonPath("$.items[4].id").value("avoided"))
                .andExpect(jsonPath("$.items[4].conditionalOn").doesNotExist())
        }
    }

    @Test
    fun `GET today and history enforce 401, 403 for non-student, 204 when unassigned, and 200 after dispatch`() {
        mockMvc.perform(get("/api/trial/daily-measure/today"))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_UNAUTHORIZED))

        mockMvc.perform(get("/api/trial/daily-measure/history"))
            .andExpect(status().isUnauthorized)

        listOf(trialAdmin, systemAdmin, teacher, doctor, headCounsellor).forEach { forbidden ->
            mockMvc.perform(
                get("/api/trial/daily-measure/today")
                    .header("Authorization", authHeader(forbidden))
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_ACCESS_DENIED))

            mockMvc.perform(
                get("/api/trial/daily-measure/history")
                    .header("Authorization", authHeader(forbidden))
            )
                .andExpect(status().isForbidden)
        }

        // Before assignment -> 204 for /today, empty array for /history
        mockMvc.perform(
            get("/api/trial/daily-measure/today")
                .header("Authorization", authHeader(studentUser1))
        )
            .andExpect(status().isNoContent)

        mockMvc.perform(
            get("/api/trial/daily-measure/history")
                .header("Authorization", authHeader(studentUser1))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(0))

        // Enroll so today (in pushZone Asia/Shanghai) is trial day 1 and dispatch for today
        val today = LocalDate.now(ZoneId.of("Asia/Shanghai"))
        trialDailyPushService.enroll(
            TrialEnrollRequestDto(student1.id, "MIST-TODAY-1", TrialArm.MIST, today.minusDays(1))
        )
        assertTrue(trialDailyPushService.dispatchTodayForStudent(student1.id))
        // Idempotent second call
        assertFalse(trialDailyPushService.dispatchTodayForStudent(student1.id))

        mockMvc.perform(
            get("/api/trial/daily-measure/today")
                .header("Authorization", authHeader(studentUser1))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studentId").value(student1.id))
            .andExpect(jsonPath("$.status").value("ASSIGNED"))
            .andExpect(jsonPath("$.measureVersion").value(DailyShortMeasureContent.MEASURE_VERSION))

        mockMvc.perform(
            get("/api/trial/daily-measure/history")
                .header("Authorization", authHeader(studentUser1))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].trialDay").value(1))
    }

    @Test
    fun `POST log enforces 401, 403 for non-student, 400 strict integer validation, always-open upsert, and atomic replace`() {
        val validBody = """{"moodNow": 7, "interestLow": 0, "moodLow": 2, "participated": 2, "avoided": 1}"""

        mockMvc.perform(
            post("/api/trial/daily-measure/log")
                .contentType(MediaType.APPLICATION_JSON)
                .content(validBody)
        )
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_UNAUTHORIZED))

        listOf(trialAdmin, systemAdmin, teacher, doctor, headCounsellor).forEach { forbidden ->
            mockMvc.perform(
                post("/api/trial/daily-measure/log")
                    .header("Authorization", authHeader(forbidden))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(validBody)
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_ACCESS_DENIED))
        }

        // Strict integer checks (no float truncation, no string numbers, no negatives)
        listOf(
            """{"avoided": -1}""",
            """{"avoided": 1.5}""",
            """{"participated": "2.5"}""",
            """{"moodNow": 11}""",
            """{"interestLow": 5}"""
        ).forEach { badJson ->
            mockMvc.perform(
                post("/api/trial/daily-measure/log")
                    .header("Authorization", authHeader(studentUser1))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(badJson)
            )
                .andExpect(status().isBadRequest)
        }

        // Unassigned date with no active enrollment -> 404
        mockMvc.perform(
            post("/api/trial/daily-measure/log?date=2025-06-10")
                .header("Authorization", authHeader(studentUser1))
                .contentType(MediaType.APPLICATION_JSON)
                .content(validBody)
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_MEASURE_NOT_FOUND))

        // Enroll for 2025-06-10 (day 1) WITHOUT running nightly push -> always-open upsert auto-creates the row
        val studyCode = "MIST-INT-1"
        val targetDate = LocalDate.of(2025, 6, 10)
        trialDailyPushService.enroll(
            TrialEnrollRequestDto(student1.id, studyCode, TrialArm.MIST, targetDate.minusDays(1))
        )

        // First submit: all 5 DAILY5 fields
        mockMvc.perform(
            post("/api/trial/daily-measure/log?date=2025-06-10")
                .header("Authorization", authHeader(studentUser1))
                .contentType(MediaType.APPLICATION_JSON)
                .content(validBody)
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("COMPLETED"))
            .andExpect(jsonPath("$.measureVersion").value("DAILY5"))
            .andExpect(jsonPath("$.moodNow").value(7))
            .andExpect(jsonPath("$.q1MoodScore").value(7))
            .andExpect(jsonPath("$.interestLow").value(0))
            .andExpect(jsonPath("$.moodLow").value(2))
            .andExpect(jsonPath("$.participated").value(2))
            .andExpect(jsonPath("$.avoided").value(1))
            .andExpect(jsonPath("$.symptomScore").value(2))
            .andExpect(jsonPath("$.avoidancePercent").value(33.33))
            .andExpect(jsonPath("$.avoidanceReason").value("COMPUTED"))

        // Second submit: atomic replace clears moodNow and interestLow back to null, sets 0/0 -> NO_OPPORTUNITY
        mockMvc.perform(
            post("/api/trial/daily-measure/log?date=2025-06-10")
                .header("Authorization", authHeader(studentUser1))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"moodNow": null, "interestLow": null, "moodLow": 0, "participated": 0, "avoided": 0}""")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("COMPLETED"))
            .andExpect(jsonPath("$.moodNow").doesNotExist())
            .andExpect(jsonPath("$.interestLow").doesNotExist())
            .andExpect(jsonPath("$.moodLow").value(0))
            .andExpect(jsonPath("$.symptomScore").doesNotExist())
            .andExpect(jsonPath("$.avoidancePercent").doesNotExist())
            .andExpect(jsonPath("$.avoidanceReason").value("NO_OPPORTUNITY"))

        val persisted = dailyShortMeasureRepository.findByStudentIdAndLogDate(student1.id, targetDate)
        assertNotNull(persisted)
        assertEquals(DailyMeasureStatus.COMPLETED, persisted!!.status)
        assertNull(persisted.q1MoodScore)
        assertNull(persisted.interestLow)
        assertEquals(0, persisted.moodLow)
        assertEquals(0, persisted.participated)
        assertEquals(0, persisted.avoided)
        assertNotNull(persisted.answeredAt)

        // Third submit: all 5 DAILY5 fields null -> SKIPPED with answeredAt kept
        mockMvc.perform(
            post("/api/trial/daily-measure/log?date=2025-06-10")
                .header("Authorization", authHeader(studentUser1))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"moodNow": null, "interestLow": null, "moodLow": null, "participated": null, "avoided": null}""")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("SKIPPED"))
            .andExpect(jsonPath("$.answeredAt").isNotEmpty)
            .andExpect(jsonPath("$.avoidanceReason").value("MISSING"))

        val skippedRow = dailyShortMeasureRepository.findByStudentIdAndLogDate(student1.id, targetDate)
        assertEquals(DailyMeasureStatus.SKIPPED, skippedRow!!.status)
        assertNotNull(skippedRow.answeredAt)

        // Fourth submit: overwriting SKIPPED with a valid value flips back to COMPLETED
        mockMvc.perform(
            post("/api/trial/daily-measure/log?date=2025-06-10")
                .header("Authorization", authHeader(studentUser1))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"moodNow": 4}""")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("COMPLETED"))
            .andExpect(jsonPath("$.moodNow").value(4))
    }

    @Test
    fun `trial research endpoints enforce auth, bean validation, student check, conflict, and H2 persistence`() {
        val validReq = TrialEnrollRequestDto(student1.id, "MIST-2025-HTTP", TrialArm.MIST, LocalDate.of(2025, 6, 1))
        val validJson = objectMapper.writeValueAsString(validReq)

        // 401 unauthenticated
        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .contentType(MediaType.APPLICATION_JSON)
                .content(validJson)
        )
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_UNAUTHORIZED))

        mockMvc.perform(post("/api/research/trial/enrollments/1/unenroll"))
            .andExpect(status().isUnauthorized)

        mockMvc.perform(get("/api/research/trial/results?studyCode=MIST-2025-HTTP"))
            .andExpect(status().isUnauthorized)

        // 403 disallowed roles
        listOf(studentUser1, teacher, doctor, headCounsellor).forEach { forbidden ->
            mockMvc.perform(
                post("/api/research/trial/enrollments")
                    .header("Authorization", authHeader(forbidden))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(validJson)
            )
                .andExpect(status().isForbidden)
                .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_ACCESS_DENIED))

            mockMvc.perform(
                get("/api/research/trial/results?studyCode=MIST-2025-HTTP")
                    .header("Authorization", authHeader(forbidden))
            )
                .andExpect(status().isForbidden)
        }

        // @Valid 400 checks
        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"studentId": 0, "studyCode": "   ", "trialArm": "MIST", "startDate": "2025-06-01"}""")
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.error").value("Validation failed"))
            .andExpect(jsonPath("$.details.studentId").exists())
            .andExpect(jsonPath("$.details.studyCode").exists())

        val tooLongStudyCode = "S".repeat(65)
        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(validReq.copy(studyCode = tooLongStudyCode)))
        )
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.details.studyCode").exists())

        // Nonexistent student -> 404
        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(validReq.copy(studentId = 99999999L)))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_STUDENT_NOT_FOUND))

        // Valid enroll -> 201
        val enrollRes = mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(validJson)
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.studentId").value(student1.id))
            .andExpect(jsonPath("$.studyCode").value("MIST-2025-HTTP"))
            .andExpect(jsonPath("$.active").value(true))
            .andReturn()

        val firstEnrollmentId = objectMapper.readTree(enrollRes.response.contentAsString).get("id").asLong()

        // Duplicate active enrollment -> 409
        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(systemAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(validJson)
        )
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_ENROLLMENT_CONFLICT))

        // Push day 1 (2025-06-02) -> verify H2 NotificationMessageCode.DAILY_LOG_REMINDER + DailyShortMeasureEntity
        val day1Clock = Clock.fixed(Instant.parse("2025-06-02T12:00:00Z"), ZoneId.of("Asia/Shanghai"))
        val pushSummary1 = trialDailyPushService.runDailyPush(day1Clock)
        assertEquals(1, pushSummary1.pushed)

        val notifications = notificationService.getNotificationsForUser(student1.id)
        assertEquals(1, notifications.size)
        assertEquals(NotificationMessageCode.DAILY_LOG_REMINDER, notifications[0].messageCode)
        assertEquals(NotificationActionType.OPEN_DAILY_MEASURE, notifications[0].actionType)
        assertEquals(notifications[0].payload["measureId"]?.toString()?.toLong(), notifications[0].actionTargetId)
        assertEquals(1, notifications[0].payload["dayNumber"])
        assertEquals("MIST-2025-HTTP", notifications[0].payload["studyCode"])
        assertEquals(DailyShortMeasureContent.MEASURE_VERSION, notifications[0].payload["measureVersion"])
        assertNotNull(notifications[0].payload["measureId"])
        assertFalse(notifications[0].payload.containsKey("text"))

        // Unenroll nonexistent -> 404
        mockMvc.perform(
            post("/api/research/trial/enrollments/99999999/unenroll")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.error").value(TrialDailyPushService.ERROR_ENROLLMENT_NOT_FOUND))

        // Unenroll first enrollment -> 200
        mockMvc.perform(
            post("/api/research/trial/enrollments/$firstEnrollmentId/unenroll")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.active").value(false))

        // Re-enroll same student in new startDate/arm under same studyCode -> 201 and push day 1 (2025-06-04)
        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(systemAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        TrialEnrollRequestDto(student1.id, "MIST-2025-HTTP", TrialArm.CONTROL, LocalDate.of(2025, 6, 3))
                    )
                )
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.active").value(true))

        val day1SecondCohortClock = Clock.fixed(Instant.parse("2025-06-04T12:00:00Z"), ZoneId.of("Asia/Shanghai"))
        val pushSummary2 = trialDailyPushService.runDailyPush(day1SecondCohortClock)
        assertEquals(1, pushSummary2.pushed)

        // Submit DAILY5 answer on the second cohort's measure
        mockMvc.perform(
            post("/api/trial/daily-measure/log?date=2025-06-04")
                .header("Authorization", authHeader(studentUser1))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"moodNow": 5, "interestLow": 2, "moodLow": 2, "participated": 1, "avoided": 1}""")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.symptomScore").value(4))
            .andExpect(jsonPath("$.avoidancePercent").value(50.0))
            .andExpect(jsonPath("$.avoidanceReason").value("COMPUTED"))

        // Results must isolate each enrollment's logs and return DAILY5 derived fields
        mockMvc.perform(
            get("/api/research/trial/results?studyCode=MIST-2025-HTTP")
                .header("Authorization", authHeader(systemAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studyCode").value("MIST-2025-HTTP"))
            .andExpect(jsonPath("$.students.length()").value(2))
            .andExpect(jsonPath("$.students[0].active").value(false))
            .andExpect(jsonPath("$.students[0].assignedCount").value(1))
            .andExpect(jsonPath("$.students[0].missedDays").value(1))
            .andExpect(jsonPath("$.students[0].avoidanceRate").doesNotExist())
            .andExpect(jsonPath("$.students[1].active").value(true))
            .andExpect(jsonPath("$.students[1].assignedCount").value(1))
            .andExpect(jsonPath("$.students[1].completedCount").value(1))
            .andExpect(jsonPath("$.students[1].logs[0].symptomScore").value(4))
            .andExpect(jsonPath("$.students[1].logs[0].avoidancePercent").value(50.0))
            .andExpect(jsonPath("$.students[1].logs[0].avoidanceReason").value("COMPUTED"))
    }

    @Test
    fun `daily push no-arg call through the Spring proxy and HTTP endpoint returns a summary`() {
        val summary = trialDailyPushService.runDailyPush()
        assertNotNull(summary)

        mockMvc.perform(
            post("/api/research/trial/daily-push")
                .header("Authorization", authHeader(trialAdmin))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.pushed").isNumber)
            .andExpect(jsonPath("$.failed").value(0))
    }

    @Test
    fun `immediateDayOne enrollment commits enrollment and today's Day-1 measure together`() {
        val today = LocalDate.now(ZoneId.of("Asia/Shanghai"))
        val req = TrialEnrollRequestDto(
            studentId = student1.id,
            studyCode = "MIST-DAY1-ATOMIC",
            trialArm = TrialArm.MIST,
            startDate = LocalDate.of(2025, 1, 1),
            immediateDayOne = true
        )

        mockMvc.perform(
            post("/api/research/trial/enrollments")
                .header("Authorization", authHeader(trialAdmin))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req))
        )
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.startDate").value(today.minusDays(1).toString()))
            .andExpect(jsonPath("$.active").value(true))

        val enrollment = trialEnrollmentRepository.findByStudentIdAndActiveTrue(student1.id)
        assertNotNull(enrollment)
        assertEquals(today.minusDays(1), enrollment!!.startDate)
        val measure = dailyShortMeasureRepository.findByStudentIdAndLogDate(student1.id, today)
        assertNotNull(measure)
        assertEquals(1, measure!!.trialDay)
    }

    @Test
    fun `immediateDayOne enrollment rolls back when Day-1 dispatch fails so retry is not blocked by 409`() {
        val today = LocalDate.now(ZoneId.of("Asia/Shanghai"))
        doThrow(RuntimeException("simulated dispatch failure"))
            .whenever(notificationService)
            .createNotification(
                userId = eq(student1.id),
                messageCode = eq(NotificationMessageCode.DAILY_LOG_REMINDER),
                payload = any(),
                actionType = eq(NotificationActionType.OPEN_DAILY_MEASURE),
                actionTargetId = anyOrNull()
            )
        val req = TrialEnrollRequestDto(
            studentId = student1.id,
            studyCode = "MIST-DAY1-ATOMIC",
            trialArm = TrialArm.MIST,
            startDate = LocalDate.of(2025, 1, 1),
            immediateDayOne = true
        )

        val failure = assertThrows(ServletException::class.java) {
            mockMvc.perform(
                post("/api/research/trial/enrollments")
                    .header("Authorization", authHeader(trialAdmin))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(req))
            )
        }
        assertTrue(failure.message.orEmpty().contains("simulated dispatch failure"))

        assertNull(trialEnrollmentRepository.findByStudentIdAndActiveTrue(student1.id))
        assertNull(dailyShortMeasureRepository.findByStudentIdAndLogDate(student1.id, today))
    }
}
