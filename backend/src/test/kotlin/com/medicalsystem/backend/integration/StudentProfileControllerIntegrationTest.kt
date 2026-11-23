package com.medicalsystem.backend.integration

import com.medicalsystem.backend.controller.ReferralCreationVisibilityIntegrationTest
import com.medicalsystem.backend.controller.StudentProfileController
import com.medicalsystem.backend.controller.UserProfileController
import com.medicalsystem.backend.entity.*
import com.medicalsystem.backend.exception.GlobalExceptionHandler
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.Gender
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import java.time.LocalDate
import java.util.concurrent.atomic.AtomicLong

/**
 * Verifies `/api/students/me/profile` and `/api/user/profile` under `open-in-view=false`
 * (no test-level @Transactional session open) so @EntityGraph hydration and
 * `StudentStaffContactResolver` queries run end-to-end without LazyInitializationException.
 */
@SpringBootTest(
    properties = [
        "spring.jpa.open-in-view=false",
        "spring.datasource.url=jdbc:h2:mem:student_profile_open_in_view_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class StudentProfileControllerIntegrationTest {

    @Autowired
    private lateinit var studentProfileController: StudentProfileController

    @Autowired
    private lateinit var userProfileController: UserProfileController

    @Autowired
    private lateinit var userJpaRepository: UserJpaRepository

    @Autowired
    private lateinit var schoolJpaRepository: SchoolJpaRepository

    @Autowired
    private lateinit var collegeJpaRepository: CollegeJpaRepository

    @Autowired
    private lateinit var majorJpaRepository: MajorJpaRepository

    @Autowired
    private lateinit var ethnicityJpaRepository: EthnicityJpaRepository

    @Autowired
    private lateinit var headCounsellorJpaRepository: HeadCounsellorJpaRepository

    @Autowired
    private lateinit var teacherJpaRepository: TeacherJpaRepository

    @Autowired
    private lateinit var studentJpaRepository: StudentJpaRepository

    private lateinit var mockMvc: MockMvc
    private val seq = AtomicLong(System.nanoTime())

    @BeforeEach
    fun setupMvc() {
        mockMvc = MockMvcBuilders.standaloneSetup(studentProfileController, userProfileController)
            .setControllerAdvice(GlobalExceptionHandler())
            .setCustomArgumentResolvers(ReferralCreationVisibilityIntegrationTest.TestUserResolver(userJpaRepository))
            .build()
    }

    @Test
    fun `me profile and user profile hydrate school-matched headCounsellor and assignedTeacher under open-in-view false`() {
        val sfx = seq.incrementAndGet()
        val school = schoolJpaRepository.save(SchoolEntity(name = "分支校区-$sfx"))
        val college = collegeJpaRepository.save(CollegeEntity(name = "临床医学院-$sfx"))
        val major = majorJpaRepository.save(MajorEntity(name = "精神医学-$sfx", college = college))
        val ethnicity = ethnicityJpaRepository.save(EthnicityEntity(name = "汉族-$sfx"))

        val hcUser = userJpaRepository.save(
            UserEntity(
                name = "陈主任-$sfx",
                role = UserRole.HEAD_COUNSELLOR,
                email = EmailAddress("chen-hc-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1380000${sfx.toString().takeLast(4)}"
            )
        )
        headCounsellorJpaRepository.save(
            HeadCounsellorEntity(userId = hcUser.id, employeeNumber = "HC-$sfx", schoolId = school.id, departmentId = 1L)
        )

        val teacherUser = userJpaRepository.save(
            UserEntity(
                name = "周老师-$sfx",
                role = UserRole.TEACHER,
                email = EmailAddress("zhou-t-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "   "
            )
        )
        val teacher = teacherJpaRepository.save(
            TeacherEntity(userId = teacherUser.id, employeeNumber = "TEA-$sfx", college = college)
        )

        val studentUser = userJpaRepository.save(
            UserEntity(
                name = "刘同学-$sfx",
                role = UserRole.STUDENT,
                email = EmailAddress("liu-s-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE,
                phone = "1390000${sfx.toString().takeLast(4)}"
            )
        )
        studentJpaRepository.save(
            StudentEntity(
                id = studentUser.id,
                studentNumber = "STU-$sfx",
                name = "刘同学-$sfx",
                major = major,
                enrollmentDate = LocalDate.of(2024, 9, 1),
                demographics = StudentDemographicsEntity(
                    gender = Gender.FEMALE,
                    ethnicity = ethnicity,
                    school = school
                ),
                assignedTeacher = teacher
            )
        )

        val expectedPhone = hcUser.phone!!

        // Mobile endpoint
        mockMvc.perform(
            get("/api/students/me/profile")
                .header("Authorization", "mock-token-${studentUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.headCounsellor.name").value("陈主任-$sfx"))
            .andExpect(jsonPath("$.headCounsellor.phone").value(expectedPhone))
            .andExpect(jsonPath("$.assignedTeacher.name").value("周老师-$sfx"))
            .andExpect(jsonPath("$.assignedTeacher.phone").isEmpty)
            .andExpect(jsonPath("$.assignedTeacher.email").value("zhou-t-$sfx@univ.edu.cn"))

        // Desktop GET endpoint
        mockMvc.perform(
            get("/api/user/profile")
                .header("Authorization", "mock-token-${studentUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studentProfile.headCounsellor.name").value("陈主任-$sfx"))
            .andExpect(jsonPath("$.studentProfile.headCounsellor.phone").value(expectedPhone))
            .andExpect(jsonPath("$.studentProfile.assignedTeacher.name").value("周老师-$sfx"))
            .andExpect(jsonPath("$.studentProfile.assignedTeacher.email").value("zhou-t-$sfx@univ.edu.cn"))

        // Desktop PUT preserves read-only mentor fields
        mockMvc.perform(
            put("/api/user/profile")
                .header("Authorization", "mock-token-${studentUser.id}")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"homeAddress":"更新地址99号"}""")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studentProfile.homeAddress").value("更新地址99号"))
            .andExpect(jsonPath("$.studentProfile.headCounsellor.name").value("陈主任-$sfx"))
            .andExpect(jsonPath("$.studentProfile.assignedTeacher.name").value("周老师-$sfx"))

        // Non-student profile keeps studentProfile null
        mockMvc.perform(
            get("/api/user/profile")
                .header("Authorization", "mock-token-${teacherUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.studentProfile").isEmpty)
    }

    @Test
    fun `fresh unassigned student without demographics falls back to seeded active headCounsellor without lazy error`() {
        val sfx = seq.incrementAndGet()
        val college = collegeJpaRepository.save(CollegeEntity(name = "新生学院-$sfx"))
        val major = majorJpaRepository.save(MajorEntity(name = "新生专业-$sfx", college = college))

        val freshUser = userJpaRepository.save(
            UserEntity(
                name = "新生-$sfx",
                role = UserRole.STUDENT,
                email = EmailAddress("fresh-$sfx@univ.edu.cn"),
                status = AccountStatus.ACTIVE
            )
        )
        studentJpaRepository.save(
            StudentEntity(
                id = freshUser.id,
                studentNumber = "FRESH-$sfx",
                name = "新生-$sfx",
                major = major,
                enrollmentDate = LocalDate.now(),
                demographics = null,
                assignedTeacher = null
            )
        )

        mockMvc.perform(
            get("/api/students/me/profile")
                .header("Authorization", "mock-token-${freshUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.isDemographicsSubmitted").value(false))
            .andExpect(jsonPath("$.headCounsellor.name").isNotEmpty)
            .andExpect(jsonPath("$.assignedTeacher").isEmpty)
    }
}
