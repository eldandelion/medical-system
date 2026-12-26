package com.medicalsystem.backend.config

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TrialScriptCatalogTest {

    @Test
    fun `loads static reading catalog with 3 sessions and 7 pages`() {
        val catalog = TrialScriptCatalog()
        catalog.load()

        val data = catalog.getStaticReadingCatalog()
        assertNotNull(data)
        assertEquals("manual-7p-r1", data!!.materialVersion)
        assertEquals(3, data.sessions.size)
        assertEquals(7, data.pages.size)

        val d2 = catalog.getStaticReadingSessionByPractice(1)
        val d4 = catalog.getStaticReadingSessionByPractice(2)
        val d6 = catalog.getStaticReadingSessionByPractice(3)
        assertNotNull(d2)
        assertNotNull(d4)
        assertNotNull(d6)
        assertEquals("READ_D2", d2!!.taskCode)
        assertEquals(listOf(1, 2, 3), d2.pageNumbers)
        assertEquals("READ_D4", d4!!.taskCode)
        assertEquals(listOf(4, 5), d4.pageNumbers)
        assertEquals("READ_D6", d6!!.taskCode)
        assertEquals(listOf(6, 7), d6.pageNumbers)

        assertEquals(2, catalog.getStaticReadingPages(listOf(4, 5)).size)
        assertEquals(listOf(4, 5), catalog.getStaticReadingPages(listOf(4, 5)).map { it.pageNumber })
    }

    @Test
    fun `page 3 merges broken sentence into a single block`() {
        val catalog = TrialScriptCatalog()
        catalog.load()

        val page3 = catalog.getStaticReadingPages(listOf(3)).single()
        val texts = page3.blocks.map { it.text }
        assertTrue(
            texts.any { it.contains("透视对方语言背后的三个深层要素：") },
            "Expected merged sentence on page 3"
        )
        assertFalse(texts.any { it.endsWith("透视对") }, "Broken fragment '透视对' must be merged")
        assertFalse(texts.any { it.startsWith("方语言背后的") }, "Broken fragment '方语言背后的...' must be merged")
    }

    @Test
    fun `page 7 fixes both occurrences of typo to 社交对话`() {
        val catalog = TrialScriptCatalog()
        catalog.load()

        val page7 = catalog.getStaticReadingPages(listOf(7)).single()
        val allText = page7.blocks.joinToString("\n") { it.text }
        assertFalse(allText.contains("设交对话"), "Typo '设交对话' must not remain on page 7")
        val correctCount = Regex("社交对话").findAll(allText).count()
        assertEquals(2, correctCount, "Expected both occurrences fixed to '社交对话'")
    }

    @Test
    fun `loads TRANSFER_AB active definitions with verbatim prompts, secondPrompt, and rubric`() {
        val catalog = TrialScriptCatalog()
        catalog.load()

        val taskA = catalog.getBehavioralTaskByKey("A")
        val taskB = catalog.getBehavioralTaskByKey("B")
        assertNotNull(taskA)
        assertNotNull(taskB)
        assertEquals("TRANSFER_A_BORROW_STAND", taskA!!.scenarioCode)
        assertEquals("你希望向另一个社团借展示架，用于周五下午的活动。请给对方负责人发一条消息。", taskA.prompt)
        assertEquals("我们周五也要用，下午三点前肯定借不了。", taskA.turn1FixedNpcReply)
        assertEquals("看到这条回复后，你会怎么接着说？", taskA.secondPrompt)

        assertEquals("TRANSFER_B_VOLUNTEER_SWAP", taskB!!.scenarioCode)
        assertEquals("你周六上午需要参加考试，想请另一位志愿者和你换班。请给对方发一条消息。", taskB.prompt)
        assertEquals("我上午前半段有课，十点以后才有空。", taskB.turn1FixedNpcReply)
        assertEquals("看到这条回复后，你会怎么接着说？", taskB.secondPrompt)

        val requestCriterion = taskA.rubric.criteria.first { it.id == "request" }
        val responseCriterion = taskA.rubric.criteria.first { it.id == "response" }
        assertEquals(
            listOf("未提出明确请求或仅下命令", "提出具体需要但未留选择空间", "请求具体并询问可行性或提出可调条件"),
            requestCriterion.levels.sortedBy { it.score }.map { it.label }
        )
        assertEquals(
            listOf("忽略限制、重复要求或指责", "承认限制但未提出下一步", "回应限制并协商可行的替代时间或办法"),
            responseCriterion.levels.sortedBy { it.score }.map { it.label }
        )
    }

    @Test
    fun `retains legacy behavioral task scenarioCode lookup`() {
        val catalog = TrialScriptCatalog()
        catalog.load()

        val legacyBase = catalog.getBehavioralTaskByScenarioCode("TRANSFER_BASELINE_CLUB_INQUIRY")
        val legacyEnd = catalog.getBehavioralTaskByScenarioCode("TRANSFER_ENDPOINT_CROSS_TEAM_BOUNDARY")
        assertNotNull(legacyBase)
        assertNotNull(legacyEnd)
        assertTrue(legacyBase!!.legacy)
        assertTrue(legacyEnd!!.legacy)
        assertEquals("社团招新现场主动沟通", legacyBase.title)
        assertEquals("跨组协作临时加活协商", legacyEnd.title)
    }

    @Test
    fun `day 6 control script uses group workload disagreement without research methods jargon`() {
        val catalog = TrialScriptCatalog()
        catalog.load()

        val day6 = catalog.getControlScriptByDay(6)
        assertNotNull(day6)
        assertEquals(6, day6!!.dayNumber)
        assertEquals(3, day6.practiceNumber)
        assertEquals("面对异议", day6.theme)
        assertEquals("小组方案汇报中温和回应他人异议", day6.title)
        assertEquals(3, day6.npcTurns.size)
        assertTrue(day6.npcTurns.all { it.npcName == "陆思远（小组成员）" })
        assertEquals(4, day6.presetReplyOptions.size)
        assertEquals(4, day6.fixedChecklist.size)
        assertEquals(3, day6.repracticeSteps.size)

        val allText = buildString {
            appendLine(day6.title)
            appendLine(day6.scenarioContext)
            appendLine(day6.fixedPrompt)
            day6.npcTurns.forEach { appendLine(it.npcText) }
            day6.presetReplyOptions.forEach {
                appendLine(it.label)
                appendLine(it.text)
            }
            day6.fixedChecklist.forEach { appendLine(it) }
            day6.repracticeSteps.forEach { appendLine(it.instruction) }
        }

        val forbiddenTerms = listOf("样本", "问卷", "探索性发现", "数据分析", "结论口径", "访谈")
        forbiddenTerms.forEach { term ->
            assertFalse(allText.contains(term), "Day 6 script must not contain research-methods term '$term'")
        }
        assertTrue(allText.contains("分工"), "Day 6 script should focus on group workload split ('分工')")
    }
}
