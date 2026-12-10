package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestResult
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.dto.SupportContactLogResponse
import com.medicalsystem.backend.dto.SupportMinutesTotalResponse
import com.medicalsystem.backend.dto.TrialProgressRow
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.entity.SupportContactLogEntity
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * 试验练习行为日志与人工支持分钟核算服务。
 *
 * Ingest 语义：UPSERT（last-write-wins）。
 * 理由：MIST 为外部系统，webhook/重试可能导致同一 (studyCode, sessionDate, practiceNumber)
 * 被重复投递，且观测端可能对同一次练习提交修正后的数据；直接拒绝重复会使补偿流程
 * 复杂化。选择幂等 upsert：重复投递返回 accepted，数据以后到者为准。
 */
@Service
class TrialPracticeLogService(
    private val practiceLogRepository: PracticeSessionLogJpaRepository,
    private val supportLogRepository: SupportContactLogJpaRepository
) {

    @Transactional
    fun ingestPracticeLogs(request: PracticeLogBulkIngestRequest): PracticeLogIngestResult {
        if (request.logs.isEmpty()) throw ValidationException("logs must not be empty")
        var upserted = 0
        for (log in request.logs) {
            validateIngest(log)
            val existing = practiceLogRepository
                .findByStudyCodeAndSessionDateAndPracticeNumber(log.studyCode, log.sessionDate, log.practiceNumber)
            if (existing != null) {
                existing.activeSeconds = log.activeSeconds
                existing.effectiveTurns = log.effectiveTurns
                existing.repracticeCount = log.repracticeCount
                existing.hadTechnicalIssue = log.hadTechnicalIssue
                existing.issueSeconds = log.issueSeconds
                existing.source = log.source
                upserted++
            } else {
                practiceLogRepository.save(toEntity(log))
            }
        }
        return PracticeLogIngestResult(accepted = request.logs.size, upserted = upserted)
    }

    @Transactional
    fun createSupportLog(request: SupportContactLogRequest, staffId: Long): SupportContactLogResponse {
        val entity = SupportContactLogEntity(
            studyCode = request.studyCode,
            contactDate = request.contactDate,
            minutes = request.minutes,
            category = request.category,
            note = request.note,
            staffId = staffId
        )
        val saved = supportLogRepository.save(entity)
        return saved.toResponse()
    }

    @Transactional(readOnly = true)
    fun supportTotals(studyCode: String): SupportMinutesTotalResponse {
        val logs = supportLogRepository.findAllByStudyCodeOrderByContactDateDesc(studyCode)
        val byCategory = SupportCategory.entries.associateWith { category ->
            logs.filter { it.category == category }.sumOf { it.minutes.toLong() }
        }.filterValues { it > 0 }
        return SupportMinutesTotalResponse(
            studyCode = studyCode,
            totalMinutes = logs.sumOf { it.minutes.toLong() },
            byCategory = byCategory
        )
    }

    /**
     * 试验进度聚合。TODO(alias-module): 别名展示依赖并行 worktree 的别名模块，
     * 落地后在此按 studyCode join 别名，aliasDisplay 取别名，否则回退 studyCode。
     */
    @Transactional(readOnly = true)
    fun trialProgress(): List<TrialProgressRow> {
        val practiceAggregates = practiceLogRepository.aggregateByStudyCode()
        val supportLogs = supportLogRepository.findAll()
        val practiceLogs = practiceLogRepository.findAll()

        val supportByStudyCode = supportLogs.groupBy { it.studyCode }
        val supportTotalByStudyCode = supportByStudyCode.mapValues { (_, logs) -> logs.sumOf { it.minutes.toLong() } }
        val allStudyCodes = practiceAggregates.map { it.studyCode }.toSet() + supportTotalByStudyCode.keys

        return allStudyCodes.sorted().map { studyCode ->
            val agg = practiceAggregates.firstOrNull { it.studyCode == studyCode }
            val activeSeconds = agg?.totalActiveSeconds ?: 0L
            val supportMinutes = supportTotalByStudyCode[studyCode] ?: 0L
            val logs = supportByStudyCode[studyCode].orEmpty()
            TrialProgressRow(
                studyCode = studyCode,
                aliasDisplay = studyCode, // TODO(alias-module): 替换为别名 join 点
                practicesCompleted = agg?.practicesCompleted ?: 0L,
                totalActiveMinutes = activeSeconds / 60,
                totalSupportMinutes = supportMinutes,
                flags = mapOf(
                    "hadTechnicalIssue" to practiceLogs.any { it.studyCode == studyCode && it.hadTechnicalIssue },
                    "extraSupportLogged" to logs.isNotEmpty()
                )
            )
        }
    }

    private fun validateIngest(log: PracticeLogIngestRequest) {
        if (log.activeSeconds < 0) throw ValidationException("activeSeconds must be >= 0")
        if (log.effectiveTurns < 0) throw ValidationException("effectiveTurns must be >= 0")
        if (log.repracticeCount < 0) throw ValidationException("repracticeCount must be >= 0")
        if (log.issueSeconds < 0) throw ValidationException("issueSeconds must be >= 0")
        if (log.hadTechnicalIssue && log.issueSeconds <= 0) {
            throw ValidationException("issueSeconds must be > 0 when hadTechnicalIssue is true")
        }
        if (!log.hadTechnicalIssue && log.issueSeconds != 0) {
            throw ValidationException("issueSeconds must be 0 when hadTechnicalIssue is false")
        }
    }

    private fun toEntity(log: PracticeLogIngestRequest) = PracticeSessionLogEntity(
        studyCode = log.studyCode,
        sessionDate = log.sessionDate,
        practiceNumber = log.practiceNumber,
        activeSeconds = log.activeSeconds,
        effectiveTurns = log.effectiveTurns,
        repracticeCount = log.repracticeCount,
        hadTechnicalIssue = log.hadTechnicalIssue,
        issueSeconds = log.issueSeconds,
        source = log.source
    )

    private fun SupportContactLogEntity.toResponse() = SupportContactLogResponse(
        id = id!!,
        studyCode = studyCode,
        contactDate = contactDate,
        minutes = minutes,
        category = category,
        note = note,
        staffId = staffId
    )
}
