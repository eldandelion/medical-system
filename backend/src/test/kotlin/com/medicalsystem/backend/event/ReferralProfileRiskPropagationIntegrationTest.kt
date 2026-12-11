package com.medicalsystem.backend.event

import com.medicalsystem.backend.dto.CreateReferralDto
import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.StudentHealthProfileRepository
import com.medicalsystem.backend.service.ReferralService
import jakarta.persistence.EntityManager
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.transaction.annotation.Transactional

/**
 * F3 regression: an externally-style HIGH referral must raise the health-profile
 * riskStatus SYNCHRONOUSLY (same transaction as referral creation), so the student
 * is immediately visible in risk-status-driven teacher views — no async wait, no
 * race with commit.
 */
@SpringBootTest
@Transactional
class ReferralProfileRiskPropagationIntegrationTest {

    @Autowired
    private lateinit var entityManager: EntityManager

    @Autowired
    private lateinit var referralService: ReferralService

    @Autowired
    private lateinit var healthProfileRepository: StudentHealthProfileRepository

    @Autowired
    private lateinit var referralRepository: ReferralRepository

    private fun seedFixture(): Fixture {
        val college = CollegeEntity(name = "F3 College")
        entityManager.persist(college)
        val major = MajorEntity(name = "F3 Major-${System.nanoTime()}", college = college)
        entityManager.persist(major)

        fun user(name: String, role: UserRole, email: String): UserEntity {
            val u = UserEntity(name = name, role = role, email = EmailAddress(email))
            entityManager.persist(u)
            return u
        }

        val counsellorUser = user("HC F3", UserRole.HEAD_COUNSELLOR, "hc-f3@test.com")
        val assignedTeacherUser = user("Teacher F3", UserRole.TEACHER, "teacher-f3@test.com")
        val otherTeacherUser = user("Teacher Other", UserRole.TEACHER, "teacher-other-f3@test.com")
        val studentUser = user("Student F3", UserRole.STUDENT, "student-f3@test.com")

        val teacher = TeacherEntity(
            userId = assignedTeacherUser.id,
            employeeNumber = "T-F3-${System.nanoTime()}",
            college = college
        )
        entityManager.persist(teacher)

        val student = StudentEntity(
            id = studentUser.id,
            studentNumber = "2026F3${studentUser.id}",
            name = "F3 Student",
            major = major,
            enrollmentDate = java.time.LocalDate.now(),
            assignedTeacher = teacher
        )
        entityManager.persist(student)

        val profile = StudentHealthProfileEntity(studentId = student.id, riskStatus = RiskStatus.LOW)
        entityManager.persist(profile)
        entityManager.flush()

        return Fixture(
            studentId = student.id,
            counsellor = User(
                id = counsellorUser.id,
                name = counsellorUser.name,
                email = counsellorUser.email,
                role = counsellorUser.role,
                status = counsellorUser.status
            ),
            assignedTeacher = User(
                id = assignedTeacherUser.id,
                name = assignedTeacherUser.name,
                email = assignedTeacherUser.email,
                role = assignedTeacherUser.role,
                status = assignedTeacherUser.status
            ),
            unassignedTeacher = User(
                id = otherTeacherUser.id,
                name = otherTeacherUser.name,
                email = otherTeacherUser.email,
                role = otherTeacherUser.role,
                status = otherTeacherUser.status
            )
        )
    }

    private data class Fixture(
        val studentId: Long,
        val counsellor: User,
        val assignedTeacher: User,
        val unassignedTeacher: User
    )

    @Test
    fun `high referral raises profile risk synchronously - no async wait`() {
        val fx = seedFixture()
        assertEquals(RiskStatus.LOW, healthProfileRepository.findByStudentId(fx.studentId).get().riskStatus)

        val dto = CreateReferralDto(
            studentId = fx.studentId,
            actionType = "submit",
            title = "F3 HIGH referral",
            reason = "External HIGH risk event",
            riskLevel = RiskStatus.HIGH
        )

        val referral = referralService.initiateReferral(dto, fx.counsellor)

        // Immediately, in the same call stack/transaction: no sleep, no async await.
        assertEquals(
            RiskStatus.HIGH,
            healthProfileRepository.findByStudentId(fx.studentId).get().riskStatus,
            "profile riskStatus must be raised synchronously with referral creation (F3)"
        )
        assertEquals(ReferralStatus.AWAITING_APPROVAL, referral.status)
    }

    @Test
    fun `lower-risk referral never lowers profile risk and visibility scoping still holds`() {
        val fx = seedFixture()

        val dto = CreateReferralDto(
            studentId = fx.studentId,
            actionType = "submit",
            title = "F3 MEDIUM referral",
            reason = "External MEDIUM risk event",
            riskLevel = RiskStatus.MEDIUM
        )
        val referral = referralService.initiateReferral(dto, fx.counsellor)

        assertEquals(RiskStatus.MEDIUM, healthProfileRepository.findByStudentId(fx.studentId).get().riskStatus)

        // Visibility: assigned teacher sees the referral, unassigned teacher sees nothing.
        assertTrue(referralRepository.findByIdAndVisibleTo(referral.id.toLong(), fx.assignedTeacher).isPresent)
        assertTrue(referralRepository.findByIdAndVisibleTo(referral.id.toLong(), fx.unassignedTeacher).isEmpty)
    }
}
