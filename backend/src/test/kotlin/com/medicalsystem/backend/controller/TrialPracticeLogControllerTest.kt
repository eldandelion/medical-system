package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestRequest
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.TrialPracticeLogService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import java.time.LocalDate

@ExtendWith(MockitoExtension::class)
class TrialPracticeLogControllerTest {

    @Mock
    private lateinit var trialPracticeLogService: TrialPracticeLogService

    @InjectMocks
    private lateinit var controller: TrialPracticeLogController

    private val researcher = User(id = 1L, name = "Trial Admin", email = EmailAddress("admin@univ.edu.cn"), role = UserRole.TRIAL_ADMIN)
    private val teacher = User(id = 2L, name = "Teacher", email = EmailAddress("teacher@univ.edu.cn"), role = UserRole.TEACHER)
    private val student = User(id = 3L, name = "Student", email = EmailAddress("student@univ.edu.cn"), role = UserRole.STUDENT)

    private val ingestRequest = PracticeLogBulkIngestRequest(
        listOf(
            PracticeLogIngestRequest(
                studyCode = "STU-001",
                sessionDate = LocalDate.of(2025, 3, 1),
                practiceNumber = 1,
                activeSeconds = 600,
                effectiveTurns = 4,
                repracticeCount = 0,
                hadTechnicalIssue = false,
                issueSeconds = 0,
                source = PracticeLogSource.MIST
            )
        )
    )

    private val supportRequest = SupportContactLogRequest(
        studyCode = "STU-001",
        contactDate = LocalDate.of(2025, 3, 1),
        minutes = 20,
        category = SupportCategory.TECHNICAL
    )

    @Test
    fun `TRIAL_ADMIN may ingest practice logs`() {
        val response = controller.ingestPracticeLogs(ingestRequest, researcher)
        assertEquals(200, response.statusCode.value())
        verify(trialPracticeLogService).ingestPracticeLogs(ingestRequest)
    }

    @Test
    fun `TEACHER is forbidden from ingesting practice logs`() {
        assertThrows(ForbiddenException::class.java) {
            controller.ingestPracticeLogs(ingestRequest, teacher)
        }
        verify(trialPracticeLogService, never()).ingestPracticeLogs(ingestRequest)
    }

    @Test
    fun `unauthenticated request to practice logs is forbidden`() {
        assertThrows(ForbiddenException::class.java) {
            controller.ingestPracticeLogs(ingestRequest, null)
        }
    }

    @Test
    fun `STUDENT is forbidden from trial progress`() {
        assertThrows(ForbiddenException::class.java) {
            controller.trialProgress(student)
        }
        verify(trialPracticeLogService, never()).trialProgress()
    }

    @Test
    fun `TRIAL_ADMIN may create support log attributed to own staff id`() {
        val response = controller.createSupportLog(supportRequest, researcher)
        assertEquals(201, response.statusCode.value())
        verify(trialPracticeLogService).createSupportLog(supportRequest, researcher.id)
    }

    @Test
    fun `DOCTOR is forbidden from creating support log`() {
        val doctor = User(id = 4L, name = "Doctor", email = EmailAddress("doctor@univ.edu.cn"), role = UserRole.DOCTOR)
        assertThrows(ForbiddenException::class.java) {
            controller.createSupportLog(supportRequest, doctor)
        }
        verify(trialPracticeLogService, never()).createSupportLog(supportRequest, doctor.id)
    }

    @Test
    fun `TRIAL_ADMIN may query support totals`() {
        val response = controller.supportTotals("STU-001", researcher)
        assertEquals(200, response.statusCode.value())
        verify(trialPracticeLogService).supportTotals("STU-001")
    }

    @Test
    fun `TEACHER is forbidden from querying support totals`() {
        assertThrows(ForbiddenException::class.java) {
            controller.supportTotals("STU-001", teacher)
        }
    }
}
