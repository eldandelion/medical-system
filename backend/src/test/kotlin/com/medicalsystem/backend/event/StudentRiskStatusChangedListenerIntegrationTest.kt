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
import com.medicalsystem.backend.repository.SchoolJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TeacherJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.service.NotificationService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationEventPublisher
import org.springframework.test.annotation.DirtiesContext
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

    @Autowired
    private lateinit var notificationService: NotificationService

    private val seq = AtomicLong(System.nanoTime())

    private fun seedStudentWithTeacher(): Long {
        val sfx = seq.incrementAndGet()
        val school = schoolJpaRepository.save(SchoolEntity(name = " listener校区-$sfx"))
        val college = collegeJpaRepository.save(CollegeEntity(name = "listener学院-$sfx"))
        val major = majorJpaRepository.save(MajorEntity(name = "listener专业-$sfx", college = college))

        userRepository.save(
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
        return studentUser.id
    }

    @Test
    fun `Given HIGH event, When published, Then exactly one auto-referral created (idempotent) and teacher notified`() {
        val studentId = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL"
            )
        )
        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.HIGH,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL"
            )
        )

        val referralCount = referralRepository.findAll().count { it.studentId == studentId }
        assertEquals(1, referralCount, "HIGH 信号应只创建一次自动转介（幂等）")
        val referral = referralRepository.findAll().first { it.studentId == studentId }
        assertEquals(RiskStatus.HIGH, referral.riskLevel)
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referral.status)

        // F2 回归：即使第二次 HIGH 事件因幂等被跳过转介创建，
        // HC 与带教老师的富化通知也必须送达（不得被 skip 分支吞掉）。
        val teacherUserId =
            studentJpaRepository.findById(studentId).orElseThrow().assignedTeacher!!.userId
        val teacherNotifications = notificationService.getNotificationsForUser(teacherUserId)
        assertTrue(
            teacherNotifications.any { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER },
            "带教老师应收到 ASSESSMENT_HIGH_RISK_ALERT_TEACHER 富化通知"
        )
        val hcUser = userRepository.findAll().first { it.role == UserRole.HEAD_COUNSELLOR }
        val hcNotifications = notificationService.getNotificationsForUser(hcUser.id)
        assertTrue(
            hcNotifications.any { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC },
            "HEAD_COUNSELLOR 应收到 ASSESSMENT_HIGH_RISK_ALERT_HC 富化通知"
        )
    }

    @Test
    fun `Given second HIGH event with existing open referral, When published, Then still one referral and notifications repeat`() {
        val studentId = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL"
            )
        )
        val teacherUserId =
            studentJpaRepository.findById(studentId).orElseThrow().assignedTeacher!!.userId
        val firstTeacherCount = notificationService.getNotificationsForUser(teacherUserId)
            .count { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER }

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.HIGH,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL"
            )
        )

        // 转介仍只有一个（幂等创建不重复）
        assertEquals(1, referralRepository.findAll().count { it.studentId == studentId })
        // 选择的语义：通知可重复 —— 每次 HIGH 事件都独立送达
        val secondTeacherCount = notificationService.getNotificationsForUser(teacherUserId)
            .count { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER }
        assertTrue(
            secondTeacherCount > firstTeacherCount,
            "第二次 HIGH 事件应再次通知带教老师（通知不因转介幂等而跳过）"
        )
    }

    @Test
    fun `Given MEDIUM event, When published, Then no referral created but assigned teacher notified`() {
        val studentId = seedStudentWithTeacher()

        eventPublisher.publishEvent(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.MEDIUM,
                riskFlags = listOf("MIST_DISTRESS"),
                scaleCode = "MIST_EXTERNAL"
            )
        )

        assertEquals(0, referralRepository.findAll().count { it.studentId == studentId })
        val teacherUserId =
            studentJpaRepository.findById(studentId).orElseThrow().assignedTeacher!!.userId
        assertTrue(
            notificationService.getNotificationsForUser(teacherUserId).isNotEmpty(),
            "MEDIUM 信号应通知带教老师"
        )
    }
}
