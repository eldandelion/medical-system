package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.DoctorDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.DoctorService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever

@ExtendWith(MockitoExtension::class)
class DoctorControllerTest {

    @Mock
    private lateinit var doctorService: DoctorService

    @InjectMocks
    private lateinit var doctorController: DoctorController

    private val trialAdminUser = User(10L, "TrialAdmin", EmailAddress("ta@univ.edu.cn"), role = UserRole.TRIAL_ADMIN)
    private val systemAdminUser = User(1L, "SysAdmin", EmailAddress("admin@univ.edu.cn"), role = UserRole.SYSTEM_ADMIN)

    @Test
    fun `TRIAL_ADMIN and SYSTEM_ADMIN succeed on getAllDoctors and forward query params`() {
        val dto = DoctorDto(
            id = 301L,
            name = "Dr. Lin",
            employeeNumber = "DOC-301",
            departmentId = 11L,
            departmentName = "Psychiatry",
            hospitalId = 1L,
            hospitalName = "Hospital A",
            status = AccountStatus.ACTIVE,
            phone = "13800000301",
            email = "doc301@univ.edu.cn",
            activeReferralCount = 2
        )

        whenever(doctorService.getDoctors(trialAdminUser, "lin", AccountStatus.ACTIVE)).thenReturn(listOf(dto))
        whenever(doctorService.getDoctors(systemAdminUser, null, null)).thenReturn(listOf(dto))

        val trialAdminResult = doctorController.getAllDoctors("lin", AccountStatus.ACTIVE, trialAdminUser)
        assertEquals(1, trialAdminResult.size)
        assertEquals(301L, trialAdminResult[0].id)
        verify(doctorService).getDoctors(trialAdminUser, "lin", AccountStatus.ACTIVE)

        val systemAdminResult = doctorController.getAllDoctors(null, null, systemAdminUser)
        assertEquals(1, systemAdminResult.size)
        verify(doctorService).getDoctors(systemAdminUser, null, null)
    }

    @Test
    fun `unauthorized roles and null user throw ForbiddenException on getAllDoctors`() {
        val forbiddenUsers: List<User?> = listOf(
            null,
            User(2L, "Teacher", EmailAddress("t@univ.edu.cn"), role = UserRole.TEACHER),
            User(3L, "Student", EmailAddress("s@univ.edu.cn"), role = UserRole.STUDENT),
            User(4L, "Doctor", EmailAddress("d@univ.edu.cn"), role = UserRole.DOCTOR),
            User(5L, "HeadCounsellor", EmailAddress("hc@univ.edu.cn"), role = UserRole.HEAD_COUNSELLOR)
        )

        forbiddenUsers.forEach { user ->
            assertThrows(ForbiddenException::class.java) {
                doctorController.getAllDoctors(null, null, user)
            }
        }
    }
}
