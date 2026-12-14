package com.medicalsystem.backend.model

/**
 * Official MIST A2a daily-monitoring questionnaire content (5 items).
 *
 * Item wording is VERBATIM from the source protocol document and MUST NOT be reworded.
 * Version marker [MEASURE_VERSION] traces this exact content set; bump it when the
 * protocol changes.
 */
object DailyShortMeasureContent {

    /** Version marker for the official A2a 5-item content set. */
    const val MEASURE_VERSION = "A2a_v1"

    enum class DailyMeasureItemType { NRS_0_10, FREQUENCY_0_4, NON_NEGATIVE_COUNT }

    data class DailyMeasureItem(
        val id: String,
        /** Scope prefix of the item stem (此刻 / 今天). */
        val scope: String,
        /** Verbatim item stem. */
        val prompt: String,
        val type: DailyMeasureItemType,
        val min: Int,
        val max: Int,
        /** Display options/anchors, ordered by value. */
        val anchors: List<String>
    )

    val ITEMS: List<DailyMeasureItem> = listOf(
        DailyMeasureItem(
            id = "q1",
            scope = "此刻",
            prompt = "此时此刻，你的心情怎么样？请圈出一个数字。",
            type = DailyMeasureItemType.NRS_0_10,
            min = 0,
            max = 10,
            anchors = listOf("0=很差", "10=很好")
        ),
        DailyMeasureItem(
            id = "q2",
            scope = "今天",
            prompt = "今天做事情时，你是否感到提不起劲或没有兴趣？",
            type = DailyMeasureItemType.FREQUENCY_0_4,
            min = 0,
            max = 4,
            anchors = listOf("0 从不", "1 很少", "2 有时", "3 经常", "4 总是")
        ),
        DailyMeasureItem(
            id = "q3",
            scope = "今天",
            prompt = "今天你是否感到心情低落、沮丧或绝望？",
            type = DailyMeasureItemType.FREQUENCY_0_4,
            min = 0,
            max = 4,
            anchors = listOf("0 从不", "1 很少", "2 有时", "3 经常", "4 总是")
        ),
        DailyMeasureItem(
            id = "q4",
            scope = "今天",
            prompt = "今天你实际参与了多少次与他人的社交互动？",
            type = DailyMeasureItemType.NON_NEGATIVE_COUNT,
            min = 0,
            max = Int.MAX_VALUE,
            anchors = emptyList()
        ),
        DailyMeasureItem(
            id = "q5",
            scope = "今天",
            prompt = "今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？",
            type = DailyMeasureItemType.NON_NEGATIVE_COUNT,
            min = 0,
            max = Int.MAX_VALUE,
            anchors = emptyList()
        )
    )

    /** Counting-rule guidance for Q4/Q5 (verbatim from the source document). */
    const val COUNTING_GUIDANCE =
        "只算今天截至填答时与真人的交流，包括面对面、电话、语音和文字聊天。一段连续对话算1次，不按消息条数或人数累加。模拟练习、填问卷和浏览信息都不算。同一次机会只记一次。起初紧张但最终参与了交流，只计入Q4。因紧张、害怕或担心评价而完全放弃交流，计入Q5。因没时间等其他原因没有交流，两项都不计。例如，今天和室友连续聊了几句，又因紧张放弃向同学提问，Q4和Q5就各填1次。哪一项没发生就填0。没有相关机会时两项都填0。记不清可以留空。"

    const val PUSH_GUIDANCE = "共5道题，约1分钟"
}
