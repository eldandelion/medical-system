package com.medicalsystem.backend.service.alerts

import com.medicalsystem.backend.model.RiskFlagName
import com.medicalsystem.backend.model.RiskStatus
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.core.io.ByteArrayResource

/**
 * 告警规则引擎单元测试：YAML 解析（合法/非法）、条件表达式语义、
 * 规则排序与优先级、未知量表编码处理。
 */
class AlertRuleEngineTest {

    private fun engineOf(yaml: String): AlertRuleEngine = AlertRuleEngine(ByteArrayResource(yaml.toByteArray()))

    private val validYaml = """
        rules:
          - code: R1
            description: 测试规则一
            scaleCodes: []
            condition: "a >= 2 AND b == 0 OR c IS_YES"
            resultingRiskLevel: HIGH
            resultingFlags: [SUICIDAL_IDEATION]
          - code: R2
            description: 测试规则二
            scaleCodes: [PHQ9]
            condition: "phq9_total >= 15"
            resultingRiskLevel: MEDIUM
            resultingFlags: [SELF_HARM]
    """.trimIndent()

    // ---------- 规则解析：合法 ----------

    @Test
    fun `testParseValidYaml`() {
        val engine = engineOf(validYaml)
        assertEquals(2, engine.rulesSnapshot().size)
        val r1 = engine.rulesSnapshot()[0]
        assertEquals("R1", r1.code)
        assertEquals(RiskStatus.HIGH, r1.resultingRiskLevel)
        assertEquals(setOf(RiskFlagName.SUICIDAL_IDEATION), r1.resultingFlags)
        assertTrue(r1.scaleCodes.isEmpty())
        assertEquals(setOf("PHQ9"), engine.rulesSnapshot()[1].scaleCodes)
    }

    // ---------- 规则解析：非法（快速失败） ----------

    @Test
    fun `testInvalidYaml_missingRulesKey`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf("foo: bar")
        }
    }

    @Test
    fun `testInvalidYaml_missingRequiredField`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf(
                """
                rules:
                  - code: R1
                    condition: "a >= 1"
                    resultingRiskLevel: HIGH
                """.trimIndent()
            ) // 缺 resultingFlags
        }
    }

    @Test
    fun `testInvalidYaml_badRiskLevel`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf(
                """
                rules:
                  - code: R1
                    condition: "a >= 1"
                    resultingRiskLevel: EXTREME
                    resultingFlags: [SELF_HARM]
                """.trimIndent()
            )
        }
    }

    @Test
    fun `testInvalidYaml_unknownFlagName`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf(
                """
                rules:
                  - code: R1
                    condition: "a >= 1"
                    resultingRiskLevel: HIGH
                    resultingFlags: [NOT_A_FLAG]
                """.trimIndent()
            )
        }
    }

    @Test
    fun `testInvalidYaml_badConditionExpression`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf(
                """
                rules:
                  - code: R1
                    condition: "a >= ; DROP TABLE"
                    resultingRiskLevel: HIGH
                    resultingFlags: [SELF_HARM]
                """.trimIndent()
            )
        }
    }

    @Test
    fun `testInvalidYaml_duplicateRuleCode`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf(
                """
                rules:
                  - code: R1
                    condition: "a >= 1"
                    resultingRiskLevel: HIGH
                    resultingFlags: [SELF_HARM]
                  - code: R1
                    condition: "b >= 1"
                    resultingRiskLevel: LOW
                    resultingFlags: [SELF_HARM]
                """.trimIndent()
            )
        }
    }

    @Test
    fun `testInvalidYaml_emptyRulesList`() {
        assertThrows(AlertRuleParseException::class.java) {
            engineOf("rules: []")
        }
    }

    // ---------- 条件表达式语义 ----------

    @Test
    fun `testAndBindsTighterThanOr`() {
        // a>=2 AND b==0 OR c IS_YES：仅 c 命中（"是"=0）也应成立
        val yaml = """
            rules:
              - code: R1
                condition: "a >= 2 AND b == 0 OR c IS_YES"
                resultingRiskLevel: HIGH
                resultingFlags: [SUICIDAL_IDEATION]
        """.trimIndent()
        val engine = engineOf(yaml)

        // a 满足但 b 不满足，c 缺失 -> 不命中
        assertTrue(engine.evaluate(mapOf("a" to 3, "b" to 1)).isEmpty())
        // a、b 都满足 -> 命中
        assertTrue(engine.evaluate(mapOf("a" to 3, "b" to 0)).isNotEmpty())
        // 只有 c 命中（"是"=0）-> 命中（OR 分支）
        assertTrue(engine.evaluate(mapOf("a" to 0, "b" to 1, "c" to 0)).isNotEmpty())
        // c "否"=1 -> 不命中
        assertTrue(engine.evaluate(mapOf("a" to 0, "b" to 1, "c" to 1)).isEmpty())
    }

    @Test
    fun `testParenthesesOverridePrecedence`() {
        val yaml = """
            rules:
              - code: R1
                condition: "a >= 2 AND (b == 0 OR c == 3)"
                resultingRiskLevel: LOW
                resultingFlags: [SELF_HARM]
        """.trimIndent()
        val engine = engineOf(yaml)
        assertTrue(engine.evaluate(mapOf("a" to 2, "c" to 3)).isNotEmpty())
        assertTrue(engine.evaluate(mapOf("a" to 2, "b" to 1, "c" to 1)).isEmpty())
    }

    @Test
    fun `testWildcardField_AnyMatchingAnswerSatisfies`() {
        val yaml = """
            rules:
              - code: NSSI
                condition: "nssi_* >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
        """.trimIndent()
        val engine = engineOf(yaml)
        // 无任何 nssi 条目 -> 不命中（未知量表/条目不命中）
        assertTrue(engine.evaluate(mapOf("phq9_1" to 2)).isEmpty())
        // 全为 0 -> 不命中
        assertTrue(engine.evaluate(mapOf("nssi_1" to 0, "nssi_2" to 0)).isEmpty())
        // 任一条 >=1 -> 命中
        assertTrue(engine.evaluate(mapOf("nssi_1" to 0, "nssi_3" to 2)).isNotEmpty())
    }

    @Test
    fun `testTotalsAlias`() {
        val yaml = """
            rules:
              - code: PHQ9_HIGH
                condition: "phq9_total >= 15"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
        """.trimIndent()
        val engine = engineOf(yaml)
        assertTrue(engine.evaluate(mapOf("phq9_1" to 3), totals = mapOf("phq9_total" to 15)).isNotEmpty())
        assertTrue(engine.evaluate(mapOf("phq9_1" to 3), totals = mapOf("phq9_total" to 14)).isEmpty())
    }

    @Test
    fun `testMissingAnswerIsFalse_EvenForNotEquals`() {
        val yaml = """
            rules:
              - code: R1
                condition: "ghq_22 != 0"
                resultingRiskLevel: LOW
                resultingFlags: [SELF_HARM]
        """.trimIndent()
        val engine = engineOf(yaml)
        // 缺失作答一律 false（未知条目不触发规则）
        assertTrue(engine.evaluate(emptyMap()).isEmpty())
        assertTrue(engine.evaluate(mapOf("ghq_22" to 1)).isNotEmpty())
    }

    @Test
    fun `testIsYesStringAndNumericEncodings`() {
        val yaml = """
            rules:
              - code: R1
                condition: "q IS_YES"
                resultingRiskLevel: HIGH
                resultingFlags: [SUICIDAL_IDEATION]
        """.trimIndent()
        val engine = engineOf(yaml)
        for (yesValue in listOf(0, "0", "是", "yes", "YES", true)) {
            assertTrue(engine.evaluate(mapOf("q" to yesValue)).isNotEmpty(), "值 '$yesValue' 应判为'是'")
        }
        for (noValue in listOf(1, "1", "否", "no", false)) {
            assertTrue(engine.evaluate(mapOf("q" to noValue)).isEmpty(), "值 '$noValue' 不应判为'是'")
        }
    }

    private fun riskPriority(status: RiskStatus): Int = when (status) {
        RiskStatus.HIGH -> 3
        RiskStatus.MEDIUM -> 2
        RiskStatus.LOW -> 1
    }

    // ---------- 多规则：排序与优先级 ----------

    @Test
    fun `testMultipleMatchingRules_MergeFlagsAndTakeMaxLevel`() {
        val yaml = """
            rules:
              - code: LOW_RULE
                condition: "a >= 1"
                resultingRiskLevel: LOW
                resultingFlags: [SELF_HARM]
              - code: HIGH_RULE
                condition: "b IS_YES"
                resultingRiskLevel: HIGH
                resultingFlags: [SUICIDAL_IDEATION]
              - code: MEDIUM_RULE
                condition: "c >= 2"
                resultingRiskLevel: MEDIUM
                resultingFlags: [SUICIDE_ATTEMPT]
        """.trimIndent()
        val engine = engineOf(yaml)
        val matches = engine.evaluate(mapOf("a" to 1, "b" to 0, "c" to 3))
        assertEquals(3, matches.size)
        val flags = matches.flatMap { it.flags }.toSet()
        assertEquals(setOf(RiskFlagName.SELF_HARM, RiskFlagName.SUICIDAL_IDEATION, RiskFlagName.SUICIDE_ATTEMPT), flags)
        val maxLevel = matches.maxByOrNull { riskPriority(it.riskLevel) }?.riskLevel
        assertEquals(RiskStatus.HIGH, maxLevel)
    }

    @Test
    fun `testNoRuleMatches_YieldsEmptyResult`() {
        val engine = engineOf(validYaml)
        assertTrue(engine.evaluate(mapOf("unrelated" to 1)).isEmpty())
    }

    // ---------- 未知量表编码处理 ----------

    @Test
    fun `testScaleScopedRule_SkippedWhenScaleNotPresent`() {
        val engine = engineOf(validYaml) // R2 限定 PHQ9
        // 未完成 PHQ9 量表 -> R2 不适用，即使条件数值满足
        val matches = engine.evaluate(AlertEvaluationContext(answers = emptyMap(), totals = mapOf("phq9_total" to 20), scaleCodes = setOf("GAD7")))
        assertTrue(matches.none { it.code == "R2" })
    }

    @Test
    fun `testScaleScopedRule_AppliesWhenScalePresent`() {
        val engine = engineOf(validYaml)
        val matches = engine.evaluate(
            AlertEvaluationContext(
                answers = emptyMap(),
                totals = mapOf("phq9_total" to 20),
                scaleCodes = setOf("GAD7", "PHQ9")
            )
        )
        assertTrue(matches.any { it.code == "R2" })
        assertEquals(RiskStatus.MEDIUM, matches.first { it.code == "R2" }.riskLevel)
    }

    @Test
    fun `testUnscopedRule_AppliesRegardlessOfScaleCodes`() {
        val engine = engineOf(validYaml) // R1 无量表限定
        val matches = engine.evaluate(
            AlertEvaluationContext(answers = mapOf("a" to 5, "b" to 0), scaleCodes = setOf("SOME_OTHER_SCALE"))
        )
        assertTrue(matches.any { it.code == "R1" })
    }

    // ---------- 边界与安全加固测试 ----------

    private fun singleRuleYaml(condition: String): String = """
        rules:
          - code: TEST_RULE
            condition: ${'"'}$condition${'"'}
            resultingRiskLevel: HIGH
            resultingFlags: [SELF_HARM]
    """.trimIndent()

    @Test
    fun `testInvalidCondition_truncatedAndEmptyExpressions`() {
        val badExpressions = listOf(
            "",
            "   ",
            "()",
            "(a >= 1",
            "a >=",
            "a >= 1 AND",
            "a >= 1 OR",
            "a >= 1)",
            "a = 1"
        )
        for (expr in badExpressions) {
            assertThrows(AlertRuleParseException::class.java, {
                AlertConditionParser.parse(expr)
            }, "应拒绝非法/截断表达式: '$expr'")
        }
    }

    @Test
    fun `testInvalidCondition_invalidRhsLiteralsAndBadWildcards`() {
        val badExpressions = listOf(
            "a == )",
            "a >= >=",
            "a == AND",
            "a == OR",
            "a == IS_YES",
            "a == (",
            "nssi_*_x >= 1",
            "nssi_** >= 1"
        )
        for (expr in badExpressions) {
            assertThrows(AlertRuleParseException::class.java, {
                AlertConditionParser.parse(expr)
            }, "应拒绝非法字面量/通配符表达式: '$expr'")
        }
    }

    @Test
    fun `testQuotedLiterals_PreserveInnerQuotes`() {
        val condDoubleOuter = AlertConditionParser.parse("""a == "'abc'"""")
        assertTrue(condDoubleOuter.evaluate(AlertEvaluationContext(mapOf("a" to "'abc'"))))
        assertFalse(condDoubleOuter.evaluate(AlertEvaluationContext(mapOf("a" to "abc"))))

        val condSingleOuter = AlertConditionParser.parse("""a == '"xyz"'""")
        assertTrue(condSingleOuter.evaluate(AlertEvaluationContext(mapOf("a" to "\"xyz\""))))
        assertFalse(condSingleOuter.evaluate(AlertEvaluationContext(mapOf("a" to "xyz"))))
    }

    @Test
    fun `testLiteralIsYesMarkerStringVsIsYesOperator`() {
        val literalCond = AlertConditionParser.parse("""a == "__is_yes__"""")
        assertTrue(literalCond.evaluate(AlertEvaluationContext(mapOf("a" to "__is_yes__"))))
        assertFalse(literalCond.evaluate(AlertEvaluationContext(mapOf("a" to 0))))
        assertFalse(literalCond.evaluate(AlertEvaluationContext(mapOf("a" to "是"))))
        assertFalse(literalCond.evaluate(AlertEvaluationContext(mapOf("a" to true))))

        val isYesCond = AlertConditionParser.parse("a IS_YES")
        assertTrue(isYesCond.evaluate(AlertEvaluationContext(mapOf("a" to 0))))
        assertTrue(isYesCond.evaluate(AlertEvaluationContext(mapOf("a" to "是"))))
        assertTrue(isYesCond.evaluate(AlertEvaluationContext(mapOf("a" to true))))
        assertFalse(isYesCond.evaluate(AlertEvaluationContext(mapOf("a" to "__is_yes__"))))
    }

    @Test
    fun `testNegativeAndDecimalNumbers`() {
        val engine = engineOf(
            """
            rules:
              - code: NEG_DEC
                condition: "a >= -1.5 AND b < -0.25"
                resultingRiskLevel: MEDIUM
                resultingFlags: [SELF_HARM]
            """.trimIndent()
        )
        assertTrue(engine.evaluate(mapOf("a" to -1.5, "b" to -0.5)).isNotEmpty())
        assertTrue(engine.evaluate(mapOf("a" to -2.0, "b" to -0.5)).isEmpty())
        assertTrue(engine.evaluate(mapOf("a" to 0, "b" to -0.25)).isEmpty())
    }

    @Test
    fun `testDeepNestingLimit`() {
        val depth64 = "(".repeat(64) + "a >= 1" + ")".repeat(64)
        val parsed64 = AlertConditionParser.parse(depth64)
        assertTrue(parsed64.evaluate(AlertEvaluationContext(mapOf("a" to 1))))

        val depth65 = "(".repeat(65) + "a >= 1" + ")".repeat(65)
        assertThrows(AlertRuleParseException::class.java) {
            AlertConditionParser.parse(depth65)
        }
    }

    @Test
    fun `testInvalidYaml_malformedSyntaxAndTypeValidation`() {
        val malformedYamls = listOf(
            // 语法错误
            "rules:\n  - code: [unclosed",
            // scaleCodes 为标量字符串而非列表
            """
            rules:
              - code: R1
                scaleCodes: PHQ_9
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
            """.trimIndent(),
            // scaleCodes 含 null
            """
            rules:
              - code: R1
                scaleCodes: [PHQ_9, null]
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
            """.trimIndent(),
            // scaleCodes 含空白字符串
            """
            rules:
              - code: R1
                scaleCodes: ["  "]
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
            """.trimIndent(),
            // resultingFlags 含 null
            """
            rules:
              - code: R1
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: [null]
            """.trimIndent(),
            // resultingFlags 为空列表
            """
            rules:
              - code: R1
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: []
            """.trimIndent(),
            // resultingFlags 为标量字符串而非列表
            """
            rules:
              - code: R1
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: SELF_HARM
            """.trimIndent(),
            // code 非字符串
            """
            rules:
              - code: 123
                condition: "a >= 1"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
            """.trimIndent()
        )
        for (yaml in malformedYamls) {
            assertThrows(AlertRuleParseException::class.java, {
                engineOf(yaml)
            }, "应拒绝非法 YAML:\n$yaml")
        }
        // 确保 singleRuleYaml helper 对合法规则可工作
        assertEquals(1, engineOf(singleRuleYaml("a >= 1")).rulesSnapshot().size)
    }

    @Test
    fun `testEngineDefensivelyCopiesInputRulesList`() {
        val mutable = mutableListOf(
            AlertRule(
                code = "R1",
                description = "",
                scaleCodes = emptySet(),
                condition = AlertConditionParser.parse("a >= 1"),
                resultingRiskLevel = RiskStatus.LOW,
                resultingFlags = setOf(RiskFlagName.SELF_HARM)
            )
        )
        val engine = AlertRuleEngine(mutable)
        mutable.clear()
        assertEquals(1, engine.rulesSnapshot().size)
    }

    @Test
    fun `testInvalidYaml_emptyOrCommentOnlyThrowsParseExceptionWithoutNpe`() {
        for (emptyYaml in listOf("", "   \n  ", "# comment only\n")) {
            val ex = assertThrows(AlertRuleParseException::class.java) {
                engineOf(emptyYaml)
            }
            assertNull(ex.cause, "空/仅注释 YAML 应走顶层映射校验而非抛出 NPE")
        }
    }

    @Test
    fun `testNonFiniteNumericStringsIgnoredAsNumbers`() {
        // 答案中的 "NaN" / "Infinity" 不应被当作数值参与比较（包括 != 和 >）
        val numEngine = engineOf(
            """
            rules:
              - code: NUM_CHECK
                condition: "a > 0 OR b != 0"
                resultingRiskLevel: HIGH
                resultingFlags: [SELF_HARM]
            """.trimIndent()
        )
        assertTrue(numEngine.evaluate(mapOf("a" to "Infinity", "b" to "NaN")).isEmpty())
        assertTrue(numEngine.evaluate(mapOf("a" to Double.POSITIVE_INFINITY, "b" to Double.NaN)).isEmpty())

        // 条件字面量中的 NaN / Infinity 应被解析为字符串字面量而非 Double.NaN / Infinity
        val strCond = AlertConditionParser.parse("a == NaN")
        assertTrue(strCond is AlertCondition.Comparison && strCond.literal is Literal.Str)
        assertTrue(strCond.evaluate(AlertEvaluationContext(mapOf("a" to "NaN"))))
        assertFalse(strCond.evaluate(AlertEvaluationContext(mapOf("a" to 0))))

        val infCond = AlertConditionParser.parse("a == Infinity")
        assertTrue(infCond is AlertCondition.Comparison && infCond.literal is Literal.Str)
        assertTrue(infCond.evaluate(AlertEvaluationContext(mapOf("a" to "Infinity"))))
    }
}
