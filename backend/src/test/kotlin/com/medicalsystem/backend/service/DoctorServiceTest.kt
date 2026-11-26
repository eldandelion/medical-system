package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.DoctorEntity
import com.medicalsystem.backend.entity.HospitalDepartmentEntity
import com.medicalsystem.backend.entity.HospitalEntity
import com.medicalsystem.backend.entity.TrialAdminEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.ResourceNotFoundException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.ReferralStatus
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.AppointmentRepository
import com.medicalsystem.backend.repository.DoctorReferralCountProjection
import com.medicalsystem.backend.repository.DoctorRepository
import com.medicalsystem.backend.repository.ReferralJpaRepository
import com.medicalsystem.backend.repository.TrialAdminRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.eq
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.Clock
import java.time.Instant
import java.util.Optional

@ExtendWith(MockitoExtension::class)
class DoctorServiceTest {

    @Mock private lateinit var appointmentRepository: AppointmentRepository
    @Mock private lateinit var doctorRepository: DoctorRepository
    @Mock private lateinit var trialAdminRepository: TrialAdminRepository
    @Mock private lateinit var userJpaRepository: UserJpaRepository
    @Mock private lateinit var referralJpaRepository: ReferralJpaRepository

    private lateinit var doctorService: DoctorService

    private val hospitalA = HospitalEntity(id = 1L, name = "Central Hospital")
    private val hospitalB = HospitalEntity(id = 2L, name = "East Campus Clinic")
    private val deptA = HospitalDepartmentEntity(id = 11L, name = "Psychiatry", hospital = hospitalA)
    private val deptB = HospitalDepartmentEntity(id = 22L, name = "Clinical Psychology", hospital = hospitalB)

    private val trialAdminUser = User(id = 100L, name = "TA", email = EmailAddress("ta@univ.edu.cn"), role = UserRole.TRIAL_ADMIN)
    private val systemAdminUser = User(id = 101L, name = "Admin", email = EmailAddress("admin@univ.edu.cn"), role = UserRole.SYSTEM_ADMIN)

    private fun countProjection(doctorId: Long, count: Long) = object : DoctorReferralCountProjection {
        override fun getDoctorId(): Long = doctorId
        override fun getReferralCount(): Long = count
    }

    @BeforeEach
    fun setUp() {
        doctorService = DoctorService(
            appointmentRepository,
            doctorRepository,
            trialAdminRepository,
            userJpaRepository,
            referralJpaRepository,
            Clock.systemUTC()
        )
    }

    @Test
    fun `TRIAL_ADMIN queries only findByDepartmentHospitalId and never calls findAllWithDepartmentAndHospital`() {
        val trialAdminEntity = TrialAdminEntity(userId = 100L, employeeNumber = "TA-01", hospital = hospitalA)
        val docActive = DoctorEntity(userId = 201L, employeeNumber = "DOC-201", department = deptA, phone = "13900000201")
        val docFallbackPhone = DoctorEntity(userId = 202L, employeeNumber = "DOC-202", department = deptA, phone = null)
        val docDeleted = DoctorEntity(userId = 203L, employeeNumber = "DOC-203", department = deptA, phone = "13900000203")

        val u201 = UserEntity(id = 201L, name = "Dr. Alice", role = UserRole.DOCTOR, email = EmailAddress("a@hosp.org"), status = AccountStatus.ACTIVE, phone = "13800000201")
        val u202 = UserEntity(id = 202L, name = "Dr. Bob", role = UserRole.DOCTOR, email = EmailAddress("b@hosp.org"), status = AccountStatus.DISABLED, phone = "13800000202")
        val u203 = UserEntity(id = 203L, name = "Dr. Deleted", role = UserRole.DOCTOR, email = EmailAddress("c@hosp.org"), status = AccountStatus.DELETED, deletedAt = Instant.now())

        whenever(trialAdminRepository.findById(100L)).thenReturn(Optional.of(trialAdminEntity))
        whenever(doctorRepository.findByDepartmentHospitalId(1L)).thenReturn(listOf(docFallbackPhone, docDeleted, docActive))
        whenever(userJpaRepository.findAllById(listOf(202L, 203L, 201L))).thenReturn(listOf(u201, u202, u203))
        whenever(
            referralJpaRepository.countActiveReferralsGroupedByDoctor(
                eq(listOf(202L, 203L, 201L)),
                eq(ReferralStatus.TERMINAL_STATUSES + ReferralStatus.RECALLED)
            )
        ).thenReturn(listOf(countProjection(201L, 4L)))

        val result = doctorService.getDoctors(trialAdminUser)

        verify(doctorRepository).findByDepartmentHospitalId(1L)
        verify(doctorRepository, never()).findAllWithDepartmentAndHospital()
        assertEquals(2, result.size)
        assertEquals(201L, result[0].id)
        assertEquals("13900000201", result[0].phone)
        assertEquals(4, result[0].activeReferralCount)
        assertEquals(1L, result[0].hospitalId)
        assertEquals("Central Hospital", result[0].hospitalName)
        assertEquals(202L, result[1].id)
        assertEquals("13800000202", result[1].phone)
        assertEquals(0, result[1].activeReferralCount)
    }

    @Test
    fun `SYSTEM_ADMIN queries findAllWithDepartmentAndHospital and supports status and keyword filters`() {
        val docA = DoctorEntity(userId = 201L, employeeNumber = "DOC-A1", department = deptA, phone = "13900000001")
        val docB = DoctorEntity(userId = 202L, employeeNumber = "DOC-B2", department = deptB, phone = null)
        val docSoftDeleted = DoctorEntity(userId = 203L, employeeNumber = "DOC-DEL", department = deptA, phone = null)

        val uA = UserEntity(id = 201L, name = "Dr. Zhang", role = UserRole.DOCTOR, email = EmailAddress("z@hosp.org"), status = AccountStatus.ACTIVE)
        val uB = UserEntity(id = 202L, name = "Dr. Li", role = UserRole.DOCTOR, email = EmailAddress("l@hosp.org"), status = AccountStatus.DISABLED, phone = "13800000002")
        val uDel = UserEntity(id = 203L, name = "Dr. Gone", role = UserRole.DOCTOR, email = EmailAddress("g@hosp.org"), status = AccountStatus.ACTIVE, deletedAt = Instant.now())

        whenever(doctorRepository.findAllWithDepartmentAndHospital()).thenReturn(listOf(docA, docB, docSoftDeleted))
        whenever(userJpaRepository.findAllById(listOf(201L, 202L, 203L))).thenReturn(listOf(uA, uB, uDel))
        whenever(referralJpaRepository.countActiveReferralsGroupedByDoctor(any(), any())).thenReturn(emptyList())

        val activeOnly = doctorService.getDoctors(systemAdminUser, status = AccountStatus.ACTIVE)
        assertEquals(listOf(201L), activeOnly.map { it.id })

        val deletedOnly = doctorService.getDoctors(systemAdminUser, status = AccountStatus.DELETED)
        assertEquals(listOf(203L), deletedOnly.map { it.id })

        val byName = doctorService.getDoctors(systemAdminUser, keyword = "zhang")
        assertEquals(listOf(201L), byName.map { it.id })

        val byEmpNo = doctorService.getDoctors(systemAdminUser, keyword = "doc-b2")
        assertEquals(listOf(202L), byEmpNo.map { it.id })

        val byDept = doctorService.getDoctors(systemAdminUser, keyword = "clinical psychology")
        assertEquals(listOf(202L), byDept.map { it.id })

        val byHospital = doctorService.getDoctors(systemAdminUser, keyword = "east campus")
        assertEquals(listOf(202L), byHospital.map { it.id })
    }

    @Test
    fun `unauthorized roles throw ForbiddenException`() {
        val unauthorizedRoles = listOf(
            UserRole.HEAD_COUNSELLOR,
            UserRole.TEACHER,
            UserRole.DOCTOR,
            UserRole.STUDENT
        )

        unauthorizedRoles.forEach { role ->
            val user = User(id = 99L, name = "User", email = EmailAddress("u@univ.edu.cn"), role = role)
            assertThrows(ForbiddenException::class.java) {
                doctorService.getDoctors(user)
            }
        }
    }

    @Test
    fun `missing TrialAdminEntity throws ResourceNotFoundException`() {
        whenever(trialAdminRepository.findById(100L)).thenReturn(Optional.empty())

        assertThrows(ResourceNotFoundException::class.java) {
            doctorService.getDoctors(trialAdminUser)
        }
    }
}
