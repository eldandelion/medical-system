package com.medicalsystem.backend.service

import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import com.medicalsystem.backend.entity.ExternalRiskEventEntity
import com.medicalsystem.backend.event.DomainEventPublisher
import com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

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
 * 2. 幂等落库 ExternalRiskEventEntity（eventId 唯一）；
 * 3. 发布 StudentRiskStatusChangedEvent —— 是否自动转介由服务端的事件/规则链决定
 *   （见 StudentRiskStatusChangedListener），本类不做任何转介决策。
 *
 * 与 ClinicalRiskEvaluator 一致：@Transactional 内发布事件，监听器同步加入同一事务。
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class ExternalRiskEventService(
    private val externalRiskEventRepository: ExternalRiskEventRepository,
    private val researchSubjectService: ResearchSubjectService,
    private val studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository,
    private val mappingProperties: ExternalRiskSignalMappingProperties,
    private val eventPublisher: DomainEventPublisher
) {
    private val logger = LoggerFactory.getLogger(ExternalRiskEventService::class.java)

    companion object {
        private val ALLOWED_SEVERITIES = setOf("LOW", "MEDIUM", "HIGH")
        const val MAX_NOTE_LENGTH = 500
    }

    @Transactional
    fun submit(
        studyCode: String,
        eventId: String,
        signalType: String,
        severity: String,
        note: String?
    ): ExternalRiskEventResult {
        // ---- 输入校验 ----
        if (studyCode.isBlank()) throw ValidationException("studyCode 不能为空")
        if (eventId.isBlank()) throw ValidationException("eventId 不能为空")
        if (signalType.isBlank()) throw ValidationException("signalType 不能为空")
        val normalizedSeverity = severity.trim().uppercase()
        if (normalizedSeverity !in ALLOWED_SEVERITIES) {
            throw ValidationException("severity 必须是 LOW/MEDIUM/HIGH 之一")
        }
        if (note != null && note.length > MAX_NOTE_LENGTH) {
            throw ValidationException("note 最长 $MAX_NOTE_LENGTH 字符")
        }

        // ---- 幂等：同一 eventId 只处理一次 ----
        if (externalRiskEventRepository.existsByEventId(eventId)) {
            val existing = externalRiskEventRepository.findByEventId(eventId)!!
            return ExternalRiskEventResult(
                eventId = eventId,
                duplicate = true,
                resolvedRiskStatus = RiskStatus.valueOf(existing.resolvedRiskStatus)
            )
        }

        // ---- 身份解析（未命中 → NotFoundException/UNKNOWN_SUBJECT，含审计）----
        val studentId = researchSubjectService.resolveToStudentForExternalSystem(studyCode.trim())

        // ---- severity/signalType → 风险状态（映射集中在外部配置，唯一出处）----
        val resolved = mappingProperties.resolvedRiskStatus(normalizedSeverity, signalType.trim())
        val resolvedStatus = RiskStatus.valueOf(resolved)

        externalRiskEventRepository.save(
            ExternalRiskEventEntity(
                eventId = eventId,
                studyCode = studyCode.trim(),
                studentId = studentId,
                signalType = signalType.trim().uppercase(),
                severity = normalizedSeverity,
                resolvedRiskStatus = resolved,
                note = note
            )
        )

        // ---- 发布事件：HIGH → 现有自动转介链；MEDIUM/LOW → 通知带教老师（若有）----
        val oldStatus = studentHealthProfileJpaRepository.findByStudentId(studentId)
            .orElse(null)?.riskStatus ?: RiskStatus.LOW
        try {
            eventPublisher.publish(
                StudentRiskStatusChangedEvent(
                    studentId = studentId,
                    oldStatus = oldStatus,
                    newStatus = resolvedStatus,
                    riskFlags = mappingProperties.riskFlagsFor(signalType),
                    scaleCode = "MIST_EXTERNAL"
                )
            )
        } catch (e: Exception) {
            logger.error("Failed to publish StudentRiskStatusChangedEvent for student $studentId: ${e.message}")
        }

        return ExternalRiskEventResult(eventId = eventId, duplicate = false, resolvedRiskStatus = resolvedStatus)
    }
}
