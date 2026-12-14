package com.medicalsystem.backend.event

import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.SchoolEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TeacherEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
import com.medicalsystem.backend.repository.ReferralJpaRepository
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.SchoolJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TeacherJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.service.NotificationService
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.doThrow
import org.mockito.kotlin.eq
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationEventPublisher
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import java.time.LocalDate
import java.util.concurrent.atomic.AtomicLong

/**
 * 服务端规则链端到端：StudentRiskStatusChangedEvent
 * - HIGH → 幂等自动转介（HEAD_COUNSELLOR 发起）+ 通知；
 * - MEDIUM → 不转介，仅通知带教老师（若有）。
 */
@SpringBootTest(
    properties = [
        "spring.datasource.url=jdbc:h2:mem:risk_status_listener_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class StudentRiskStatusChangedListenerIntegrationTest {

    @Autowired
    private lateinit var eventPublisher: ApplicationEventPublisher

    @Autowired
    private lateinit var referralRepository: ReferralJpaRepository

    @Autowired
    private lateinit var userRepository: UserJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Autowired
    private lateinit var schoolJpaRepository: SchoolJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var teacherJpaRepository: TeacherJpaRepository

    @MockitoSpyBean
    private lateinit var notificationService: NotificationService

    @MockitoSpyBean
    private lateinit var referralDomainRepository: ReferralRepository

    private val seq = AtomicLong(System.nanoTime())

    private data class SeededFixtures(
        val studentId: Long,
        val teacherUserId: Long,
        val hcUserId: Long
    )

    private fun seedStudentWithTeacher(): SeededFixtures {
        val sfx = seq.incrementAndGet()
        val school = schoolJpaRepository.save(SchoolEntity(name = " listener校区-$sfx"))
        val college = collegeJpaRepository.save(CollegeEntity(name = "listener学院-$sfx"))
        val major = majorJpaRepository.save(MajorEntity(name = "listener专业-$sfx", college = college))

        val hcUser = userRepository.save(
            UserEntity(
                name = "listenerHC-$sfx",
                role = UserRole.HEAD_COUNSELLOR,
                email = EmailAddress("listener-hc-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1380000${sfx.toString().takeLast(4)}"
            )
        )
        val teacherUser = userRepository.save(
            UserEntity(
                name = "listenerTeacher-$sfx",
                role = UserRole.TEACHER,
                email = EmailAddress("listener-t-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1370000${sfx.toString().takeLast(4)}"
            )
        )
        val teacher = teacherJpaRepository.save(
            TeacherEntity(userId = teacherUser.id, employeeNumber = "TEA-L-$sfx", college = college)
        )
        val studentUser = userRepository.save(
            UserEntity(
                name = "listenerStudent-$sfx",
                role = UserRole.STUDENT,
                email = EmailAddress("listener-s-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1390000${sfx.toString().takeLast(4)}"
            )
        )
        studentJpaRepository.save(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "STU-L-$sfx",
                name = "listener学生-$sfx",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                assignedTeacher = teacher
            )
        )
        return SeededFixtures(
            studentId = studentUser.id,
            teacherUserId = teacherUser.id,
            hcUserId = hcUser.id
        )
    }

    @Test
    fun `Given HIGH event, When published, Then creates 1 auto-referral in AWAITING_APPROVAL and notifies HC and teacher once`() {
        val (studentId, teacherUserId, hcUserId) = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL",
                notificationsAlreadySent = false
            )
        )

        val referrals = referralRepository.findAll().filter { it.studentId == studentId }
        assertEquals(1, referrals.size, "HIGH 信号应创建 1 条自动转介")
        assertEquals(RiskStatus.HIGH, referrals[0].riskLevel)
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)

        val hcAlerts = notificationService.getNotificationsForUser(hcUserId)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentId
            }
        assertEquals(1, hcAlerts.size, "HEAD_COUNSELLOR 应收到 1 条 ASSESSMENT_HIGH_RISK_ALERT_HC 通知")

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUserId)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentId
            }
        assertEquals(1, teacherAlerts.size, "带教老师应收到 1 条 ASSESSMENT_HIGH_RISK_ALERT_TEACHER 通知")
    }

    @Test
    fun `Given second HIGH event with existing open referral, When published, Then still one referral and HC and teacher alerts repeat`() {
        val (studentId, teacherUserId, hcUserId) = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL",
                notificationsAlreadySent = false
            )
        )
        val firstTeacherCount = notificationService.getNotificationsForUser(teacherUserId)
            .count {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentId
            }
        val firstHcCount = notificationService.getNotificationsForUser(hcUserId)
            .count {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentId
            }
        assertEquals(1, firstTeacherCount)
        assertEquals(1, firstHcCount)

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.HIGH,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL",
                notificationsAlreadySent = false
            )
        )

        // 转介仍只有一个（幂等创建不重复）
        assertEquals(1, referralRepository.findAll().count { it.studentId == studentId })
        // F2 回归：即使第二次 HIGH 事件因幂等跳过转介创建，HC 与带教老师的富化通知也必须重复送达
        val secondTeacherCount = notificationService.getNotificationsForUser(teacherUserId)
            .count {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentId
            }
        val secondHcCount = notificationService.getNotificationsForUser(hcUserId)
            .count {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentId
            }
        assertTrue(
            secondTeacherCount > firstTeacherCount,
            "第二次 HIGH 事件应再次通知带教老师（通知不因转介幂等而跳过）"
        )
        assertTrue(
            secondHcCount > firstHcCount,
            "第二次 HIGH 事件应再次通知 HEAD_COUNSELLOR（通知不因转介幂等而跳过）"
        )
    }

    @Test
    fun `Given MEDIUM event, When published, Then no referral created and teacher receives EXTERNAL_RISK_ALERT_TEACHER`() {
        val (studentId, teacherUserId, hcUserId) = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.MEDIUM,
                riskFlags = listOf("MIST_DISTRESS"),
                scaleCode = "MIST_EXTERNAL",
                notificationsAlreadySent = false
            )
        )

        assertEquals(0, referralRepository.findAll().count { it.studentId == studentId })
        val teacherNotifications = notificationService.getNotificationsForUser(teacherUserId)
        assertTrue(
            teacherNotifications.any { it.messageCode == NotificationMessageCode.EXTERNAL_RISK_ALERT_TEACHER },
            "MEDIUM 信号应发送 EXTERNAL_RISK_ALERT_TEACHER 给带教老师"
        )
        assertTrue(
            teacherNotifications.none { it.messageCode == NotificationMessageCode.REFERRAL_CREATED_FOR_STUDENT_TEACHER },
            "MEDIUM 信号不应触发 REFERRAL_CREATED_FOR_STUDENT_TEACHER"
        )
        assertTrue(
            notificationService.getNotificationsForUser(hcUserId).none { it.actionTargetId == studentId },
            "MEDIUM 信号不应向 HEAD_COUNSELLOR 发送高危告警"
        )
    }

    @Test
    fun `Given LOW event, When published, Then no referral created and teacher receives 0 alerts`() {
        val (studentId, teacherUserId, hcUserId) = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.LOW,
                riskFlags = emptyList(),
                scaleCode = "MIST_EXTERNAL",
                notificationsAlreadySent = false
            )
        )

        assertEquals(0, referralRepository.findAll().count { it.studentId == studentId })
        assertEquals(0, notificationService.getNotificationsForUser(teacherUserId).size)
        assertTrue(notificationService.getNotificationsForUser(hcUserId).none { it.actionTargetId == studentId })
    }

    @Test
    fun `Given HIGH event with notificationsAlreadySent true, When published, Then creates 1 auto-referral and sends 0 duplicate notifications`() {
        val (studentId, teacherUserId, hcUserId) = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("SUICIDAL_IDEATION"),
                scaleCode = "PHQ_9",
                notificationsAlreadySent = true
            )
        )

        val referrals = referralRepository.findAll().filter { it.studentId == studentId }
        assertEquals(1, referrals.size, "notificationsAlreadySent=true 时仍应由 StudentHealthProfileRiskListener 创建 1 条自动转介")
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)

        val hcAlerts = notificationService.getNotificationsForUser(hcUserId)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentId
            }
        assertEquals(0, hcAlerts.size, "notificationsAlreadySent=true 时 StudentRiskStatusChangedListener 不得重复发送 HC 告警")

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUserId)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentId
            }
        assertEquals(0, teacherAlerts.size, "notificationsAlreadySent=true 时 StudentRiskStatusChangedListener 不得重复发送教师告警")
    }

    @Test
    fun `Given two active HCs and one teacher, When first HC notification fails, Then sibling HC, teacher notifications, and auto-referral still commit`() {
        val (studentId, teacherUserId, hcUserId) = seedStudentWithTeacher()
        val sfx = seq.incrementAndGet()
        val secondHc = userRepository.save(
            UserEntity(
                name = "listenerHC2-$sfx",
                role = UserRole.HEAD_COUNSELLOR,
                email = EmailAddress("listener-hc2-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1360000${sfx.toString().takeLast(4)}"
            )
        )

        doThrow(RuntimeException("simulated first HC notification failure"))
            .`when`(notificationService)
            .createNotification(
                userId = eq(hcUserId),
                messageCode = eq(NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC),
                payload = any(),
                actionType = any(),
                actionTargetId = eq(studentId)
            )

        assertDoesNotThrow {
            eventPublisher.publishEvent(
                StudentRiskStatusChangedEvent(
                    studentId = studentId,
                    oldStatus = RiskStatus.LOW,
                    newStatus = RiskStatus.HIGH,
                    riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                    scaleCode = "MIST_EXTERNAL",
                    notificationsAlreadySent = false
                )
            )
        }

        val firstHcAlerts = notificationService.getNotificationsForUser(hcUserId)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentId
            }
        assertEquals(0, firstHcAlerts.size)

        val secondHcAlerts = notificationService.getNotificationsForUser(secondHc.id)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC &&
                    it.actionTargetId == studentId
            }
        assertEquals(1, secondHcAlerts.size, "第一个 HC 通知失败不应回滚同批第二个 HC 通知")

        val teacherAlerts = notificationService.getNotificationsForUser(teacherUserId)
            .filter {
                it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER &&
                    it.actionTargetId == studentId
            }
        assertEquals(1, teacherAlerts.size, "第一个 HC 通知失败不应回滚教师通知")

        val referrals = referralRepository.findAll().filter { it.studentId == studentId }
        assertEquals(1, referrals.size, "通知失败不应影响后续自动转介创建")
    }

    @Test
    fun `Given HIGH event, When notification readOnlyTransaction fails, Then does not throw and auto-referral still succeeds`() {
        val (studentId, _, _) = seedStudentWithTeacher()

        doThrow(RuntimeException("simulated read-only transaction failure"))
            .`when`(referralDomainRepository)
            .findFirstOpenReferralIdByStudentId(eq(studentId))

        assertDoesNotThrow {
            eventPublisher.publishEvent(
                StudentRiskStatusChangedEvent(
                    studentId = studentId,
                    oldStatus = RiskStatus.LOW,
                    newStatus = RiskStatus.HIGH,
                    riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                    scaleCode = "MIST_EXTERNAL",
                    notificationsAlreadySent = false
                )
            )
        }

        val referrals = referralRepository.findAll().filter { it.studentId == studentId }
        assertEquals(1, referrals.size, "notifyHighRisk 只读查询异常不得阻断 StudentHealthProfileRiskListener 自动转介")
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)
    }
}
