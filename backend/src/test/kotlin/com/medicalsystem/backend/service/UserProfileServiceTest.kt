package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.StaffContactDto
import com.medicalsystem.backend.dto.UpdateUserProfileRequest
import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.Gender
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.*
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.junit.jupiter.MockitoExtension
import java.time.LocalDate
import java.util.*

@ExtendWith(MockitoExtension::class)
class UserProfileServiceTest {

    @Mock
    private lateinit var userJpaRepository: UserJpaRepository

    @Mock
    private lateinit var studentJpaRepository: StudentJpaRepository

    @Mock
    private lateinit var teacherJpaRepository: TeacherJpaRepository

    @Mock
    private lateinit var doctorRepository: DoctorRepository

    @Mock
    private lateinit var headCounsellorJpaRepository: HeadCounsellorJpaRepository

    @Mock
    private lateinit var trialAdminJpaRepository: TrialAdminJpaRepository

    @Mock
    private lateinit var ethnicityJpaRepository: EthnicityJpaRepository

    @Mock
    private lateinit var schoolJpaRepository: SchoolJpaRepository

    @Mock
    private lateinit var studentStaffContactResolver: StudentStaffContactResolver

    @InjectMocks
    private lateinit var userProfileService: UserProfileService

    private val studentUser = User(
        id = 10L,
        name = "Student Zhang",
        email = EmailAddress("zhang@univ.edu.cn"),
        role = UserRole.STUDENT
    )

    private val studentEntity = StudentEntity(
        id = 10L,
        studentNumber = "STU-1001",
        name = "Student Zhang",
        major = MajorEntity(
            id = 1L,
            name = "Computer Science",
            college = CollegeEntity(
                id = 1L,
                name = "School of CS"
            )
        ),
        enrollmentDate = LocalDate.of(2023, 9, 1),
        demographics = StudentDemographicsEntity(
            gender = Gender.MALE,
            dateOfBirth = LocalDate.of(2003, 5, 10),
            contactNumber = "13800138000"
        )
    )

    private val userEntity = UserEntity(
        id = 10L,
        name = "Student Zhang",
        role = UserRole.STUDENT,
        email = EmailAddress("zhang@univ.edu.cn")
    )

    private val resolvedContacts = ResolvedStaffContacts(
        headCounsellor = StaffContactDto("王主任", "13800138003", "wang_head@univ.edu.cn"),
        assignedTeacher = StaffContactDto("艾米丽·沃森", null, "emily@univ.edu.cn")
    )

    @Test
    fun `getProfile returns populated student details including headCounsellor and assignedTeacher`() {
        `when`(userJpaRepository.findById(10L)).thenReturn(Optional.of(userEntity))
        `when`(studentJpaRepository.findWithMajorById(10L)).thenReturn(studentEntity)
        `when`(studentStaffContactResolver.resolveForStudent(studentEntity)).thenReturn(resolvedContacts)

        val profile = userProfileService.getProfile(studentUser)

        assertNotNull(profile)
        assertEquals("Student Zhang", profile.name)
        assertEquals("STU-1001", profile.studentProfile?.studentNumber)
        assertEquals("Computer Science", profile.studentProfile?.major)
        assertEquals(Gender.MALE, profile.studentProfile?.gender)
        assertEquals("13800138000", profile.studentProfile?.contactNumber)
        assertEquals(resolvedContacts.headCounsellor, profile.studentProfile?.headCounsellor)
        assertEquals(resolvedContacts.assignedTeacher, profile.studentProfile?.assignedTeacher)
    }

    @Test
    fun `updateProfile updates mutable demographics fields while preserving support staff contacts`() {
        `when`(userJpaRepository.findById(10L)).thenReturn(Optional.of(userEntity))
        `when`(studentJpaRepository.findById(10L)).thenReturn(Optional.of(studentEntity))
        `when`(studentJpaRepository.findWithMajorById(10L)).thenReturn(studentEntity)
        `when`(studentStaffContactResolver.resolveForStudent(studentEntity)).thenReturn(resolvedContacts)

        val request = UpdateUserProfileRequest(
            name = "Zhang San",
            contactNumber = "13911112222",
            homeAddress = "Haidian, Beijing"
        )

        val updated = userProfileService.updateProfile(studentUser, request)

        assertEquals("Zhang San", updated.name)
        assertEquals("13911112222", updated.studentProfile?.contactNumber)
        assertEquals("Haidian, Beijing", updated.studentProfile?.homeAddress)
        assertEquals(resolvedContacts.headCounsellor, updated.studentProfile?.headCounsellor)
        assertEquals(resolvedContacts.assignedTeacher, updated.studentProfile?.assignedTeacher)
        verify(studentJpaRepository).save(studentEntity)
        verify(userJpaRepository).save(userEntity)
    }

    @Test
    fun `getProfile for teacher returns null studentProfile without resolving student staff contacts`() {
        val teacherUser = User(id = 20L, name = "Teacher Li", email = EmailAddress("li@univ.edu.cn"), role = UserRole.TEACHER)
        val teacherUserEntity = UserEntity(id = 20L, name = "Teacher Li", role = UserRole.TEACHER, email = EmailAddress("li@univ.edu.cn"))
        `when`(userJpaRepository.findById(20L)).thenReturn(Optional.of(teacherUserEntity))
        `when`(teacherJpaRepository.findById(20L)).thenReturn(Optional.empty())

        val profile = userProfileService.getProfile(teacherUser)

        assertNull(profile.studentProfile)
        assertNotNull(profile.staffProfile)
        verifyNoInteractions(studentStaffContactResolver)
    }
}
