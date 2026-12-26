package com.medicalsystem.backend.controller

import com.fasterxml.jackson.databind.ObjectMapper
import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.dto.SaveDraftRequest
import com.medicalsystem.backend.dto.SubmitScaleRequest
import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.exception.GlobalExceptionHandler
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.*
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.core.MethodParameter
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.*
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.support.WebDataBinderFactory
import org.springframework.web.context.request.NativeWebRequest
import org.springframework.web.method.support.HandlerMethodArgumentResolver
import org.springframework.web.method.support.ModelAndViewContainer
import java.time.LocalDate

@SpringBootTest(properties = ["spring.datasource.url=jdbc:h2:mem:scale_commit_test;DB_CLOSE_DELAY=-1"])
@Transactional
class ScaleControllerIntegrationTest {

    @Autowired
    private lateinit var scaleController: ScaleController

    @Autowired
    private lateinit var studentProfileController: StudentProfileController

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var assessmentAssignmentJpaRepository: AssessmentAssignmentJpaRepository

    @Autowired
    private lateinit var catalogLoader: AssessmentCatalogLoader

    private lateinit var mockMvc: MockMvc
    private val objectMapper = ObjectMapper()

    private lateinit var studentUser: UserEntity
    private lateinit var studentEntity: StudentEntity

    @BeforeEach
    fun setUp() {
        val college = collegeJpaRepository.findAll().firstOrNull() ?: collegeJpaRepository.save(CollegeEntity(name = "计算机学院"))
        val major = majorJpaRepository.findAll().firstOrNull() ?: majorJpaRepository.save(MajorEntity(name = "计算机科学与技术", college = college))

        studentUser = userJpaRepository.save(
            UserEntity(
                name = "移动端学生",
                role = UserRole.STUDENT,
                email = EmailAddress("mobile_stu_${System.currentTimeMillis()}@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1${System.nanoTime().toString().takeLast(10)}"
            )
        )

        studentEntity = studentJpaRepository.save(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "MOB_${System.nanoTime()}",
                name = "移动端学生",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1)
            )
        )

        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "comprehensive_student_intake_survey",
                status = AssessmentStatus.PENDING,
                assignedAt = java.time.LocalDateTime.now()
            )
        )

        val userModel = User(
            id = studentUser.id,
            name = studentUser.name,
            email = studentUser.email,
            role = studentUser.role,
            status = studentUser.status,
            phone = studentUser.phone
        )

        val argumentResolver = object : HandlerMethodArgumentResolver {
            override fun supportsParameter(parameter: MethodParameter): Boolean {
                return parameter.hasParameterAnnotation(com.medicalsystem.backend.security.CurrentUser::class.java)
            }

            override fun resolveArgument(
                parameter: MethodParameter,
                mavContainer: ModelAndViewContainer?,
                webRequest: NativeWebRequest,
                binderFactory: WebDataBinderFactory?
            ): Any? = userModel
        }

        mockMvc = MockMvcBuilders.standaloneSetup(scaleController, studentProfileController)
            .setCustomArgumentResolvers(argumentResolver)
            .setControllerAdvice(GlobalExceptionHandler())
            .build()
    }

    @Test
    fun `testListScales_InitialState_ReturnsNotStarted`() {
        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].code").value("comprehensive_student_intake_survey"))
            .andExpect(jsonPath("$[0].status").value("NOT_STARTED"))
            .andExpect(jsonPath("$[0].questionCount").value(377))
    }

    @Test
    fun `testListScales_NoAssignments_ReturnsEmptyList`() {
        assessmentAssignmentJpaRepository.deleteAll()
        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$").isEmpty)
    }

    @Test
    fun `testSaveAndGetDraft_UpdatesStatusToInProgress`() {
        val answers = mapOf<String, Any>(
            "demo_name" to "李四",
            "G1" to 1
        )
        val saveDraftReq = SaveDraftRequest(answers = answers, updatedAt = 1700000000000L)

        // Save draft
        mockMvc.perform(
            put("/api/scales/comprehensive_student_intake_survey/draft")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(saveDraftReq))
        )
            .andExpect(status().isNoContent)

        // Verify get draft
        mockMvc.perform(get("/api/scales/comprehensive_student_intake_survey/draft"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.scaleCode").value("comprehensive_student_intake_survey"))
            .andExpect(jsonPath("$.answers.demo_name").value("李四"))

        // Verify list scales reflects IN_PROGRESS
        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].status").value("IN_PROGRESS"))
            .andExpect(jsonPath("$[0].answeredCount").value(2))
    }

    @Test
    fun `testGetScaleDetail_ReturnsQuestionsAndSections`() {
        mockMvc.perform(get("/api/scales/comprehensive_student_intake_survey"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.code").value("comprehensive_student_intake_survey"))
            .andExpect(jsonPath("$.questions.length()").value(377))
            .andExpect(jsonPath("$.sections.length()").value(33))
    }

    @Test
    fun `testGetStudentProfile_ReturnsProfileAndDemographics`() {
        mockMvc.perform(get("/api/students/me/profile"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studentNumber").value(studentEntity.studentNumber))
            .andExpect(jsonPath("$.fullName").value("移动端学生"))
            .andExpect(jsonPath("$.phone").value(studentUser.phone))
            .andExpect(jsonPath("$.demographics.major").value(studentEntity.major.name))
            .andExpect(jsonPath("$.demographics.isSubmitted").value(false))
    }

    @Test
    fun `testSubmitScale_CompletesAssessmentAndUpdatesProfile`() {
        val allQuestions = catalogLoader.getScaleDetail("comprehensive_student_intake_survey")?.questions ?: emptyList()
        val completeAnswers = mutableMapOf<String, Any>()
        for (q in allQuestions) {
            completeAnswers[q.code] = when (q.type) {
                "text" -> "测试内容"
                "date" -> "2004-05-12"
                "number" -> 175.0
                "slider" -> 5.0
                else -> 0
            }
        }
        completeAnswers["demo_id_card"] = "110101200405125555"
        completeAnswers["G1"] = 1
        completeAnswers["G6"] = 1

        val submitReq = SubmitScaleRequest(answers = completeAnswers)

        mockMvc.perform(
            post("/api/scales/comprehensive_student_intake_survey/submit")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(submitReq))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.status").value("COMPLETED"))
            .andExpect(jsonPath("$.scaleCode").value("comprehensive_student_intake_survey"))

        // The optional projection must not run against uncommitted fixtures.
        org.springframework.test.context.transaction.TestTransaction.flagForCommit()
        org.springframework.test.context.transaction.TestTransaction.end()
        org.springframework.test.context.transaction.TestTransaction.start()

        // A new persistence context sees the committed optional projection.
        mockMvc.perform(get("/api/students/me/profile"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.isDemographicsSubmitted").value(true))
            .andExpect(jsonPath("$.demographics.idCardNumber").value("110101200405125555"))
            .andExpect(jsonPath("$.demographics.gender").value("MALE"))
            .andExpect(jsonPath("$.demographics.homeAddress").value("城市"))

        // List scales should now reflect COMPLETED
        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].status").value("COMPLETED"))
            .andExpect(jsonPath("$[0].completionPercentage").value(100))
    }

    @Test
    fun `testSubmitScale_OnCompletedAssignment_Returns409NotSilent200`() {
        // Given: the student has already completed this scale (via any entry point)
        assessmentAssignmentJpaRepository.deleteAll()
        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "comprehensive_student_intake_survey",
                status = AssessmentStatus.COMPLETED,
                assignedAt = java.time.LocalDateTime.now(),
                completedAt = java.time.LocalDateTime.now(),
                answersJson = """{"G1":1}"""
            )
        )

        val submitReq = SubmitScaleRequest(answers = mapOf<String, Any>("G1" to 2))

        // When/Then: a retake attempt via the scale path must be rejected with 409 (same as
        // POST /api/assessments/{id}/submit), not silently accepted with 200.
        mockMvc.perform(
            post("/api/scales/comprehensive_student_intake_survey/submit")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(submitReq))
        )
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.error").value("问卷测评已完成，不可重复提交"))
    }

    @Test
    fun `testGetDraftAndListScales_FallsBackToAssignmentAnswersJson`() {
        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "comprehensive_student_intake_survey",
                status = AssessmentStatus.PENDING,
                assignedAt = java.time.LocalDateTime.now(),
                answersJson = """{"demo_name":"桌面端草稿","phq9_1":1,"phq9_2":2}"""
            )
        )

        mockMvc.perform(get("/api/scales/comprehensive_student_intake_survey/draft"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.answers.demo_name").value("桌面端草稿"))

        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].status").value("IN_PROGRESS"))
            .andExpect(jsonPath("$[0].answeredCount").value(3))
    }

    @Test
    fun `testRepeatTrialTimepointAssignment_DraftSubmitAndLatestSubmission`() {
        assessmentAssignmentJpaRepository.deleteAll()

        val t0Answers = (1..24).flatMap { i ->
            listOf(
                "lsas_%02d_fear".format(i) to 2,
                "lsas_%02d_avoidance".format(i) to 2
            )
        }.toMap()

        val now = java.time.LocalDateTime.now()
        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "lsas_sr",
                status = AssessmentStatus.COMPLETED,
                assignedAt = now.minusDays(7),
                completedAt = now.minusDays(6),
                answersJson = objectMapper.writeValueAsString(t0Answers),
                trialTimepoint = "T0"
            )
        )
        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "lsas_sr",
                status = AssessmentStatus.PENDING,
                assignedAt = now,
                trialTimepoint = "T1"
            )
        )

        val t0Found = assessmentAssignmentJpaRepository.findByStudentIdAndBatteryCodeAndTrialTimepoint(
            studentEntity.id, "lsas_sr", "T0"
        )
        val t1Found = assessmentAssignmentJpaRepository.findByStudentIdAndBatteryCodeAndTrialTimepoint(
            studentEntity.id, "lsas_sr", "T1"
        )
        assertNotNull(t0Found)
        assertNotNull(t1Found)
        assertEquals(AssessmentStatus.COMPLETED, t0Found!!.status)
        assertEquals(AssessmentStatus.PENDING, t1Found!!.status)

        // List scales prefers active PENDING assignment over prior COMPLETED T0
        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].code").value("lsas_sr"))
            .andExpect(jsonPath("$[0].status").value("NOT_STARTED"))
            .andExpect(jsonPath("$[0].questionCount").value(48))

        // Draft saves cleanly because a PENDING T1 assignment exists
        val draftReq = SaveDraftRequest(answers = mapOf("lsas_01_fear" to 1), updatedAt = 1700000001000L)
        mockMvc.perform(
            put("/api/scales/lsas_sr/draft")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(draftReq))
        )
            .andExpect(status().isNoContent)

        mockMvc.perform(get("/api/scales/lsas_sr/draft"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.answers.lsas_01_fear").value(1))

        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$[0].status").value("IN_PROGRESS"))
            .andExpect(jsonPath("$[0].answeredCount").value(1))

        // Submit T1 answers
        val t1Answers = (1..24).flatMap { i ->
            listOf(
                "lsas_%02d_fear".format(i) to (if (i <= 20) 1 else 0),
                "lsas_%02d_avoidance".format(i) to (if (i <= 19) 1 else 0)
            )
        }.toMap()
        val submitReq = SubmitScaleRequest(answers = t1Answers)

        mockMvc.perform(
            post("/api/scales/lsas_sr/submit")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(submitReq))
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.scaleCode").value("lsas_sr"))
            .andExpect(jsonPath("$.status").value("COMPLETED"))

        val t1After = assessmentAssignmentJpaRepository.findByStudentIdAndBatteryCodeAndTrialTimepoint(
            studentEntity.id, "lsas_sr", "T1"
        )
        assertEquals(AssessmentStatus.COMPLETED, t1After?.status)

        // GET /submission returns latest completed (T1) answers, not T0
        mockMvc.perform(get("/api/scales/lsas_sr/submission"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.scaleCode").value("lsas_sr"))
            .andExpect(jsonPath("$.answers.lsas_01_fear").value(1))
            .andExpect(jsonPath("$.answers.lsas_24_fear").value(0))

        // Further submit without pending assignment returns 409 Conflict
        mockMvc.perform(
            post("/api/scales/lsas_sr/submit")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(submitReq))
        )
            .andExpect(status().isConflict)
    }

    @Test
    fun `listScales separates BASELINE and ENDPOINT assignments and getSubmission filters by timepoint (QA-17)`() {
        assessmentAssignmentJpaRepository.deleteAll()

        val baselineAnswers = mapOf("lsas_01_fear" to 3, "lsas_01_avoidance" to 2)
        val endpointAnswers = mapOf("lsas_01_fear" to 1, "lsas_01_avoidance" to 0)
        val now = java.time.LocalDateTime.now()

        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "lsas_sr",
                status = AssessmentStatus.COMPLETED,
                assignedAt = now.minusDays(7),
                completedAt = now.minusDays(7),
                answersJson = objectMapper.writeValueAsString(baselineAnswers),
                trialTimepoint = "BASELINE"
            )
        )
        assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentEntity,
                assignedByUser = studentUser,
                batteryCode = "lsas_sr",
                status = AssessmentStatus.COMPLETED,
                assignedAt = now,
                completedAt = now,
                answersJson = objectMapper.writeValueAsString(endpointAnswers),
                trialTimepoint = "ENDPOINT"
            )
        )

        mockMvc.perform(get("/api/scales"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].code").value("lsas_sr"))
            .andExpect(jsonPath("$[0].trialTimepoint").value("ENDPOINT"))
            .andExpect(jsonPath("$[1].code").value("lsas_sr"))
            .andExpect(jsonPath("$[1].trialTimepoint").value("BASELINE"))

        mockMvc.perform(get("/api/scales/lsas_sr/submission").param("timepoint", "BASELINE"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.trialTimepoint").value("BASELINE"))
            .andExpect(jsonPath("$.answers.lsas_01_fear").value(3))

        mockMvc.perform(get("/api/scales/lsas_sr/submission").param("timepoint", "ENDPOINT"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.trialTimepoint").value("ENDPOINT"))
            .andExpect(jsonPath("$.answers.lsas_01_fear").value(1))
    }
}
