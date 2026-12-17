package com.medicalsystem.backend.model

/**
 * Official MIST daily-monitoring questionnaire content (4 items, PROTOCOL_20261207_v1).
 *
 * Item wording is VERBATIM from the source protocol document and MUST NOT be reworded.
 * Version marker [MEASURE_VERSION] traces this exact content set; bump it when the
 * protocol changes.
 */
object DailyShortMeasureContent {

    /** Version marker for the 2026-12-07 4-item protocol content set. */
    const val MEASURE_VERSION = "PROTOCOL_20261207_v1"

    enum class DailyMeasureItemType { NRS_0_10, BOOLEAN_CHOICE }

    data class DailyMeasureItem(
        val id: String,
        /** Scope prefix of the item stem (此刻 / 今天 / 今天 · 若有机会). */
        val scope: String,
        /** Verbatim item stem. */
        val prompt: String,
        val type: DailyMeasureItemType,
        val min: Int,
        val max: Int,
        /** Display options/anchors, ordered by value. */
        val anchors: List<String>,
        /** Optional client-side display condition (e.g. "q2 == true"). */
        val conditionalOn: String? = null
    )

    val ITEMS: List<DailyMeasureItem> = listOf(
        DailyMeasureItem(
            id = "q1",
            scope = "此刻",
            prompt = "今天此时此刻，你的总体心情怎么样？请从 0–10 中选择一个数字。",
            type = DailyMeasureItemType.NRS_0_10,
            min = 0,
            max = 10,
            anchors = listOf("0=很差", "10=很好")
        ),
        DailyMeasureItem(
            id = "q2",
            scope = "今天",
            prompt = "今天你是否有与真人交往或开口沟通的机会？",
            type = DailyMeasureItemType.BOOLEAN_CHOICE,
            min = 0,
            max = 1,
            anchors = listOf("0=无机会", "1=有机会")
        ),
        DailyMeasureItem(
            id = "q3",
            scope = "今天 · 若有机会",
            prompt = "若有交往机会，你当时最终选择了尝试沟通还是回避？",
            type = DailyMeasureItemType.BOOLEAN_CHOICE,
            min = 0,
            max = 1,
            anchors = listOf("0=尝试", "1=回避"),
            conditionalOn = "q2 == true"
        ),
        DailyMeasureItem(
            id = "q4",
            scope = "今天 · 若有机会",
            prompt = "面对该次交往机会时，你的紧张程度是多少（0–10）？",
            type = DailyMeasureItemType.NRS_0_10,
            min = 0,
            max = 10,
            anchors = listOf("0=无", "10=极强"),
            conditionalOn = "q2 == true"
        )
    )

    /** Counting-rule guidance for Q2–Q4. */
    const val COUNTING_GUIDANCE =
        "只算今天截至填答时与真人面对面、电话、语音或文字沟通的交往机会。模拟练习、填问卷和浏览信息都不算。若今天没有相关交往机会，第2题选择“0=无机会”即可，第3、4题无需填写。"

    const val PUSH_GUIDANCE = "共4道题，约30秒"
}
