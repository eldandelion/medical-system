package com.medicalsystem.backend.model

import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.exception.AssessmentValidationException
import com.medicalsystem.backend.repository.AssessmentScaleRepositoryAdapter
import com.medicalsystem.backend.service.ThreeTierScreeningEvaluator
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class AssessmentScoringEngineTest {

    @Test
    fun `scoreSection should return correct PsychometricTest`() {
        val answers = mapOf("q1" to 1, "q2" to 2)
        
        val scale = AssessmentScale(
            batteryCode = "MENTAL_HEALTH_ASSESSMENT",
            title = "Test",
            subtitle = "",
            description = "",
            duration = "",
            orderNum = 1,
            sections = listOf(
                AssessmentSection(
                    code = "phq_9",
                    title = "PHQ-9",
                    subtitle = "",
                    description = "",
                    orderNum = 1,
                    questions = listOf(
                        AssessmentQuestion(code = "q1", text = "Q1", orderNum = 1, optionGroup = AssessmentOptionGroup("group1", listOf(
                            AssessmentOption(0, "0"),
                            AssessmentOption(1, "1")
                        ))),
                        AssessmentQuestion(code = "q2", text = "Q2", orderNum = 2, optionGroup = AssessmentOptionGroup("group2", listOf(
                            AssessmentOption(0, "0"),
                            AssessmentOption(2, "2")
                        )))
                    )
                )
            )
        )
        
        val result = AssessmentScoringEngine.scoreSection(1L, scale.sections.first(), answers)

        assertEquals(PsychometricTestType.PHQ_9, result.testType)
        assertEquals(3, result.score.points)
        assertEquals(3, result.score.max)
    }

    @Test
    fun `scoreSectionOrNull computes real score and max for PHQ_9 and GAD_7 and returns null for non-psychometric sections`() {
        val phqSection = AssessmentSection(
            code = "phq_9",
            title = "PHQ-9",
            orderNum = 1,
            questions = (1..9).map { i ->
                AssessmentQuestion(
                    code = "phq9_$i",
                    text = "Q$i",
                    orderNum = i,
                    optionGroup = AssessmentOptionGroup("FOUR_POINT", (0..3).map { AssessmentOption(it, "$it") })
                )
            }
        )
        val gadSection = AssessmentSection(
            code = "gad_7",
            title = "GAD-7",
            orderNum = 2,
            questions = (1..7).map { i ->
                AssessmentQuestion(
                    code = "gad7_$i",
                    text = "Q$i",
                    orderNum = i,
                    optionGroup = AssessmentOptionGroup("FOUR_POINT", (0..3).map { AssessmentOption(it, "$it") })
                )
            }
        )
        val demoSection = AssessmentSection(
            code = "demographics_survey",
            title = "Demographics",
            orderNum = 3,
            questions = listOf(AssessmentQuestion(code = "demo_name", text = "Name", orderNum = 1, type = "text"))
        )

        val answers = mutableMapOf<String, Any>("demo_name" to "张三")
        (1..9).forEach { answers["phq9_$it"] = 2 }
        (1..7).forEach { answers["gad7_$it"] = 3 }

        val phqResult = AssessmentScoringEngine.scoreSectionOrNull(1L, phqSection, answers, 100L)
        assertNotNull(phqResult)
        assertEquals(PsychometricTestType.PHQ_9, phqResult!!.testType)
        assertEquals(18, phqResult.score.points)
        assertEquals(27, phqResult.score.max)
        assertEquals(100L, phqResult.sourceAssignmentId)

        val gadResult = AssessmentScoringEngine.scoreSectionOrNull(1L, gadSection, answers, 100L)
        assertNotNull(gadResult)
        assertEquals(PsychometricTestType.GAD_7, gadResult!!.testType)
        assertEquals(21, gadResult.score.points)
        assertEquals(21, gadResult.score.max)

        val demoResult = AssessmentScoringEngine.scoreSectionOrNull(1L, demoSection, answers, 100L)
        assertNull(demoResult)
    }

    @Test
    fun `scoreSectionOrNull binary-scores GHQ_12 and sums ASRS items 1-18 only`() {
        val ghqSection = AssessmentSection(
            code = "ghq_12_section",
            title = "GHQ-12",
            orderNum = 1,
            questions = (1..12).map { i ->
                AssessmentQuestion(
                    code = "ghq_$i", text = "Q$i", orderNum = i,
                    optionGroup = AssessmentOptionGroup("FOUR_POINT", (0..3).map { AssessmentOption(it, "$it") })
                )
            }
        )
        val ghqAnswers = (1..12).associate { "ghq_$it" to (if (it <= 5) 2 else 0) }
        val ghqResult = AssessmentScoringEngine.scoreSectionOrNull(1L, ghqSection, ghqAnswers, 100L)
        assertNotNull(ghqResult)
        assertEquals(PsychometricTestType.GHQ_12, ghqResult!!.testType)
        assertEquals(5, ghqResult.score.points)
        assertEquals(12, ghqResult.score.max)

        val asrsSection = AssessmentSection(
            code = "adhd",
            title = "ASRS",
            orderNum = 2,
            questions = (1..19).map { i ->
                AssessmentQuestion(
                    code = "adhd_$i", text = "Q$i", orderNum = i,
                    optionGroup = AssessmentOptionGroup("ADHD_OPTIONS", (0..4).map { AssessmentOption(it, "$it") })
                )
            }
        )
        val asrsAnswers = (1..9).associate { "adhd_$it" to 4 } +
            (10..18).associate { "adhd_$it" to 1 } + mapOf("adhd_19" to 4)
        val asrsResult = AssessmentScoringEngine.scoreSectionOrNull(1L, asrsSection, asrsAnswers, 100L)
        assertNotNull(asrsResult)
        assertEquals(PsychometricTestType.ASRS, asrsResult!!.testType)
        assertEquals(45, asrsResult.score.points)
        assertEquals(72, asrsResult.score.max)
    }

    @Test
    fun `validateAnswers should pass when all questions are answered exactly`() {
        val scale = AssessmentScale(
            batteryCode = "TEST", title = "Test", duration = "", orderNum = 1,
            sections = listOf(AssessmentSection(code = "S1", title = "S1", orderNum = 1, questions = listOf(
                AssessmentQuestion(code = "Q1", text = "Q1", orderNum = 1),
                AssessmentQuestion(code = "Q2", text = "Q2", orderNum = 2)
            )))
        )
        val answers = mapOf("Q1" to 1, "Q2" to 2)
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(scale, answers) }
    }

    @Test
    fun `validateAnswers should throw exception when a question is missing`() {
        val scale = AssessmentScale(
            batteryCode = "TEST", title = "Test", duration = "", orderNum = 1,
            sections = listOf(AssessmentSection(code = "S1", title = "S1", orderNum = 1, questions = listOf(
                AssessmentQuestion(code = "Q1", text = "Q1", orderNum = 1),
                AssessmentQuestion(code = "Q2", text = "Q2", orderNum = 2)
            )))
        )
        val answers = mapOf("Q1" to 1)
        val exception = assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(scale, answers)
        }
        assertEquals(listOf("Q2"), exception.missingKeys)
        assertTrue(exception.invalidKeys.isEmpty())
    }

    @Test
    fun `validateAnswers should throw exception when invalid questions are provided`() {
        val scale = AssessmentScale(
            batteryCode = "TEST", title = "Test", duration = "", orderNum = 1,
            sections = listOf(AssessmentSection(code = "S1", title = "S1", orderNum = 1, questions = listOf(
                AssessmentQuestion(code = "Q1", text = "Q1", orderNum = 1)
            )))
        )
        val answers = mapOf("Q1" to 1, "Q2" to 2)
        val exception = assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(scale, answers)
        }
        assertTrue(exception.missingKeys.isEmpty())
        assertEquals(listOf("Q2"), exception.invalidKeys)
    }

    @Test
    fun `scoreSectionOrNull and scoreLsasDetails score LSAS_SR 48 items and CSE 19 items with catalog parity`() {
        val catalogLoader = AssessmentCatalogLoader().apply { init() }
        val scaleRepo = AssessmentScaleRepositoryAdapter(catalogLoader).apply { init() }

        val catalogCodes = scaleRepo.findAll().map { it.batteryCode }
        assertTrue(catalogCodes.contains("lsas_sr"), "Catalog repository should include lsas_sr")
        assertTrue(catalogCodes.contains("comm_self_efficacy"), "Catalog repository should include comm_self_efficacy")

        val lsasScale = scaleRepo.findByBatteryCode("lsas_sr").orElseThrow()
        assertEquals(48, lsasScale.totalQuestions)

        // Build answers with fear=20 (first 20 fear items = 1, rest 0) and avoidance=19 (first 19 avoidance items = 1, rest 0)
        val lsasAnswers = mutableMapOf<String, Any>()
        for (i in 1..24) {
            lsasAnswers["lsas_%02d_fear".format(i)] = if (i <= 20) 1 else 0
            lsasAnswers["lsas_%02d_avoidance".format(i)] = if (i <= 19) 1 else 0
        }
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(lsasScale, lsasAnswers) }

        val lsasTest = AssessmentScoringEngine.scoreSectionOrNull(1L, lsasScale.sections.first(), lsasAnswers, 200L)
        assertNotNull(lsasTest)
        assertEquals(PsychometricTestType.LSAS_SR, lsasTest!!.testType)
        assertEquals(39, lsasTest.score.points)
        assertEquals(144, lsasTest.score.max)

        val lsasDetails = AssessmentScoringEngine.scoreLsasDetails(lsasAnswers)
        assertEquals(20, lsasDetails.fearScore)
        assertEquals(19, lsasDetails.avoidanceScore)
        assertEquals(39, lsasDetails.totalScore)
        assertTrue(lsasDetails.meetsThreshold38)

        val belowThresholdAnswers = lsasAnswers.toMutableMap().apply { put("lsas_20_fear", 0); put("lsas_19_avoidance", 0) }
        val belowDetails = AssessmentScoringEngine.scoreLsasDetails(belowThresholdAnswers)
        assertEquals(37, belowDetails.totalScore)
        assertFalse(belowDetails.meetsThreshold38)

        val cseScale = scaleRepo.findByBatteryCode("comm_self_efficacy").orElseThrow()
        assertEquals(19, cseScale.totalQuestions)
        val cseAnswers = (1..19).associate { "cse_%02d".format(it) to 5 }
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(cseScale, cseAnswers) }

        val cseTest = AssessmentScoringEngine.scoreSectionOrNull(1L, cseScale.sections.first(), cseAnswers, 201L)
        assertNotNull(cseTest)
        assertEquals(PsychometricTestType.COMM_SELF_EFFICACY, cseTest!!.testType)
        assertEquals(95, cseTest.score.points)
        assertEquals(133, cseTest.score.max)

        // Ensure zero ThreeTierScreeningEvaluator collisions
        val evaluator = ThreeTierScreeningEvaluator()
        val screening = evaluator.screen(lsasAnswers + cseAnswers, "20240002")
        assertEquals(ThreeTierScreeningEvaluator.DangerLevel.LOW, screening.dangerLevel)
        assertFalse(screening.layer2Positive)
        assertEquals(0, screening.ghq12BinaryTotal)
        assertEquals(0, screening.otherRiskFactorCount)

        // Verify existing 1-based ordinal stability (1..13 unchanged, new types at 14..16)
        assertEquals(0, PsychometricTestType.PHQ_9.ordinal)
        assertEquals(12, PsychometricTestType.ASRS.ordinal)
        assertEquals(13, PsychometricTestType.LSAS_SR.ordinal)
        assertEquals(14, PsychometricTestType.COMM_SELF_EFFICACY.ordinal)
        assertEquals(15, PsychometricTestType.BFNE_12.ordinal)
    }

    @Test
    fun `BFNE_12 scores forward and reverse items accurately and enforces no-proration incomplete rule`() {
        val catalogLoader = AssessmentCatalogLoader().apply { init() }
        val scaleRepo = AssessmentScaleRepositoryAdapter(catalogLoader).apply { init() }
        val bfneScale = scaleRepo.findByBatteryCode("bfne_12").orElseThrow()
        assertEquals(12, bfneScale.totalQuestions)
        val section = bfneScale.sections.first()
        val reverseItems = setOf("bfne_02", "bfne_04", "bfne_07", "bfne_10")

        // All 1s: 8 * 1 + 4 * (6 - 1) = 8 + 20 = 28
        val allOnes = (1..12).associate { "bfne_%02d".format(it) to 1 }
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(bfneScale, allOnes) }
        val onesDetails = AssessmentScoringEngine.scoreBfneDetails(allOnes)
        assertTrue(onesDetails.isComplete)
        assertEquals(12, onesDetails.answeredCount)
        assertEquals(28, onesDetails.totalScore)
        val onesTest = AssessmentScoringEngine.scoreSectionOrNull(1L, section, allOnes, 300L)
        assertNotNull(onesTest)
        assertEquals(PsychometricTestType.BFNE_12, onesTest!!.testType)
        assertEquals(28, onesTest.score.points)
        assertEquals(60, onesTest.score.max)
        assertEquals(300L, onesTest.sourceAssignmentId)

        // Minimum possible score: reverse(2,4,7,10)=5, rest=1 -> 8*1 + 4*1 = 12
        val minAnswers = (1..12).associate { i ->
            val key = "bfne_%02d".format(i)
            key to if (key in reverseItems) 5 else 1
        }
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(bfneScale, minAnswers) }
        assertEquals(12, AssessmentScoringEngine.scoreBfneDetails(minAnswers).totalScore)
        assertEquals(12, AssessmentScoringEngine.scoreSectionOrNull(1L, section, minAnswers, 301L)!!.score.points)

        // Maximum possible score: reverse(2,4,7,10)=1, rest=5 -> 8*5 + 4*5 = 60
        val maxAnswers = (1..12).associate { i ->
            val key = "bfne_%02d".format(i)
            key to if (key in reverseItems) 1 else 5
        }
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(bfneScale, maxAnswers) }
        assertEquals(60, AssessmentScoringEngine.scoreBfneDetails(maxAnswers).totalScore)
        assertEquals(60, AssessmentScoringEngine.scoreSectionOrNull(1L, section, maxAnswers, 302L)!!.score.points)

        // Missing 1 item: allowed by validateAnswers, NO proration, scoreSectionOrNull returns null
        val missingOne = (1..11).associate { "bfne_%02d".format(it) to 3 }
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(bfneScale, missingOne) }
        val incompleteDetails = AssessmentScoringEngine.scoreBfneDetails(missingOne)
        assertFalse(incompleteDetails.isComplete)
        assertEquals(11, incompleteDetails.answeredCount)
        assertNull(incompleteDetails.totalScore)
        assertNull(AssessmentScoringEngine.scoreSectionOrNull(1L, section, missingOne, 303L))

        // Out-of-range (0, 6), decimal (2.5), and invalid question codes are rejected
        val invalidZero = allOnes.toMutableMap<String, Any>().apply { put("bfne_01", 0) }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(bfneScale, invalidZero)
        }
        val invalidSix = allOnes.toMutableMap<String, Any>().apply { put("bfne_03", 6) }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(bfneScale, invalidSix)
        }
        val invalidDecimal = allOnes.toMutableMap<String, Any>().apply { put("bfne_05", 2.5) }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(bfneScale, invalidDecimal)
        }
        val invalidDecimalStr = allOnes.toMutableMap<String, Any>().apply { put("bfne_05", "2.5") }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(bfneScale, invalidDecimalStr)
        }
        val invalidKey = allOnes.toMutableMap<String, Any>().apply { put("bfne_13", 3) }
        val keyEx = assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(bfneScale, invalidKey)
        }
        assertEquals(listOf("bfne_13"), keyEx.invalidKeys)
        assertTrue(keyEx.missingKeys.isEmpty())

        // Zero ThreeTierScreeningEvaluator collisions
        val evaluator = ThreeTierScreeningEvaluator()
        val screening = evaluator.screen(allOnes, "20240099")
        assertEquals(ThreeTierScreeningEvaluator.DangerLevel.LOW, screening.dangerLevel)
        assertFalse(screening.layer2Positive)
        assertEquals(0, screening.ghq12BinaryTotal)
        assertEquals(0, screening.otherRiskFactorCount)
    }

    @Test
    fun `BASE7 allows empty or partial answers, rejects mutually exclusive pairs, and detects therapy review`() {
        val catalogLoader = AssessmentCatalogLoader().apply { init() }
        val base7 = catalogLoader.getScaleDetail("trial_baseline_covariates")!!

        // Empty and partial answers allowed
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(base7, emptyMap()) }
        assertDoesNotThrow {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("distress" to 0, "impact" to 10))
        }
        assertDoesNotThrow {
            AssessmentScoringEngine.validateAnswers(
                base7,
                mapOf(
                    "distress" to 4,
                    "impact" to 6,
                    "willingness" to 8,
                    "expectancy" to 7,
                    "preference" to "互动对话",
                    "prior_tool" to "没有",
                    "current_help" to listOf("心理治疗", "一般心理咨询")
                )
            )
        }

        // Single exclusive option allowed
        assertDoesNotThrow {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("current_help" to listOf("没有")))
        }
        assertDoesNotThrow {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("current_help" to listOf("不愿回答")))
        }

        // Mutual exclusivity violations rejected
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("current_help" to listOf("心理治疗", "没有")))
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("current_help" to listOf("没有", "不愿回答")))
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("current_help" to listOf("一般心理咨询", "不愿回答")))
        }

        // Out-of-range / decimal scale values rejected
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("distress" to -1))
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("impact" to 11))
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("willingness" to 5.5))
        }

        // Invalid single-choice option rejected
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("preference" to "未知选项"))
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("prior_tool" to "偶尔"))
        }

        // Unknown key rejected
        val unknownEx = assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(base7, mapOf("trial_cov_age" to 20))
        }
        assertEquals(listOf("trial_cov_age"), unknownEx.invalidKeys)

        // Therapy review helper
        assertTrue(
            AssessmentScoringEngine.base7RequiresTherapyReview(mapOf("current_help" to listOf("心理治疗")))
        )
        assertTrue(
            AssessmentScoringEngine.base7RequiresTherapyReview(mapOf("current_help" to listOf("一般心理咨询", "心理治疗")))
        )
        assertFalse(
            AssessmentScoringEngine.base7RequiresTherapyReview(mapOf("current_help" to listOf("一般心理咨询")))
        )
        assertFalse(AssessmentScoringEngine.base7RequiresTherapyReview(mapOf("current_help" to listOf("没有"))))
        assertFalse(AssessmentScoringEngine.base7RequiresTherapyReview(emptyMap()))
    }

    @Test
    fun `EXIT validates 3-row matrix_single separately, allows blank comment, and rejects comment over 2000 chars`() {
        val catalogLoader = AssessmentCatalogLoader().apply { init() }
        val exitScale = catalogLoader.getScaleDetail("trial_endpoint_feedback")!!

        // Empty submission allowed
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(exitScale, emptyMap()) }

        // Distinct statuses across all 3 rows, blank comment allowed
        val validExit = mapOf(
            "acceptability" to 8,
            "other_tool" to "否",
            "support_change" to mapOf(
                "counsel" to "继续且未变",
                "therapy" to "新增或改变",
                "medicine" to "未用"
            ),
            "comment" to ""
        )
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(exitScale, validExit) }

        // Flat matrix keys also accepted
        val validFlatExit = mapOf(
            "support_change_counsel" to "停止",
            "support_change_therapy" to "不愿回答",
            "support_change_medicine" to "未用"
        )
        assertDoesNotThrow { AssessmentScoringEngine.validateAnswers(exitScale, validFlatExit) }

        // Max length comment (2000 chars) allowed, 2001 rejected
        assertDoesNotThrow {
            AssessmentScoringEngine.validateAnswers(exitScale, mapOf("comment" to "a".repeat(2000)))
        }
        val tooLongEx = assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(exitScale, mapOf("comment" to "a".repeat(2001)))
        }
        assertTrue("comment" in tooLongEx.invalidKeys)

        // Invalid matrix row key / invalid row option rejected
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(
                exitScale,
                mapOf("support_change" to mapOf("unknown_row" to "未用"))
            )
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(
                exitScale,
                mapOf("support_change" to mapOf("counsel" to "无效状态"))
            )
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(
                exitScale,
                mapOf("support_change_medicine" to "无效状态")
            )
        }

        // Invalid acceptability / other_tool rejected
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(exitScale, mapOf("acceptability" to 11))
        }
        assertThrows<AssessmentValidationException> {
            AssessmentScoringEngine.validateAnswers(exitScale, mapOf("other_tool" to "也许"))
        }
    }
}


