package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialDailyLogDto
import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialDailyMeasureDefinitionDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialDailyPushService
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate

/**
 * Student-facing endpoints for the MIST daily short measure (PROTOCOL_20261207_v1, 4-item set).
 * GET /definition serves the item content + counting-rule guidance;
 * GET /today serves today's assigned/completed measure (204 if none);
 * GET /history serves the student's historical daily measures;
 * POST /log ingests answers with conditional validation and (student_id, log_date) idempotency.
 */
@RestController
@RequestMapping("/api/trial/daily-measure")
class TrialDailyMeasureController(
    private val trialDailyPushService: TrialDailyPushService
) {
    companion object {
        val DEFINITION_ALLOWED_ROLES = setOf(
            UserRole.STUDENT,
            UserRole.TRIAL_ADMIN,
            UserRole.SYSTEM_ADMIN
        )
        val LOG_ALLOWED_ROLES = setOf(UserRole.STUDENT)
    }

    @GetMapping("/definition")
    fun getDefinition(@CurrentUser user: User?): TrialDailyMeasureDefinitionDto {
        requireRole(user, DEFINITION_ALLOWED_ROLES)
        return trialDailyPushService.getDailyMeasureDefinition()
    }

    @GetMapping("/today")
    fun getTodayMeasure(@CurrentUser user: User?): ResponseEntity<TrialDailyLogDto> {
        val currentUser = requireRole(user, LOG_ALLOWED_ROLES)
        val todayMeasure = trialDailyPushService.getTodayMeasure(currentUser.id)
            ?: return ResponseEntity.noContent().build()
        return ResponseEntity.ok(todayMeasure)
    }

    @GetMapping("/history")
    fun getHistory(@CurrentUser user: User?): List<TrialDailyLogDto> {
        val currentUser = requireRole(user, LOG_ALLOWED_ROLES)
        return trialDailyPushService.getHistory(currentUser.id)
    }

    @PostMapping("/log")
    fun submitDailyLog(
        @CurrentUser user: User?,
        @RequestParam(required = false) date: LocalDate?,
        @RequestBody request: TrialDailyLogSubmitDto
    ): TrialDailyLogDto {
        val currentUser = requireRole(user, LOG_ALLOWED_ROLES)
        return trialDailyPushService.submitDailyLog(currentUser.id, date, request)
    }

    private fun requireRole(user: User?, allowed: Set<UserRole>): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role !in allowed) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
