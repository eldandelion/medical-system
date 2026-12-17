package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialCandidateSummaryDto
import com.medicalsystem.backend.dto.TrialDeferRequestDto
import com.medicalsystem.backend.dto.TrialDropoutRequestDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialFunnelSummaryDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.dto.TrialStudentResultsDto
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.TrialCandidateService
import com.medicalsystem.backend.service.TrialDailyPushService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.check
import org.mockito.kotlin.never
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

@ExtendWith(MockitoExtension::class)
class TrialResearchControllerTest {

    @Mock
    private lateinit var trialDailyPushService: TrialDailyPushService

    @Mock
    private lateinit var trialCandidateService: TrialCandidateService

    @InjectMocks
    private lateinit var controller: TrialResearchController

    private val trialAdminUser = User(10L, "TrialAdmin", EmailAddress("ta@univ.edu.cn"), role = UserRole.TRIAL_ADMIN)
    private val systemAdminUser = User(1L, "SysAdmin", EmailAddress("admin@univ.edu.cn"), role = UserRole.SYSTEM_ADMIN)
    private val headCounsellorUser = User(5L, "HeadCounsellor", EmailAddress("hc@univ.edu.cn"), role = UserRole.HEAD_COUNSELLOR)

    private val enrollmentDto = TrialEnrollmentDto(
        id = 7L, studentId = 100L, studyCode = "MIST-2025-01",
        trialArm = TrialArm.MIST, startDate = LocalDate.parse("2025-06-01"), active = true
    )

    private fun candidateSummary(
        studyCode: String = "SUB-001",
        status: TrialCandidateStatus = TrialCandidateStatus.ACTIVE
    ) = TrialCandidateSummaryDto(
        studyCode = studyCode,
        aliasDisplay = "S-001",
        status = status,
        trialArm = TrialArm.MIST,
        lsasTotalScore = 54,
        meetsLsasThreshold = true,
        baselineCovariatesCompleted = true,
        day1BehavioralTaskCompleted = true,
        deferralReason = null,
        dropoutReason = null,
        dropoutStage = null,
        consentedAt = LocalDateTime.now(),
        randomizedAt = LocalDateTime.now(),
        deferredAt = null,
        droppedAt = null,
        createdAt = LocalDateTime.now(),
        updatedAt = LocalDateTime.now()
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
        assertThrows(UnauthorizedException::class.java) { controller.triggerDailyPush(null) }
        assertThrows(UnauthorizedException::class.java) { controller.getFunnelSummary(null) }
        assertThrows(UnauthorizedException::class.java) { controller.listCandidates(null) }
        assertThrows(UnauthorizedException::class.java) { controller.deferCandidate("SUB-001", null, null) }
        assertThrows(UnauthorizedException::class.java) { controller.markCandidateDropout("SUB-001", null, null) }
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
            assertThrows(ForbiddenException::class.java) { controller.triggerDailyPush(user) }
        }

        val candidateForbiddenUsers = forbiddenUsers.filter { it.role != UserRole.HEAD_COUNSELLOR }
        candidateForbiddenUsers.forEach { user ->
            assertThrows(ForbiddenException::class.java) { controller.getFunnelSummary(user) }
            assertThrows(ForbiddenException::class.java) { controller.listCandidates(user) }
            assertThrows(ForbiddenException::class.java) { controller.randomizeCandidate("SUB-001", null, user) }
            assertThrows(ForbiddenException::class.java) { controller.deferCandidate("SUB-001", null, user) }
            assertThrows(ForbiddenException::class.java) { controller.markCandidateDropout("SUB-001", null, user) }
        }
    }

    @Test
    fun `TRIAL_ADMIN and SYSTEM_ADMIN can trigger daily push and immediateDayOne dispatches Day 1`() {
        val summary = TrialDailyPushService.DailyPushSummary(pushed = 3, skippedAlreadyAssigned = 1, skippedOutsideWindow = 0)
        whenever(trialDailyPushService.runDailyPush()).thenReturn(summary)

        assertEquals(summary, controller.triggerDailyPush(trialAdminUser).body)
        assertEquals(summary, controller.triggerDailyPush(systemAdminUser).body)
        verify(trialDailyPushService, times(2)).runDailyPush()

        val expectedDayOneStartDate = LocalDate.now(ZoneId.of("Asia/Shanghai")).minusDays(1)
        val immediateReq = TrialEnrollRequestDto(
            studentId = 100L,
            studyCode = "MIST-DAY1",
            trialArm = TrialArm.MIST,
            startDate = LocalDate.parse("2025-01-01"),
            immediateDayOne = true
        )
        whenever(trialDailyPushService.enrollAndDispatchToday(any()))
            .thenReturn(enrollmentDto.copy(startDate = expectedDayOneStartDate))

        val enrolled = controller.enrollStudent(immediateReq, trialAdminUser)
        assertEquals(201, enrolled.statusCode.value())
        verify(trialDailyPushService).enrollAndDispatchToday(check {
            assertEquals(expectedDayOneStartDate, it.startDate)
        })
        verify(trialDailyPushService, never()).enroll(any())
        verify(trialDailyPushService, never()).dispatchTodayForStudent(any())
    }

    @Test
    fun `funnel, candidates, randomize, defer, and dropout endpoints delegate for allowed roles`() {
        val funnel = TrialFunnelSummaryDto(
            totalCandidates = 5L,
            countsByStatus = mapOf(TrialCandidateStatus.ACTIVE to 3L, TrialCandidateStatus.DEFERRED to 2L),
            mistCount = 2L,
            controlCount = 1L
        )
        val activeSummary = candidateSummary("SUB-001", TrialCandidateStatus.ACTIVE)
        val deferredSummary = candidateSummary("SUB-001", TrialCandidateStatus.DEFERRED).copy(deferralReason = "Busy")
        val droppedSummary = candidateSummary("SUB-001", TrialCandidateStatus.DROPPED_OUT).copy(
            dropoutReason = "Withdrew",
            dropoutStage = "DAY_4"
        )

        whenever(trialCandidateService.getFunnelSummary()).thenReturn(funnel)
        whenever(trialCandidateService.listCandidates()).thenReturn(listOf(activeSummary))
        whenever(trialCandidateService.randomizeCandidate("SUB-001", null)).thenReturn(activeSummary)
        whenever(trialCandidateService.deferCandidate("SUB-001", "Busy")).thenReturn(deferredSummary)
        whenever(trialCandidateService.markDropout("SUB-001", "Withdrew", "DAY_4")).thenReturn(droppedSummary)

        assertEquals(funnel, controller.getFunnelSummary(headCounsellorUser).body)
        assertEquals(listOf(activeSummary), controller.listCandidates(trialAdminUser).body)
        assertEquals(activeSummary, controller.randomizeCandidate("SUB-001", null, systemAdminUser).body)
        assertEquals(
            deferredSummary,
            controller.deferCandidate("SUB-001", TrialDeferRequestDto("Busy"), headCounsellorUser).body
        )
        assertEquals(
            droppedSummary,
            controller.markCandidateDropout("SUB-001", TrialDropoutRequestDto("Withdrew", "DAY_4"), trialAdminUser).body
        )
    }

    @Test
    fun `candidate endpoints throw NotFoundException when research module is disabled`() {
        val disabledController = TrialResearchController(trialDailyPushService, null)

        assertThrows(NotFoundException::class.java) { disabledController.getFunnelSummary(trialAdminUser) }
        assertThrows(NotFoundException::class.java) { disabledController.listCandidates(trialAdminUser) }
        assertThrows(NotFoundException::class.java) { disabledController.randomizeCandidate("SUB-001", null, trialAdminUser) }
        assertThrows(NotFoundException::class.java) { disabledController.deferCandidate("SUB-001", null, trialAdminUser) }
        assertThrows(NotFoundException::class.java) { disabledController.markCandidateDropout("SUB-001", null, trialAdminUser) }
    }
}
