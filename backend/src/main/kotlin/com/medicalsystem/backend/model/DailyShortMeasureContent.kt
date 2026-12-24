package com.medicalsystem.backend.model

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Official MIST daily-monitoring questionnaire content (5 items, DAILY5).
 *
 * Item wording is VERBATIM from `DAILY5.json` and MUST NOT be reworded.
 * Legacy version marker [LEGACY_MEASURE_VERSION] is retained for reading historical rows.
 */
object DailyShortMeasureContent {

    /** Version marker for the active 5-item DAILY5 content set. */
    const val MEASURE_VERSION = "DAILY5"

    /** Legacy version marker for the previous 4-item protocol content set. */
    const val LEGACY_MEASURE_VERSION = "PROTOCOL_20261207_v1"

    const val ITEM_MOOD_NOW = "mood_now"
    const val ITEM_INTEREST_LOW = "interest_low"
    const val ITEM_MOOD_LOW = "mood_low"
    const val ITEM_PARTICIPATED = "participated"
    const val ITEM_AVOIDED = "avoided"

    enum class DailyMeasureItemType { SCALE, SINGLE, INTEGER }

    data class DailyMeasureItem(
        val id: String,
        /** Scope prefix of the item stem (此刻 / 今天). */
        val scope: String,
        /** Verbatim item stem from DAILY5.json. */
        val prompt: String,
        val type: DailyMeasureItemType,
        val required: Boolean = false,
        val min: Int? = null,
        val max: Int? = null,
        val step: Int = 1,
        /** Display anchors for scale items (ordered low to high). */
        val anchors: List<String> = emptyList(),
        /** Display options for single-choice items. */
        val options: List<String>? = null,
        /** Numeric values mapped 1:1 with [options]. */
        val values: List<Int>? = null,
        /** Always null for DAILY5 (no opportunity-gating). */
        val conditionalOn: String? = null
    )

    private val FREQUENCY_OPTIONS = listOf("从不", "很少", "有时", "经常", "总是")
    private val FREQUENCY_VALUES = listOf(0, 1, 2, 3, 4)

    val ITEMS: List<DailyMeasureItem> = listOf(
        DailyMeasureItem(
            id = ITEM_MOOD_NOW,
            scope = "此刻",
            prompt = "此时此刻，你的心情怎么样？",
            type = DailyMeasureItemType.SCALE,
            required = false,
            min = 0,
            max = 10,
            step = 1,
            anchors = listOf("很差", "很好")
        ),
        DailyMeasureItem(
            id = ITEM_INTEREST_LOW,
            scope = "今天",
            prompt = "今天做事情时，你是否感到提不起劲或没有兴趣？",
            type = DailyMeasureItemType.SINGLE,
            required = false,
            min = 0,
            max = 4,
            step = 1,
            options = FREQUENCY_OPTIONS,
            values = FREQUENCY_VALUES
        ),
        DailyMeasureItem(
            id = ITEM_MOOD_LOW,
            scope = "今天",
            prompt = "今天你是否感到心情低落、沮丧或绝望？",
            type = DailyMeasureItemType.SINGLE,
            required = false,
            min = 0,
            max = 4,
            step = 1,
            options = FREQUENCY_OPTIONS,
            values = FREQUENCY_VALUES
        ),
        DailyMeasureItem(
            id = ITEM_PARTICIPATED,
            scope = "今天",
            prompt = "今天你实际参与了多少次与他人的社交互动？",
            type = DailyMeasureItemType.INTEGER,
            required = false,
            min = 0,
            max = null,
            step = 1
        ),
        DailyMeasureItem(
            id = ITEM_AVOIDED,
            scope = "今天",
            prompt = "今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？",
            type = DailyMeasureItemType.INTEGER,
            required = false,
            min = 0,
            max = null,
            step = 1
        )
    )

    /** Verbatim instructions from DAILY5.json. */
    const val COUNTING_GUIDANCE =
        "请回想今天截至填答时的感受，以及和他人面对面、通过电话、语音或文字交流的情况。一次连续交流只算一次。即使开始时紧张，只要最终参与了交流，就只计入参与次数。只有因焦虑完全放弃的交流才计入回避次数。模拟对话、阅读和填写问卷不计入。没有发生请填 0，记不清时可以留空。"

    const val PUSH_GUIDANCE = "共5道题，约1分钟"

    /**
     * Computes `interest_low + mood_low` (range 0..8) only when both values are present.
     */
    fun computeSymptomScore(interestLow: Int?, moodLow: Int?): Int? {
        return if (interestLow != null && moodLow != null) {
            interestLow + moodLow
        } else {
            null
        }
    }

    /**
     * Computes avoidance percentage `100 * avoided / (participated + avoided)` rounded to 2 decimals (HALF_UP).
     * - Either missing -> (null, MISSING)
     * - Both 0 -> (null, NO_OPPORTUNITY)
     * - Otherwise -> (percent, COMPUTED)
     */
    fun computeAvoidance(participated: Int?, avoided: Int?): Pair<BigDecimal?, DailyAvoidanceReason> {
        if (participated == null || avoided == null) {
            return null to DailyAvoidanceReason.MISSING
        }
        val total = participated.toLong() + avoided.toLong()
        if (total == 0L) {
            return null to DailyAvoidanceReason.NO_OPPORTUNITY
        }
        val percent = BigDecimal(avoided)
            .multiply(BigDecimal(100))
            .divide(BigDecimal(total), 2, RoundingMode.HALF_UP)
        return percent to DailyAvoidanceReason.COMPUTED
    }
}
