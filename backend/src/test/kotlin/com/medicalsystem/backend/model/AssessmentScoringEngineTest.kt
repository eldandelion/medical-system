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

        // Verify existing 1-based ordinal stability (1..13 unchanged, new types at 14..15)
        assertEquals(0, PsychometricTestType.PHQ_9.ordinal)
        assertEquals(12, PsychometricTestType.ASRS.ordinal)
        assertEquals(13, PsychometricTestType.LSAS_SR.ordinal)
        assertEquals(14, PsychometricTestType.COMM_SELF_EFFICACY.ordinal)
    }
}


