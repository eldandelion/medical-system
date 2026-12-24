package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.AnswerSubmissionDto
import com.medicalsystem.backend.dto.AssignAssessmentRequest
import com.medicalsystem.backend.dto.SubmitAssessmentRequest
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.AssessmentAssignmentRepository
import com.medicalsystem.backend.repository.StudentRepository
import com.medicalsystem.backend.repository.UserRepository
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.kotlin.any
import org.mockito.junit.jupiter.MockitoExtension
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.*

@ExtendWith(MockitoExtension::class)
class AssessmentServiceTest {

    @Mock
    private lateinit var assignmentRepository: AssessmentAssignmentRepository

    @Mock
    private lateinit var studentRepository: StudentRepository

    @Mock
    private lateinit var userRepository: UserRepository

    @Mock
    private lateinit var scaleRepository: AssessmentScaleRepository

    @Mock
    private lateinit var scaleSettingRepository: com.medicalsystem.backend.repository.AssessmentScaleSettingJpaRepository

    @Mock
    private lateinit var dispatchRepository: com.medicalsystem.backend.repository.AssessmentDispatchRepository

    @Mock
    private lateinit var domainEventPublisher: com.medicalsystem.backend.event.DomainEventPublisher

    @Mock
    private lateinit var scaleDraftService: ScaleDraftService

    private lateinit var clock: Clock
    
    private lateinit var assessmentService: AssessmentService

    private val teacherUser = User(
        id = 101L,
        name = "Teacher Li",
        email = EmailAddress("teacher.li@example.com"),
        role = UserRole.TEACHER
    )

    private val studentUser = User(
        id = 10L,
        name = "Alex Wang",
        email = EmailAddress("alex.wang@example.com"),
        role = UserRole.STUDENT
    )

    private val otherStudentUser = User(
        id = 20L,
        name = "Bob Smith",
        email = EmailAddress("bob.smith@example.com"),
        role = UserRole.STUDENT
    )

    private val sampleCollege = College(
        id = 1L,
        name = "School of Computer Science"
    )

    private val sampleMajor = Major(
        id = 1L,
        name = "Computer Science",
        college = sampleCollege
    )

    private val sampleStudent = Student(
        id = 10L,
        studentNumber = "STU001",
        name = "Alex Wang",
        major = sampleMajor,
        enrollmentDate = LocalDate.of(2023, 9, 1),
        riskStatus = RiskStatus.LOW,
        demographics = null,
        assignedTeacherId = null
    )

    private val sampleScale = AssessmentScale(
        batteryCode = "MENTAL_HEALTH_ASSESSMENT",
        title = "PHQ-9 抑郁症筛查量表",
        subtitle = "Patient Health Questionnaire-9",
        description = "国际公认的抑郁症状自评筛查量表",
        duration = "5-10 分钟",
        orderNum = 1,
        sections = listOf(
            AssessmentSection(
                code = "phq9",
                title = "情绪状况评估",
                subtitle = "PHQ-9",
                description = "在过去的两周里，您有多少时间受到以下问题的困扰？",
                orderNum = 1,
                questions = (1..9).map {
                    AssessmentQuestion(
                        code = "phq9_$it",
                        text = "Question $it",
                        orderNum = it,
                        optionGroup = AssessmentOptionGroup(
                            name = "phq_options",
                            options = (0..3).map { opt -> AssessmentOption(value = opt, label = "Option $opt") }
                        )
                    )
                }
            )
        )
    )

    @BeforeEach
    fun setup() {
        clock = Clock.fixed(Instant.parse("2026-08-01T10:00:00Z"), ZoneId.of("UTC"))
        assessmentService = AssessmentService(
            assignmentRepository,
            studentRepository,
            userRepository,
            scaleRepository,
            scaleSettingRepository,
            dispatchRepository,
            clock,
            scaleDraftService = scaleDraftService,
            domainEventPublisher = domainEventPublisher
        )
    }

    @Test
    fun `getAssessmentsForUser returns mapped assignments for student`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING,
            assignedAt = LocalDateTime.now(clock),
            dueDate = LocalDate.now(clock).plusDays(7)
        )

        `when`(assignmentRepository.findByStudentId(10L)).thenReturn(listOf(assignment))
        `when`(userRepository.findAllById(setOf(101L))).thenReturn(listOf(teacherUser))
        `when`(scaleRepository.findAll()).thenReturn(listOf(sampleScale))

        val result = assessmentService.getAssessmentsForUser(studentUser)

        assertEquals(1, result.size)
        assertEquals("PHQ-9 抑郁症筛查量表", result[0].title)
        assertEquals("Teacher Li", result[0].assignedBy.name)
        assertEquals(AssessmentStatus.PENDING, result[0].status)
        assertEquals(0, result[0].completionPercentage)
    }

    @Test
    fun `getAssessmentDetails throws ForbiddenException if student does not own assignment`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT")
        )

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))

        assertThrows<ForbiddenException> {
            assessmentService.getAssessmentDetails(1L, otherStudentUser)
        }
    }

    @Test
    fun `getAssessmentDetails returns details when authorized`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.of(sampleScale))
        `when`(userRepository.findById(101L)).thenReturn(Optional.of(teacherUser))

        val result = assessmentService.getAssessmentDetails(1L, studentUser)

        assertEquals(1L, result.id)
        assertEquals("PHQ-9 抑郁症筛查量表", result.title)
        assertEquals(1, result.sections.size)
        assertEquals(9, result.requiredQuestionIds.size)
    }

    @Test
    fun `assignToStudent succeeds when educator has visibility`() {
        val request = AssignAssessmentRequest(
            studentId = 10L,
            batteryCodes = listOf("MENTAL_HEALTH_ASSESSMENT"),
            dueDate = LocalDate.now(clock).plusDays(14)
        )

        `when`(studentRepository.findByIdAndVisibleTo(10L, teacherUser)).thenReturn(Optional.of(sampleStudent))
        `when`(assignmentRepository.findPendingByStudentIdAndBatteryCode(10L, "MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.empty())
        `when`(dispatchRepository.save(any())).thenAnswer { invocation ->
            val arg = invocation.arguments[0] as AssessmentDispatch
            arg.copy(id = 99L)
        }
        `when`(assignmentRepository.save(any())).thenAnswer { invocation ->
            val arg = invocation.arguments[0] as AssessmentAssignment
            arg.copy(id = 55L)
        }

        val result = assessmentService.assignToStudent(request, teacherUser)

        assertEquals(1, result.assignedCount)
        org.mockito.kotlin.verify(domainEventPublisher, org.mockito.kotlin.atLeastOnce()).publish(any())
    }

    @Test
    fun `assignToStudent throws ForbiddenException if student attempts to assign`() {
        val request = AssignAssessmentRequest(
            studentId = 10L,
            batteryCodes = listOf("MENTAL_HEALTH_ASSESSMENT")
        )

        assertThrows<ForbiddenException> {
            assessmentService.assignToStudent(request, studentUser)
        }
    }

    @Test
    fun `submitAssessment calculates score and completes assignment`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )

        val answers = (1..9).map { AnswerSubmissionDto("phq9_$it", 2) } // Total: 18 -> High Risk
        val request = SubmitAssessmentRequest(answers = answers)

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.of(sampleScale))
        `when`(assignmentRepository.save(any())).thenAnswer { it.arguments[0] as AssessmentAssignment }

        val response = assessmentService.submitAssessment(1L, request, studentUser)

        assertTrue(response.success)
        assertEquals(9, response.totalQuestionsAnswered)
        assertEquals(AssessmentStatus.COMPLETED, assignment.status)
        org.mockito.kotlin.verify(scaleDraftService).purgeDraft(10L, "MENTAL_HEALTH_ASSESSMENT")
        val eventCaptor = org.mockito.kotlin.argumentCaptor<com.medicalsystem.backend.event.DomainEvent>()
        org.mockito.kotlin.verify(domainEventPublisher).publish(eventCaptor.capture())
        val completedEvent = eventCaptor.firstValue as com.medicalsystem.backend.event.AssessmentCompletedEvent
        assertEquals(10L, completedEvent.studentId)
        assertEquals(1, completedEvent.completedTests.size)
        assertEquals(18, completedEvent.completedTests[0].score.points)
        assertEquals(27, completedEvent.completedTests[0].score.max)
    }

    @Test
    fun `submitAssessment throws ConflictException if already completed`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.COMPLETED
        )

        val answers = (1..9).map { AnswerSubmissionDto("phq9_$it", 0) }
        val request = SubmitAssessmentRequest(answers = answers)

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.of(sampleScale))

        assertThrows<ConflictException> {
            assessmentService.submitAssessment(1L, request, studentUser)
        }
    }

    @Test
    fun `recordProgress saves draft answers successfully`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )

        val answers = mapOf("phq9_1" to 2, "phq9_2" to 1)
        val request = com.medicalsystem.backend.dto.RecordProgressRequest(answers = answers)

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))

        assessmentService.recordProgress(1L, request, studentUser)

        assertEquals(answers, assignment.answers)
        org.mockito.kotlin.verify(scaleDraftService).saveDraft(
            org.mockito.kotlin.eq(10L),
            org.mockito.kotlin.eq("MENTAL_HEALTH_ASSESSMENT"),
            any()
        )
    }

    @Test
    fun `recordProgress throws ForbiddenException for different user`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )

        val answers = mapOf("phq9_1" to 2)
        val request = com.medicalsystem.backend.dto.RecordProgressRequest(answers = answers)

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))

        assertThrows<ForbiddenException> {
            assessmentService.recordProgress(1L, request, otherStudentUser)
        }
    }

    @Test
    fun `recordProgress throws IllegalStateException if already completed`() {
        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.COMPLETED
        )

        val answers = mapOf("phq9_1" to 2)
        val request = com.medicalsystem.backend.dto.RecordProgressRequest(answers = answers)

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))

        assertThrows<IllegalStateException> {
            assessmentService.recordProgress(1L, request, studentUser)
        }
    }

    @Test
    fun `submitAssessment commits transaction before publishing pendingRiskStatusChangedEvent`() {
        val clinicalRiskEvaluator = org.mockito.kotlin.mock<ClinicalRiskEvaluator>()
        val transactionManager = org.mockito.kotlin.mock<org.springframework.transaction.PlatformTransactionManager>()
        val txStatus = org.springframework.transaction.support.SimpleTransactionStatus()
        `when`(transactionManager.getTransaction(any())).thenReturn(txStatus)

        val serviceWithTx = AssessmentService(
            assignmentRepository,
            studentRepository,
            userRepository,
            scaleRepository,
            scaleSettingRepository,
            dispatchRepository,
            clock,
            scaleDraftService = scaleDraftService,
            clinicalRiskEvaluator = clinicalRiskEvaluator,
            domainEventPublisher = domainEventPublisher,
            transactionManager = transactionManager
        )

        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )
        val answers = (1..9).map { AnswerSubmissionDto("phq9_$it", 2) }
        val request = SubmitAssessmentRequest(answers = answers)

        val pendingRiskEvent = com.medicalsystem.backend.event.StudentRiskStatusChangedEvent(
            studentId = 10L,
            oldStatus = RiskStatus.LOW,
            newStatus = RiskStatus.HIGH,
            riskFlags = listOf("SUICIDAL_IDEATION"),
            scaleCode = "PHQ_9",
            notificationsAlreadySent = true
        )
        val adhdResult = ThreeTierScreeningEvaluator.AdhdScreeningResult(
            isAdhdList = false,
            adScore = 0,
            hdScore = 0,
            asrsTotal = 0,
            childhoodScore = 0,
            phq9Score = 18,
            metTotalThreshold = false,
            metDimensionThreshold = false,
            metChildhoodThreshold = false,
            metPhqExclusion = false
        )
        val riskResult = ClinicalRiskAssessmentResult(
            riskStatus = RiskStatus.HIGH,
            flags = setOf(RiskFlagName.SUICIDAL_IDEATION),
            phq9Score = 18,
            gad7Score = 0,
            isAcuteRisk = true,
            dangerLevel = ThreeTierScreeningEvaluator.DangerLevel.HIGH,
            ghq12BinaryTotal = 0,
            otherRiskFactorCount = 0,
            layer2Positive = false,
            screeningReasons = emptyList(),
            screeningReasonsJoined = "",
            scidInterview = false,
            adhd = adhdResult,
            pendingRiskStatusChangedEvent = pendingRiskEvent
        )

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.of(sampleScale))
        `when`(assignmentRepository.save(any())).thenAnswer { it.arguments[0] as AssessmentAssignment }
        `when`(
            clinicalRiskEvaluator.evaluateRisk(
                org.mockito.kotlin.eq(10L),
                any(),
                any(),
                org.mockito.kotlin.eq(true)
            )
        ).thenReturn(riskResult)

        val response = serviceWithTx.submitAssessment(1L, request, studentUser)

        assertTrue(response.success)
        val ordered = org.mockito.kotlin.inOrder(clinicalRiskEvaluator, transactionManager, domainEventPublisher)
        ordered.verify(clinicalRiskEvaluator).evaluateRisk(
            org.mockito.kotlin.eq(10L),
            any(),
            any(),
            org.mockito.kotlin.eq(true)
        )
        ordered.verify(domainEventPublisher).publish(any<com.medicalsystem.backend.event.AssessmentCompletedEvent>())
        ordered.verify(transactionManager).commit(txStatus)
        ordered.verify(domainEventPublisher).publish(pendingRiskEvent)
    }

    @Test
    fun `submitAssessment remains resilient when publishing pendingRiskStatusChangedEvent throws`() {
        val clinicalRiskEvaluator = org.mockito.kotlin.mock<ClinicalRiskEvaluator>()
        val transactionManager = org.mockito.kotlin.mock<org.springframework.transaction.PlatformTransactionManager>()
        val txStatus = org.springframework.transaction.support.SimpleTransactionStatus()
        `when`(transactionManager.getTransaction(any())).thenReturn(txStatus)

        val serviceWithTx = AssessmentService(
            assignmentRepository,
            studentRepository,
            userRepository,
            scaleRepository,
            scaleSettingRepository,
            dispatchRepository,
            clock,
            scaleDraftService = scaleDraftService,
            clinicalRiskEvaluator = clinicalRiskEvaluator,
            domainEventPublisher = domainEventPublisher,
            transactionManager = transactionManager
        )

        val assignment = AssessmentAssignment(
            id = 1L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )
        val answers = (1..9).map { AnswerSubmissionDto("phq9_$it", 2) }
        val request = SubmitAssessmentRequest(answers = answers)

        val pendingRiskEvent = com.medicalsystem.backend.event.StudentRiskStatusChangedEvent(
            studentId = 10L,
            oldStatus = RiskStatus.LOW,
            newStatus = RiskStatus.HIGH,
            riskFlags = listOf("SUICIDAL_IDEATION"),
            scaleCode = "PHQ_9",
            notificationsAlreadySent = true
        )
        val adhdResult = ThreeTierScreeningEvaluator.AdhdScreeningResult(
            isAdhdList = false,
            adScore = 0,
            hdScore = 0,
            asrsTotal = 0,
            childhoodScore = 0,
            phq9Score = 18,
            metTotalThreshold = false,
            metDimensionThreshold = false,
            metChildhoodThreshold = false,
            metPhqExclusion = false
        )
        val riskResult = ClinicalRiskAssessmentResult(
            riskStatus = RiskStatus.HIGH,
            flags = setOf(RiskFlagName.SUICIDAL_IDEATION),
            phq9Score = 18,
            gad7Score = 0,
            isAcuteRisk = true,
            dangerLevel = ThreeTierScreeningEvaluator.DangerLevel.HIGH,
            ghq12BinaryTotal = 0,
            otherRiskFactorCount = 0,
            layer2Positive = false,
            screeningReasons = emptyList(),
            screeningReasonsJoined = "",
            scidInterview = false,
            adhd = adhdResult,
            pendingRiskStatusChangedEvent = pendingRiskEvent
        )

        `when`(assignmentRepository.findById(1L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.of(sampleScale))
        `when`(assignmentRepository.save(any())).thenAnswer { it.arguments[0] as AssessmentAssignment }
        `when`(
            clinicalRiskEvaluator.evaluateRisk(
                org.mockito.kotlin.eq(10L),
                any(),
                any(),
                org.mockito.kotlin.eq(true)
            )
        ).thenReturn(riskResult)
        org.mockito.Mockito.lenient()
            .doThrow(RuntimeException("simulated listener failure"))
            .`when`(domainEventPublisher).publish(pendingRiskEvent)

        val response = serviceWithTx.submitAssessment(1L, request, studentUser)
        assertTrue(response.success)
        org.mockito.kotlin.verify(transactionManager).commit(txStatus)
    }

    @Test
    fun `submitAssessment allows empty and partial submission for all-optional BASE7 and EXIT scales`() {
        val base7Scale = AssessmentScale(
            batteryCode = "trial_baseline_covariates",
            title = "基线背景与协变量",
            duration = "3 分钟",
            orderNum = 1,
            noPrefill = true,
            sections = listOf(
                AssessmentSection(
                    code = "trial_baseline_covariates",
                    title = "基线背景与协变量",
                    orderNum = 1,
                    questions = listOf(
                        AssessmentQuestion(code = "distress", text = "distress", orderNum = 1, type = "scale", required = false, min = 0.0, max = 10.0),
                        AssessmentQuestion(code = "impact", text = "impact", orderNum = 2, type = "scale", required = false, min = 0.0, max = 10.0),
                        AssessmentQuestion(code = "willingness", text = "willingness", orderNum = 3, type = "scale", required = false, min = 0.0, max = 10.0),
                        AssessmentQuestion(code = "expectancy", text = "expectancy", orderNum = 4, type = "scale", required = false, min = 0.0, max = 10.0),
                        AssessmentQuestion(code = "preference", text = "preference", orderNum = 5, type = "single", required = false),
                        AssessmentQuestion(code = "prior_tool", text = "prior_tool", orderNum = 6, type = "single", required = false),
                        AssessmentQuestion(code = "current_help", text = "current_help", orderNum = 7, type = "multiple", required = false, exclusiveOptions = listOf("没有", "不愿回答"))
                    )
                )
            )
        )
        val assignment = AssessmentAssignment(
            id = 50L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("trial_baseline_covariates"),
            status = AssessmentStatus.PENDING
        )
        `when`(assignmentRepository.findById(50L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("trial_baseline_covariates")).thenReturn(Optional.of(base7Scale))
        `when`(assignmentRepository.save(any())).thenAnswer { it.arguments[0] as AssessmentAssignment }

        val emptyResponse = assessmentService.submitAssessment(50L, SubmitAssessmentRequest(answers = emptyMap<String, Any>()), studentUser)
        assertTrue(emptyResponse.success)
        assertEquals(0, emptyResponse.totalQuestionsAnswered)
        assertEquals("SKIPPED", emptyResponse.status)
        assertEquals(AssessmentStatus.SKIPPED, assignment.status)
        assertNull(assignment.answers?.get("distress"))
        assertNull(assignment.answers?.get("current_help"))
        org.mockito.kotlin.verify(scaleDraftService).purgeDraft(10L, "trial_baseline_covariates")

        // EXIT with 3 distinct matrix_single rows and omitted comment
        val exitScale = AssessmentScale(
            batteryCode = "trial_endpoint_feedback",
            title = "第7天学习体验与同期帮助",
            duration = "3 分钟",
            orderNum = 2,
            noPrefill = true,
            sections = listOf(
                AssessmentSection(
                    code = "trial_endpoint_feedback",
                    title = "第7天学习体验与同期帮助",
                    orderNum = 1,
                    questions = listOf(
                        AssessmentQuestion(code = "acceptability", text = "acceptability", orderNum = 1, type = "scale", required = false, min = 0.0, max = 10.0),
                        AssessmentQuestion(code = "other_tool", text = "other_tool", orderNum = 2, type = "single", required = false),
                        AssessmentQuestion(
                            code = "support_change",
                            text = "support_change",
                            orderNum = 3,
                            type = "matrix_single",
                            required = false,
                            matrixRows = listOf(
                                AssessmentMatrixRow("counsel", "一般心理咨询"),
                                AssessmentMatrixRow("therapy", "心理治疗"),
                                AssessmentMatrixRow("medicine", "相关用药")
                            )
                        ),
                        AssessmentQuestion(code = "comment", text = "comment", orderNum = 4, type = "text", required = false, multiline = true)
                    )
                )
            )
        )
        val exitAssignment = AssessmentAssignment(
            id = 51L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("trial_endpoint_feedback"),
            status = AssessmentStatus.PENDING
        )
        `when`(assignmentRepository.findById(51L)).thenReturn(Optional.of(exitAssignment))
        `when`(scaleRepository.findByBatteryCode("trial_endpoint_feedback")).thenReturn(Optional.of(exitScale))

        val matrixAnswers = mapOf(
            "support_change" to mapOf(
                "counsel" to "继续且未变",
                "therapy" to "新增或改变",
                "medicine" to "未用"
            )
        )
        val exitResponse = assessmentService.submitAssessment(51L, SubmitAssessmentRequest(answers = matrixAnswers), studentUser)
        assertTrue(exitResponse.success)
        assertEquals("COMPLETED", exitResponse.status)
        assertEquals(AssessmentStatus.COMPLETED, exitAssignment.status)
        @Suppress("UNCHECKED_CAST")
        val savedMatrix = exitAssignment.answers?.get("support_change") as Map<String, String>
        assertEquals("继续且未变", savedMatrix["counsel"])
        assertEquals("新增或改变", savedMatrix["therapy"])
        assertEquals("未用", savedMatrix["medicine"])
        assertNull(exitAssignment.answers?.get("comment"))
    }

    @Test
    fun `submitAssessment marks EXIT SKIPPED for blank comment and COMPLETED for non-blank comment only`() {
        val exitScale = AssessmentScale(
            batteryCode = "trial_endpoint_feedback",
            title = "第7天学习体验与同期帮助",
            duration = "3 分钟",
            orderNum = 2,
            noPrefill = true,
            sections = listOf(
                AssessmentSection(
                    code = "trial_endpoint_feedback",
                    title = "第7天学习体验与同期帮助",
                    orderNum = 1,
                    questions = listOf(
                        AssessmentQuestion(code = "comment", text = "comment", orderNum = 1, type = "text", required = false, multiline = true)
                    )
                )
            )
        )
        val blankAssignment = AssessmentAssignment(
            id = 52L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("trial_endpoint_feedback"),
            status = AssessmentStatus.PENDING
        )
        val nonBlankAssignment = AssessmentAssignment(
            id = 53L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("trial_endpoint_feedback"),
            status = AssessmentStatus.PENDING
        )
        `when`(assignmentRepository.findById(52L)).thenReturn(Optional.of(blankAssignment))
        `when`(assignmentRepository.findById(53L)).thenReturn(Optional.of(nonBlankAssignment))
        `when`(scaleRepository.findByBatteryCode("trial_endpoint_feedback")).thenReturn(Optional.of(exitScale))
        `when`(assignmentRepository.save(any())).thenAnswer { it.arguments[0] as AssessmentAssignment }

        assertThrows<com.medicalsystem.backend.exception.AssessmentValidationException> {
            assessmentService.submitAssessment(52L, SubmitAssessmentRequest(answers = mapOf("unknown" to "")), studentUser)
        }
        assertEquals(AssessmentStatus.PENDING, blankAssignment.status)

        for (invalid in listOf("invalid", listOf("invalid"), listOf(mapOf("value" to 1)))) {
            assertThrows<com.medicalsystem.backend.exception.ValidationException> {
                assessmentService.submitAssessment(52L, SubmitAssessmentRequest(answers = invalid), studentUser)
            }
        }
        assertEquals(AssessmentStatus.PENDING, blankAssignment.status)

        val blankRes = assessmentService.submitAssessment(52L, SubmitAssessmentRequest(answers = mapOf("comment" to "   ", "__note_comment" to "note")), studentUser)
        assertEquals("SKIPPED", blankRes.status)
        assertEquals(0, blankRes.totalQuestionsAnswered)
        assertEquals(AssessmentStatus.SKIPPED, blankAssignment.status)

        val nonBlankRes = assessmentService.submitAssessment(53L, SubmitAssessmentRequest(answers = mapOf("comment" to "挺有帮助")), studentUser)
        assertEquals("COMPLETED", nonBlankRes.status)
        assertEquals(1, nonBlankRes.totalQuestionsAnswered)
        assertEquals(AssessmentStatus.COMPLETED, nonBlankAssignment.status)
    }

    @Test
    fun `submitAssessment marks empty POST_SESSION as SKIPPED and skips risk evaluator and projection`() {
        val clinicalRiskEvaluator = org.mockito.kotlin.mock<ClinicalRiskEvaluator>()
        val demographicsProjectionService = org.mockito.kotlin.mock<DemographicsProjectionService>()
        val serviceWithHooks = AssessmentService(
            assignmentRepository,
            studentRepository,
            userRepository,
            scaleRepository,
            scaleSettingRepository,
            dispatchRepository,
            clock,
            scaleDraftService = scaleDraftService,
            clinicalRiskEvaluator = clinicalRiskEvaluator,
            domainEventPublisher = domainEventPublisher,
            demographicsProjectionService = demographicsProjectionService
        )
        val postSessionScale = AssessmentScale(
            batteryCode = "post_session",
            title = "练习后简短反馈",
            duration = "1 分钟",
            orderNum = 3,
            noPrefill = true,
            sections = listOf(
                AssessmentSection(
                    code = "post_session",
                    title = "练习后简短反馈",
                    orderNum = 1,
                    questions = listOf(
                        AssessmentQuestion(code = "mood_now", text = "mood_now", orderNum = 1, type = "scale", required = false, min = 0.0, max = 10.0)
                    )
                )
            )
        )
        val assignment = AssessmentAssignment(
            id = 54L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("post_session"),
            status = AssessmentStatus.PENDING
        )
        `when`(assignmentRepository.findById(54L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("post_session")).thenReturn(Optional.of(postSessionScale))
        `when`(assignmentRepository.save(any())).thenAnswer { it.arguments[0] as AssessmentAssignment }

        val res = serviceWithHooks.submitAssessment(54L, SubmitAssessmentRequest(answers = emptyMap<String, Any>()), studentUser)
        assertEquals("SKIPPED", res.status)
        assertEquals(0, res.totalQuestionsAnswered)
        assertEquals(AssessmentStatus.SKIPPED, assignment.status)
        org.mockito.kotlin.verify(scaleDraftService).purgeDraft(10L, "post_session")
        org.mockito.kotlin.verifyNoInteractions(clinicalRiskEvaluator)
        org.mockito.kotlin.verifyNoInteractions(demographicsProjectionService)
    }

    @Test
    fun `submitAssessment rejects resubmitting a SKIPPED BASE7 POST_SESSION or EXIT assignment with ConflictException`() {
        val codes = listOf("trial_baseline_covariates", "post_session", "trial_endpoint_feedback")
        codes.forEachIndexed { idx, code ->
            val id = 70L + idx
            val scale = AssessmentScale(
                batteryCode = code,
                title = code,
                duration = "1 分钟",
                orderNum = 1,
                noPrefill = true,
                sections = listOf(
                    AssessmentSection(
                        code = code,
                        title = code,
                        orderNum = 1,
                        questions = listOf(
                            AssessmentQuestion(code = "q1", text = "q1", orderNum = 1, type = "text", required = false)
                        )
                    )
                )
            )
            val skipped = AssessmentAssignment(
                id = id,
                studentId = 10L,
                assignedByUserId = 101L,
                batteryCode = BatteryId(code),
                status = AssessmentStatus.SKIPPED
            )
            `when`(assignmentRepository.findById(id)).thenReturn(Optional.of(skipped))
            `when`(scaleRepository.findByBatteryCode(code)).thenReturn(Optional.of(scale))

            assertThrows<ConflictException> {
                assessmentService.submitAssessment(id, SubmitAssessmentRequest(answers = mapOf("q1" to "value")), studentUser)
            }
            assertThrows<ConflictException> {
                assessmentService.submitAssessment(id, SubmitAssessmentRequest(answers = emptyMap<String, Any>()), studentUser)
            }
        }
    }

    @Test
    fun `submitAssessment still rejects empty answers for required scales`() {
        val assignment = AssessmentAssignment(
            id = 60L,
            studentId = 10L,
            assignedByUserId = 101L,
            batteryCode = BatteryId("MENTAL_HEALTH_ASSESSMENT"),
            status = AssessmentStatus.PENDING
        )
        `when`(assignmentRepository.findById(60L)).thenReturn(Optional.of(assignment))
        `when`(scaleRepository.findByBatteryCode("MENTAL_HEALTH_ASSESSMENT")).thenReturn(Optional.of(sampleScale))

        assertThrows<com.medicalsystem.backend.exception.ValidationException> {
            assessmentService.submitAssessment(60L, SubmitAssessmentRequest(answers = emptyMap<String, Any>()), studentUser)
        }
    }
}
