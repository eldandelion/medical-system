package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestResult
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.dto.SupportContactLogResponse
import com.medicalsystem.backend.dto.SupportMinutesTotalResponse
import com.medicalsystem.backend.dto.TrialProgressRow
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialPracticeLogService
import jakarta.validation.Valid
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*

/**
 * 科研试验数据接口：练习行为日志 ingest、人工支持分钟核算、试验进度聚合。
 *
 * 角色守卫遵循项目现有约定（控制器内显式校验 + UnauthorizedException / ForbiddenException）：
 * 只有 TRIAL_ADMIN（科研管理员/研究者）与 SYSTEM_ADMIN 可写、可读试验聚合数据。
 *
 * NOTE: 与并行的试验入组 controller（/api/research/trial 下的 TrialEnroll 端点）
 * 共用 /api/research 前缀但文件独立；GET /api/research/trial/progress 归属本控制器。
 */
@RestController
@RequestMapping("/api/research")
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialPracticeLogController(
    private val trialPracticeLogService: TrialPracticeLogService
) {

    companion object {
        const val ERROR_UNAUTHORIZED = "UNAUTHORIZED"
        const val ERROR_ACCESS_DENIED = "RESEARCH_ACCESS_DENIED"
    }

    @PostMapping("/practice-logs")
    fun ingestPracticeLogs(
        @Valid @RequestBody request: PracticeLogBulkIngestRequest,
        @CurrentUser user: User?
    ): ResponseEntity<PracticeLogIngestResult> {
        requireResearchRole(user)
        return ResponseEntity.ok(trialPracticeLogService.ingestPracticeLogs(request))
    }

    @PostMapping("/support-logs")
    fun createSupportLog(
        @Valid @RequestBody request: SupportContactLogRequest,
        @CurrentUser user: User?
    ): ResponseEntity<SupportContactLogResponse> {
        val currentUser = requireResearchRole(user)
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(trialPracticeLogService.createSupportLog(request, currentUser.id))
    }

    @GetMapping("/support-logs/totals")
    fun supportTotals(
        @RequestParam studyCode: String,
        @CurrentUser user: User?
    ): ResponseEntity<SupportMinutesTotalResponse> {
        requireResearchRole(user)
        return ResponseEntity.ok(trialPracticeLogService.supportTotals(studyCode))
    }

    @GetMapping("/trial/progress")
    fun trialProgress(@CurrentUser user: User?): ResponseEntity<List<TrialProgressRow>> {
        requireResearchRole(user)
        return ResponseEntity.ok(trialPracticeLogService.trialProgress())
    }

    private fun requireResearchRole(user: User?): User {
        val currentUser = user ?: throw UnauthorizedException(ERROR_UNAUTHORIZED)
        if (currentUser.role != UserRole.TRIAL_ADMIN && currentUser.role != UserRole.SYSTEM_ADMIN) {
            throw ForbiddenException(ERROR_ACCESS_DENIED)
        }
        return currentUser
    }
}
