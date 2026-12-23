package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.PracticeLogBulkIngestRequest
import com.medicalsystem.backend.dto.PracticeLogIngestRequest
import com.medicalsystem.backend.dto.SupportContactLogRequest
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import java.time.LocalDate

@SpringBootTest(
    properties = [
        "SEED_DEMO_DATA=false",
        "spring.datasource.url=jdbc:h2:mem:trial_practice_log_service_test;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"
    ]
)
class TrialPracticeLogServiceTest {

    @Autowired
    private lateinit var service: TrialPracticeLogService

    @Autowired
    private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository

    @Autowired
    private lateinit var supportLogRepository: SupportContactLogJpaRepository

    @Autowired
    private lateinit var researchSubjectRepository: ResearchSubjectRepository

    private val day1: LocalDate = LocalDate.of(2025, 3, 1)

    @BeforeEach
    fun setUp() {
        practiceLogRepository.deleteAll()
        supportLogRepository.deleteAll()
        researchSubjectRepository.deleteAll()

        researchSubjectRepository.saveAll(
            listOf(
                ResearchSubjectEntity(studyCode = "STU-001", aliasSeq = 1, aliasDisplay = "S-001"),
                ResearchSubjectEntity(studyCode = "STU-002", aliasSeq = 2, aliasDisplay = "S-002"),
                ResearchSubjectEntity(studyCode = "STU-009", aliasSeq = 9, aliasDisplay = "S-009")
            )
        )
    }

    @AfterEach
    fun tearDown() {
        practiceLogRepository.deleteAll()
        supportLogRepository.deleteAll()
        researchSubjectRepository.deleteAll()
    }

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
    fun `re-ingesting same session key upserts instead of duplicating and bumps updatedAt`() {
        service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(activeSeconds = 600, effectiveTurns = 4))))
        val firstUpdatedAt = practiceLogRepository.findAll().single().updatedAt

        Thread.sleep(5)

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
        assertTrue(all[0].updatedAt.isAfter(firstUpdatedAt))
    }

    @Test
    fun `intra-batch duplicates collapse keeping latest entry`() {
        val result = service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(
                listOf(
                    practiceLog(studyCode = "  stu-001 ", activeSeconds = 300, effectiveTurns = 2),
                    practiceLog(studyCode = "STU-001", activeSeconds = 900, effectiveTurns = 7, repracticeCount = 2)
                )
            )
        )

        assertEquals(2, result.accepted)
        assertEquals(0, result.upserted)
        val stored = practiceLogRepository.findAll().single()
        assertEquals("STU-001", stored.studyCode)
        assertEquals(900, stored.activeSeconds)
        assertEquals(7, stored.effectiveTurns)
        assertEquals(2, stored.repracticeCount)
    }

    @Test
    fun `studyCode is trimmed and uppercased across ingest, support log, and support totals`() {
        service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(listOf(practiceLog(studyCode = "  stu-001  ")))
        )
        val created = service.createSupportLog(
            SupportContactLogRequest("  stu-001 ", day1, 25, SupportCategory.TECHNICAL),
            staffId = 10L
        )
        assertEquals("STU-001", created.studyCode)

        val totals = service.supportTotals(" stu-001 ")
        assertEquals("STU-001", totals.studyCode)
        assertEquals(25L, totals.totalMinutes)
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

    // ---------- validation & not found errors ----------

    @Test
    fun `rejects practiceNumber outside 1 to 3`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(practiceNumber = 4))))
        }
        assertEquals("INVALID_PRACTICE_NUMBER", ex.message)
    }

    @Test
    fun `rejects negative activeSeconds`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(activeSeconds = -1))))
        }
        assertEquals("NEGATIVE_ACTIVE_SECONDS", ex.message)
    }

    @Test
    fun `rejects technical issue without issueSeconds`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(
                PracticeLogBulkIngestRequest(listOf(practiceLog(hadTechnicalIssue = true, issueSeconds = 0)))
            )
        }
        assertEquals("ISSUE_SECONDS_REQUIRED", ex.message)
    }

    @Test
    fun `rejects issueSeconds when no technical issue`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(
                PracticeLogBulkIngestRequest(listOf(practiceLog(hadTechnicalIssue = false, issueSeconds = 30)))
            )
        }
        assertEquals("ISSUE_SECONDS_FORBIDDEN", ex.message)
    }

    @Test
    fun `rejects empty bulk payload and batch over 500 logs`() {
        val emptyEx = assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(emptyList()))
        }
        assertEquals(TrialPracticeLogService.ERROR_PRACTICE_LOGS_EMPTY, emptyEx.message)

        val oversized = List(501) { idx ->
            practiceLog(sessionDate = day1.plusDays(idx.toLong()))
        }
        val limitEx = assertThrows(ValidationException::class.java) {
            service.ingestPracticeLogs(PracticeLogBulkIngestRequest(oversized))
        }
        assertEquals(TrialPracticeLogService.ERROR_PRACTICE_LOGS_BATCH_LIMIT_EXCEEDED, limitEx.message)
    }

    @Test
    fun `rejects blank studyCode across ingest, support log, and support totals`() {
        assertEquals(
            TrialPracticeLogService.ERROR_INVALID_STUDY_CODE,
            assertThrows(ValidationException::class.java) {
                service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(studyCode = "   "))))
            }.message
        )
        assertEquals(
            TrialPracticeLogService.ERROR_INVALID_STUDY_CODE,
            assertThrows(ValidationException::class.java) {
                service.createSupportLog(SupportContactLogRequest("   ", day1, 15, SupportCategory.OTHER), staffId = 42L)
            }.message
        )
        assertEquals(
            TrialPracticeLogService.ERROR_INVALID_STUDY_CODE,
            assertThrows(ValidationException::class.java) {
                service.supportTotals("   ")
            }.message
        )
    }

    @Test
    fun `rejects invalid support minutes outside 1 to 1440`() {
        assertEquals(
            TrialPracticeLogService.ERROR_INVALID_SUPPORT_MINUTES,
            assertThrows(ValidationException::class.java) {
                service.createSupportLog(SupportContactLogRequest("STU-001", day1, 0, SupportCategory.OTHER), staffId = 42L)
            }.message
        )
        assertEquals(
            TrialPracticeLogService.ERROR_INVALID_SUPPORT_MINUTES,
            assertThrows(ValidationException::class.java) {
                service.createSupportLog(SupportContactLogRequest("STU-001", day1, 1441, SupportCategory.OTHER), staffId = 42L)
            }.message
        )
    }

    @Test
    fun `throws NotFoundException on unknown studyCode across ingest, support log, and support totals`() {
        assertEquals(
            TrialPracticeLogService.ERROR_RESEARCH_SUBJECT_NOT_FOUND,
            assertThrows(NotFoundException::class.java) {
                service.ingestPracticeLogs(PracticeLogBulkIngestRequest(listOf(practiceLog(studyCode = "STU-UNKNOWN"))))
            }.message
        )
        assertEquals(
            TrialPracticeLogService.ERROR_RESEARCH_SUBJECT_NOT_FOUND,
            assertThrows(NotFoundException::class.java) {
                service.createSupportLog(
                    SupportContactLogRequest("STU-UNKNOWN", day1, 15, SupportCategory.OTHER),
                    staffId = 42L
                )
            }.message
        )
        assertEquals(
            TrialPracticeLogService.ERROR_RESEARCH_SUBJECT_NOT_FOUND,
            assertThrows(NotFoundException::class.java) {
                service.supportTotals("STU-UNKNOWN")
            }.message
        )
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
    fun `support totals are zero for enrolled student with no support logs`() {
        val totals = service.supportTotals("STU-009")
        assertEquals(0L, totals.totalMinutes)
        assertTrue(totals.byCategory.isEmpty())
    }

    // ---------- aggregation math ----------

    @Test
    fun `trial progress aggregates practices, aliases, active minutes, issue seconds, turns, repractice, and support minutes`() {
        // STU-001: 3 practices, active 600 + 720 + 480 s = 1800 s = 30 min; issue 60 s; turns 4+6+5=15; repractice 0+2+1=3; 20 min support
        service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(
                listOf(
                    practiceLog(studyCode = "STU-001", practiceNumber = 1, activeSeconds = 600, effectiveTurns = 4, repracticeCount = 0),
                    practiceLog(
                        studyCode = "STU-001",
                        practiceNumber = 2,
                        activeSeconds = 720,
                        effectiveTurns = 6,
                        repracticeCount = 2,
                        hadTechnicalIssue = true,
                        issueSeconds = 60
                    ),
                    practiceLog(studyCode = "STU-001", practiceNumber = 3, activeSeconds = 480, effectiveTurns = 5, repracticeCount = 1)
                )
            )
        )
        // STU-002: 1 practice, active 90 s = 1 min (floor); 10 min support
        service.ingestPracticeLogs(
            PracticeLogBulkIngestRequest(listOf(practiceLog(studyCode = "STU-002", activeSeconds = 90, effectiveTurns = 3)))
        )
        service.createSupportLog(SupportContactLogRequest("STU-001", day1, 20, SupportCategory.TECHNICAL), staffId = 42L)
        service.createSupportLog(SupportContactLogRequest("STU-002", day1, 10, SupportCategory.OTHER), staffId = 42L)

        val rows = service.trialProgress().associateBy { it.studyCode }

        assertEquals(2, rows.size)
        val row1 = rows.getValue("STU-001")
        assertEquals("S-001", row1.aliasDisplay)
        assertEquals(3L, row1.practicesCompleted)
        assertEquals(30L, row1.totalActiveMinutes)
        assertEquals(20L, row1.totalSupportMinutes)
        assertEquals(60L, row1.totalIssueSeconds)
        assertEquals(15L, row1.totalEffectiveTurns)
        assertEquals(3L, row1.totalRepracticeCount)
        assertEquals(true, row1.flags["hadTechnicalIssue"])
        assertEquals(true, row1.flags["extraSupportLogged"])

        val row2 = rows.getValue("STU-002")
        assertEquals("S-002", row2.aliasDisplay)
        assertEquals(1L, row2.practicesCompleted)
        assertEquals(1L, row2.totalActiveMinutes)
        assertEquals(10L, row2.totalSupportMinutes)
        assertEquals(0L, row2.totalIssueSeconds)
        assertEquals(3L, row2.totalEffectiveTurns)
        assertEquals(0L, row2.totalRepracticeCount)
        assertEquals(false, row2.flags["hadTechnicalIssue"])
        assertEquals(true, row2.flags["extraSupportLogged"])
    }

    @Test
    fun `trial progress includes students with only support minutes`() {
        service.createSupportLog(SupportContactLogRequest("STU-009", day1, 15, SupportCategory.OTHER), staffId = 42L)
        val rows = service.trialProgress()
        assertEquals(1, rows.size)
        assertEquals("S-009", rows[0].aliasDisplay)
        assertEquals(0L, rows[0].practicesCompleted)
        assertEquals(0L, rows[0].totalActiveMinutes)
        assertEquals(15L, rows[0].totalSupportMinutes)
        assertEquals(0L, rows[0].totalIssueSeconds)
        assertNull(rows[0].totalEffectiveTurns)
        assertNull(rows[0].totalRepracticeCount)
        assertEquals(false, rows[0].flags["hadTechnicalIssue"])
        assertEquals(true, rows[0].flags["extraSupportLogged"])
    }

    @Test
    fun `trial progress preserves null turns and repractice for control reading logs`() {
        practiceLogRepository.save(
            PracticeSessionLogEntity(
                studyCode = "STU-002",
                sessionDate = day1,
                practiceNumber = 1,
                activeSeconds = 300,
                effectiveTurns = null,
                repracticeCount = null,
                hadTechnicalIssue = false,
                issueSeconds = 0,
                source = PracticeLogSource.READING
            )
        )

        val rows = service.trialProgress().associateBy { it.studyCode }
        val row = rows.getValue("STU-002")
        assertEquals(1L, row.practicesCompleted)
        assertEquals(5L, row.totalActiveMinutes)
        assertNull(row.totalEffectiveTurns)
        assertNull(row.totalRepracticeCount)
    }
}
