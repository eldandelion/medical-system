package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialDevResetDeletedCountsDto
import com.medicalsystem.backend.dto.TrialDevResetProgressResponseDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.TrialDevToolsService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever

@ExtendWith(MockitoExtension::class)
class TrialDevToolsControllerTest {

    @Mock
    private lateinit var trialDevToolsService: TrialDevToolsService

    @InjectMocks
    private lateinit var controller: TrialDevToolsController

    private val student = User(id = 42L, name = "Student", email = EmailAddress("s@univ.edu.cn"), role = UserRole.STUDENT)

    @Test
    fun `STUDENT receives 200 OK with reset summary`() {
        val expected = TrialDevResetProgressResponseDto(
            reset = true,
            studentId = 42L,
            studyCode = "SUB-001",
            trialArm = TrialArm.MIST,
            deletedCounts = TrialDevResetDeletedCountsDto(
                readingEvents = 0,
                sessionReports = 0,
                practiceSessions = 0,
                practiceSessionLogs = 0,
                dailyShortMeasures = 0,
                behavioralTasks = 0,
                behavioralBlindRatings = 0,
                trialAssignments = 0,
                scaleDrafts = 0,
                dailyMeasureNotifications = 0,
                randomizationSlotsReleased = 0,
                enrollments = 1,
                candidates = 1,
                identityMappings = 1,
                researchSubjects = 1
            )
        )
        whenever(trialDevToolsService.resetProgress(42L)).thenReturn(expected)

        val response = controller.resetProgress(student)

        assertEquals(200, response.statusCode.value())
        assertEquals(expected, response.body)
        verify(trialDevToolsService).resetProgress(42L)
    }

    @Test
    fun `null user throws UnauthorizedException`() {
        assertThrows(UnauthorizedException::class.java) {
            controller.resetProgress(null)
        }
        verify(trialDevToolsService, never()).resetProgress(any())
    }

    @Test
    fun `non-student roles throw ForbiddenException`() {
        val nonStudentRoles = listOf(
            UserRole.TEACHER,
            UserRole.HEAD_COUNSELLOR,
            UserRole.TRIAL_ADMIN,
            UserRole.DOCTOR,
            UserRole.SYSTEM_ADMIN
        )
        for (role in nonStudentRoles) {
            val user = User(id = 1L, name = role.name, email = EmailAddress("${role.name.lowercase()}@univ.edu.cn"), role = role)
            assertThrows(ForbiddenException::class.java) {
                controller.resetProgress(user)
            }
        }
        verify(trialDevToolsService, never()).resetProgress(any())
    }
}
