package com.medicalsystem.backend.service.alerts

import com.medicalsystem.backend.model.RiskFlagName
import com.medicalsystem.backend.model.RiskStatus

/**
 * 可配置告警规则引擎的模型与表达式解析。
 *
 * 表达式语言（刻意保持简单、安全，无脚本能力）：
 *   condition := orExpr
 *   orExpr    := andExpr ( OR andExpr )*
 *   andExpr   := atom ( AND atom )*
 *   atom      := '(' orExpr ')' | comparison
 *   comparison:= field OP literal | field IS_YES
 *     - field: 问卷条目编码（如 phq9_9）、通配符前缀（如 nssi_*，任一匹配条目满足即成立）、
 *       或预计算总分别名（phq9_total / gad7_total / ghq12_binary_total）。
 *     - OP: >= <= > < == !=；literal: 数字或带引号字符串。
 *     - IS_YES: 甲方"是"编码判定（0 / "0" / "是" / yes / true）。
 *     - 缺失作答（未知条目/未知量表）一律判 false。
 */
sealed interface AlertCondition {
    fun evaluate(context: AlertEvaluationContext): Boolean

    data class Comparison(val field: String, val op: Op, val literal: Literal) : AlertCondition {
        override fun evaluate(context: AlertEvaluationContext): Boolean = context.matches(field, op, literal)
    }

    data class IsYes(val field: String) : AlertCondition {
        override fun evaluate(context: AlertEvaluationContext): Boolean = context.matchesIsYes(field)
    }

    data class And(val parts: List<AlertCondition>) : AlertCondition {
        override fun evaluate(context: AlertEvaluationContext): Boolean = parts.all { it.evaluate(context) }
    }

    data class Or(val parts: List<AlertCondition>) : AlertCondition {
        override fun evaluate(context: AlertEvaluationContext): Boolean = parts.any { it.evaluate(context) }
    }
}

enum class Op { GT, GE, LT, LE, EQ, NE }

sealed interface Literal {
    data class Num(val value: Double) : Literal
    data class Str(val value: String) : Literal
}

/** 一次规则评估的输入：原始作答 + 预计算总分 + 本次评估涉及的量表编码。 */
data class AlertEvaluationContext(
    val answers: Map<String, Any>,
    val totals: Map<String, Int> = emptyMap(),
    val scaleCodes: Set<String> = emptySet()
) {
    fun matches(field: String, op: Op, literal: Literal): Boolean =
        AlertConditionEvaluator.matches(this, field, op, literal)

    fun matchesIsYes(field: String): Boolean =
        AlertConditionEvaluator.matchesIsYes(this, field)
}

/** 一条解析并校验后的告警规则。 */
data class AlertRule(
    val code: String,
    val description: String,
    /** 适用的量表编码集合；为空表示对所有量表/来源生效。 */
    val scaleCodes: Set<String>,
    val condition: AlertCondition,
    val resultingRiskLevel: RiskStatus,
    val resultingFlags: Set<RiskFlagName>
)

/** 一条命中的规则及其结论。 */
data class AlertRuleMatch(
    val code: String,
    val riskLevel: RiskStatus,
    val flags: Set<RiskFlagName>
)

/** 规则文件解析/校验失败（启动时抛出，快速失败）。 */
class AlertRuleParseException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)
