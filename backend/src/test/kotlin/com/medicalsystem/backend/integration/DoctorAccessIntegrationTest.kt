package com.medicalsystem.backend.integration

import com.medicalsystem.backend.entity.DoctorEntity
import com.medicalsystem.backend.entity.HospitalDepartmentEntity
import com.medicalsystem.backend.entity.HospitalEntity
import com.medicalsystem.backend.entity.ReferralDestinationEntity
import com.medicalsystem.backend.entity.ReferralEntity
import com.medicalsystem.backend.entity.TrialAdminEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.ReferralType
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.MockAuthenticationFilter
import jakarta.persistence.EntityManager
import org.hamcrest.Matchers.containsInAnyOrder
import org.hamcrest.Matchers.hasSize
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.annotation.DirtiesContext
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.context.WebApplicationContext
import java.time.Instant
import java.util.concurrent.atomic.AtomicLong

@SpringBootTest(
    properties = [
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:doctor_access_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
@Transactional
class DoctorAccessIntegrationTest {

    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var mockAuthenticationFilter: MockAuthenticationFilter

    @Autowired
    private lateinit var entityManager: EntityManager

    private lateinit var mockMvc: MockMvc
    private val seq = AtomicLong(System.nanoTime())

    @BeforeEach
    fun setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
            .addFilter<DefaultMockMvcBuilder>(mockAuthenticationFilter)
            .build()
    }

    @Test
    fun `doctor endpoint enforces hospital scoping, role access, and active referral counts`() {
        val sfx = seq.incrementAndGet()

        val hospA = HospitalEntity(name = "Hospital A-$sfx")
        val hospB = HospitalEntity(name = "Hospital B-$sfx")
        entityManager.persist(hospA)
        entityManager.persist(hospB)

        val deptA = HospitalDepartmentEntity(name = "Dept A-$sfx", hospital = hospA)
        val deptB = HospitalDepartmentEntity(name = "Dept B-$sfx", hospital = hospB)
        entityManager.persist(deptA)
        entityManager.persist(deptB)

        val trialAdminUser = UserEntity(
            name = "TrialAdmin-$sfx",
            role = UserRole.TRIAL_ADMIN,
            email = EmailAddress("ta-$sfx@hosp.org"),
            status = AccountStatus.ACTIVE
        )
        val systemAdminUser = UserEntity(
            name = "SysAdmin-$sfx",
            role = UserRole.SYSTEM_ADMIN,
            email = EmailAddress("sys-$sfx@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        )
        val hcUser = UserEntity(
            name = "HC-$sfx",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hc-$sfx@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        )
        val teacherUser = UserEntity(
            name = "Teacher-$sfx",
            role = UserRole.TEACHER,
            email = EmailAddress("teacher-$sfx@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        )
        val studentUser = UserEntity(
            name = "Student-$sfx",
            role = UserRole.STUDENT,
            email = EmailAddress("student-$sfx@univ.edu.cn"),
            status = AccountStatus.ACTIVE
        )
        val docActiveAUser = UserEntity(
            name = "DocActiveA-$sfx",
            role = UserRole.DOCTOR,
            email = EmailAddress("doca-active-$sfx@hosp.org"),
            status = AccountStatus.ACTIVE,
            phone = "13800001001"
        )
        val docDisabledAUser = UserEntity(
            name = "DocDisabledA-$sfx",
            role = UserRole.DOCTOR,
            email = EmailAddress("doca-disabled-$sfx@hosp.org"),
            status = AccountStatus.DISABLED,
            phone = "13800001002"
        )
        val docDeletedAUser = UserEntity(
            name = "DocDeletedA-$sfx",
            role = UserRole.DOCTOR,
            email = EmailAddress("doca-deleted-$sfx@hosp.org"),
            status = AccountStatus.DELETED,
            deletedAt = Instant.now()
        )
        val docActiveBUser = UserEntity(
            name = "DocActiveB-$sfx",
            role = UserRole.DOCTOR,
            email = EmailAddress("docb-active-$sfx@hosp.org"),
            status = AccountStatus.ACTIVE,
            phone = "13800002001"
        )

        listOf(
            trialAdminUser,
            systemAdminUser,
            hcUser,
            teacherUser,
            studentUser,
            docActiveAUser,
            docDisabledAUser,
            docDeletedAUser,
            docActiveBUser
        ).forEach { entityManager.persist(it) }
        entityManager.flush()

        entityManager.persist(
            TrialAdminEntity(userId = trialAdminUser.id, employeeNumber = "TA-$sfx", hospital = hospA)
        )
        val docActiveA = DoctorEntity(
            userId = docActiveAUser.id,
            employeeNumber = "DOC-A1-$sfx",
            department = deptA,
            phone = "13900001001"
        )
        val docDisabledA = DoctorEntity(
            userId = docDisabledAUser.id,
            employeeNumber = "DOC-A2-$sfx",
            department = deptA,
            phone = null
        )
        val docDeletedA = DoctorEntity(
            userId = docDeletedAUser.id,
            employeeNumber = "DOC-A3-$sfx",
            department = deptA,
            phone = "13900001003"
        )
        val docActiveB = DoctorEntity(
            userId = docActiveBUser.id,
            employeeNumber = "DOC-B1-$sfx",
            department = deptB,
            phone = "13900002001"
        )
        listOf(docActiveA, docDisabledA, docDeletedA, docActiveB).forEach { entityManager.persist(it) }

        val activeReferral = ReferralEntity(
            studentId = studentUser.id,
            type = ReferralType.INITIAL,
            title = "Active Referral-$sfx",
            description = "Active referral for scheduling",
            riskLevel = RiskStatus.HIGH,
            status = ReferralStatus.WAITING_FOR_SCHEDULING,
            referredById = teacherUser.id,
            destination = ReferralDestinationEntity(
                hospital = hospA,
                department = deptA,
                doctor = docActiveA
            )
        )
        val closedReferral = ReferralEntity(
            studentId = studentUser.id,
            type = ReferralType.INITIAL,
            title = "Closed Referral-$sfx",
            description = "Completed referral",
            riskLevel = RiskStatus.MEDIUM,
            status = ReferralStatus.CLOSED,
            referredById = teacherUser.id,
            destination = ReferralDestinationEntity(
                hospital = hospA,
                department = deptA,
                doctor = docActiveA
            )
        )
        val rejectedReferral = ReferralEntity(
            studentId = studentUser.id,
            type = ReferralType.INITIAL,
            title = "Rejected Referral-$sfx",
            description = "Rejected referral",
            riskLevel = RiskStatus.LOW,
            status = ReferralStatus.REJECTED,
            referredById = teacherUser.id,
            destination = ReferralDestinationEntity(
                hospital = hospA,
                department = deptA,
                doctor = docActiveA
            )
        )
        listOf(activeReferral, closedReferral, rejectedReferral).forEach { entityManager.persist(it) }

        entityManager.flush()
        entityManager.clear()

        // TRIAL_ADMIN sees only non-deleted doctors in hospA
        mockMvc.perform(
            get("/api/doctors")
                .header("Authorization", "Bearer mock-token-${trialAdminUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$", hasSize<Any>(2)))
            .andExpect(jsonPath("$[0].id").value(docActiveAUser.id))
            .andExpect(jsonPath("$[0].name").value("DocActiveA-$sfx"))
            .andExpect(jsonPath("$[0].employeeNumber").value("DOC-A1-$sfx"))
            .andExpect(jsonPath("$[0].departmentName").value("Dept A-$sfx"))
            .andExpect(jsonPath("$[0].hospitalName").value("Hospital A-$sfx"))
            .andExpect(jsonPath("$[0].status").value("ACTIVE"))
            .andExpect(jsonPath("$[0].phone").value("13900001001"))
            .andExpect(jsonPath("$[0].email").value("doca-active-$sfx@hosp.org"))
            .andExpect(jsonPath("$[0].activeReferralCount").value(1))
            .andExpect(jsonPath("$[1].id").value(docDisabledAUser.id))
            .andExpect(jsonPath("$[1].status").value("DISABLED"))
            .andExpect(jsonPath("$[1].phone").value("13800001002"))
            .andExpect(jsonPath("$[1].activeReferralCount").value(0))

        // TRIAL_ADMIN filtering by status=ACTIVE returns only active doctor in hospA
        mockMvc.perform(
            get("/api/doctors")
                .param("status", "ACTIVE")
                .header("Authorization", "Bearer mock-token-${trialAdminUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$", hasSize<Any>(1)))
            .andExpect(jsonPath("$[0].id").value(docActiveAUser.id))

        // TRIAL_ADMIN cannot access /api/teachers
        mockMvc.perform(
            get("/api/teachers")
                .header("Authorization", "Bearer mock-token-${trialAdminUser.id}")
        )
            .andExpect(status().isForbidden)

        // SYSTEM_ADMIN sees non-deleted doctors across both hospA and hospB
        mockMvc.perform(
            get("/api/doctors")
                .header("Authorization", "Bearer mock-token-${systemAdminUser.id}")
        )
            .andExpect(status().isOk)
            .andExpect(jsonPath("$", hasSize<Any>(3)))
            .andExpect(
                jsonPath(
                    "$[*].id",
                    containsInAnyOrder(
                        docActiveAUser.id.toInt(),
                        docDisabledAUser.id.toInt(),
                        docActiveBUser.id.toInt()
                    )
                )
            )

        // Unauthorized roles and unauthenticated requests are rejected with 403 Forbidden
        listOf(hcUser.id, teacherUser.id, docActiveAUser.id, studentUser.id).forEach { forbiddenUserId ->
            mockMvc.perform(
                get("/api/doctors")
                    .header("Authorization", "Bearer mock-token-$forbiddenUserId")
            )
                .andExpect(status().isForbidden)
        }

        mockMvc.perform(get("/api/doctors"))
            .andExpect(status().isForbidden)
    }
}
