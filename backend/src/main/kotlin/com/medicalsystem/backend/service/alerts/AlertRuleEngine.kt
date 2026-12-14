package com.medicalsystem.backend.service.alerts

import com.medicalsystem.backend.model.RiskFlagName
import com.medicalsystem.backend.model.RiskStatus
import org.slf4j.LoggerFactory
import org.springframework.core.io.Resource
import org.springframework.core.io.ResourceLoader
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor

/**
 * 可配置告警规则引擎。
 *
 * 规则在启动时从 YAML（classpath:alert-rules.yml，可用 medical.alert-rules.location 覆盖）
 * 加载并校验，格式错误直接抛出异常（快速失败）。热重载不需要。
 *
 * 铁律：AI/外部系统绝不直接写入告警状态——所有规则只在服务端由本引擎评估。
 */
class AlertRuleEngine(rules: List<AlertRule>) {

    private val rules: List<AlertRule> = rules.toList()

    constructor(resource: Resource) : this(AlertRuleLoader.load(resource))

    /** 评估全部适用规则；scaleCodes 为空时所有带量表限定的规则视为不适用。 */
    fun evaluate(context: AlertEvaluationContext): List<AlertRuleMatch> =
        rules.filter { it.scaleCodes.isEmpty() || it.scaleCodes.any { sc -> context.scaleCodes.contains(sc) } }
            .filter { it.condition.evaluate(context) }
            .map { AlertRuleMatch(it.code, it.resultingRiskLevel, it.resultingFlags) }

    fun rulesSnapshot(): List<AlertRule> = rules.toList()
}

/** 缺省的上下文便捷方法。 */
fun AlertRuleEngine.evaluate(
    answers: Map<String, Any>,
    totals: Map<String, Int> = emptyMap(),
    scaleCodes: Set<String> = emptySet()
): List<AlertRuleMatch> = evaluate(AlertEvaluationContext(answers, totals, scaleCodes))

/** 条件评估实现：字段解析（条目/通配符/总分别名）、数值与字符串比较、甲方"是"编码判定。 */
object AlertConditionEvaluator {

    fun matches(context: AlertEvaluationContext, field: String, op: Op, literal: Literal): Boolean {
        // 1. 通配符前缀：任一匹配条目满足即成立；无匹配条目 -> false
        if (field.endsWith("*")) {
            val prefix = field.removeSuffix("*")
            return context.answers.any { (k, v) -> k.startsWith(prefix) && matchValue(v, op, literal) }
        }
        // 2. 预计算总分别名
        if (context.totals.containsKey(field)) {
            return compareNumbers(context.totals[field]!!.toDouble(), op, (literal as? Literal.Num)?.value)
        }
        // 3. 单一条目；缺失作答一律 false
        val value = context.answers[field] ?: return false
        return matchValue(value, op, literal)
    }

    fun matchesIsYes(context: AlertEvaluationContext, field: String): Boolean {
        if (field.endsWith("*")) {
            val prefix = field.removeSuffix("*")
            return context.answers.any { (k, v) -> k.startsWith(prefix) && isYes(v) }
        }
        if (context.totals.containsKey(field)) {
            return false
        }
        val value = context.answers[field] ?: return false
        return isYes(value)
    }

    private fun matchValue(value: Any?, op: Op, literal: Literal): Boolean = when (literal) {
        is Literal.Num -> {
            val num = toNumber(value) ?: return false
            compareNumbers(num, op, literal.value)
        }
        is Literal.Str -> compareStrings(value?.toString()?.trim(), op, literal.value)
    }

    private fun compareNumbers(left: Double, op: Op, right: Double?): Boolean {
        if (right == null) return false
        return when (op) {
            Op.GT -> left > right
            Op.GE -> left >= right
            Op.LT -> left < right
            Op.LE -> left <= right
            Op.EQ -> left == right
            Op.NE -> left != right
        }
    }

    private fun compareStrings(left: String?, op: Op, right: String): Boolean = when (op) {
        Op.EQ -> left == right
        Op.NE -> left != right
        else -> false // 字符串不支持大小比较，保持语言极简
    }

    private fun toNumber(value: Any?): Double? = when (value) {
        is Number -> value.toDouble().takeIf { it.isFinite() }
        is String -> value.trim().toDoubleOrNull()?.takeIf { it.isFinite() }
        else -> null
    }

    /** 甲方"是"编码语义：0 / "0" / "是" / yes / true（与三层筛查判别器一致）。 */
    fun isYes(value: Any?): Boolean = when (value) {
        is Boolean -> value
        is Number -> value.toInt() == 0
        is String -> {
            val t = value.trim()
            t == "0" || t == "是" || t.equals("yes", ignoreCase = true) || t.equals("true", ignoreCase = true)
        }
        is List<*> -> value.any { isYes(it) }
        else -> false
    }
}

/** YAML 规则文件加载与校验（启动时快速失败）。 */
object AlertRuleLoader {

    private val logger = LoggerFactory.getLogger(AlertRuleLoader::class.java)

    fun load(resource: Resource): List<AlertRule> {
        val raw: Any? = try {
            resource.inputStream.use { Yaml(SafeConstructor(LoaderOptions())).load<Any?>(it) }
        } catch (e: Exception) {
            throw AlertRuleParseException("告警规则文件解析失败 (${resource.description}): ${e.message}", e)
        }
        val root = raw as? Map<*, *> ?: throw AlertRuleParseException("告警规则文件顶层必须是 'rules:' 列表")
        val rawRules = root["rules"] as? List<*> ?: throw AlertRuleParseException("缺少 'rules:' 列表")
        if (rawRules.isEmpty()) throw AlertRuleParseException("规则列表为空")

        return rawRules.mapIndexed { index, entry ->
            val map = entry as? Map<*, *>
                ?: throw AlertRuleParseException("第 ${index + 1} 条规则必须是映射")
            parseRule(map, index + 1)
        }.also { rules ->
            val dup = rules.groupBy { it.code }.filterValues { it.size > 1 }.keys
            if (dup.isNotEmpty()) throw AlertRuleParseException("规则编码重复: $dup")
            logger.info("Loaded {} alert rule(s) from {}", rules.size, resource.description)
        }
    }

    private fun parseRule(map: Map<*, *>, index: Int): AlertRule {
        fun requiredString(key: String): String {
            val value = map[key] ?: throw AlertRuleParseException("第 $index 条规则缺少必填字段 '$key'")
            if (value !is String) {
                throw AlertRuleParseException("第 $index 条规则字段 '$key' 必须是字符串")
            }
            return value
        }

        val code = requiredString("code").trim()
        if (code.isEmpty()) throw AlertRuleParseException("第 $index 条规则 code 不能为空")

        val description = when (val desc = map["description"]) {
            null -> ""
            is String -> desc
            else -> throw AlertRuleParseException("规则 '$code' description 必须是字符串")
        }

        val scaleCodes: Set<String> = if (!map.containsKey("scaleCodes")) {
            emptySet()
        } else {
            val rawScaleCodes = map["scaleCodes"] as? List<*>
                ?: throw AlertRuleParseException("规则 '$code' scaleCodes 必须是字符串列表")
            rawScaleCodes.mapTo(linkedSetOf()) { entry ->
                val s = (entry as? String)?.trim()
                if (s.isNullOrEmpty()) {
                    throw AlertRuleParseException("规则 '$code' scaleCodes 不能包含空值或空白字符串")
                }
                s
            }
        }

        val conditionText = requiredString("condition")
        val condition = try {
            AlertConditionParser.parse(conditionText)
        } catch (e: AlertRuleParseException) {
            throw AlertRuleParseException("规则 '$code' 条件表达式非法: ${e.message}", e)
        }

        val levelText = requiredString("resultingRiskLevel").trim().uppercase()
        val level = try {
            RiskStatus.valueOf(levelText)
        } catch (e: IllegalArgumentException) {
            throw AlertRuleParseException("规则 '$code' resultingRiskLevel 必须是 LOW/MEDIUM/HIGH")
        }

        val flagsRaw = map["resultingFlags"]
            ?: throw AlertRuleParseException("第 $index 条规则缺少必填字段 'resultingFlags'")
        val flagsList = flagsRaw as? List<*>
            ?: throw AlertRuleParseException("规则 '$code' resultingFlags 必须是字符串列表")
        if (flagsList.isEmpty()) throw AlertRuleParseException("规则 '$code' resultingFlags 不能为空")

        val flags = flagsList.mapTo(linkedSetOf()) { entry ->
            val flagText = (entry as? String)?.trim()?.uppercase()
                ?: throw AlertRuleParseException("规则 '$code' resultingFlags 不能包含非字符串或空值: '$entry'")
            try {
                RiskFlagName.valueOf(flagText)
            } catch (e: IllegalArgumentException) {
                throw AlertRuleParseException("规则 '$code' 未知风险标记 '$flagText'")
            }
        }

        return AlertRule(code, description, scaleCodes, condition, level, flags)
    }
}

@Configuration
class AlertRuleConfiguration {
    @Bean
    fun alertRuleEngine(
        resourceLoader: ResourceLoader,
        @Value("\${medical.alert-rules.location:classpath:alert-rules.yml}") location: String
    ): AlertRuleEngine {
        val resource = resourceLoader.getResource(location)
        if (!resource.exists()) {
            throw AlertRuleParseException("告警规则文件不存在: $location")
        }
        return AlertRuleEngine(resource)
    }
}
