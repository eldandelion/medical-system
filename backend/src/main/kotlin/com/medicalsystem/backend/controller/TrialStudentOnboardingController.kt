package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialAssessmentPrepareResponseDto
import com.medicalsystem.backend.dto.TrialAssessmentSubmitRequestDto
import com.medicalsystem.backend.dto.TrialAssessmentSubmitResponseDto
import com.medicalsystem.backend.dto.TrialConsentRequestDto
import com.medicalsystem.backend.dto.TrialOnboardingStatusDto
import com.medicalsystem.backend.dto.TrialRandomizeRequestDto
import com.medicalsystem.backend.dto.TrialScreeningSyncRequestDto
import com.medicalsystem.backend.dto.TrialWithdrawConsentRequestDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialCandidateService
import com.medicalsystem.backend.service.TrialDailyPushService
import jakarta.validation.Valid
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * Student-facing MIST trial onboarding and timepoint assessment endpoints.
 * Restricted strictly to UserRole.STUDENT.
 */
@RestController
@RequestMapping("/api/trial")
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialStudentOnboardingController(
    private val trialCandidateService: TrialCandidateService
) {

    @GetMapping("/onboarding/status")
    fun getOnboardingStatus(@CurrentUser user: User?): ResponseEntity<TrialOnboardingStatusDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialCandidateService.getMyOnboardingState(currentUser.id))
    }

    @PostMapping("/onboarding/consent")
    fun submitConsent(
        @Valid @RequestBody request: TrialConsentRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialOnboardingStatusDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialCandidateService.recordConsent(
                studentId = currentUser.id,
                accepted = request.accepted,
                consentVersion = request.consentVersion
            )
        )
    }

    @PostMapping("/onboarding/withdraw")
    fun withdrawConsent(
        @Valid @RequestBody(required = false) request: TrialWithdrawConsentRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialOnboardingStatusDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialCandidateService.withdrawConsent(
                studentId = currentUser.id,
                reason = request?.reason
            )
        )
    }

    @PostMapping("/onboarding/screening-sync")
    fun syncScreening(
        @RequestBody(required = false) request: TrialScreeningSyncRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialOnboardingStatusDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialCandidateService.recordScreeningFromLsas(
                studentId = currentUser.id,
                lsasAssignmentId = request?.lsasAssignmentId
            )
        )
    }

    @PostMapping("/onboarding/day1-task")
    fun completeDay1Task(@CurrentUser user: User?): ResponseEntity<TrialOnboardingStatusDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialCandidateService.markDay1BehavioralTaskCompleted(currentUser.id))
    }

    @PostMapping("/onboarding/randomize")
    fun randomizeSelf(
        @RequestBody(required = false) request: TrialRandomizeRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialOnboardingStatusDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialCandidateService.randomizeEligibleStudent(
                studentId = currentUser.id,
                startDateOverride = request?.startDate
            )
        )
    }

    @PostMapping("/assessments/{timepoint}/{code}/prepare")
    fun prepareTimepointAssessment(
        @PathVariable timepoint: String,
        @PathVariable code: String,
        @CurrentUser user: User?
    ): ResponseEntity<TrialAssessmentPrepareResponseDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialCandidateService.prepareTrialAssessment(
                studentId = currentUser.id,
                timepoint = timepoint,
                code = code
            )
        )
    }

    @PostMapping("/assessments/{timepoint}/{code}/submit")
    fun submitTimepointAssessment(
        @PathVariable timepoint: String,
        @PathVariable code: String,
        @RequestBody request: TrialAssessmentSubmitRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialAssessmentSubmitResponseDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialCandidateService.submitTrialAssessment(
                studentId = currentUser.id,
                timepoint = timepoint,
                code = code,
                answers = request.answers,
                currentUser = currentUser
            )
        )
    }

    private fun requireStudent(user: User?): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role != UserRole.STUDENT) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
