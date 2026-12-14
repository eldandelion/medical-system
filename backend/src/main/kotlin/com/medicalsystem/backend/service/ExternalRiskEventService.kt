package com.medicalsystem.backend.service

import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import com.medicalsystem.backend.entity.ExternalRiskEventEntity
import com.medicalsystem.backend.entity.StudentHealthProfileEntity
import com.medicalsystem.backend.event.DomainEventPublisher
import com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate

data class ExternalRiskEventResult(
    val eventId: String,
    val duplicate: Boolean,
    val resolvedRiskStatus: RiskStatus
)

/**
 * MIST 外部风险信号上报处理。
 *
 * 铁律：外部系统绝不直接写告警/转介状态 —— 这里只做三件事：
 * 1. studyCode → studentId 解析（走 ResearchSubjectService，逐次审计）；
 * 2. 幂等落库 ExternalRiskEventEntity（eventId 唯一），并同步提升风险档案状态（仅升不降）；
 * 3. 在事务提交后发布 StudentRiskStatusChangedEvent —— 是否自动转介由服务端的事件/规则链决定
 *   （见 StudentHealthProfileRiskListener / StudentRiskStatusChangedListener），本类不做任何转介决策。
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class ExternalRiskEventService(
    private val externalRiskEventRepository: ExternalRiskEventRepository,
    private val researchSubjectService: ResearchSubjectService,
    private val studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository,
    private val mappingProperties: ExternalRiskSignalMappingProperties,
    private val eventPublisher: DomainEventPublisher,
    transactionManager: PlatformTransactionManager
) {
    private val logger = LoggerFactory.getLogger(ExternalRiskEventService::class.java)
    private val transactionTemplate = TransactionTemplate(transactionManager)

    private data class SubmitOutcome(
        val duplicate: Boolean,
        val resolvedRiskStatus: RiskStatus,
        val oldStatus: RiskStatus
    )

    companion object {
        const val MAX_STUDY_CODE_LENGTH = 40
        const val MAX_EVENT_ID_LENGTH = 128
        const val MAX_SIGNAL_TYPE_LENGTH = 64
        const val MAX_SEVERITY_LENGTH = 32
        const val MAX_NOTE_LENGTH = 500
    }

    fun submit(
        studyCode: String,
        eventId: String,
        signalType: String,
        severity: String,
        note: String?
    ): ExternalRiskEventResult {
        // ---- 输入校验与规范化 ----
        val normalizedStudyCode = ResearchSubjectService.normalizeStudyCode(studyCode)
        if (normalizedStudyCode.isEmpty()) throw ValidationException("STUDY_CODE_REQUIRED")
        if (normalizedStudyCode.length > MAX_STUDY_CODE_LENGTH) throw ValidationException("STUDY_CODE_TOO_LONG")

        val normalizedEventId = eventId.trim()
        if (normalizedEventId.isEmpty()) throw ValidationException("EVENT_ID_REQUIRED")
        if (normalizedEventId.length > MAX_EVENT_ID_LENGTH) throw ValidationException("EVENT_ID_TOO_LONG")

        val normalizedSignalType = signalType.trim().uppercase()
        if (normalizedSignalType.isEmpty()) throw ValidationException("SIGNAL_TYPE_REQUIRED")
        if (normalizedSignalType.length > MAX_SIGNAL_TYPE_LENGTH) throw ValidationException("SIGNAL_TYPE_TOO_LONG")

        val normalizedSeverity = severity.trim().uppercase()
        if (normalizedSeverity.isEmpty() || normalizedSeverity.length > MAX_SEVERITY_LENGTH) {
            throw ValidationException("INVALID_SEVERITY")
        }

        val trimmedNote = note?.trim()
        if (trimmedNote != null && trimmedNote.length > MAX_NOTE_LENGTH) {
            throw ValidationException("NOTE_TOO_LONG")
        }
        val normalizedNote = trimmedNote?.takeIf { it.isNotEmpty() }

        // ---- severity/signalType → 风险状态（映射集中在外部配置，唯一出处）----
        val resolved = mappingProperties.resolvedRiskStatus(normalizedSeverity, normalizedSignalType)
        val resolvedStatus = RiskStatus.valueOf(resolved)

        // ---- 幂等预检：同一 eventId 只处理一次 ----
        externalRiskEventRepository.findByEventId(normalizedEventId)?.let { existing ->
            return ExternalRiskEventResult(
                eventId = normalizedEventId,
                duplicate = true,
                resolvedRiskStatus = RiskStatus.valueOf(existing.resolvedRiskStatus)
            )
        }

        // ---- 身份解析（必须在事务外，避免占用连接并确保 REQUIRES_NEW 审计独立提交）----
        val studentId = researchSubjectService.resolveToStudentForExternalSystem(normalizedStudyCode)

        // ---- 事务内幂等落库 + 风险档案只升不降 ----
        val outcome = executeWithProfileRaceRetry(
            normalizedEventId = normalizedEventId,
            normalizedStudyCode = normalizedStudyCode,
            studentId = studentId,
            normalizedSignalType = normalizedSignalType,
            normalizedSeverity = normalizedSeverity,
            resolvedStatus = resolvedStatus,
            normalizedNote = normalizedNote
        )

        // ---- 事务提交后发布事件：由服务端规则链决定通知与自动转介 ----
        if (!outcome.duplicate && (resolvedStatus != RiskStatus.LOW || riskPriority(resolvedStatus) > riskPriority(outcome.oldStatus))) {
            try {
                eventPublisher.publish(
                    StudentRiskStatusChangedEvent(
                        studentId = studentId,
                        oldStatus = outcome.oldStatus,
                        newStatus = resolvedStatus,
                        riskFlags = mappingProperties.riskFlagsFor(normalizedSignalType),
                        scaleCode = "MIST_EXTERNAL",
                        notificationsAlreadySent = false
                    )
                )
            } catch (e: Exception) {
                logger.error("Failed to publish StudentRiskStatusChangedEvent for student {}: {}", studentId, e.javaClass.simpleName)
            }
        }

        return ExternalRiskEventResult(
            eventId = normalizedEventId,
            duplicate = outcome.duplicate,
            resolvedRiskStatus = outcome.resolvedRiskStatus
        )
    }

    private fun executeWithProfileRaceRetry(
        normalizedEventId: String,
        normalizedStudyCode: String,
        studentId: Long,
        normalizedSignalType: String,
        normalizedSeverity: String,
        resolvedStatus: RiskStatus,
        normalizedNote: String?
    ): SubmitOutcome {
        return try {
            executeSubmitTransaction(
                normalizedEventId = normalizedEventId,
                normalizedStudyCode = normalizedStudyCode,
                studentId = studentId,
                normalizedSignalType = normalizedSignalType,
                normalizedSeverity = normalizedSeverity,
                resolvedStatus = resolvedStatus,
                normalizedNote = normalizedNote
            )
        } catch (ex: DataIntegrityViolationException) {
            externalRiskEventRepository.findByEventId(normalizedEventId)?.let { existing ->
                return SubmitOutcome(
                    duplicate = true,
                    resolvedRiskStatus = RiskStatus.valueOf(existing.resolvedRiskStatus),
                    oldStatus = RiskStatus.LOW
                )
            }
            // Concurrent student_health_profiles creation for distinct eventIds: retry once.
            try {
                executeSubmitTransaction(
                    normalizedEventId = normalizedEventId,
                    normalizedStudyCode = normalizedStudyCode,
                    studentId = studentId,
                    normalizedSignalType = normalizedSignalType,
                    normalizedSeverity = normalizedSeverity,
                    resolvedStatus = resolvedStatus,
                    normalizedNote = normalizedNote
                )
            } catch (retryEx: DataIntegrityViolationException) {
                externalRiskEventRepository.findByEventId(normalizedEventId)?.let { existing ->
                    return SubmitOutcome(
                        duplicate = true,
                        resolvedRiskStatus = RiskStatus.valueOf(existing.resolvedRiskStatus),
                        oldStatus = RiskStatus.LOW
                    )
                }
                throw ConflictException("EXTERNAL_RISK_CONFLICT")
            }
        }
    }

    private fun executeSubmitTransaction(
        normalizedEventId: String,
        normalizedStudyCode: String,
        studentId: Long,
        normalizedSignalType: String,
        normalizedSeverity: String,
        resolvedStatus: RiskStatus,
        normalizedNote: String?
    ): SubmitOutcome {
        return transactionTemplate.execute {
            val existingInTx = externalRiskEventRepository.findByEventId(normalizedEventId)
            if (existingInTx != null) {
                return@execute SubmitOutcome(
                    duplicate = true,
                    resolvedRiskStatus = RiskStatus.valueOf(existingInTx.resolvedRiskStatus),
                    oldStatus = RiskStatus.LOW
                )
            }

            externalRiskEventRepository.saveAndFlush(
                ExternalRiskEventEntity(
                    eventId = normalizedEventId,
                    studyCode = normalizedStudyCode,
                    studentId = studentId,
                    signalType = normalizedSignalType,
                    severity = normalizedSeverity,
                    resolvedRiskStatus = resolvedStatus.name,
                    note = normalizedNote
                )
            )

            val profile = studentHealthProfileJpaRepository.findByStudentId(studentId).orElse(null)
            val oldStatus = profile?.riskStatus ?: RiskStatus.LOW
            if (resolvedStatus != RiskStatus.LOW) {
                if (profile != null) {
                    if (riskPriority(resolvedStatus) > riskPriority(oldStatus)) {
                        profile.riskStatus = resolvedStatus
                        studentHealthProfileJpaRepository.save(profile)
                    }
                } else {
                    studentHealthProfileJpaRepository.save(
                        StudentHealthProfileEntity(
                            studentId = studentId,
                            riskStatus = resolvedStatus
                        )
                    )
                }
            }

            SubmitOutcome(
                duplicate = false,
                resolvedRiskStatus = resolvedStatus,
                oldStatus = oldStatus
            )
        }!!
    }

    private fun riskPriority(status: RiskStatus): Int = when (status) {
        RiskStatus.HIGH -> 3
        RiskStatus.MEDIUM -> 2
        RiskStatus.LOW -> 1
    }
}
