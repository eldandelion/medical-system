package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.event.DomainEventPublisher
import com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.*
import com.medicalsystem.backend.service.alerts.AlertRuleEngine
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.kotlin.mock
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.core.io.ByteArrayResource
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate

@SpringBootTest
@Transactional
class ClinicalRiskEvaluatorTest {

    @Autowired
    private lateinit var clinicalRiskEvaluator: ClinicalRiskEvaluator

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Autowired
    private lateinit var studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository

    @Autowired
    private lateinit var notificationRepository: NotificationRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var teacherJpaRepository: TeacherJpaRepository

    @Autowired
    private lateinit var notificationService: NotificationService

    @Autowired
    private lateinit var eventPublisher: DomainEventPublisher

    @Autowired
    private lateinit var alertRuleEngine: AlertRuleEngine

    private lateinit var studentUser: UserEntity
    private lateinit var headCouncillorUser: UserEntity

    @BeforeEach
    fun setUp() {
        val college = collegeJpaRepository.findAll().firstOrNull() ?: collegeJpaRepository.save(CollegeEntity(name = "信息学院"))
        val major = majorJpaRepository.findAll().firstOrNull() ?: majorJpaRepository.save(MajorEntity(name = "软件工程", college = college))

        studentUser = userJpaRepository.save(
            UserEntity(
                name = "测试学生",
                role = UserRole.STUDENT,
                email = EmailAddress("risk_stu_${System.currentTimeMillis()}@univ.edu.cn"),
                status = AccountStatus.ACTIVE
            )
        )

        studentJpaRepository.save(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "STU_RISK_001",
                name = "测试学生",
                major = major,
                enrollmentDate = LocalDate.now()
            )
        )

        studentHealthProfileJpaRepository.save(
            StudentHealthProfileEntity(
                studentId = studentUser.id,
                riskStatus = RiskStatus.LOW
            )
        )

        headCouncillorUser = userJpaRepository.save(
            UserEntity(
                name = "辅导员老师",
                role = UserRole.HEAD_COUNSELLOR,
                email = EmailAddress("hc_${System.currentTimeMillis()}@univ.edu.cn"),
                status = AccountStatus.ACTIVE
            )
        )
    }

    @Test
    fun `testAcuteSuicidalIdeation_AlertsHeadCouncillor`() {
        // 甲方文档编码：是非题"是"=0
        val answers = mapOf<String, Any>(
            "ghq_23" to 0,
            "phq9_1" to 0
        )

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.HIGH, result.riskStatus)
        assertTrue(result.flags.contains(RiskFlagName.SUICIDAL_IDEATION))
        assertTrue(result.isAcuteRisk)

        // Verify profile updated in DB
        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).get()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)
        assertTrue(profile.riskFlags.any { it.name == RiskFlagName.SUICIDAL_IDEATION })

        // Verify notification delivered to Head Councillor
        val hcNotifications = notificationRepository.findByUserIdOrderByCreatedAtDesc(headCouncillorUser.id)
        val hcNotif = hcNotifications.firstOrNull { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC }
        assertNotNull(hcNotif)
        assertEquals(NotificationActionType.VIEW_STUDENT, hcNotif!!.actionType)
        assertEquals(studentUser.id, hcNotif.actionTargetId)
    }

    @Test
    fun `testAcuteSuicidalIdeation_AlertsAssignedTeacher`() {
        val college = collegeJpaRepository.findAll().first()
        val teacherUser = userJpaRepository.save(
            UserEntity(
                name = "班主任李老师",
                role = UserRole.TEACHER,
                email = EmailAddress("teacher_${System.currentTimeMillis()}@univ.edu.cn"),
                status = AccountStatus.ACTIVE
            )
        )
        val teacherEntity = teacherJpaRepository.save(
            TeacherEntity(
                userId = teacherUser.id,
                employeeNumber = "TEA_001",
                college = college
            )
        )

        // Assign teacher to student
        val student = studentJpaRepository.findById(studentUser.id).get()
        student.assignedTeacher = teacherEntity
        studentJpaRepository.save(student)

        val answers = mapOf<String, Any>(
            "ghq_23" to 0,
            "phq9_1" to 0
        )

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)
        assertEquals(RiskStatus.HIGH, result.riskStatus)

        // Verify notification delivered to assigned teacher
        val teacherNotifications = notificationRepository.findByUserIdOrderByCreatedAtDesc(teacherUser.id)
        val teacherNotif = teacherNotifications.firstOrNull { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER }
        assertNotNull(teacherNotif)
        assertEquals(NotificationActionType.VIEW_STUDENT, teacherNotif!!.actionType)
        assertEquals(studentUser.id, teacherNotif.actionTargetId)
        assertEquals("HIGH", teacherNotif.payload["level"])
        assertEquals("STU_RISK_001", teacherNotif.payload["studentNumber"])
    }

    @Test
    fun `testHighRisk_WhenTeacherUnassigned_SkipsTeacherNotificationWithoutError`() {
        val answers = mapOf<String, Any>(
            "ghq_23" to 0
        )

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)
        assertEquals(RiskStatus.HIGH, result.riskStatus)

        // Head councillor notified
        val hcNotifications = notificationRepository.findByUserIdOrderByCreatedAtDesc(headCouncillorUser.id)
        assertTrue(hcNotifications.any { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC })
    }

    @Test
    fun `testSuicideAttemptHistory`() {
        // 甲方文档编码："是"=0、"否"=1
        val answers = mapOf<String, Any>(
            "ghq_22" to 0,
            "ghq_23" to 1
        )

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.HIGH, result.riskStatus)
        assertTrue(result.flags.contains(RiskFlagName.SUICIDE_ATTEMPT))
        assertTrue(result.isAcuteRisk)

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).get()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)
        assertTrue(profile.riskFlags.any { it.name == RiskFlagName.SUICIDE_ATTEMPT })
    }

    @Test
    fun `testSelfHarmFlag_OnlyOnOption1OrAbove`() {
        // 甲方文档编码：nssi_1 = 0 即"0次"（无自伤）
        val negativeAnswers = mapOf<String, Any>("nssi_1" to 0)
        val negResult = clinicalRiskEvaluator.evaluateRisk(studentUser.id, negativeAnswers)
        assertFalse(negResult.flags.contains(RiskFlagName.SELF_HARM))

        // 甲方文档编码：nssi_1 = 1 即"1~2次"（有自伤行为，≥1次）
        val positiveAnswers = mapOf<String, Any>("nssi_1" to 1)
        val posResult = clinicalRiskEvaluator.evaluateRisk(studentUser.id, positiveAnswers)
        assertTrue(posResult.flags.contains(RiskFlagName.SELF_HARM))
    }

    @Test
    fun `testHighDepressionScore_highRiskGatePlusPhq15_isTier2Positive`() {
        // 三层逻辑：第一层高危（GHQ二分=5）+ PHQ-9=18>=15 -> 第二层阳性，理由含 PHQ-9≥15。
        val answers = (1..5).associate { "ghq_$it" to 2 } + (1..9).associate { "phq9_$it" to 2 }

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.HIGH, result.riskStatus)
        assertEquals(ThreeTierScreeningEvaluator.DangerLevel.HIGH, result.dangerLevel)
        assertEquals(18, result.phq9Score)
        assertTrue(result.layer2Positive)
        assertTrue(result.screeningReasons.contains("PHQ-9≥15"))
        assertTrue(result.scidInterview)

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).get()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)
    }

    @Test
    fun `testPhqAloneWithoutGhqRisk_isLowRiskNotTier2`() {
        // PHQ-9=16（无自杀意念 phq9_9=0）且无 GHQ 危险 -> 第一层低危，不进入第二层（甲方分层法：第二层仅高危者）。
        val answers = (1..8).associate { "phq9_$it" to 2 } + ("phq9_9" to 0)

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.LOW, result.riskStatus)
        assertEquals(ThreeTierScreeningEvaluator.DangerLevel.LOW, result.dangerLevel)
        assertEquals(16, result.phq9Score)
        assertFalse(result.layer2Positive)
        assertTrue(result.screeningReasons.isEmpty())
    }

    @Test
    fun `testSuicidalIdeationAlone_withoutGhq_elevatesToHighRisk`() {
        // 自杀意念（phq9_9 >= 1）具备急性风险，直接归为 HIGH，触发高危警报流程
        val answers = mapOf("phq9_9" to 2)

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.HIGH, result.riskStatus)
        assertTrue(result.flags.contains(RiskFlagName.SUICIDAL_IDEATION))
    }

    @Test
    fun `testMediumDepressionScore_mediumGhq_isMediumRisk`() {
        // GHQ二分=3（无危险因子）-> 第一层中危 -> MEDIUM，不进入第二层。
        val answers = (1..3).associate { "ghq_$it" to 2 }

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.MEDIUM, result.riskStatus)
        assertEquals(ThreeTierScreeningEvaluator.DangerLevel.MEDIUM, result.dangerLevel)
        assertEquals(3, result.ghq12BinaryTotal)
        assertFalse(result.layer2Positive)

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).get()
        assertEquals(RiskStatus.MEDIUM, profile.riskStatus)
    }

    @Test
    fun `testNormalScore_LowRisk`() {
        // 甲方文档编码：是非题"否"=1
        val answers = mapOf<String, Any>(
            "ghq_22" to 1,
            "ghq_23" to 1,
            "phq9_1" to 0,
            "phq9_2" to 0
        )

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers)

        assertEquals(RiskStatus.LOW, result.riskStatus)
        assertEquals(0, result.phq9Score)
        assertFalse(result.isAcuteRisk)

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).get()
        assertEquals(RiskStatus.LOW, profile.riskStatus)
    }

    @Test
    fun `testEvaluateRisk_withCompletedTestsPopulated_PHQ9AndGHQ12`() {
        val completedTests = listOf(
            PsychometricTest(
                studentId = studentUser.id,
                testType = PsychometricTestType.PHQ_9,
                score = Score(points = 6, max = 27),
                testDate = LocalDate.now()
            ),
            PsychometricTest(
                studentId = studentUser.id,
                testType = PsychometricTestType.GHQ_12,
                score = Score(points = 1, max = 12),
                testDate = LocalDate.now()
            )
        )
        val answers = mapOf<String, Any>("phq9_9" to 1, "ghq_23" to 1)

        val result = clinicalRiskEvaluator.evaluateRisk(studentUser.id, answers, completedTests)

        assertEquals(RiskStatus.HIGH, result.riskStatus)
        assertTrue(result.isAcuteRisk)
        assertTrue(result.flags.contains(RiskFlagName.SUICIDAL_IDEATION))

        val hcNotif = notificationRepository.findByUserIdOrderByCreatedAtDesc(headCouncillorUser.id)
            .firstOrNull { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC }
        assertNotNull(hcNotif)
        assertEquals("PHQ_9,GHQ_12", hcNotif!!.payload["scaleCode"])
    }

    @Test
    fun `testEvaluateRisk_withCustomMediumRule_elevatesToMediumWithoutAcuteAlert`() {
        val customYaml = """
            rules:
              - code: PHQ9_MODERATE
                scaleCodes: [PHQ_9]
                condition: "phq9_total >= 10"
                resultingRiskLevel: MEDIUM
                resultingFlags: [SELF_HARM]
        """.trimIndent()
        val customEvaluator = ClinicalRiskEvaluator(
            studentHealthProfileJpaRepository,
            studentJpaRepository,
            userJpaRepository,
            notificationService,
            eventPublisher,
            AlertRuleEngine(ByteArrayResource(customYaml.toByteArray()))
        )

        val completedPhq9 = listOf(
            PsychometricTest(
                studentId = studentUser.id,
                testType = PsychometricTestType.PHQ_9,
                score = Score(points = 10, max = 27),
                testDate = LocalDate.now()
            )
        )
        // PHQ-9 总分 10 >= 10，GHQ 为低危，无急性 HIGH 规则命中
        val answers = (1..5).associate { "phq9_$it" to 2 }

        // 先验证未包含 PHQ_9 completedTests 时不命中该限定量表的规则
        val skippedResult = customEvaluator.evaluateRisk(studentUser.id, answers, emptyList())
        assertEquals(RiskStatus.LOW, skippedResult.riskStatus)
        assertTrue(skippedResult.flags.isEmpty())

        // 包含 PHQ_9 时命中 MEDIUM 规则，但不触发急性高危通知
        val matchedResult = customEvaluator.evaluateRisk(studentUser.id, answers, completedPhq9)
        assertEquals(RiskStatus.MEDIUM, matchedResult.riskStatus)
        assertFalse(matchedResult.isAcuteRisk)
        assertEquals(setOf(RiskFlagName.SELF_HARM), matchedResult.flags)

        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).get()
        assertEquals(RiskStatus.MEDIUM, profile.riskStatus)
        assertTrue(profile.riskFlags.any { it.name == RiskFlagName.SELF_HARM })
        val hcAlerts = notificationRepository.findByUserIdOrderByCreatedAtDesc(headCouncillorUser.id)
            .filter { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC }
        assertTrue(hcAlerts.isEmpty())
    }

    @Test
    fun `testEvaluateRisk_withDeferRiskEventPublishTrue_returnsPendingEventWithoutPublishingInline`() {
        val mockPublisher = mock<DomainEventPublisher>()
        val evaluator = ClinicalRiskEvaluator(
            studentHealthProfileJpaRepository,
            studentJpaRepository,
            userJpaRepository,
            notificationService,
            mockPublisher,
            alertRuleEngine
        )
        val completedPhq9 = listOf(
            PsychometricTest(
                studentId = studentUser.id,
                testType = PsychometricTestType.PHQ_9,
                score = Score(points = 6, max = 27),
                testDate = LocalDate.now()
            )
        )
        val answers = mapOf<String, Any>("phq9_9" to 2)

        val deferredResult = evaluator.evaluateRisk(
            studentId = studentUser.id,
            answers = answers,
            completedTests = completedPhq9,
            deferRiskEventPublish = true
        )

        assertEquals(RiskStatus.HIGH, deferredResult.riskStatus)
        verifyNoInteractions(mockPublisher)
        val pendingEvent = deferredResult.pendingRiskStatusChangedEvent
        assertNotNull(pendingEvent)
        assertEquals(studentUser.id, pendingEvent!!.studentId)
        assertEquals(RiskStatus.HIGH, pendingEvent.newStatus)
        assertTrue(pendingEvent.riskFlags.contains(RiskFlagName.SUICIDAL_IDEATION.name))
        assertEquals("PHQ_9", pendingEvent.scaleCode)
        assertTrue(pendingEvent.notificationsAlreadySent)

        val inlineResult = evaluator.evaluateRisk(
            studentId = studentUser.id,
            answers = answers,
            completedTests = completedPhq9,
            deferRiskEventPublish = false
        )
        assertNull(inlineResult.pendingRiskStatusChangedEvent)
        verify(mockPublisher).publish(org.mockito.kotlin.any<StudentRiskStatusChangedEvent>())
    }
}
