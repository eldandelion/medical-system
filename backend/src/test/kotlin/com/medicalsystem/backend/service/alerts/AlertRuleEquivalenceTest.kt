package com.medicalsystem.backend.service.alerts

import com.medicalsystem.backend.model.RiskFlagName
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.service.ThreeTierScreeningEvaluator
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.springframework.core.io.ClassPathResource
import org.springframework.core.io.DefaultResourceLoader
import java.nio.file.Files

/**
 * 等价性（金标）测试：默认 alert-rules.yml 与重构前 ClinicalRiskEvaluator 硬编码
 * 风险标记/急性风险逻辑在典型作答组合上必须产出完全一致的结果。
 * 参考实现按旧硬编码逻辑原样复制（仅测试用）。
 */
class AlertRuleEquivalenceTest {

    private val engine = AlertRuleEngine(ClassPathResource("alert-rules.yml"))
    private val threeTier = ThreeTierScreeningEvaluator()

    /** 旧版 ClinicalRiskEvaluator 硬编码逻辑（重构前）的忠实复制。 */
    private data class LegacyOutcome(val flags: Set<RiskFlagName>, val isAcute: Boolean)

    private fun legacyEvaluate(answers: Map<String, Any>): LegacyOutcome {
        val flags = mutableSetOf<RiskFlagName>()
        var isAcute = false

        val isSuicidalIdeation = threeTier.isYes(answers["ghq_23"]) ||
            ((answers["phq9_9"]?.toString()?.toIntOrNull() ?: -1) >= 1)
        val isSuicideAttempt = threeTier.isYes(answers["ghq_22"])

        if (isSuicidalIdeation) {
            flags.add(RiskFlagName.SUICIDAL_IDEATION)
            isAcute = true
        }
        if (isSuicideAttempt) {
            flags.add(RiskFlagName.SUICIDE_ATTEMPT)
            isAcute = true
        }
        val hasSelfHarm = (1..5).any { i ->
            (answers["nssi_$i"]?.toString()?.toIntOrNull() ?: 0) >= 1
        }
        if (hasSelfHarm) {
            flags.add(RiskFlagName.SELF_HARM)
            isAcute = true
        }
        return LegacyOutcome(flags, isAcute)
    }

    /** 新引擎结果 -> (flags, isAcute)，与 evaluateRisk 中的消费方式一致。 */
    private fun engineOutcome(answers: Map<String, Any>): LegacyOutcome {
        val totals = mapOf(
            "phq9_total" to threeTier.phq9Total(answers),
            "gad7_total" to threeTier.gad7Total(answers),
            "ghq12_binary_total" to threeTier.ghq12BinaryTotal(answers)
        )
        val matches = engine.evaluate(answers, totals)
        return LegacyOutcome(
            flags = matches.flatMapTo(mutableSetOf()) { it.flags },
            isAcute = matches.any { it.riskLevel == RiskStatus.HIGH }
        )
    }

    private fun assertEquivalent(answers: Map<String, Any>, label: String) {
        val legacy = legacyEvaluate(answers)
        val actual = engineOutcome(answers)
        assertEquals(legacy.flags, actual.flags, "[$label] 风险标记不一致")
        assertEquals(legacy.isAcute, actual.isAcute, "[$label] 急性风险判定不一致")
    }

    // ---------- 金标用例（与 ClinicalRiskEvaluatorTest 的既有场景对齐） ----------

    @Test
    fun `golden_acuteSuicidalIdeation`() {
        assertEquivalent(mapOf<String, Any>("ghq_23" to 0, "phq9_1" to 0), "GHQ自杀意念")
    }

    @Test
    fun `golden_suicideAttemptHistory`() {
        assertEquivalent(mapOf<String, Any>("ghq_22" to 0, "ghq_23" to 1), "自杀企图史")
    }

    @Test
    fun `golden_selfHarmThreshold`() {
        assertEquivalent(mapOf<String, Any>("nssi_1" to 0), "NSSI无自伤")
        assertEquivalent(mapOf<String, Any>("nssi_1" to 1), "NSSI有自伤")
        assertEquivalent((1..5).associate { "nssi_$it" to (if (it == 4) 3 else 0) }, "NSSI第4条阳性")
    }

    @Test
    fun `golden_phq9Item9Ideation`() {
        assertEquivalent(mapOf<String, Any>("phq9_9" to 2), "PHQ-9第9题阳性")
        assertEquivalent(mapOf<String, Any>("phq9_9" to 0), "PHQ-9第9题阴性")
    }

    @Test
    fun `golden_normalLowRisk`() {
        assertEquivalent(
            mapOf<String, Any>("ghq_22" to 1, "ghq_23" to 1, "phq9_1" to 0, "phq9_2" to 0),
            "正常低危"
        )
    }

    @Test
    fun `golden_highDepressionWithGhqRisk`() {
        val answers = (1..5).associate { "ghq_$it" to 2 } + (1..9).associate { "phq9_$it" to 2 }
        assertEquivalent(answers, "PHQ-9高分+GHQ高危")
    }

    @Test
    fun `golden_phqAloneNoAcuteRisk`() {
        val answers = (1..8).associate { "phq9_$it" to 2 } + ("phq9_9" to 0)
        assertEquivalent(answers, "PHQ-9单独高分无急性风险")
    }

    @Test
    fun `golden_multipleAcuteFlagsCombined`() {
        val answers = mapOf<String, Any>(
            "ghq_22" to 0, "ghq_23" to 0,
            "nssi_1" to 1, "nssi_2" to 0, "nssi_3" to 0, "nssi_4" to 0, "nssi_5" to 0,
            "phq9_9" to 1
        )
        assertEquivalent(answers, "多重急性风险叠加")
    }

    @Test
    fun `golden_emptyAnswers`() {
        assertEquivalent(emptyMap(), "空作答")
    }

    @Test
    fun `golden_unknownFieldsIgnored`() {
        assertEquivalent(mapOf<String, Any>("unknown_scale_q1" to 3, "ghq_23" to 1), "未知条目忽略")
    }

    @Test
    fun `golden_stringEncodedYes`() {
        // 甲方编码也可能以字符串形式写入
        assertEquivalent(mapOf<String, Any>("ghq_23" to "0", "ghq_22" to "1"), "字符串编码'是'")
        assertEquivalent(mapOf<String, Any>("ghq_23" to "是"), "中文'是'编码")
    }

    @Test
    fun `golden_phq9Item9NumericStringAndMalformedValues`() {
        assertEquivalent(mapOf<String, Any>("phq9_9" to 1), "PHQ-9第9题整数1")
        assertEquivalent(mapOf<String, Any>("phq9_9" to "1"), "PHQ-9第9题字符串'1'")
        assertEquivalent(mapOf<String, Any>("phq9_9" to "bad"), "PHQ-9第9题非法字符串'bad'")
        assertEquivalent(mapOf<String, Any>("phq9_9" to ""), "PHQ-9第9题空字符串")
    }

    @Test
    fun `testAlertRuleConfiguration_failFastOnMissingOrInvalidResource`() {
        val config = AlertRuleConfiguration()
        val loader = DefaultResourceLoader()

        assertThrows(AlertRuleParseException::class.java) {
            config.alertRuleEngine(loader, "classpath:non-existent-alert-rules.yml")
        }

        val badFile = Files.createTempFile("bad-alert-rules", ".yml").toFile()
        try {
            badFile.writeText("rules:\n  - code: BROKEN\n    condition: \"a >= \"\n    resultingRiskLevel: HIGH\n    resultingFlags: [SELF_HARM]\n")
            assertThrows(AlertRuleParseException::class.java) {
                config.alertRuleEngine(loader, badFile.toURI().toString())
            }
        } finally {
            badFile.delete()
        }
    }
}
