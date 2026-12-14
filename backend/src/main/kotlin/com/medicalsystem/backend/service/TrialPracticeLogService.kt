package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestResult
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.dto.SupportContactLogResponse
import com.medicalsystem.backend.dto.SupportMinutesTotalResponse
import com.medicalsystem.backend.dto.TrialProgressRow
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.SupportContactLogEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import java.time.LocalDate

/**
 * 试验练习行为日志与人工支持分钟核算服务。
 *
 * Ingest 语义：UPSERT（last-write-wins）。
 * 理由：MIST 为外部系统，webhook/重试可能导致同一 (studyCode, sessionDate, practiceNumber)
 * 被重复投递，且观测端可能对同一次练习提交修正后的数据；直接拒绝重复会使补偿流程
 * 复杂化。选择幂等 upsert：重复投递返回 accepted，数据以后到者为准。
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialPracticeLogService(
    private val practiceLogRepository: PracticeSessionLogJpaRepository,
    private val supportLogRepository: SupportContactLogJpaRepository,
    private val researchSubjectRepository: ResearchSubjectRepository,
    transactionManager: PlatformTransactionManager
) {
    private val upsertTransaction = TransactionTemplate(transactionManager).apply {
        propagationBehavior = TransactionDefinition.PROPAGATION_REQUIRES_NEW
    }

    companion object {
        const val ERROR_INVALID_STUDY_CODE = "INVALID_STUDY_CODE"
        const val ERROR_PRACTICE_LOGS_EMPTY = "PRACTICE_LOGS_EMPTY"
        const val ERROR_PRACTICE_LOGS_BATCH_LIMIT_EXCEEDED = "PRACTICE_LOGS_BATCH_LIMIT_EXCEEDED"
        const val ERROR_RESEARCH_SUBJECT_NOT_FOUND = "RESEARCH_SUBJECT_NOT_FOUND"
        const val ERROR_PRACTICE_LOG_UPSERT_CONFLICT = "PRACTICE_LOG_UPSERT_CONFLICT"
        const val ERROR_INVALID_SUPPORT_MINUTES = "INVALID_SUPPORT_MINUTES"

        private const val MAX_STUDY_CODE_LENGTH = 40
        private const val MAX_BATCH_SIZE = 500
        private const val MAX_SUPPORT_MINUTES = 1440
        private const val MAX_UPSERT_ATTEMPTS = 3
    }

    private data class SessionKey(
        val studyCode: String,
        val sessionDate: LocalDate,
        val practiceNumber: Int
    )

    fun ingestPracticeLogs(request: PracticeLogBulkIngestRequest): PracticeLogIngestResult {
        if (request.logs.isEmpty()) throw ValidationException(ERROR_PRACTICE_LOGS_EMPTY)
        if (request.logs.size > MAX_BATCH_SIZE) throw ValidationException(ERROR_PRACTICE_LOGS_BATCH_LIMIT_EXCEEDED)

        val collapsedByKey = linkedMapOf<SessionKey, PracticeLogIngestRequest>()
        for (rawLog in request.logs) {
            val normalizedCode = normalizeAndValidateStudyCode(rawLog.studyCode)
            PracticeSessionLogEntity.validateInvariants(
                studyCode = normalizedCode,
                practiceNumber = rawLog.practiceNumber,
                activeSeconds = rawLog.activeSeconds,
                effectiveTurns = rawLog.effectiveTurns,
                repracticeCount = rawLog.repracticeCount,
                hadTechnicalIssue = rawLog.hadTechnicalIssue,
                issueSeconds = rawLog.issueSeconds
            )
            val normalizedLog = rawLog.copy(studyCode = normalizedCode)
            collapsedByKey[SessionKey(normalizedCode, normalizedLog.sessionDate, normalizedLog.practiceNumber)] =
                normalizedLog
        }

        val distinctStudyCodes = collapsedByKey.keys.map { it.studyCode }.toSet()
        val foundCodes = researchSubjectRepository.findAllByStudyCodeIn(distinctStudyCodes)
            .map { it.studyCode }
            .toSet()
        if (foundCodes.size != distinctStudyCodes.size) {
            throw NotFoundException(ERROR_RESEARCH_SUBJECT_NOT_FOUND)
        }

        var upserted = 0
        for (log in collapsedByKey.values) {
            if (upsertSingleLog(log)) {
                upserted++
            }
        }
        return PracticeLogIngestResult(accepted = request.logs.size, upserted = upserted)
    }

    @Transactional
    fun createSupportLog(request: SupportContactLogRequest, staffId: Long): SupportContactLogResponse {
        val normalizedCode = normalizeAndValidateStudyCode(request.studyCode)
        if (request.minutes !in 1..MAX_SUPPORT_MINUTES) {
            throw ValidationException(ERROR_INVALID_SUPPORT_MINUTES)
        }
        requireResearchSubjectExists(normalizedCode)

        val entity = SupportContactLogEntity(
            studyCode = normalizedCode,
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
        val normalizedCode = normalizeAndValidateStudyCode(studyCode)
        requireResearchSubjectExists(normalizedCode)

        val rows = supportLogRepository.sumMinutesByCategoryForStudyCode(normalizedCode)
        val byCategory = rows
            .filter { it.totalMinutes > 0L }
            .associate { it.category to it.totalMinutes }
        return SupportMinutesTotalResponse(
            studyCode = normalizedCode,
            totalMinutes = byCategory.values.sum(),
            byCategory = byCategory
        )
    }

    @Transactional(readOnly = true)
    fun trialProgress(): List<TrialProgressRow> {
        val practiceAggregates = practiceLogRepository.aggregateByStudyCode().associateBy { it.studyCode }
        val supportAggregates = supportLogRepository.aggregateMinutesByStudyCode().associateBy { it.studyCode }
        val allStudyCodes = practiceAggregates.keys + supportAggregates.keys
        if (allStudyCodes.isEmpty()) return emptyList()

        val subjectsByCode = researchSubjectRepository.findAllByStudyCodeIn(allStudyCodes)
            .associateBy { it.studyCode }

        return allStudyCodes.sorted().map { studyCode ->
            val agg = practiceAggregates[studyCode]
            val activeSeconds = agg?.totalActiveSeconds ?: 0L
            val supportMinutes = supportAggregates[studyCode]?.totalMinutes ?: 0L
            val technicalIssueCount = agg?.technicalIssueCount ?: 0L
            TrialProgressRow(
                studyCode = studyCode,
                aliasDisplay = subjectsByCode[studyCode]?.aliasDisplay ?: studyCode,
                practicesCompleted = agg?.practicesCompleted ?: 0L,
                totalActiveMinutes = activeSeconds / 60,
                totalSupportMinutes = supportMinutes,
                flags = mapOf(
                    "hadTechnicalIssue" to (technicalIssueCount > 0L),
                    "extraSupportLogged" to (supportMinutes > 0L)
                ),
                totalIssueSeconds = agg?.totalIssueSeconds ?: 0L,
                totalEffectiveTurns = agg?.totalEffectiveTurns ?: 0L,
                totalRepracticeCount = agg?.totalRepracticeCount ?: 0L
            )
        }
    }

    private fun upsertSingleLog(log: PracticeLogIngestRequest): Boolean {
        repeat(MAX_UPSERT_ATTEMPTS) {
            try {
                return upsertTransaction.execute {
                    val existing = practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
                        log.studyCode,
                        log.sessionDate,
                        log.practiceNumber
                    )
                    if (existing != null) {
                        existing.updateFrom(
                            activeSeconds = log.activeSeconds,
                            effectiveTurns = log.effectiveTurns,
                            repracticeCount = log.repracticeCount,
                            hadTechnicalIssue = log.hadTechnicalIssue,
                            issueSeconds = log.issueSeconds,
                            source = log.source
                        )
                        practiceLogRepository.saveAndFlush(existing)
                        true
                    } else {
                        practiceLogRepository.saveAndFlush(toEntity(log))
                        false
                    }
                }
            } catch (_: DataIntegrityViolationException) {
                // Retry in a fresh REQUIRES_NEW transaction on concurrent unique constraint collision.
            }
        }
        throw ConflictException(ERROR_PRACTICE_LOG_UPSERT_CONFLICT)
    }

    private fun normalizeAndValidateStudyCode(raw: String): String {
        val normalized = raw.trim().uppercase()
        if (normalized.isEmpty() || normalized.length > MAX_STUDY_CODE_LENGTH) {
            throw ValidationException(ERROR_INVALID_STUDY_CODE)
        }
        return normalized
    }

    private fun requireResearchSubjectExists(normalizedCode: String) {
        if (researchSubjectRepository.findByStudyCode(normalizedCode) == null) {
            throw NotFoundException(ERROR_RESEARCH_SUBJECT_NOT_FOUND)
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
