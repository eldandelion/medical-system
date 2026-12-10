package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestRequest
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate

@SpringBootTest
@Transactional
class TrialPracticeLogServiceTest {

    @Autowired
    private lateinit var service: TrialPracticeLogService

    @Autowired
    private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository

    @Autowired
    private lateinit var supportLogRepository: SupportContactLogJpaRepository

    private val day1: LocalDate = LocalDate.of(2025, 3, 1)

    private fun practiceLog(
        studyCode: String = "STU-001",
        sessionDate: LocalDate = day1,
        practiceNumber: Int = 1,
        activeSeconds: Int = 600,
        effectiveTurns: Int = 4,
        repracticeCount: Int = 0,
        hadTechnicalIssue: Boolean = false,
        issueSeconds: Int = 0,
        source: PracticeLogSource = PracticeLogSource.MIST
    ) = PracticeLogIngestRequest(
        studyCode = studyCode,
        sessionDate = sessionDate,
        practiceNumber = practiceNumber,
        activeSeconds = activeSeconds,
        effectiveTurns = effectiveTurns,
        repracticeCount = repracticeCount,
        hadTechnicalIssue = hadTechnicalIssue,
        issueSeconds = issueSeconds,
        source = source
    )

    // ---------- ingest idempotency (upsert semantics) ----------

    @Test
    fun `ingest stores a new practice log`() {
        val result = service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog())))
        assertEquals(1, result.accepted)
        assertEquals(0, result.upserted)
        assertEquals(1, practiceLogRepository.count())
    }

    @Test
    fun `re-ingesting same session key upserts instead of duplicating`() {
        service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(activeSeconds = 600, effectiveTurns = 4))))
        val second = service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(listOf(practiceLog(activeSeconds = 720, effectiveTurns = 5, repracticeCount = 1)))
        )

        assertEquals(1, second.accepted)
        assertEquals(1, second.upserted)
        val all = practiceLogRepository.findAll()
        assertEquals(1, all.size)
        assertEquals(720, all[0].activeSeconds)
        assertEquals(5, all[0].effectiveTurns)
        assertEquals(1, all[0].repracticeCount)
    }

    @Test
    fun `same session key on different dates is a distinct record`() {
        service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(
                listOf(
                    practiceLog(sessionDate = day1),
                    practiceLog(sessionDate = day1.plusDays(1))
                )
            )
        )
        assertEquals(2, practiceLogRepository.count())
    }

    // ---------- validation errors ----------

    @Test
    fun `rejects practiceNumber outside 1 to 3`() {
        assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(practiceNumber = 4))))
        }
    }

    @Test
    fun `rejects negative activeSeconds`() {
        assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(activeSeconds = -1))))
        }
    }

    @Test
    fun `rejects technical issue without issueSeconds`() {
        assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(
                PracticeLogBulkIngestRequest(listOf(practiceLog(hadTechnicalIssue = true, issueSeconds = 0)))
            )
        }
    }

    @Test
    fun `rejects issueSeconds when no technical issue`() {
        assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(
                PracticeLogBulkIngestRequest(listOf(practiceLog(hadTechnicalIssue = false, issueSeconds = 30)))
            )
        }
    }

    @Test
    fun `rejects empty bulk payload`() {
        assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(emptyList()))
        }
    }

    // ---------- support contact logs ----------

    @Test
    fun `creates support log with staff id and sums totals by category`() {
        service.createSupportLog(
            SupportContactLogRequest("STU-001", day1, 20, SupportCategory.TECHNICAL, note = "MIST reboot"),
            staffId = 42L
        )
        service.createSupportLog(
            SupportContactLogRequest("STU-001", day1.plusDays(1), 35, SupportCategory.PROFESSIONAL),
            staffId = 42L
        )

        val totals = service.supportTotals("STU-001")
        assertEquals(55L, totals.totalMinutes)
        assertEquals(20L, totals.byCategory[SupportCategory.TECHNICAL])
        assertEquals(35L, totals.byCategory[SupportCategory.PROFESSIONAL])
        assertEquals(42L, supportLogRepository.findAll()[0].staffId)
    }

    @Test
    fun `support totals are zero for unknown student`() {
        val totals = service.supportTotals("STU-UNKNOWN")
        assertEquals(0L, totals.totalMinutes)
        assertTrue(totals.byCategory.isEmpty())
    }

    // ---------- aggregation math ----------

    @Test
    fun `trial progress aggregates practices active minutes and support minutes per student`() {
        // STU-001: 3 practices, active 600 + 720 + 480 s = 1800 s = 30 min; 20 min support
        service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(
                listOf(
                    practiceLog(studyCode = "STU-001", practiceNumber = 1, activeSeconds = 600),
                    practiceLog(studyCode = "STU-001", practiceNumber = 2, activeSeconds = 720, hadTechnicalIssue = true, issueSeconds = 60),
                    practiceLog(studyCode = "STU-001", practiceNumber = 3, activeSeconds = 480)
                )
            )
        )
        // STU-002: 1 practice, active 90 s = 1 min (floor); 10 min support
        service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(listOf(practiceLog(studyCode = "STU-002", activeSeconds = 90)))
        )
        service.createSupportLog(SupportContactLogRequest("STU-001", day1, 20, SupportCategory.TECHNICAL), staffId = 42L)
        service.createSupportLog(SupportContactLogRequest("STU-002", day1, 10, SupportCategory.OTHER), staffId = 42L)

        val rows = service.trialProgress().associateBy { it.studyCode }

        assertEquals(2, rows.size)
        val row1 = rows.getValue("STU-001")
        assertEquals("STU-001", row1.aliasDisplay) // TODO(alias-module): will become the alias
        assertEquals(3L, row1.practicesCompleted)
        assertEquals(30L, row1.totalActiveMinutes)
        assertEquals(20L, row1.totalSupportMinutes)
        assertEquals(true, row1.flags["hadTechnicalIssue"])
        assertEquals(true, row1.flags["extraSupportLogged"])

        val row2 = rows.getValue("STU-002")
        assertEquals(1L, row2.practicesCompleted)
        assertEquals(1L, row2.totalActiveMinutes)
        assertEquals(10L, row2.totalSupportMinutes)
        assertEquals(false, row2.flags["hadTechnicalIssue"])
    }

    @Test
    fun `trial progress includes students with only support minutes`() {
        service.createSupportLog(SupportContactLogRequest("STU-009", day1, 15, SupportCategory.OTHER), staffId = 42L)
        val rows = service.trialProgress()
        assertEquals(1, rows.size)
        assertEquals(0L, rows[0].practicesCompleted)
        assertEquals(0L, rows[0].totalActiveMinutes)
        assertEquals(15L, rows[0].totalSupportMinutes)
    }
}
