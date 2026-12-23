package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialPracticeSessionDto
import com.medicalsystem.backend.dto.TrialReadingEventRequestDto
import com.medicalsystem.backend.dto.TrialSessionCoachingRequestDto
import com.medicalsystem.backend.dto.TrialSessionReportRequestDto
import com.medicalsystem.backend.dto.TrialSessionRepracticeRequestDto
import com.medicalsystem.backend.dto.TrialSessionStartRequestDto
import com.medicalsystem.backend.dto.TrialSessionStateRequestDto
import com.medicalsystem.backend.dto.TrialSessionTurnRequestDto
import com.medicalsystem.backend.dto.TrialTimelineDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialDailyPushService
import com.medicalsystem.backend.service.TrialSessionService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*

/**
 * Student-facing endpoints for the 7-day MIST / Control trial timeline and practice sessions.
 * Restricted strictly to UserRole.STUDENT.
 */
@RestController
@RequestMapping("/api/trial/sessions")
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialSessionController(
    private val trialSessionService: TrialSessionService
) {

    @GetMapping("/timeline")
    fun getTimeline(@CurrentUser user: User?): ResponseEntity<TrialTimelineDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialSessionService.getTimeline(currentUser.id))
    }

    @PostMapping("/start")
    fun startSession(
        @RequestBody request: TrialSessionStartRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialSessionService.startSession(currentUser.id, request))
    }

    @PostMapping("/{sessionId}/turn")
    fun submitTurn(
        @PathVariable sessionId: Long,
        @RequestBody request: TrialSessionTurnRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialSessionService.submitTurn(currentUser.id, sessionId, request))
    }

    @PostMapping("/{sessionId}/coaching")
    fun requestCoaching(
        @PathVariable sessionId: Long,
        @RequestBody(required = false) request: TrialSessionCoachingRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialSessionService.requestCoaching(
                studentId = currentUser.id,
                sessionId = sessionId,
                request = request ?: TrialSessionCoachingRequestDto()
            )
        )
    }

    @PostMapping("/{sessionId}/report")
    fun requestReport(
        @PathVariable sessionId: Long,
        @RequestBody(required = false) request: TrialSessionReportRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialSessionService.requestReport(
                studentId = currentUser.id,
                sessionId = sessionId,
                request = request ?: TrialSessionReportRequestDto()
            )
        )
    }

    @PostMapping("/{sessionId}/repractice")
    fun recordRepractice(
        @PathVariable sessionId: Long,
        @RequestBody(required = false) request: TrialSessionRepracticeRequestDto?,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            trialSessionService.recordRepractice(
                studentId = currentUser.id,
                sessionId = sessionId,
                request = request ?: TrialSessionRepracticeRequestDto()
            )
        )
    }

    @PostMapping("/{sessionId}/state")
    fun updateState(
        @PathVariable sessionId: Long,
        @RequestBody request: TrialSessionStateRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialSessionService.updateState(currentUser.id, sessionId, request))
    }

    @PostMapping("/{sessionId}/reading-events")
    fun recordReadingEvent(
        @PathVariable sessionId: Long,
        @RequestBody request: TrialReadingEventRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialPracticeSessionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialSessionService.recordReadingEvent(currentUser.id, sessionId, request))
    }

    private fun requireStudent(user: User?): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role != UserRole.STUDENT) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
