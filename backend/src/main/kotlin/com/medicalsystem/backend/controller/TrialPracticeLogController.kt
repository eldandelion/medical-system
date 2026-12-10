package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestResult
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.dto.SupportContactLogResponse
import com.medicalsystem.backend.dto.SupportMinutesTotalResponse
import com.medicalsystem.backend.dto.TrialProgressRow
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.TrialPracticeLogService
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*

/**
 * 科研试验数据接口：练习行为日志 ingest、人工支持分钟核算、试验进度聚合。
 *
 * 角色守卫遵循项目现有约定（控制器内显式校验 + ForbiddenException）：
 * 只有 TRIAL_ADMIN（科研管理员/研究者）与 SYSTEM_ADMIN 可写、可读试验聚合数据。
 *
 * NOTE: 与并行的试验入组 controller（/api/research/trial 下的 TrialEnroll 端点）
 * 共用 /api/research 前缀但文件独立；GET /api/research/trial/progress 归属本控制器。
 */
@RestController
@RequestMapping("/api/research")
class TrialPracticeLogController(
    private val trialPracticeLogService: TrialPracticeLogService
) {

    @PostMapping("/practice-logs")
    fun ingestPracticeLogs(
        @Valid @RequestBody request: PracticeLogBulkIngestRequest,
        @CurrentUser user: User?
    ): ResponseEntity<PracticeLogIngestResult> {
        requireResearchRole(user)
        return ResponseEntity.status(HttpStatus.OK).body(trialPracticeLogService.ingestPracticeLogs(request))
    }

    @PostMapping("/support-logs")
    fun createSupportLog(
        @Valid @RequestBody request: SupportContactLogRequest,
        @CurrentUser user: User?
    ): ResponseEntity<SupportContactLogResponse> {
        requireResearchRole(user)
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(trialPracticeLogService.createSupportLog(request, user!!.id))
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

    private fun requireResearchRole(user: User?) {
        if (user == null) throw ForbiddenException("Missing authentication token")
        if (user.role != UserRole.TRIAL_ADMIN && user.role != UserRole.SYSTEM_ADMIN) {
            throw ForbiddenException("Research trial endpoints require TRIAL_ADMIN role")
        }
    }
}
