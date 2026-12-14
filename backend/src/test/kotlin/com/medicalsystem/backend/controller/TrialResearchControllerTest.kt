package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.dto.TrialStudentResultsDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.TrialDailyPushService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.LocalDate

@ExtendWith(MockitoExtension::class)
class TrialResearchControllerTest {

    @Mock
    private lateinit var trialDailyPushService: TrialDailyPushService

    @InjectMocks
    private lateinit var controller: TrialResearchController

    private val trialAdminUser = User(10L, "TrialAdmin", EmailAddress("ta@univ.edu.cn"), role = UserRole.TRIAL_ADMIN)
    private val systemAdminUser = User(1L, "SysAdmin", EmailAddress("admin@univ.edu.cn"), role = UserRole.SYSTEM_ADMIN)

    private val enrollmentDto = TrialEnrollmentDto(
        id = 7L, studentId = 100L, studyCode = "MIST-2025-01",
        trialArm = TrialArm.MIST, startDate = LocalDate.parse("2025-06-01"), active = true
    )

    @Test
    fun `TRIAL_ADMIN and SYSTEM_ADMIN can enroll`() {
        val request = TrialEnrollRequestDto(100L, "MIST-2025-01", TrialArm.MIST, LocalDate.parse("2025-06-01"))
        whenever(trialDailyPushService.enroll(request)).thenReturn(enrollmentDto)

        assertEquals(201, controller.enrollStudent(request, trialAdminUser).statusCode.value())
        assertEquals(enrollmentDto, controller.enrollStudent(request, systemAdminUser).body)
        verify(trialDailyPushService, times(2)).enroll(request)
    }

    @Test
    fun `TRIAL_ADMIN and SYSTEM_ADMIN can unenroll and view results`() {
        whenever(trialDailyPushService.unenroll(7L)).thenReturn(enrollmentDto.copy(active = false))
        val results = TrialResultsDto(
            "MIST-2025-01",
            listOf(TrialStudentResultsDto(100L, "MIST-2025-01", TrialArm.MIST, LocalDate.parse("2025-06-01"), true, 0, 0, emptyList()))
        )
        whenever(trialDailyPushService.getTrialResults("MIST-2025-01")).thenReturn(results)

        assertEquals(false, controller.unenrollStudent(7L, trialAdminUser).body?.active)
        assertEquals(results, controller.getTrialResults("MIST-2025-01", systemAdminUser).body)
    }

    @Test
    fun `null user throws UnauthorizedException`() {
        val request = TrialEnrollRequestDto(100L, "MIST-2025-01", TrialArm.MIST, LocalDate.parse("2025-06-01"))

        assertThrows(UnauthorizedException::class.java) { controller.enrollStudent(request, null) }
        assertThrows(UnauthorizedException::class.java) { controller.unenrollStudent(7L, null) }
        assertThrows(UnauthorizedException::class.java) { controller.getTrialResults("MIST-2025-01", null) }
    }

    @Test
    fun `disallowed roles throw ForbiddenException`() {
        val request = TrialEnrollRequestDto(100L, "MIST-2025-01", TrialArm.MIST, LocalDate.parse("2025-06-01"))
        val forbiddenUsers = listOf(
            User(2L, "Teacher", EmailAddress("t@univ.edu.cn"), role = UserRole.TEACHER),
            User(3L, "Student", EmailAddress("s@univ.edu.cn"), role = UserRole.STUDENT),
            User(4L, "Doctor", EmailAddress("d@univ.edu.cn"), role = UserRole.DOCTOR),
            User(5L, "HeadCounsellor", EmailAddress("hc@univ.edu.cn"), role = UserRole.HEAD_COUNSELLOR)
        )

        forbiddenUsers.forEach { user ->
            assertThrows(ForbiddenException::class.java) { controller.enrollStudent(request, user) }
            assertThrows(ForbiddenException::class.java) { controller.unenrollStudent(7L, user) }
            assertThrows(ForbiddenException::class.java) { controller.getTrialResults("MIST-2025-01", user) }
        }
    }
}
