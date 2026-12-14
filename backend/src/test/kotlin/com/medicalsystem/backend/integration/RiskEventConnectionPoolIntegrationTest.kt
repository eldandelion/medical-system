package com.medicalsystem.backend.integration

import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.controller.StudentProfileController
import com.medicalsystem.backend.dto.AnswerSubmissionDto
import com.medicalsystem.backend.dto.SubmitAssessmentRequest
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.StudentHealthProfileEntity
import com.medicalsystem.backend.entity.TeacherEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.CollegeJpaRepository
import com.medicalsystem.backend.repository.MajorJpaRepository
import com.medicalsystem.backend.repository.ReferralJpaRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TeacherJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.service.AssessmentService
import com.medicalsystem.backend.service.NotificationService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.annotation.DirtiesContext
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.concurrent.atomic.AtomicLong

/**
 * Verifies with HikariCP maximum-pool-size=1 (and short connection-timeout) that:
 * - AssessmentService.submitAssessment
 * - StudentProfileController.updateHealthProfile
 * both release the outer connection (conn_1) before publishing StudentRiskStatusChangedEvent
 * so downstream REQUIRES_NEW listeners do not starve or deadlock on a 1-connection pool.
 */
@SpringBootTest(
    properties = [
        "spring.datasource.url=jdbc:h2:mem:risk_pool1_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1",
        "spring.datasource.hikari.maximum-pool-size=1",
        "spring.datasource.hikari.connection-timeout=3000",
        "spring.jpa.open-in-view=false"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class RiskEventConnectionPoolIntegrationTest {

    @Autowired
    private lateinit var assessmentService: AssessmentService

    @Autowired
    private lateinit var studentProfileController: StudentProfileController

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var teacherJpaRepository: TeacherJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Autowired
    private lateinit var studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository

    @Autowired
    private lateinit var assessmentAssignmentJpaRepository: AssessmentAssignmentJpaRepository

    @Autowired
    private lateinit var referralJpaRepository: ReferralJpaRepository

    @Autowired
    private lateinit var notificationService: NotificationService

    @Autowired
    private lateinit var catalogLoader: AssessmentCatalogLoader

    private val seq = AtomicLong(System.nanoTime())

    private fun seedStudent(withTeacher: Boolean = true): Triple<UserEntity, UserEntity, UserEntity> {
        val sfx = seq.incrementAndGet()
        val college = collegeJpaRepository.save(CollegeEntity(name = "pool1学院-$sfx"))
        val major = majorJpaRepository.save(MajorEntity(name = "pool1专业-$sfx", college = college))

        val hcUser = userJpaRepository.save(
            UserEntity(
                name = "pool1HC-$sfx",
                role = UserRole.HEAD_COUNSELLOR,
                email = EmailAddress("pool1-hc-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1381111${sfx.toString().takeLast(4)}"
            )
        )
        val teacherUser = userJpaRepository.save(
            UserEntity(
                name = "pool1T-$sfx",
                role = UserRole.TEACHER,
                email = EmailAddress("pool1-t-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1371111${sfx.toString().takeLast(4)}"
            )
        )
        val teacher = if (withTeacher) {
            teacherJpaRepository.save(
                TeacherEntity(userId = teacherUser.id, employeeNumber = "TEA-P1-$sfx", college = college)
            )
        } else {
            null
        }
        val studentUser = userJpaRepository.save(
            UserEntity(
                name = "pool1S-$sfx",
                role = UserRole.STUDENT,
                email = EmailAddress("pool1-s-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1391111${sfx.toString().takeLast(4)}"
            )
        )
        studentJpaRepository.save(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "STU-P1-$sfx",
                name = "pool1学生-$sfx",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                assignedTeacher = teacher
            )
        )
        studentHealthProfileJpaRepository.save(
            StudentHealthProfileEntity(studentId = studentUser.id, riskStatus = RiskStatus.LOW)
        )
        return Triple(studentUser, teacherUser, hcUser)
    }

    @Test
    fun `submitAssessment releases conn_1 before publishing HIGH risk event on 1-connection pool`() {
        val (studentUser, teacherUser, hcUser) = seedStudent()
        val scaleCode = "comprehensive_student_intake_survey"
        val assignment = assessmentAssignmentJpaRepository.save(
            AssessmentAssignmentEntity(
                student = studentJpaRepository.findById(studentUser.id).orElseThrow(),
                assignedByUser = hcUser,
                batteryCode = scaleCode,
                status = AssessmentStatus.PENDING,
                assignedAt = LocalDateTime.now()
            )
        )
        val allQuestions = catalogLoader.getScaleDetail(scaleCode)?.questions ?: emptyList()
        val answersMap = mutableMapOf<String, Any>()
        for (q in allQuestions) {
            answersMap[q.code] = when (q.type) {
                "text" -> "pool1测试"
                "date" -> "2004-05-12"
                "number" -> 175.0
                "slider" -> 5.0
                else -> 0
            }
        }
        val suffix = seq.incrementAndGet() % 10000
        answersMap["demo_id_card"] = "11010120040512" + String.format("%04d", suffix)
        answersMap["G1"] = 1
        answersMap["G6"] = 1
        answersMap["phq9_9"] = 2

        val response = assessmentService.submitAssessment(
            assignmentId = assignment.id!!,
            request = SubmitAssessmentRequest(answers = answersMap),
            currentUser = User(
                id = studentUser.id,
                name = studentUser.name,
                email = studentUser.email,
                phone = studentUser.phone,
                role = UserRole.STUDENT
            )
        )

        assertTrue(response.success)
        assertEquals(RiskStatus.HIGH, studentHealthProfileJpaRepository.findByStudentId(studentUser.id).orElseThrow().riskStatus)
        val referrals = referralJpaRepository.findAll().filter { it.studentId == studentUser.id }
        assertEquals(1, referrals.size)
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)
        assertEquals(
            1,
            notificationService.getNotificationsForUser(hcUser.id)
                .count { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC && it.actionTargetId == studentUser.id }
        )
        assertEquals(
            1,
            notificationService.getNotificationsForUser(teacherUser.id)
                .count { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER && it.actionTargetId == studentUser.id }
        )
    }

    @Test
    fun `updateHealthProfile releases conn_1 before publishing HIGH risk event on 1-connection pool`() {
        val (studentUser, teacherUser, hcUser) = seedStudent()
        val hcActor = User(
            id = hcUser.id,
            name = hcUser.name,
            email = hcUser.email,
            phone = hcUser.phone,
            role = UserRole.HEAD_COUNSELLOR
        )

        val response = studentProfileController.updateHealthProfile(
            id = studentUser.id,
            dto = StudentProfileController.UpdateHealthProfileDto(
                scidDiagnosis = "Severe depressive episode",
                riskStatus = RiskStatus.HIGH
            ),
            user = hcActor
        )

        assertEquals(200, response.statusCode.value())
        val profile = studentHealthProfileJpaRepository.findByStudentId(studentUser.id).orElseThrow()
        assertEquals(RiskStatus.HIGH, profile.riskStatus)
        assertEquals("Severe depressive episode", profile.scidDiagnosis)

        val referrals = referralJpaRepository.findAll().filter { it.studentId == studentUser.id }
        assertEquals(1, referrals.size)
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referrals[0].status)
        assertEquals(
            1,
            notificationService.getNotificationsForUser(hcUser.id)
                .count { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_HC && it.actionTargetId == studentUser.id }
        )
        assertEquals(
            1,
            notificationService.getNotificationsForUser(teacherUser.id)
                .count { it.messageCode == NotificationMessageCode.ASSESSMENT_HIGH_RISK_ALERT_TEACHER && it.actionTargetId == studentUser.id }
        )
    }
}
