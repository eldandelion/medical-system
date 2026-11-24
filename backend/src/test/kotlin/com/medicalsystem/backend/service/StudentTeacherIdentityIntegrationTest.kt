package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TeacherEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.TeacherJpaRepository
import jakarta.persistence.EntityManager
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate

@SpringBootTest
@Transactional
class StudentTeacherIdentityIntegrationTest {

    @Autowired
    lateinit var entityManager: EntityManager

    @Autowired
    lateinit var teacherJpaRepository: TeacherJpaRepository

    @Autowired
    lateinit var studentService: StudentService

    @Autowired
    lateinit var teacherService: TeacherService

    @Test
    fun `batch projection and StudentService retain disabled and deleted teacher identity while TeacherService enforces lifecycle rules`() {
        val college = CollegeEntity(name = "心理健康学院")
        entityManager.persist(college)

        val major = MajorEntity(name = "应用心理学", college = college)
        entityManager.persist(major)

        val activeTeacherUser = UserEntity(
            name = "张敏老师",
            email = EmailAddress("zhangmin-it@univ.edu.cn"),
            role = UserRole.TEACHER,
            status = AccountStatus.ACTIVE
        )
        val disabledTeacherUser = UserEntity(
            name = "陈停用老师",
            email = EmailAddress("chendisabled-it@univ.edu.cn"),
            role = UserRole.TEACHER,
            status = AccountStatus.DISABLED
        )
        val deletedTeacherUser = UserEntity(
            name = "李注销老师",
            email = EmailAddress("lideleted-it@univ.edu.cn"),
            role = UserRole.TEACHER,
            status = AccountStatus.DELETED,
            deletedAt = Instant.now()
        )
        entityManager.persist(activeTeacherUser)
        entityManager.persist(disabledTeacherUser)
        entityManager.persist(deletedTeacherUser)
        entityManager.flush()

        val activeTeacher = TeacherEntity(userId = activeTeacherUser.id, employeeNumber = "EMP-IT-01", college = college)
        val disabledTeacher = TeacherEntity(userId = disabledTeacherUser.id, employeeNumber = "EMP-IT-02", college = college)
        val deletedTeacher = TeacherEntity(userId = deletedTeacherUser.id, employeeNumber = "EMP-IT-03", college = college)
        entityManager.persist(activeTeacher)
        entityManager.persist(disabledTeacher)
        entityManager.persist(deletedTeacher)

        val studentAssignedDisabled = StudentEntity(
            id = 9801L,
            studentNumber = "20269801",
            name = "学生甲",
            major = major,
            enrollmentDate = LocalDate.of(2026, 9, 1),
            assignedTeacher = disabledTeacher
        )
        val studentAssignedDeleted = StudentEntity(
            id = 9802L,
            studentNumber = "20269802",
            name = "学生乙",
            major = major,
            enrollmentDate = LocalDate.of(2026, 9, 1),
            assignedTeacher = deletedTeacher
        )
        entityManager.persist(studentAssignedDisabled)
        entityManager.persist(studentAssignedDeleted)
        entityManager.flush()
        entityManager.clear()

        // 1. Batch projection resolves active, disabled, and deleted teacher identities cleanly
        val projections = teacherJpaRepository.findTeacherIdentitiesByUserIds(
            listOf(activeTeacherUser.id, disabledTeacherUser.id, deletedTeacherUser.id)
        ).associateBy { it.getUserId() }

        assertEquals(3, projections.size)
        assertEquals("EMP-IT-02", projections[disabledTeacherUser.id]?.getEmployeeNumber())
        assertEquals("陈停用老师", projections[disabledTeacherUser.id]?.getName())
        assertEquals("EMP-IT-03", projections[deletedTeacherUser.id]?.getEmployeeNumber())

        // 2. Admin / Head Councillor read paths still surface disabled & deleted assigned teachers
        val headCouncillor = User(
            id = 1L,
            name = "王主任",
            email = EmailAddress("hc-it@univ.edu.cn"),
            role = UserRole.HEAD_COUNSELLOR
        )

        val detailDisabled = studentService.fetchStudentDetails(9801L, headCouncillor)
        assertEquals(disabledTeacherUser.id, detailDisabled.assignedTeacherId)
        assertEquals("陈停用老师", detailDisabled.assignedTeacherName)
        assertEquals("EMP-IT-02", detailDisabled.assignedTeacherEmployeeNumber)

        val allStudents = studentService.fetchAllStudents(headCouncillor).associateBy { it.id }
        assertEquals("EMP-IT-03", allStudents["9802"]?.assignedTeacherEmployeeNumber)
        assertEquals("李注销老师", allStudents["9802"]?.assignedTeacherName)

        // 3. Cannot assign TO disabled or deleted teacher
        assertThrows(ConflictException::class.java) {
            teacherService.assignStudents(disabledTeacherUser.id, listOf(9801L), headCouncillor)
        }
        assertThrows(ConflictException::class.java) {
            teacherService.assignStudents(deletedTeacherUser.id, listOf(9801L), headCouncillor)
        }

        // 4. Can reassign AWAY from disabled teacher to ACTIVE teacher
        val reassignResp = teacherService.assignStudents(activeTeacherUser.id, listOf(9801L), headCouncillor)
        assertEquals(1, reassignResp.reassignedCount)

        // 5. Old teacherId triggers 409 conflict on unassign, while current teacher unassigns cleanly
        assertThrows(ConflictException::class.java) {
            teacherService.unassignStudent(disabledTeacherUser.id, 9801L)
        }
        val unassignDeletedResp = teacherService.unassignStudent(deletedTeacherUser.id, 9802L)
        assertTrue(unassignDeletedResp.success)
        assertNull(studentService.fetchStudentDetails(9802L, headCouncillor).assignedTeacherId)
    }
}
