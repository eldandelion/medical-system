package com.medicalsystem.backend.model

import com.medicalsystem.backend.exception.AssessmentValidationException
import java.time.LocalDate

object AssessmentScoringEngine {

    const val SCALE_BFNE_12 = "bfne_12"
    const val SCALE_POST_SESSION = "post_session"
    const val SCALE_BASE7 = "trial_baseline_covariates"
    const val SCALE_EXIT = "trial_endpoint_feedback"
    const val EXIT_COMMENT_MAX_LENGTH = 2000
    const val BASE7_THERAPY_OPTION = "心理治疗"
    val BASE7_SCALE_FIELDS: List<String> = listOf("distress", "impact", "willingness", "expectancy")
    val BASE7_PREFERENCE_OPTIONS: Set<String> = setOf("互动对话", "阅读材料", "无偏好", "不确定")
    val BASE7_PRIOR_TOOL_OPTIONS: Set<String> = setOf("用过", "没有", "不确定")
    val BASE7_CURRENT_HELP_OPTIONS: Set<String> = setOf(
        "一般心理咨询",
        "心理治疗",
        "相关药物治疗",
        "其他",
        "没有",
        "不愿回答"
    )
    val BASE7_EXCLUSIVE_OPTIONS: Set<String> = setOf("没有", "不愿回答")
    val EXIT_OTHER_TOOL_OPTIONS: Set<String> = setOf("是", "否", "不确定")
    val EXIT_SUPPORT_CHANGE_ROWS: List<String> = listOf("counsel", "therapy", "medicine")
    val EXIT_SUPPORT_CHANGE_FLAT_KEYS: Set<String> = EXIT_SUPPORT_CHANGE_ROWS.map { "support_change_$it" }.toSet()
    val EXIT_SUPPORT_CHANGE_OPTIONS: Set<String> = setOf(
        "未用",
        "继续且未变",
        "新增或改变",
        "停止",
        "不愿回答"
    )
    const val POST_SESSION_EXCLUSIVE_NONE = "没有"
    val POST_SESSION_DIFFICULTY_OPTIONS: Set<String> = setOf(
        "没有",
        "紧张或受挫",
        "文字难懂",
        "等待或卡顿",
        "内容不合适",
        "难以坚持",
        "其他"
    )
    val BFNE_ITEM_CODES: List<String> = (1..12).map { "bfne_%02d".format(it) }
    val BFNE_REVERSE_ITEM_CODES: Set<String> = setOf("bfne_02", "bfne_04", "bfne_07", "bfne_10")

    fun validateAnswers(scale: AssessmentScale, answers: Map<String, Any>) {
        val normalizedAnswerKeys = answers.keys.filterNot { it.startsWith("__note_") }.toSet()

        if (scale.batteryCode.equals(SCALE_POST_SESSION, ignoreCase = true)) {
            validatePostSessionAnswers(scale, answers, normalizedAnswerKeys)
            return
        }

        if (scale.batteryCode.equals(SCALE_BASE7, ignoreCase = true)) {
            validateBase7Answers(scale, answers, normalizedAnswerKeys)
            return
        }

        if (scale.batteryCode.equals(SCALE_EXIT, ignoreCase = true)) {
            validateExitAnswers(scale, answers, normalizedAnswerKeys)
            return
        }

        val invalidQuestionCodes = normalizedAnswerKeys - scale.allQuestionCodes

        if (scale.batteryCode.equals(SCALE_BFNE_12, ignoreCase = true)) {
            val invalidValueCodes = normalizedAnswerKeys
                .filter { it in scale.allQuestionCodes }
                .filter { key ->
                    val parsed = parseStrictLikertInt(answers[key])
                    parsed == null || parsed !in 1..5
                }
            val allInvalid = (invalidQuestionCodes + invalidValueCodes).distinct()
            if (allInvalid.isNotEmpty()) {
                throw AssessmentValidationException(
                    missingKeys = emptyList(),
                    invalidKeys = allInvalid
                )
            }
            return
        }

        val missingQuestionCodes = scale.allQuestionCodes - normalizedAnswerKeys

        if (missingQuestionCodes.isNotEmpty() || invalidQuestionCodes.isNotEmpty()) {
            throw AssessmentValidationException(
                missingKeys = missingQuestionCodes.toList(),
                invalidKeys = invalidQuestionCodes.toList()
            )
        }
    }

    fun resolveTestType(sectionCode: String): PsychometricTestType? {
        return when (sectionCode.lowercase().trim()) {
            "phq_9", "phq9", "phq9_survey" -> PsychometricTestType.PHQ_9
            "gad_7", "gad7", "gad7_survey" -> PsychometricTestType.GAD_7
            "bdi_ii", "bdiii" -> PsychometricTestType.BDI_II
            "bai" -> PsychometricTestType.BAI
            "psqi", "psqi_survey" -> PsychometricTestType.PSQI
            "iss", "isi", "isi_survey" -> PsychometricTestType.ISS
            "ess" -> PsychometricTestType.ESS
            "scl_90", "scl90", "scl90_survey" -> PsychometricTestType.SCL_90
            "apq_9_father" -> PsychometricTestType.APQ_9_FATHER
            "apq_9_mother" -> PsychometricTestType.APQ_9_MOTHER
            "sleep_disorder" -> PsychometricTestType.SLEEP_DISORDER
            "ghq_12_section", "ghq_12", "ghq12" -> PsychometricTestType.GHQ_12
            "adhd", "asrs" -> PsychometricTestType.ASRS
            "lsas_sr", "lsas" -> PsychometricTestType.LSAS_SR
            "comm_self_efficacy", "cse" -> PsychometricTestType.COMM_SELF_EFFICACY
            SCALE_BFNE_12, "bfne12", "bfne" -> PsychometricTestType.BFNE_12
            else -> runCatching { PsychometricTestType.valueOf(sectionCode.uppercase()) }.getOrNull()
        }
    }

    fun scoreSectionOrNull(
        studentId: Long,
        section: AssessmentSection,
        answers: Map<String, Any>,
        assignmentId: Long? = null
    ): PsychometricTest? {
        val testType = resolveTestType(section.code) ?: return null
        if (testType == PsychometricTestType.BFNE_12) {
            val details = scoreBfneDetails(answers)
            val totalScore = details.totalScore ?: return null
            if (!details.isComplete) return null
            return PsychometricTest(
                studentId = studentId,
                testType = testType,
                score = Score(points = totalScore, max = 60),
                testDate = LocalDate.now(),
                sourceAssignmentId = assignmentId
            )
        }
        return buildPsychometricTest(studentId, testType, section, answers, assignmentId)
    }

    fun scoreSection(
        studentId: Long,
        section: AssessmentSection,
        answers: Map<String, Any>,
        assignmentId: Long? = null
    ): PsychometricTest {
        val testType = resolveTestType(section.code) ?: PsychometricTestType.PHQ_9
        return buildPsychometricTest(studentId, testType, section, answers, assignmentId)
    }

    private fun buildPsychometricTest(
        studentId: Long,
        testType: PsychometricTestType,
        section: AssessmentSection,
        answers: Map<String, Any>,
        assignmentId: Long?
    ): PsychometricTest {
        // GHQ-12 采用二分计分（选第3、4项记1分、第1、2项记0分，总分0-12），
        // ASRS 总分只累加第1-18题（AD+HD，0-72），不含第19题童年表现。
        // 两者均与通用求和不同，单独处理。
        when (testType) {
            PsychometricTestType.GHQ_12 -> {
                val total = section.questions.count { q -> answerToInt(answers[q.code]) >= 2 }
                return PsychometricTest(
                    studentId = studentId,
                    testType = testType,
                    score = Score(points = total, max = section.questions.size),
                    testDate = LocalDate.now(),
                    sourceAssignmentId = assignmentId
                )
            }
            PsychometricTestType.ASRS -> {
                val asrsQuestions = section.questions.filter { it.orderNum in 1..18 }
                val total = asrsQuestions.sumOf { q -> answerToInt(answers[q.code]).coerceAtLeast(0) }
                val max = asrsQuestions.size * 4
                return PsychometricTest(
                    studentId = studentId,
                    testType = testType,
                    score = Score(points = total, max = max),
                    testDate = LocalDate.now(),
                    sourceAssignmentId = assignmentId
                )
            }
            PsychometricTestType.BFNE_12 -> {
                val details = scoreBfneDetails(answers)
                val totalScore = details.totalScore
                    ?: throw IllegalStateException("Cannot build BFNE_12 PsychometricTest without complete answers")
                return PsychometricTest(
                    studentId = studentId,
                    testType = testType,
                    score = Score(points = totalScore, max = 60),
                    testDate = LocalDate.now(),
                    sourceAssignmentId = assignmentId
                )
            }
            else -> Unit
        }

        var totalPoints = 0
        var totalMax = 0

        for (question in section.questions) {
            val ansPoints = answerToInt(answers[question.code]).coerceAtLeast(0)
            totalPoints += ansPoints

            val qMax = question.effectiveOptions
                .mapNotNull { opt ->
                    when (val v = opt.value) {
                        is Number -> v.toInt()
                        is String -> v.toIntOrNull()
                        else -> null
                    }
                }
                .maxOrNull()
                ?: question.max?.toInt()
                ?: 0
            totalMax += qMax.coerceAtLeast(0)
        }

        val safeMax = totalMax.coerceAtLeast(totalPoints)

        return PsychometricTest(
            studentId = studentId,
            testType = testType,
            score = Score(points = totalPoints, max = safeMax),
            testDate = LocalDate.now(),
            sourceAssignmentId = assignmentId
        )
    }

    data class LsasDetails(
        val fearScore: Int,
        val avoidanceScore: Int,
        val totalScore: Int,
        val meetsThreshold38: Boolean
    )

    fun scoreLsasDetails(answers: Map<String, Any>): LsasDetails {
        val fearScore = (1..24).sumOf { i ->
            val key = "lsas_%02d_fear".format(i)
            answerToInt(answers[key]).coerceIn(0, 3)
        }
        val avoidanceScore = (1..24).sumOf { i ->
            val key = "lsas_%02d_avoidance".format(i)
            answerToInt(answers[key]).coerceIn(0, 3)
        }
        val totalScore = fearScore + avoidanceScore
        return LsasDetails(
            fearScore = fearScore,
            avoidanceScore = avoidanceScore,
            totalScore = totalScore,
            meetsThreshold38 = totalScore >= 38
        )
    }

    data class BfneDetails(
        val totalScore: Int?,
        val answeredCount: Int,
        val isComplete: Boolean,
        val reverseItemCodes: Set<String> = BFNE_REVERSE_ITEM_CODES
    )

    fun scoreBfneDetails(answers: Map<String, Any>): BfneDetails {
        val validValues = BFNE_ITEM_CODES.mapNotNull { key ->
            val raw = answers[key] ?: return@mapNotNull null
            val parsed = parseStrictLikertInt(raw)?.takeIf { it in 1..5 } ?: return@mapNotNull null
            key to parsed
        }
        val isComplete = validValues.size == BFNE_ITEM_CODES.size
        val totalScore = if (isComplete) {
            validValues.sumOf { (key, raw) ->
                if (key in BFNE_REVERSE_ITEM_CODES) 6 - raw else raw
            }
        } else {
            null
        }
        return BfneDetails(
            totalScore = totalScore,
            answeredCount = validValues.size,
            isComplete = isComplete
        )
    }

    fun base7RequiresTherapyReview(answers: Map<String, Any?>): Boolean {
        val currentHelp = answers["current_help"] as? Collection<*> ?: return false
        return currentHelp.any { it == BASE7_THERAPY_OPTION }
    }

    fun validateBase7Answers(
        scale: AssessmentScale,
        answers: Map<String, Any>,
        normalizedAnswerKeys: Set<String> = answers.keys.filterNot { it.startsWith("__note_") }.toSet()
    ) {
        val invalidKeys = mutableListOf<String>()
        invalidKeys.addAll(normalizedAnswerKeys - scale.allQuestionCodes)

        for (scaleField in BASE7_SCALE_FIELDS) {
            val raw = answers[scaleField] ?: continue
            val parsed = parseStrictLikertInt(raw)
            if (parsed == null || parsed !in 0..10) {
                invalidKeys.add(scaleField)
            }
        }

        answers["preference"]?.let { raw ->
            if (raw !is String || raw !in BASE7_PREFERENCE_OPTIONS) {
                invalidKeys.add("preference")
            }
        }

        answers["prior_tool"]?.let { raw ->
            if (raw !is String || raw !in BASE7_PRIOR_TOOL_OPTIONS) {
                invalidKeys.add("prior_tool")
            }
        }

        answers["current_help"]?.let { raw ->
            if (raw !is Collection<*>) {
                invalidKeys.add("current_help")
            } else {
                val selected = raw.mapNotNull { it as? String }
                val hasInvalidElement = selected.size != raw.size ||
                    selected.any { it !in BASE7_CURRENT_HELP_OPTIONS }
                val hasExclusive = selected.any { it in BASE7_EXCLUSIVE_OPTIONS }
                val violatesExclusivity = hasExclusive && selected.size > 1
                if (hasInvalidElement || violatesExclusivity) {
                    invalidKeys.add("current_help")
                }
            }
        }

        if (invalidKeys.isNotEmpty()) {
            throw AssessmentValidationException(
                missingKeys = emptyList(),
                invalidKeys = invalidKeys.distinct()
            )
        }
    }

    fun validateExitAnswers(
        scale: AssessmentScale,
        answers: Map<String, Any>,
        normalizedAnswerKeys: Set<String> = answers.keys.filterNot { it.startsWith("__note_") }.toSet()
    ) {
        val allowedKeys = scale.allQuestionCodes + EXIT_SUPPORT_CHANGE_FLAT_KEYS
        val invalidKeys = mutableListOf<String>()
        invalidKeys.addAll(normalizedAnswerKeys - allowedKeys)

        answers["acceptability"]?.let { raw ->
            val parsed = parseStrictLikertInt(raw)
            if (parsed == null || parsed !in 0..10) {
                invalidKeys.add("acceptability")
            }
        }

        answers["other_tool"]?.let { raw ->
            if (raw !is String || raw !in EXIT_OTHER_TOOL_OPTIONS) {
                invalidKeys.add("other_tool")
            }
        }

        answers["support_change"]?.let { raw ->
            if (raw !is Map<*, *>) {
                invalidKeys.add("support_change")
            } else {
                for ((rowKey, rowVal) in raw.entries) {
                    val keyStr = rowKey as? String
                    if (keyStr == null || keyStr !in EXIT_SUPPORT_CHANGE_ROWS) {
                        invalidKeys.add("support_change")
                        continue
                    }
                    if (rowVal != null && (rowVal !is String || rowVal !in EXIT_SUPPORT_CHANGE_OPTIONS)) {
                        invalidKeys.add("support_change.$keyStr")
                    }
                }
            }
        }

        for (flatKey in EXIT_SUPPORT_CHANGE_FLAT_KEYS) {
            val raw = answers[flatKey] ?: continue
            if (raw !is String || raw !in EXIT_SUPPORT_CHANGE_OPTIONS) {
                invalidKeys.add(flatKey)
            }
        }

        answers["comment"]?.let { raw ->
            if (raw !is String || raw.length > EXIT_COMMENT_MAX_LENGTH) {
                invalidKeys.add("comment")
            }
        }

        if (invalidKeys.isNotEmpty()) {
            throw AssessmentValidationException(
                missingKeys = emptyList(),
                invalidKeys = invalidKeys.distinct()
            )
        }
    }

    private fun validatePostSessionAnswers(
        scale: AssessmentScale,
        answers: Map<String, Any>,
        normalizedAnswerKeys: Set<String>
    ) {
        val allowedKeys = scale.allQuestionCodes + "difficulty_other"
        val invalidKeys = mutableListOf<String>()
        invalidKeys.addAll(normalizedAnswerKeys - allowedKeys)

        for (scaleField in listOf("mood_now", "burden")) {
            val raw = answers[scaleField] ?: continue
            val parsed = parseStrictLikertInt(raw)
            if (parsed == null || parsed !in 0..10) {
                invalidKeys.add(scaleField)
            }
        }

        val difficultyRaw = answers["difficulty"]
        if (difficultyRaw != null) {
            if (difficultyRaw !is Collection<*>) {
                invalidKeys.add("difficulty")
            } else {
                val selected = difficultyRaw.mapNotNull { it as? String }
                val hasInvalidElement = selected.size != difficultyRaw.size ||
                    selected.any { it !in POST_SESSION_DIFFICULTY_OPTIONS }
                val violatesExclusiveNone = POST_SESSION_EXCLUSIVE_NONE in selected && selected.size > 1
                if (hasInvalidElement || violatesExclusiveNone) {
                    invalidKeys.add("difficulty")
                }
            }
        }

        val difficultyOther = answers["difficulty_other"]
        if (difficultyOther != null && difficultyOther !is String) {
            invalidKeys.add("difficulty_other")
        }

        if (invalidKeys.isNotEmpty()) {
            throw AssessmentValidationException(
                missingKeys = emptyList(),
                invalidKeys = invalidKeys.distinct()
            )
        }
    }

    private fun parseStrictLikertInt(rawAns: Any?): Int? = when (rawAns) {
        is Int -> rawAns
        is Long -> if (rawAns in Int.MIN_VALUE..Int.MAX_VALUE) rawAns.toInt() else null
        is Short -> rawAns.toInt()
        is Byte -> rawAns.toInt()
        is String -> rawAns.trim().toIntOrNull()
        else -> null
    }

    private fun answerToInt(rawAns: Any?): Int = when (rawAns) {
        is Number -> rawAns.toInt()
        is String -> rawAns.toIntOrNull() ?: 0
        else -> 0
    }
}
