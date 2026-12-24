package com.medicalsystem.backend.config

import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class AssessmentCatalogLoaderTest {

    private lateinit var catalogLoader: AssessmentCatalogLoader

    @BeforeEach
    fun setUp() {
        catalogLoader = AssessmentCatalogLoader()
        catalogLoader.init()
    }

    @Test
    fun testLoadComprehensiveSurvey_Success() {
        val catalog = catalogLoader.loadCatalog()

        assertFalse(catalog.isEmpty(), "Catalog should not be empty")
        
        val survey = catalog["comprehensive_student_intake_survey"]
        assertNotNull(survey, "comprehensive_student_intake_survey must exist in catalog")
        assertEquals("中南大学学生心身健康综合调查问卷", survey?.title)
        assertEquals(45, survey?.estimatedMinutes)
        assertFalse(survey?.sections.isNullOrEmpty())
    }

    @Test
    fun testTotalQuestionCountEquals377() {
        val survey = catalogLoader.getScaleDetail("comprehensive_student_intake_survey")
        assertNotNull(survey)
        survey!!

        assertEquals(377, survey.totalQuestions, "Total questions across all 30 subscales must be exactly 377")
        assertEquals(377, survey.questions.size)

        // Contiguous 1..377 ordering
        for (i in survey.questions.indices) {
            assertEquals(i + 1, survey.questions[i].orderNum, "Question at index $i must have orderNum ${i + 1}")
        }
    }

    @Test
    fun testPolymorphicQuestions() {
        val survey = catalogLoader.getScaleDetail("comprehensive_student_intake_survey")
        assertNotNull(survey)
        survey!!

        // 1. Text question (demo_name)
        val nameQ = survey.questions.first { it.code == "demo_name" }
        assertEquals("text", nameQ.type)
        assertEquals("fullName", nameQ.field)
        assertEquals("请输入真实姓名", nameQ.placeholder)

        // 2. Numeric question with unit (G1b_height)
        val heightQ = survey.questions.first { it.code == "G1b_height" }
        assertEquals("number", heightQ.type)
        assertEquals("cm", heightQ.unit)

        // 3. Slider question (G14_1)
        val sliderQ = survey.questions.first { it.code == "G14_1" }
        assertEquals("slider", sliderQ.type)
        assertEquals(1.0, sliderQ.min)
        assertEquals(10.0, sliderQ.max)

        // 4. Option with text input (G7 religion "other")
        val religionQ = survey.questions.first { it.code == "G7" }
        val otherOpt = religionQ.effectiveOptions.first { it.value == "other" }
        assertTrue(otherOpt.hasTextInput)

        // 5. High-risk suicide triage question (ghq_22)
        val suicideQ = survey.questions.first { it.code == "ghq_22" }
        assertEquals("single_choice", suicideQ.type)
        assertEquals(2, suicideQ.effectiveOptions.size)
    }

    @Test
    fun testOptionGroupResolution() {
        val survey = catalogLoader.getScaleDetail("comprehensive_student_intake_survey")
        assertNotNull(survey)
        survey!!

        val phq1 = survey.questions.first { it.code == "phq9_1" }
        assertNotNull(phq1.optionGroup)
        assertEquals("FOUR_POINT_FREQUENCY", phq1.optionGroup?.name)
        assertEquals(4, phq1.effectiveOptions.size)
        assertEquals(0, phq1.effectiveOptions[0].value)
        assertEquals("完全不会", phq1.effectiveOptions[0].label)
    }

    @Test
    fun testReverseIndexLookup() {
        assertEquals("demographics_survey", catalogLoader.lookupScaleCodeForQuestion("demo_name"))
        assertEquals("demographics_survey", catalogLoader.lookupScaleCodeForQuestion("G1"))
        assertEquals("general_health_screener", catalogLoader.lookupScaleCodeForQuestion("ghq_1"))
        assertEquals("general_health_screener", catalogLoader.lookupScaleCodeForQuestion("ghq_22"))
        assertEquals("phq_9", catalogLoader.lookupScaleCodeForQuestion("phq9_1"))
        assertEquals("gad_7", catalogLoader.lookupScaleCodeForQuestion("gad7_1"))
        assertEquals("big_five", catalogLoader.lookupScaleCodeForQuestion("big_five_1"))

        // Purged scales
        assertNull(catalogLoader.lookupScaleCodeForQuestion("scl90_1"))
        assertNull(catalogLoader.lookupScaleCodeForQuestion("psqi_1"))
    }

    @Test
    fun testStandaloneScalesLoadedAndZeroScreeningCollisions() {
        val standaloneCodes = listOf(
            "lsas_sr",
            "comm_self_efficacy",
            "bfne_12",
            "trial_baseline_covariates",
            "trial_post_session_check",
            "post_session",
            "trial_endpoint_feedback"
        )

        val catalogStandalone = catalogLoader.getCatalogStandaloneScales()
        assertEquals(standaloneCodes.toSet(), catalogStandalone.map { it.batteryCode }.toSet())

        val lsas = catalogLoader.getScaleDetail("lsas_sr")
        assertNotNull(lsas)
        lsas!!
        assertEquals(1, lsas.sections.size)
        assertEquals("lsas_sr", lsas.sections.first().code)
        assertEquals(48, lsas.totalQuestions)
        assertEquals("lsas_sr", catalogLoader.lookupScaleCodeForQuestion("lsas_01_fear"))
        assertEquals("lsas_sr", catalogLoader.lookupScaleCodeForQuestion("lsas_24_avoidance"))
        val lsasFearQ = lsas.questions.first { it.code == "lsas_01_fear" }
        assertEquals("LSAS_FEAR_OPTIONS", lsasFearQ.optionGroup?.name)
        assertEquals(listOf(0, 1, 2, 3), lsasFearQ.effectiveOptions.map { it.value })
        val lsasAvoidQ = lsas.questions.first { it.code == "lsas_01_avoidance" }
        assertEquals("LSAS_AVOIDANCE_OPTIONS", lsasAvoidQ.optionGroup?.name)

        val cse = catalogLoader.getScaleDetail("comm_self_efficacy")
        assertNotNull(cse)
        cse!!
        assertEquals(1, cse.sections.size)
        assertEquals("comm_self_efficacy", cse.sections.first().code)
        assertEquals(19, cse.totalQuestions)
        assertEquals("comm_self_efficacy", catalogLoader.lookupScaleCodeForQuestion("cse_01"))
        assertEquals("comm_self_efficacy", catalogLoader.lookupScaleCodeForQuestion("cse_19"))
        val cseQ = cse.questions.first { it.code == "cse_01" }
        assertEquals("SEVEN_POINT_CONFIDENCE_OPTIONS", cseQ.optionGroup?.name)
        assertEquals((1..7).toList(), cseQ.effectiveOptions.map { it.value })

        val bfne = catalogLoader.getScaleDetail("bfne_12")
        assertNotNull(bfne)
        bfne!!
        assertEquals(1, bfne.sections.size)
        assertEquals("bfne_12", bfne.sections.first().code)
        assertEquals(12, bfne.totalQuestions)
        assertTrue(bfne.noPrefill)
        assertEquals("bfne_12", catalogLoader.lookupScaleCodeForQuestion("bfne_01"))
        assertEquals("bfne_12", catalogLoader.lookupScaleCodeForQuestion("bfne_12"))
        val bfneQ = bfne.questions.first { it.code == "bfne_01" }
        assertEquals("BFNE_FIVE_POINT_CHARACTERISTIC", bfneQ.optionGroup?.name)
        assertEquals((1..5).toList(), bfneQ.effectiveOptions.map { it.value })
        assertEquals(
            listOf("完全不符合我", "有一点符合我", "中等程度符合我", "非常符合我", "极其符合我"),
            bfneQ.effectiveOptions.map { it.label }
        )

        val postCheck = catalogLoader.getScaleDetail("trial_post_session_check")
        assertNotNull(postCheck)
        assertEquals("TRIAL_POST_BURDEN_OPTIONS", postCheck!!.questions.first { it.code == "trial_post_burden" }.optionGroup?.name)
        assertEquals("trial_post_session_check", catalogLoader.lookupScaleCodeForQuestion("trial_post_burden"))

        val reservedPattern = Regex("^(ghq_|phq9_|gad7_|nssi_|adhd_).*|^G31$")
        for (scale in catalogStandalone) {
            for (q in scale.questions) {
                assertFalse(
                    reservedPattern.matches(q.code),
                    "Question code ${q.code} in ${scale.batteryCode} collides with ThreeTierScreeningEvaluator"
                )
            }
        }
    }

    @Test
    fun testBase7AndExitCatalogDefinitions() {
        assertEquals("trial_baseline_covariates", catalogLoader.lookupScaleCodeForQuestion("distress"))
        assertEquals("trial_baseline_covariates", catalogLoader.lookupScaleCodeForQuestion("current_help"))
        assertEquals("trial_endpoint_feedback", catalogLoader.lookupScaleCodeForQuestion("acceptability"))
        assertEquals("trial_endpoint_feedback", catalogLoader.lookupScaleCodeForQuestion("support_change"))

        val base7 = catalogLoader.getScaleDetail("trial_baseline_covariates")
        assertNotNull(base7)
        base7!!
        assertTrue(base7.noPrefill)
        assertEquals(7, base7.totalQuestions)
        assertEquals(
            listOf("distress", "impact", "willingness", "expectancy", "preference", "prior_tool", "current_help"),
            base7.questions.map { it.code }
        )
        assertEquals(
            listOf("slider", "slider", "slider", "slider", "single_choice", "single_choice", "multiple_choice"),
            base7.questions.map { it.type }
        )
        assertTrue(base7.questions.all { !it.required })
        val currentHelpQ = base7.questions.first { it.code == "current_help" }
        assertEquals(listOf("没有", "不愿回答"), currentHelpQ.exclusiveOptions)
        assertEquals(
            listOf("一般心理咨询", "心理治疗", "相关药物治疗", "其他", "没有", "不愿回答"),
            currentHelpQ.effectiveOptions.map { it.label }
        )

        val exitScale = catalogLoader.getScaleDetail("trial_endpoint_feedback")
        assertNotNull(exitScale)
        exitScale!!
        assertTrue(exitScale.noPrefill)
        assertEquals(4, exitScale.totalQuestions)
        assertEquals(
            listOf("acceptability", "other_tool", "support_change", "comment"),
            exitScale.questions.map { it.code }
        )
        assertEquals(
            listOf("slider", "single_choice", "matrix_single", "text"),
            exitScale.questions.map { it.type }
        )
        assertTrue(exitScale.questions.all { !it.required })
        val supportChangeQ = exitScale.questions.first { it.code == "support_change" }
        assertEquals("matrix_single", supportChangeQ.type)
        assertEquals(
            listOf("counsel", "therapy", "medicine"),
            supportChangeQ.matrixRows?.map { it.key }
        )
        assertEquals(
            listOf("未用", "继续且未变", "新增或改变", "停止", "不愿回答"),
            supportChangeQ.effectiveOptions.map { it.label }
        )
        val commentQ = exitScale.questions.first { it.code == "comment" }
        assertEquals("text", commentQ.type)
        assertTrue(commentQ.multiline)
    }
}
