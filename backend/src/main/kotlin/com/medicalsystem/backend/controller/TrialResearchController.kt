package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.dto.TrialResultsDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialDailyPushService
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Research trial cohort endpoints under /api/research/trial.
 * Role-guarded: only TRIAL_ADMIN and SYSTEM_ADMIN.
 */
@RestController
@RequestMapping("/api/research/trial")
class TrialResearchController(
    private val trialDailyPushService: TrialDailyPushService
) {
    companion object {
        val ALLOWED_ROLES = setOf(UserRole.TRIAL_ADMIN, UserRole.SYSTEM_ADMIN)
    }

    private fun requireAuthorizedUser(user: User?): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role !in ALLOWED_ROLES) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }

    @PostMapping("/enrollments")
    fun enrollStudent(
        @Valid @RequestBody request: TrialEnrollRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialEnrollmentDto> {
        requireAuthorizedUser(user)
        return ResponseEntity.status(HttpStatus.CREATED).body(trialDailyPushService.enroll(request))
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
}
