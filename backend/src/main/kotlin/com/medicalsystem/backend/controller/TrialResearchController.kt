package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialCandidateSummaryDto
import com.medicalsystem.backend.dto.TrialDeferRequestDto
import com.medicalsystem.backend.dto.TrialDropoutRequestDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialFunnelSummaryDto
import com.medicalsystem.backend.dto.TrialRandomizeRequestDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialCandidateService
import com.medicalsystem.backend.service.TrialDailyPushService
import jakarta.validation.Valid
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.ZoneId

/**
 * Research trial cohort endpoints under /api/research/trial.
 */
@RestController
@RequestMapping("/api/research/trial")
class TrialResearchController(
    private val trialDailyPushService: TrialDailyPushService,
    @Autowired(required = false)
    private val trialCandidateService: TrialCandidateService?
) {
    @Value("\${mist.daily-push.zone:Asia/Shanghai}")
    private var pushZone: String = "Asia/Shanghai"

    companion object {
        val ALLOWED_ROLES = setOf(UserRole.TRIAL_ADMIN, UserRole.SYSTEM_ADMIN)
        val CANDIDATE_OVERSIGHT_ROLES = setOf(UserRole.TRIAL_ADMIN, UserRole.HEAD_COUNSELLOR, UserRole.SYSTEM_ADMIN)
        const val ERROR_RESEARCH_MODULE_DISABLED = "RESEARCH_MODULE_DISABLED"
    }

    private fun requireAuthorizedUser(user: User?, allowedRoles: Set<UserRole> = ALLOWED_ROLES): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role !in allowedRoles) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }

    private fun requireCandidateService(): TrialCandidateService =
        trialCandidateService ?: throw NotFoundException(ERROR_RESEARCH_MODULE_DISABLED)

    @PostMapping("/enrollments")
    fun enrollStudent(
        @Valid @RequestBody request: TrialEnrollRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialEnrollmentDto> {
        requireAuthorizedUser(user)
        val today = LocalDate.now(ZoneId.of(pushZone))
        val dayOneStartDate = today.minusDays(1)
        val effectiveRequest = if (request.immediateDayOne == true) {
            request.copy(startDate = dayOneStartDate)
        } else {
            request
        }
        val enrolled = if (effectiveRequest.startDate == dayOneStartDate) {
            trialDailyPushService.enrollAndDispatchToday(effectiveRequest)
        } else {
            trialDailyPushService.enroll(effectiveRequest)
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(enrolled)
    }

    @PostMapping("/enrollments/{id}/unenroll")
    fun unenrollStudent(@PathVariable id: Long, @CurrentUser user: User?): ResponseEntity<TrialEnrollmentDto> {
        requireAuthorizedUser(user)
        return ResponseEntity.ok(trialDailyPushService.unenroll(id))
    }

    @GetMapping("/results")
    fun getTrialResults(@RequestParam studyCode: String, @CurrentUser user: User?): ResponseEntity<TrialResultsDto> {
        requireAuthorizedUser(user)
        return ResponseEntity.ok(trialDailyPushService.getTrialResults(studyCode))
    }

    @PostMapping("/daily-push")
    fun triggerDailyPush(@CurrentUser user: User?): ResponseEntity<TrialDailyPushService.DailyPushSummary> {
        requireAuthorizedUser(user)
        return ResponseEntity.ok(trialDailyPushService.runDailyPush())
    }

    @GetMapping("/funnel")
    fun getFunnelSummary(@CurrentUser user: User?): ResponseEntity<TrialFunnelSummaryDto> {
        requireAuthorizedUser(user, CANDIDATE_OVERSIGHT_ROLES)
        return ResponseEntity.ok(requireCandidateService().getFunnelSummary())
    }

    @GetMapping("/candidates")
    fun listCandidates(@CurrentUser user: User?): ResponseEntity<List<TrialCandidateSummaryDto>> {
        requireAuthorizedUser(user, CANDIDATE_OVERSIGHT_ROLES)
        return ResponseEntity.ok(requireCandidateService().listCandidates())
    }

    @PostMapping("/candidates/{studyCode}/randomize")
    fun randomizeCandidate(
        @PathVariable studyCode: String,
        @RequestBody(required = false) request: TrialRandomizeRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialCandidateSummaryDto> {
        requireAuthorizedUser(user, CANDIDATE_OVERSIGHT_ROLES)
        return ResponseEntity.ok(requireCandidateService().randomizeCandidate(studyCode, request?.startDate))
    }

    @PostMapping("/candidates/{studyCode}/defer")
    fun deferCandidate(
        @PathVariable studyCode: String,
        @Valid @RequestBody(required = false) request: TrialDeferRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialCandidateSummaryDto> {
        requireAuthorizedUser(user, CANDIDATE_OVERSIGHT_ROLES)
        return ResponseEntity.ok(requireCandidateService().deferCandidate(studyCode, request?.reason))
    }

    @PostMapping("/candidates/{studyCode}/dropout")
    fun markCandidateDropout(
        @PathVariable studyCode: String,
        @Valid @RequestBody(required = false) request: TrialDropoutRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialCandidateSummaryDto> {
        requireAuthorizedUser(user, CANDIDATE_OVERSIGHT_ROLES)
        return ResponseEntity.ok(
            requireCandidateService().markDropout(
                studyCode = studyCode,
                reason = request?.reason,
                stage = request?.stage
            )
        )
    }
}
