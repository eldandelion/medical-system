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
}
