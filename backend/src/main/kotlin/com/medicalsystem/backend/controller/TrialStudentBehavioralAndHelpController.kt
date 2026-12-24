package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.BehavioralTaskDefinitionResponseDto
import com.medicalsystem.backend.dto.BehavioralTaskSubmissionDto
import com.medicalsystem.backend.dto.BehavioralTaskSubmitRequestDto
import com.medicalsystem.backend.dto.BehavioralTaskTurn1SubmitRequestDto
import com.medicalsystem.backend.dto.TrialHelpRequestCreateDto
import com.medicalsystem.backend.dto.TrialHelpRequestDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.BehavioralTaskService
import com.medicalsystem.backend.service.TrialDailyPushService
import com.medicalsystem.backend.service.TrialHelpAndAuditService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * Student-facing endpoints for behavioral transfer tasks (Day 1 / Day 7) and trial help requests.
 * Restricted strictly to UserRole.STUDENT.
 */
@RestController
@RequestMapping("/api/trial")
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialStudentBehavioralAndHelpController(
    private val behavioralTaskService: BehavioralTaskService,
    private val trialHelpAndAuditService: TrialHelpAndAuditService
) {

    @GetMapping("/behavioral-tasks/{timepoint}")
    fun getBehavioralTaskDefinition(
        @PathVariable timepoint: String,
        @CurrentUser user: User?
    ): ResponseEntity<BehavioralTaskDefinitionResponseDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(behavioralTaskService.getDefinitionForStudent(currentUser.id, timepoint))
    }

    @PostMapping("/behavioral-tasks/{timepoint}/turn1")
    fun submitBehavioralTaskTurn1(
        @PathVariable timepoint: String,
        @RequestBody request: BehavioralTaskTurn1SubmitRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<BehavioralTaskDefinitionResponseDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            behavioralTaskService.submitTurn1(
                studentId = currentUser.id,
                timepoint = timepoint,
                turn1UserText = request.turn1UserText
            )
        )
    }

    @PostMapping("/behavioral-tasks/{timepoint}")
    fun submitBehavioralTask(
        @PathVariable timepoint: String,
        @RequestBody request: BehavioralTaskSubmitRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<BehavioralTaskSubmissionDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(
            behavioralTaskService.submitStudentTask(
                studentId = currentUser.id,
                timepoint = timepoint,
                turn1UserText = request.turn1UserText,
                turn2UserText = request.turn2UserText
            )
        )
    }

    @PostMapping("/help-requests")
    fun submitHelpRequest(
        @RequestBody request: TrialHelpRequestCreateDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialHelpRequestDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(trialHelpAndAuditService.submitHelpRequest(currentUser.id, request))
    }

    @GetMapping("/help-requests/mine")
    fun listMyHelpRequests(@CurrentUser user: User?): ResponseEntity<List<TrialHelpRequestDto>> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialHelpAndAuditService.listMyHelpRequests(currentUser.id))
    }

    private fun requireStudent(user: User?): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role != UserRole.STUDENT) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
