package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.StaffContactDto
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.*
import com.medicalsystem.backend.service.ResolvedStaffContacts
import com.medicalsystem.backend.service.StudentStaffContactResolver
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.Assertions.*
import org.mockito.kotlin.*
import java.time.LocalDate
import java.util.Optional

class StudentProfileAuthorizationTest {
    private val studentJpaRepository = mock<StudentJpaRepository>()
    private val userJpaRepository = mock<UserJpaRepository>()
    private val assignmentJpaRepository = mock<AssessmentAssignmentJpaRepository>()
    private val students = mock<StudentRepository>()
    private val profiles = mock<StudentHealthProfileJpaRepository>()
    private val eventPublisher = mock<com.medicalsystem.backend.event.DomainEventPublisher>()
    private val staffContactResolver = mock<StudentStaffContactResolver>()
    private val controller = StudentProfileController(
        studentJpaRepository,
        userJpaRepository,
        assignmentJpaRepository,
        profiles,
        students,
        eventPublisher,
        staffContactResolver
    )
    private fun user(role: UserRole) = User(7L, "Staff", EmailAddress("staff@example.test"), null, role)
    private val update = StudentProfileController.UpdateHealthProfileDto("synthetic diagnosis")

    @Test
    fun `visible assigned doctor can update diagnosis and risk status with event emitted`() {
        val doctor = user(UserRole.DOCTOR)
        whenever(students.findByIdAndVisibleTo(11L, doctor)).thenReturn(Optional.of(mock<Student>()))
        val existingProfile = com.medicalsystem.backend.entity.StudentHealthProfileEntity(studentId = 11L, riskStatus = RiskStatus.LOW)
        whenever(profiles.findByStudentId(11L)).thenReturn(Optional.of(existingProfile))

        val updateWithRisk = StudentProfileController.UpdateHealthProfileDto("synthetic diagnosis", RiskStatus.HIGH)
        assertEquals(200, controller.updateHealthProfile(11L, updateWithRisk, doctor).statusCode.value())

        verify(profiles).save(check {
            assertEquals("synthetic diagnosis", it.scidDiagnosis)
            assertEquals(RiskStatus.HIGH, it.riskStatus)
        })
        verify(eventPublisher).publish(check { event ->
            val riskEvent = event as com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
            assertEquals(11L, riskEvent.studentId)
            assertEquals(RiskStatus.LOW, riskEvent.oldStatus)
            assertEquals(RiskStatus.HIGH, riskEvent.newStatus)
        })
    }

    @Test
    fun `visible assigned doctor can update diagnosis`() {
        val doctor = user(UserRole.DOCTOR)
        whenever(students.findByIdAndVisibleTo(11L, doctor)).thenReturn(Optional.of(mock<Student>()))
        whenever(profiles.findByStudentId(11L)).thenReturn(Optional.empty())
        assertEquals(200, controller.updateHealthProfile(11L, update, doctor).statusCode.value())
        verify(profiles).save(check { assertEquals("synthetic diagnosis", it.scidDiagnosis) })
    }

    @Test
    fun `out of scope clinical roles cannot read or mutate profile`() {
        for (role in listOf(UserRole.DOCTOR, UserRole.HEAD_COUNSELLOR)) {
            val actor = user(role)
            whenever(students.findByIdAndVisibleTo(11L, actor)).thenReturn(Optional.empty())
            assertThrows(ForbiddenException::class.java) { controller.updateHealthProfile(11L, update, actor) }
        }
        verifyNoInteractions(profiles)
    }

    @Test
    fun `non clinical role denied before student lookup`() {
        assertThrows(ForbiddenException::class.java) {
            controller.updateHealthProfile(11L, update, user(UserRole.TEACHER))
        }
        verifyNoInteractions(students, profiles)
    }

    @Test
    fun `getMyProfile includes headCounsellor and assignedTeacher even before demographics submission`() {
        val currentStudent = User(21L, "新生", EmailAddress("fresh@univ.edu.cn"), null, UserRole.STUDENT)
        val college = CollegeEntity(id = 1L, name = "学院")
        val major = MajorEntity(id = 1L, name = "临床医学", college = college)
        val studentEntity = StudentEntity(
            id = 21L,
            studentNumber = "20249999",
            name = "新生",
            major = major,
            enrollmentDate = LocalDate.of(2024, 9, 1),
            demographics = null
        )
        val userEntity = UserEntity(
            id = 21L,
            name = "新生",
            role = UserRole.STUDENT,
            email = EmailAddress("fresh@univ.edu.cn"),
            phone = "13900001111"
        )
        val resolved = ResolvedStaffContacts(
            headCounsellor = StaffContactDto("王主任", "13800138003", "wang_head@univ.edu.cn"),
            assignedTeacher = StaffContactDto("李老师", null, "teacher2@univ.edu.cn")
        )

        whenever(studentJpaRepository.findWithMajorById(21L)).thenReturn(studentEntity)
        whenever(userJpaRepository.findById(21L)).thenReturn(Optional.of(userEntity))
        whenever(assignmentJpaRepository.findByStudentId(21L)).thenReturn(emptyList())
        whenever(staffContactResolver.resolveForStudent(studentEntity)).thenReturn(resolved)

        val response = controller.getMyProfile(currentStudent)
        assertEquals(200, response.statusCode.value())
        val body = response.body!!
        assertFalse(body.isDemographicsSubmitted)
        assertEquals(resolved.headCounsellor, body.headCounsellor)
        assertEquals(resolved.assignedTeacher, body.assignedTeacher)
    }
}
