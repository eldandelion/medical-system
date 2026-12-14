package com.medicalsystem.backend.config

import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.RiskStatus
import jakarta.annotation.PostConstruct
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.stereotype.Component

/**
 * ============================================================================
 * MIST 外部风险信号 → 临床风险 的映射配置（唯一权威出处 / single source of truth）
 * ============================================================================
 *
 * ⚠️ 临床映射评审要求：按试验协议，MIST 信号只有在协作方（甲方/临床负责人）签字
 * 确认后才允许映射为 HIGH（触发自动转介链）。以下默认映射仅为"保守默认值"：
 * 默认只有 MIST_SELF_HARM_MENTION → HIGH，其余信号 → MEDIUM。
 * 上线试验前必须由临床负责人复核并签字确认后再调整本配置（可通过
 * application.properties / 环境变量覆盖，无需改代码）。
 *
 * 生效规则：有效风险状态 = max(severityToRisk[severity], signalToRisk[signalType])，
 * 即两者取更高者；signalToRisk 是协议层覆盖（如协作方签字后可把
 * MIST_DISTRESS 提为 HIGH），severityToRisk 是信号严重度的基础映射。
 */
@Component
@ConfigurationProperties(prefix = "medical.external")
data class ExternalRiskSignalMappingProperties(
    /** 外部系统 API-key（建议通过 MEDICAL_EXTERNAL_API_KEY 环境变量注入）。未设置 = 所有外部请求 401（fail-closed）。 */
    var apiKey: String? = null,

    /**
     * severity → RiskStatus 基础映射。
     * ⚠️ 临床映射评审要求（见类注释），修改前需协作方签字确认。
     */
    var severityToRisk: MutableMap<String, String> = mutableMapOf(
        "HIGH" to "HIGH",
        "MEDIUM" to "MEDIUM",
        "LOW" to "LOW"
    ),

    /**
     * signalType → RiskStatus 协议层覆盖映射（信号本身的临床含义）。
     * ⚠️ 临床映射评审要求：默认仅 MIST_SELF_HARM_MENTION → HIGH；
     * 只有在协作方签字同意后（protocol sign-off）才允许把其他信号提为 HIGH。
     */
    var signalToRisk: MutableMap<String, String> = mutableMapOf(
        "MIST_SELF_HARM_MENTION" to "HIGH",
        "MIST_DISTRESS" to "MEDIUM",
        "MIST_HELP_REQUEST" to "MEDIUM"
    )
) {
    @PostConstruct
    fun validateMappings() {
        severityToRisk.forEach { (key, value) ->
            if (parseRiskStatus(value) == null) {
                throw IllegalStateException(
                    "Invalid RiskStatus '$value' in medical.external.severity-to-risk for key '$key'"
                )
            }
        }
        signalToRisk.forEach { (key, value) ->
            if (parseRiskStatus(value) == null) {
                throw IllegalStateException(
                    "Invalid RiskStatus '$value' in medical.external.signal-to-risk for key '$key'"
                )
            }
        }
    }

    /**
     * 有效风险状态：severity 基础映射与 signalType 协议覆盖映射取更高者。
     * 未知 severity 抛出 INVALID_SEVERITY，未配置的 signalType 抛出 UNSUPPORTED_SIGNAL_TYPE。
     */
    fun resolvedRiskStatus(severity: String, signalType: String): String {
        val normalizedSeverity = severity.trim().uppercase()
        val normalizedSignal = signalType.trim().uppercase()

        val rawSeverityStatus = lookupCaseInsensitive(severityToRisk, normalizedSeverity)
            ?: throw ValidationException("INVALID_SEVERITY")
        val bySeverity = parseRiskStatus(rawSeverityStatus)
            ?: throw ValidationException("INVALID_SEVERITY")

        val rawSignalStatus = lookupCaseInsensitive(signalToRisk, normalizedSignal)
            ?: throw ValidationException("UNSUPPORTED_SIGNAL_TYPE")
        val bySignal = parseRiskStatus(rawSignalStatus)
            ?: throw IllegalStateException(
                "Invalid RiskStatus '$rawSignalStatus' in medical.external.signal-to-risk for key '$normalizedSignal'"
            )

        return if (priorityOf(bySignal) >= priorityOf(bySeverity)) bySignal.name else bySeverity.name
    }

    /** 信号对应的 riskFlags（用于事件负载），默认取信号自身的临床标志名。 */
    fun riskFlagsFor(signalType: String): List<String> = listOf(signalType.trim().uppercase())

    private fun lookupCaseInsensitive(map: Map<String, String>, normalizedKey: String): String? {
        map[normalizedKey]?.let { return it }
        return map.entries.firstOrNull { it.key.trim().uppercase() == normalizedKey }?.value
    }

    private fun parseRiskStatus(raw: String): RiskStatus? =
        RiskStatus.entries.firstOrNull { it.name == raw.trim().uppercase() }

    private fun priorityOf(status: RiskStatus): Int = when (status) {
        RiskStatus.HIGH -> 3
        RiskStatus.MEDIUM -> 2
        RiskStatus.LOW -> 1
    }
}
