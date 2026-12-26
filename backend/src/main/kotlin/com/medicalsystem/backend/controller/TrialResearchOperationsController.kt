package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.BlindQueueItemDto
import com.medicalsystem.backend.dto.BlindRatingResultDto
import com.medicalsystem.backend.dto.BlindRatingSubmitRequestDto
import com.medicalsystem.backend.dto.MistAuditSessionDto
import com.medicalsystem.backend.dto.MistFeedbackAuditCreateDto
import com.medicalsystem.backend.dto.MistFeedbackAuditResponseDto
import com.medicalsystem.backend.dto.TrialHelpRequestDto
import com.medicalsystem.backend.dto.TrialHelpRequestResolveDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.BehavioralTaskService
import com.medicalsystem.backend.service.TrialDailyPushService
import com.medicalsystem.backend.service.TrialExportService
import com.medicalsystem.backend.service.TrialHelpAndAuditService
import com.medicalsystem.backend.service.TrialIdentityMapExportService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Staff & blind-rater operations controller for MIST trial ratings, help requests,
 * MIST feedback audits, and de-identified research exports.
 */
@RestController
@RequestMapping("/api/research/trial")
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialResearchOperationsController(
    private val behavioralTaskService: BehavioralTaskService,
    private val trialHelpAndAuditService: TrialHelpAndAuditService,
    private val trialExportService: TrialExportService,
    private val trialIdentityMapExportService: TrialIdentityMapExportService
) {
    companion object {
        val RATER_ROLES = setOf(UserRole.TRIAL_ADMIN, UserRole.HEAD_COUNSELLOR, UserRole.DOCTOR)
        val STAFF_OPERATIONS_ROLES = setOf(UserRole.TRIAL_ADMIN, UserRole.HEAD_COUNSELLOR, UserRole.SYSTEM_ADMIN)
        val IDENTITY_EXPORT_ROLES = setOf(UserRole.TRIAL_ADMIN, UserRole.HEAD_COUNSELLOR)
        const val ERROR_INVALID_EXPORT_FORMAT = "INVALID_EXPORT_FORMAT"
    }

    // ---------- Blind Rater Routes ----------

    @GetMapping("/ratings/queue")
    fun getBlindQueue(@CurrentUser user: User?): ResponseEntity<List<BlindQueueItemDto>> {
        val currentUser = requireRole(user, RATER_ROLES)
        return ResponseEntity.ok(behavioralTaskService.getBlindQueue(currentUser.id))
    }

    @PostMapping("/ratings/{blindToken}")
    fun submitBlindRating(
        @PathVariable blindToken: String,
        @RequestBody request: BlindRatingSubmitRequestDto,
        @CurrentUser user: User?
    ): ResponseEntity<BlindRatingResultDto> {
        val currentUser = requireRole(user, RATER_ROLES)
        return ResponseEntity.ok(
            behavioralTaskService.submitBlindRating(
                raterUserId = currentUser.id,
                blindToken = blindToken,
                criterion1Score = request.criterion1Score,
                criterion2Score = request.criterion2Score,
                note = request.note
            )
        )
    }

    // ---------- Help & Audit Routes ----------

    @GetMapping("/help-requests")
    fun listHelpRequests(@CurrentUser user: User?): ResponseEntity<List<TrialHelpRequestDto>> {
        requireRole(user, STAFF_OPERATIONS_ROLES)
        return ResponseEntity.ok(trialHelpAndAuditService.listAllHelpRequests())
    }

    @PatchMapping("/help-requests/{id}/resolve")
    fun resolveHelpRequest(
        @PathVariable id: Long,
        @RequestBody request: TrialHelpRequestResolveDto,
        @CurrentUser user: User?
    ): ResponseEntity<TrialHelpRequestDto> {
        val currentUser = requireRole(user, STAFF_OPERATIONS_ROLES)
        return ResponseEntity.ok(trialHelpAndAuditService.resolveHelpRequest(id, currentUser.id, request))
    }

    @GetMapping("/feedback-audits/sessions")
    fun listMistSessionsForAudit(@CurrentUser user: User?): ResponseEntity<List<MistAuditSessionDto>> {
        requireRole(user, STAFF_OPERATIONS_ROLES)
        return ResponseEntity.ok(trialHelpAndAuditService.listMistSessionsForAudit())
    }

    @PostMapping("/feedback-audits")
    fun saveFeedbackAudit(
        @RequestBody request: MistFeedbackAuditCreateDto,
        @CurrentUser user: User?
    ): ResponseEntity<MistFeedbackAuditResponseDto> {
        val currentUser = requireRole(user, STAFF_OPERATIONS_ROLES)
        val result = trialHelpAndAuditService.saveFeedbackAudit(
            sessionId = request.practiceSessionId,
            auditorStaffId = currentUser.id,
            req = request
        )
        return ResponseEntity.status(HttpStatus.CREATED).body(result)
    }

    // ---------- Research Export Route ----------

    @GetMapping("/export")
    fun exportTrialData(
        @RequestParam(defaultValue = "json") format: String,
        @CurrentUser user: User?
    ): ResponseEntity<Any> {
        requireRole(user, STAFF_OPERATIONS_ROLES)
        return when (format.trim().lowercase()) {
            "json" -> ResponseEntity.ok(trialExportService.exportJson())
            "csv" -> ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=utf-8")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"mist-trial-export.csv\"")
                .body(trialExportService.exportCsv())
            else -> throw ValidationException(ERROR_INVALID_EXPORT_FORMAT)
        }
    }

    @GetMapping("/export/identity-map")
    fun exportIdentityMap(
        @RequestParam(defaultValue = "csv") format: String,
        @CurrentUser user: User?
    ): ResponseEntity<Any> {
        val currentUser = requireRole(user, IDENTITY_EXPORT_ROLES)
        return when (format.trim().lowercase()) {
            "json" -> ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(trialIdentityMapExportService.exportJson(currentUser.id))
            "csv" -> ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=utf-8")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"mist-trial-identity-map.csv\"")
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(trialIdentityMapExportService.exportCsv(currentUser.id))
            else -> throw ValidationException(ERROR_INVALID_EXPORT_FORMAT)
        }
    }

    private fun requireRole(user: User?, allowedRoles: Set<UserRole>): User {
        val currentUser = user ?: throw UnauthorizedException(TrialDailyPushService.ERROR_UNAUTHORIZED)
        if (currentUser.role !in allowedRoles) {
            throw ForbiddenException(TrialDailyPushService.ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
