package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate

@SpringBootTest
@Transactional
class PracticeSessionLogJpaRepositoryIntegrationTest {

    @Autowired
    private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository

    @Test
    fun `READING log stores null effectiveTurns and repracticeCount and aggregateByStudyCode returns null instead of 0`() {
        val studyCode = "SUB-READ-AGG-001"
        practiceLogRepository.saveAndFlush(
            PracticeSessionLogEntity(
                studyCode = studyCode,
                sessionDate = LocalDate.of(2026, 6, 10),
                practiceNumber = 1,
                activeSeconds = 300,
                effectiveTurns = null,
                repracticeCount = null,
                hadTechnicalIssue = false,
                issueSeconds = 0,
                source = PracticeLogSource.READING
            )
        )

        val saved = practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
            studyCode,
            LocalDate.of(2026, 6, 10),
            1
        )!!
        assertEquals(PracticeLogSource.READING, saved.source)
        assertNull(saved.effectiveTurns)
        assertNull(saved.repracticeCount)

        val agg = practiceLogRepository.aggregateByStudyCode().single { it.studyCode == studyCode }
        assertEquals(1L, agg.practicesCompleted)
        assertEquals(300L, agg.totalActiveSeconds)
        assertNull(agg.totalEffectiveTurns)
        assertNull(agg.totalRepracticeCount)
    }
}
