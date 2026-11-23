package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.HeadCounsellorJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.junit.jupiter.MockitoExtension
import java.time.Instant
import java.time.LocalDate
import java.util.*

@ExtendWith(MockitoExtension::class)
class StudentStaffContactResolverTest {

    @Mock
    private lateinit var userJpaRepository: UserJpaRepository

    @Mock
    private lateinit var headCounsellorJpaRepository: HeadCounsellorJpaRepository

    @InjectMocks
    private lateinit var resolver: StudentStaffContactResolver

    private val college = CollegeEntity(id = 1L, name = "计算机学院")
    private val major = MajorEntity(id = 1L, name = "软件工程", college = college)

    private fun makeStudent(
        school: SchoolEntity? = null,
        assignedTeacher: TeacherEntity? = null,
        withDemographics: Boolean = school != null
    ): StudentEntity {
        val demographics = if (withDemographics) StudentDemographicsEntity(school = school) else null
        return StudentEntity(
            id = 100L,
            studentNumber = "2024000100",
            name = "测试学生",
            major = major,
            enrollmentDate = LocalDate.of(2024, 9, 1),
            demographics = demographics,
            assignedTeacher = assignedTeacher
        )
    }

    @Test
    fun `matches active head counsellor by student school with lowest userId order`() {
        val school20 = SchoolEntity(id = 20L, name = "分校区")
        val hcUser2 = UserEntity(
            id = 2L,
            name = "王主任A",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hc2@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "13800138002"
        )
        val hcUser5 = UserEntity(
            id = 5L,
            name = "  李主任B  ",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hc5@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "  13800138005  "
        )
        val hcUser8 = UserEntity(
            id = 8L,
            name = "张主任B",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hc8@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "13800138008"
        )

        `when`(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(listOf(hcUser2, hcUser5, hcUser8))
        `when`(headCounsellorJpaRepository.findAllById(listOf(2L, 5L, 8L))).thenReturn(
            listOf(
                HeadCounsellorEntity(userId = 2L, employeeNumber = "HC-2", schoolId = 10L, departmentId = 1L),
                HeadCounsellorEntity(userId = 5L, employeeNumber = "HC-5", schoolId = 20L, departmentId = 1L),
                HeadCounsellorEntity(userId = 8L, employeeNumber = "HC-8", schoolId = 20L, departmentId = 1L)
            )
        )

        val resolved = resolver.resolveForStudent(makeStudent(school = school20))

        assertNotNull(resolved.headCounsellor)
        assertEquals("李主任B", resolved.headCounsellor?.name)
        assertEquals("13800138005", resolved.headCounsellor?.phone)
        assertEquals("hc5@univ.edu.cn", resolved.headCounsellor?.email)
        assertNull(resolved.assignedTeacher)
    }

    @Test
    fun `falls back to first active head counsellor when student has no demographics or school`() {
        val hcUser3 = UserEntity(
            id = 3L,
            name = "王主任",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("wang_head@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = null
        )
        `when`(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(listOf(hcUser3))

        val resolvedNoDemo = resolver.resolveForStudent(makeStudent(school = null, withDemographics = false))
        assertEquals("王主任", resolvedNoDemo.headCounsellor?.name)
        assertNull(resolvedNoDemo.headCounsellor?.phone)
        assertEquals("wang_head@univ.edu.cn", resolvedNoDemo.headCounsellor?.email)
        verifyNoInteractions(headCounsellorJpaRepository)
    }

    @Test
    fun `falls back to first active head counsellor when student school has no matching head counsellor`() {
        val school99 = SchoolEntity(id = 99L, name = "新校区")
        val hcUser3 = UserEntity(
            id = 3L,
            name = "主校区主任",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("main_hc@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            phone = "13800000003"
        )
        `when`(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(listOf(hcUser3))
        `when`(headCounsellorJpaRepository.findAllById(listOf(3L))).thenReturn(
            listOf(HeadCounsellorEntity(userId = 3L, employeeNumber = "HC-3", schoolId = 1L, departmentId = 1L))
        )

        val resolved = resolver.resolveForStudent(makeStudent(school = school99))
        assertEquals("主校区主任", resolved.headCounsellor?.name)
        assertEquals("13800000003", resolved.headCounsellor?.phone)
    }

    @Test
    fun `returns null headCounsellor when no active head counsellor exists`() {
        `when`(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(emptyList())

        val resolved = resolver.resolveForStudent(makeStudent(school = SchoolEntity(id = 1L, name = "主校区")))
        assertNull(resolved.headCounsellor)
        verifyNoInteractions(headCounsellorJpaRepository)
    }

    @Test
    fun `resolves active assigned teacher and normalizes blank phone`() {
        val teacherEntity = TeacherEntity(userId = 30L, employeeNumber = "EMP-30", college = college)
        val teacherUser = UserEntity(
            id = 30L,
            name = "艾米丽·沃森",
            role = UserRole.TEACHER,
            email = EmailAddress("emily@univ.edu.cn"),
            status = AccountStatus.ACTIVE,
            deletedAt = null,
            phone = "   "
        )
        `when`(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(emptyList())
        `when`(userJpaRepository.findById(30L)).thenReturn(Optional.of(teacherUser))

        val resolved = resolver.resolveForStudent(makeStudent(assignedTeacher = teacherEntity))
        assertEquals("艾米丽·沃森", resolved.assignedTeacher?.name)
        assertNull(resolved.assignedTeacher?.phone)
        assertEquals("emily@univ.edu.cn", resolved.assignedTeacher?.email)
    }

    @Test
    fun `returns null assignedTeacher when teacher is inactive deleted or wrong role`() {
        val teacherEntity = TeacherEntity(userId = 31L, employeeNumber = "EMP-31", college = college)
        `when`(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(emptyList())

        val invalidStates = listOf(
            UserEntity(id = 31L, name = "禁用教师", role = UserRole.TEACHER, email = EmailAddress("t1@u.cn"), status = AccountStatus.DISABLED, phone = "13800138001"),
            UserEntity(id = 31L, name = "待审教师", role = UserRole.TEACHER, email = EmailAddress("t2@u.cn"), status = AccountStatus.PENDING_APPROVAL, phone = "13800138002"),
            UserEntity(id = 31L, name = "已删教师", role = UserRole.TEACHER, email = EmailAddress("t3@u.cn"), status = AccountStatus.DELETED, deletedAt = Instant.now(), phone = "13800138003"),
            UserEntity(id = 31L, name = "软删时间戳", role = UserRole.TEACHER, email = EmailAddress("t4@u.cn"), status = AccountStatus.ACTIVE, deletedAt = Instant.now(), phone = "13800138004"),
            UserEntity(id = 31L, name = "非教师角色", role = UserRole.STUDENT, email = EmailAddress("t5@u.cn"), status = AccountStatus.ACTIVE, deletedAt = null, phone = "13800138005"),
            UserEntity(id = 31L, name = "   ", role = UserRole.TEACHER, email = EmailAddress("t6@u.cn"), status = AccountStatus.ACTIVE, deletedAt = null, phone = "13800138006")
        )

        for (candidate in invalidStates) {
            `when`(userJpaRepository.findById(31L)).thenReturn(Optional.of(candidate))
            val resolved = resolver.resolveForStudent(makeStudent(assignedTeacher = teacherEntity))
            assertNull(resolved.assignedTeacher, "Expected null for teacher state ${candidate.name}")
        }

        `when`(userJpaRepository.findById(31L)).thenReturn(Optional.empty())
        assertNull(resolver.resolveForStudent(makeStudent(assignedTeacher = teacherEntity)).assignedTeacher)
        verify(userJpaRepository, org.mockito.Mockito.times(invalidStates.size + 1)).findById(31L)
    }
}
