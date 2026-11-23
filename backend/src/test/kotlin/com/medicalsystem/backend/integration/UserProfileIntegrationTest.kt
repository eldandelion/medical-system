package com.medicalsystem.backend.integration

import com.medicalsystem.backend.dto.UpdateUserProfileRequest
import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.Gender
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.EthnicityJpaRepository
import com.medicalsystem.backend.service.UserProfileService
import jakarta.persistence.EntityManager
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate

@SpringBootTest
@Transactional
class UserProfileIntegrationTest {

    @Autowired
    private lateinit var entityManager: EntityManager

    @Autowired
    private lateinit var ethnicityJpaRepository: EthnicityJpaRepository

    @Autowired
    private lateinit var userProfileService: UserProfileService

    @Test
    fun `getProfile and updateProfile against database entities`() {
        val school = SchoolEntity(name = "Test Zhongnan University")
        entityManager.persist(school)

        val college = CollegeEntity(name = "Test School of Computer Science")
        entityManager.persist(college)

        val major = MajorEntity(name = "Test Software Engineering", college = college)
        entityManager.persist(major)

        val ethnicity = ethnicityJpaRepository.findByName("汉族").orElseGet {
            val eth = EthnicityEntity(name = "测试民族")
            entityManager.persist(eth)
            eth
        }

        val userEntity = UserEntity(
            name = "Test Student",
            email = EmailAddress("student.test@univ.edu.cn"),
            role = UserRole.STUDENT
        )
        entityManager.persist(userEntity)
        entityManager.flush()

        val studentEntity = StudentEntity(
            id = userEntity.id,
            studentNumber = "STU-99001",
            name = "Test Student",
            major = major,
            enrollmentDate = LocalDate.of(2023, 9, 1),
            demographics = StudentDemographicsEntity(
                gender = Gender.MALE,
                dateOfBirth = LocalDate.of(2003, 3, 15),
                ethnicity = ethnicity,
                school = school,
                contactNumber = "13800001111"
            )
        )
        entityManager.persist(studentEntity)
        entityManager.flush()

        val domainUser = User(
            id = userEntity.id,
            name = "Test Student",
            email = EmailAddress("student.test@univ.edu.cn"),
            role = UserRole.STUDENT
        )

        // 1. Test getProfile
        val profile = userProfileService.getProfile(domainUser)
        assertEquals("Test Student", profile.name)
        assertEquals("STU-99001", profile.studentProfile?.studentNumber)
        assertEquals("Test Software Engineering", profile.studentProfile?.major)
        assertEquals(Gender.MALE, profile.studentProfile?.gender)
        assertEquals("13800001111", profile.studentProfile?.contactNumber)

        // 2. Test updateProfile
        val updateReq = UpdateUserProfileRequest(
            name = "Test Student Renamed",
            contactNumber = "13988887777",
            homeAddress = "Haidian District, Beijing",
            emergencyContactName = "Emergency Parent",
            emergencyContactPhone = "13912345678"
        )
        val updated = userProfileService.updateProfile(domainUser, updateReq)

        assertEquals("Test Student Renamed", updated.name)
        assertEquals("13988887777", updated.studentProfile?.contactNumber)
        assertEquals("Haidian District, Beijing", updated.studentProfile?.homeAddress)
        assertEquals("Emergency Parent", updated.studentProfile?.emergencyContactName)
        assertEquals("13912345678", updated.studentProfile?.emergencyContactPhone)
    }

    private fun isolateExistingHeadCounsellors() {
        entityManager.createQuery(
            "UPDATE UserEntity u SET u.deletedAt = :now WHERE u.role = :role AND u.deletedAt IS NULL"
        )
            .setParameter("now", Instant.now())
            .setParameter("role", UserRole.HEAD_COUNSELLOR)
            .executeUpdate()
        entityManager.flush()
    }

    @Test
    fun `getProfile resolves school-matched headCounsellor fallback active teacher and updateProfile preserves them`() {
        isolateExistingHeadCounsellors()

        val schoolA = SchoolEntity(name = "School A IntTest").also { entityManager.persist(it) }
        val schoolB = SchoolEntity(name = "School B IntTest").also { entityManager.persist(it) }
        val college = CollegeEntity(name = "College IntTest").also { entityManager.persist(it) }
        val major = MajorEntity(name = "Major IntTest", college = college).also { entityManager.persist(it) }
        entityManager.flush()

        val hcA = UserEntity(
            name = "主任A",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hca_int@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "13811110001"
        ).also { entityManager.persist(it); entityManager.flush() }
        entityManager.persist(HeadCounsellorEntity(userId = hcA.id, employeeNumber = "HC-A", schoolId = schoolA.id, departmentId = 1L))

        val hcBInactive = UserEntity(
            name = "主任B停用",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hcbi_int@univ.edu.cn"),
            status = AccountStatus.DISABLED,
            phone = "13811110002"
        ).also { entityManager.persist(it); entityManager.flush() }
        entityManager.persist(HeadCounsellorEntity(userId = hcBInactive.id, employeeNumber = "HC-BI", schoolId = schoolB.id, departmentId = 1L))

        val hcB = UserEntity(
            name = "主任B",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hcb_int@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "13811110003"
        ).also { entityManager.persist(it); entityManager.flush() }
        entityManager.persist(HeadCounsellorEntity(userId = hcB.id, employeeNumber = "HC-B", schoolId = schoolB.id, departmentId = 1L))

        val teacherUser = UserEntity(
            name = "李导师",
            role = UserRole.TEACHER,
            email = EmailAddress("teacher_blank_phone@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "   "
        ).also { entityManager.persist(it); entityManager.flush() }
        val teacher = TeacherEntity(userId = teacherUser.id, employeeNumber = "T-INT-1", college = college)
            .also { entityManager.persist(it); entityManager.flush() }

        val studentBUser = UserEntity(
            name = "学生B",
            role = UserRole.STUDENT,
            email = EmailAddress("stub_int@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        ).also { entityManager.persist(it); entityManager.flush() }
        entityManager.persist(
            StudentEntity(
                id = studentBUser.id,
                studentNumber = "INT-B-001",
                name = "学生B",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                demographics = StudentDemographicsEntity(school = schoolB),
                assignedTeacher = teacher
            )
        )

        val studentNoSchoolUser = UserEntity(
            name = "学生无校",
            role = UserRole.STUDENT,
            email = EmailAddress("stuno_int@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        ).also { entityManager.persist(it); entityManager.flush() }
        entityManager.persist(
            StudentEntity(
                id = studentNoSchoolUser.id,
                studentNumber = "INT-NS-001",
                name = "学生无校",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                demographics = null,
                assignedTeacher = null
            )
        )
        entityManager.flush()
        entityManager.clear()

        // 1. Student in schoolB gets active hcB (skipping earlier hcA and disabled hcBInactive) + teacher (blank phone normalized)
        val domainStudentB = User(id = studentBUser.id, name = studentBUser.name, email = studentBUser.email, role = UserRole.STUDENT)
        val profileB = userProfileService.getProfile(domainStudentB)
        assertEquals("主任B", profileB.studentProfile?.headCounsellor?.name)
        assertEquals("13811110003", profileB.studentProfile?.headCounsellor?.phone)
        assertEquals("李导师", profileB.studentProfile?.assignedTeacher?.name)
        assertNull(profileB.studentProfile?.assignedTeacher?.phone)
        assertEquals("teacher_blank_phone@univ.edu.cn", profileB.studentProfile?.assignedTeacher?.email)

        // 2. Updating profile preserves both staff contacts
        val updatedB = userProfileService.updateProfile(
            domainStudentB,
            UpdateUserProfileRequest(homeAddress = "新地址100号")
        )
        assertEquals("主任B", updatedB.studentProfile?.headCounsellor?.name)
        assertEquals("李导师", updatedB.studentProfile?.assignedTeacher?.name)

        // 3. Student without demographics/school falls back deterministically to lowest-id active head counsellor (hcA)
        val domainNoSchool = User(id = studentNoSchoolUser.id, name = studentNoSchoolUser.name, email = studentNoSchoolUser.email, role = UserRole.STUDENT)
        val profileNoSchool = userProfileService.getProfile(domainNoSchool)
        assertEquals("主任A", profileNoSchool.studentProfile?.headCounsellor?.name)
        assertNull(profileNoSchool.studentProfile?.assignedTeacher)
    }

    @Test
    fun `getProfile returns null staff contacts when no active head counsellor exists and assigned teacher is deleted`() {
        isolateExistingHeadCounsellors()

        val college = CollegeEntity(name = "College DelTest").also { entityManager.persist(it) }
        val major = MajorEntity(name = "Major DelTest", college = college).also { entityManager.persist(it) }
        entityManager.flush()

        val deletedTeacherUser = UserEntity(
            name = "已注销老师",
            role = UserRole.TEACHER,
            email = EmailAddress("deleted_t@univ.edu.cn"),
            status = AccountStatus.DELETED,
            deletedAt = Instant.now(),
            phone = "13899990000"
        ).also { entityManager.persist(it); entityManager.flush() }
        val deletedTeacher = TeacherEntity(userId = deletedTeacherUser.id, employeeNumber = "T-DEL", college = college)
            .also { entityManager.persist(it); entityManager.flush() }

        val studentUser = UserEntity(
            name = "学生孤立",
            role = UserRole.STUDENT,
            email = EmailAddress("orphan@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        ).also { entityManager.persist(it); entityManager.flush() }
        entityManager.persist(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "INT-DEL-001",
                name = "学生孤立",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                demographics = null,
                assignedTeacher = deletedTeacher
            )
        )
        entityManager.flush()
        entityManager.clear()

        val profile = userProfileService.getProfile(User(id = studentUser.id, name = studentUser.name, email = studentUser.email, role = UserRole.STUDENT))
        assertNull(profile.studentProfile?.headCounsellor)
        assertNull(profile.studentProfile?.assignedTeacher)
    }
}
