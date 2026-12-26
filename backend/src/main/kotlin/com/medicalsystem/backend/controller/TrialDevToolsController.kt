package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialDevResetProgressResponseDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialDailyPushService
import com.medicalsystem.backend.service.TrialDevToolsService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/trial/dev")
@ConditionalOnProperty(
    name = ["trial.dev-tools.enabled"],
    havingValue = "true",
    matchIfMissing = false
)
class TrialDevToolsController(
    private val trialDevToolsService: TrialDevToolsService
) {

    @PostMapping("/reset-progress")
    fun resetProgress(@CurrentUser user: User?): ResponseEntity<TrialDevResetProgressResponseDto> {
        val currentUser = requireStudent(user)
        return ResponseEntity.ok(trialDevToolsService.resetProgress(currentUser.id))
    }

    private fun requireStudent(user: User?): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role != UserRole.STUDENT) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
