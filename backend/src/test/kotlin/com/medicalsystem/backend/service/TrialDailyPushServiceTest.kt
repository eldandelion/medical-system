package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.ArgumentCaptor
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.*
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Optional

@ExtendWith(MockitoExtension::class)
class TrialDailyPushServiceTest {

    @Mock
    private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository

    @Mock
    private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository

    @Mock
    private lateinit var notificationService: NotificationService

    private lateinit var service: TrialDailyPushService

    private val studyCode = "MIST-2025-01"
    private val pushInstant = Instant.parse("2025-06-10T12:00:00Z")
    private val pushDate = LocalDate.parse("2025-06-10")

    @BeforeEach
    fun setUp() {
        service = TrialDailyPushService(
            trialEnrollmentRepository,
            dailyShortMeasureRepository,
            notificationService,
            "Asia/Shanghai"
        )
    }

    private fun fixedClock(zone: ZoneId = ZoneId.of("Asia/Shanghai")): Clock =
        Clock.fixed(pushInstant, zone)

    private fun enrollment(
        id: Long = 1L,
        studentId: Long = 100L,
        startDate: LocalDate,
        arm: TrialArm = TrialArm.MIST,
        active: Boolean = true
    ): TrialEnrollmentEntity {
        val e = TrialEnrollmentEntity(id, studentId, studyCode, arm, startDate, active)
        return e
    }

    private fun stubMeasureSave(): DailyShortMeasureJpaRepository {
        whenever(dailyShortMeasureRepository.save(any<DailyShortMeasureEntity>())).thenAnswer { inv ->
            val arg = inv.getArgument<DailyShortMeasureEntity>(0)
            DailyShortMeasureEntity(
                id = 999L, studentId = arg.studentId, enrollmentId = arg.enrollmentId,
                logDate = arg.logDate, trialDay = arg.trialDay, trialArm = arg.trialArm,
                studyCode = arg.studyCode
            )
        }
        return dailyShortMeasureRepository
    }

    // ---------- scheduler dispatch ----------

    @Test
    fun `dispatches short measure and notification on trial day 3`() {
        val e = enrollment(startDate = pushDate.minusDays(3)) // day 3
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(dailyShortMeasureRepository.existsByStudentIdAndLogDate(e.studentId, pushDate)).thenReturn(false)
        stubMeasureSave()

        val summary = service.runDailyPush(fixedClock())

        assertEquals(1, summary.pushed)
        val captor = ArgumentCaptor.forClass(DailyShortMeasureEntity::class.java)
        verify(dailyShortMeasureRepository).save(captor.capture())
        assertEquals(e.studentId, captor.value.studentId)
        assertEquals(pushDate, captor.value.logDate)
        assertEquals(3, captor.value.trialDay)
        assertEquals("ASSIGNED", captor.value.status)
        assertEquals(TrialArm.MIST, captor.value.trialArm)

        verify(notificationService).createNotification(
            eq(e.studentId), eq(NotificationMessageCode.DAILY_LOG_REMINDER), check {
                assertEquals(3, it["dayNumber"])
                assertTrue((it["text"] as String).contains("第3天"))
                assertTrue((it["text"] as String).contains("5道题"))
                assertTrue((it["text"] as String).contains("约1分钟"))
            }, any(), isNull()
        )
    }

    @Test
    fun `same day twice creates only one assignment (idempotent)`() {
        val e = enrollment(startDate = pushDate.minusDays(2)) // day 2
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(dailyShortMeasureRepository.existsByStudentIdAndLogDate(e.studentId, pushDate)).thenReturn(false)
        stubMeasureSave()
        service.runDailyPush(fixedClock())

        // second run: the existence check now finds the already-assigned measure
        whenever(dailyShortMeasureRepository.existsByStudentIdAndLogDate(e.studentId, pushDate)).thenReturn(true)
        val summary = service.runDailyPush(fixedClock())

        assertEquals(0, summary.pushed)
        assertEquals(1, summary.skippedAlreadyAssigned)
        verify(dailyShortMeasureRepository, times(1)).save(any<DailyShortMeasureEntity>())
        verify(notificationService, times(1)).createNotification(any(), any(), any(), any(), eq(null as Long?))
    }

    @Test
    fun `day 0 (start date today) is not pushed`() {
        val e = enrollment(startDate = pushDate) // day 0
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))

        val summary = service.runDailyPush(fixedClock())

        assertEquals(0, summary.pushed)
        assertEquals(1, summary.skippedOutsideWindow)
        verify(dailyShortMeasureRepository, never()).save(any<DailyShortMeasureEntity>())
        verifyNoInteractions(notificationService)
    }

    @Test
    fun `day 8 is not pushed`() {
        val e = enrollment(startDate = pushDate.minusDays(8)) // day 8
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))

        val summary = service.runDailyPush(fixedClock())

        assertEquals(0, summary.pushed)
        assertEquals(1, summary.skippedOutsideWindow)
        verify(dailyShortMeasureRepository, never()).save(any<DailyShortMeasureEntity>())
        verifyNoInteractions(notificationService)
    }

    @Test
    fun `inactive enrollment is skipped`() {
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(emptyList())
        whenever(trialEnrollmentRepository.count()).thenReturn(1L)

        val summary = service.runDailyPush(fixedClock())

        assertEquals(0, summary.pushed)
        assertEquals(1, summary.skippedInactive)
        verify(dailyShortMeasureRepository, never()).save(any<DailyShortMeasureEntity>())
        verifyNoInteractions(notificationService)
    }

    @Test
    fun `push date follows the configured push timezone`() {
        // 2025-06-10T17:00:00Z is already 2025-06-11 01:00 in Asia/Shanghai but still 2025-06-10 in UTC.
        val boundaryInstant = Instant.parse("2025-06-10T17:00:00Z")
        val shanghaiDate = LocalDate.ofInstant(boundaryInstant, ZoneId.of("Asia/Shanghai"))
        val utcDate = LocalDate.ofInstant(boundaryInstant, ZoneId.of("UTC"))
        assertNotEquals(shanghaiDate, utcDate)

        // Enrollment whose trial day is 1 under Asia/Shanghai but day 0 under UTC.
        val e = enrollment(startDate = utcDate)
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(dailyShortMeasureRepository.existsByStudentIdAndLogDate(e.studentId, shanghaiDate)).thenReturn(false)
        stubMeasureSave()

        val shanghaiService = TrialDailyPushService(
            trialEnrollmentRepository, dailyShortMeasureRepository, notificationService, "Asia/Shanghai"
        )
        val shanghaiSummary = shanghaiService.runDailyPush(Clock.fixed(boundaryInstant, ZoneId.of("UTC")))
        assertEquals(1, shanghaiSummary.pushed)

        // The same instant under a UTC-configured service resolves to the UTC date -> day 0 -> skipped.
        val utcService = TrialDailyPushService(
            trialEnrollmentRepository, dailyShortMeasureRepository, notificationService, "UTC"
        )
        val utcSummary = utcService.runDailyPush(Clock.fixed(boundaryInstant, ZoneId.of("UTC")))
        assertEquals(0, utcSummary.pushed)
        assertEquals(1, utcSummary.skippedOutsideWindow)

        val captor = ArgumentCaptor.forClass(DailyShortMeasureEntity::class.java)
        verify(dailyShortMeasureRepository, times(1)).save(captor.capture())
        assertEquals(shanghaiDate, captor.value.logDate)
        assertEquals(1, captor.value.trialDay)
    }

    @Test
    fun `default clock resolves the date in the configured push zone`() {
        // Boundary instant already on the next calendar day in Asia/Shanghai (the default zone).
        val boundaryInstant = Instant.parse("2025-06-10T17:00:00Z")
        val shanghaiDate = LocalDate.ofInstant(boundaryInstant, ZoneId.of("Asia/Shanghai"))
        val e = enrollment(startDate = shanghaiDate.minusDays(1))
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(dailyShortMeasureRepository.existsByStudentIdAndLogDate(e.studentId, shanghaiDate)).thenReturn(false)
        stubMeasureSave()

        val summary = service.runDailyPush(Clock.fixed(boundaryInstant, ZoneId.of("UTC")))

        assertEquals(1, summary.pushed)
        verify(dailyShortMeasureRepository).save(check { assertEquals(shanghaiDate, it.logDate) })
    }

    // ---------- official A2a 5-item measure content ----------

    @Test
    fun `measure definition contains exactly the 5 verbatim A2a items`() {
        val def = service.getDailyMeasureDefinition()
        assertEquals("A2a_v1", def.measureVersion)
        assertEquals(listOf("q1", "q2", "q3", "q4", "q5"), def.items.map { it.id })
        assertEquals(
            "此时此刻，你的心情怎么样？请圈出一个数字。",
            def.items[0].prompt
        )
        assertEquals(0, def.items[0].min)
        assertEquals(10, def.items[0].max)
        assertEquals("今天做事情时，你是否感到提不起劲或没有兴趣？", def.items[1].prompt)
        assertEquals(0, def.items[1].min)
        assertEquals(4, def.items[1].max)
        assertEquals("今天你是否感到心情低落、沮丧或绝望？", def.items[2].prompt)
        assertEquals("今天你实际参与了多少次与他人的社交互动？", def.items[3].prompt)
        assertEquals(
            "今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？",
            def.items[4].prompt
        )
        assertTrue(def.countingGuidance.contains("只算今天截至填答时与真人的交流"))
        assertTrue(def.countingGuidance.contains("模拟练习、填问卷和浏览信息都不算"))
        assertTrue(def.countingGuidance.contains("同一次机会只记一次"))
        assertTrue(def.countingGuidance.contains("起初紧张但最终参与了交流，只计入Q4"))
        assertTrue(def.countingGuidance.contains("记不清可以留空"))
    }

    // ---------- answer ingestion ----------

    private fun assignedMeasure(
        studentId: Long = 100L,
        date: LocalDate = pushDate
    ): DailyShortMeasureEntity =
        DailyShortMeasureEntity(
            id = 50L, studentId = studentId, enrollmentId = 1L, logDate = date,
            trialDay = 1, trialArm = TrialArm.MIST, studyCode = studyCode
        )

    private fun stubAssignedMeasure(studentId: Long = 100L, date: LocalDate = pushDate) {
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, date)).thenReturn(assignedMeasure(studentId, date))
        whenever(dailyShortMeasureRepository.save(any<DailyShortMeasureEntity>())).thenAnswer { inv -> inv.getArgument(0) }
    }

    @Test
    fun `partial submit is accepted and marks measure completed`() {
        stubAssignedMeasure()
        val dto = service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 6))
        assertEquals("COMPLETED", dto.status)
        assertEquals(6, dto.q1MoodScore)
        assertEquals("A2a_v1", dto.measureVersion)
        assertNull(dto.q2Anhedonia)
        assertNull(dto.q4SocialInteractions)
    }

    @Test
    fun `submitting all-null answers is rejected`() {
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto())
        }
    }

    @Test
    fun `q1 boundary validation rejects -1 and 11`() {
        stubAssignedMeasure()
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = -1))
        }
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 11))
        }
        assertEquals(0, service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 0)).q1MoodScore)
        assertEquals(10, service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 10)).q1MoodScore)
    }

    @Test
    fun `q2 and q3 reject out-of-range frequency values`() {
        stubAssignedMeasure()
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q2Anhedonia = 5))
        }
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q3LowMood = -1))
        }
        assertEquals(4, service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q3LowMood = 4)).q3LowMood)
    }

    @Test
    fun `q4 and q5 reject negative counts but accept zero`() {
        stubAssignedMeasure()
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q4SocialInteractions = -1))
        }
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q5AvoidedExchanges = -3))
        }
        val dto = service.submitDailyLog(
            100L, pushDate,
            TrialDailyLogSubmitDto(q4SocialInteractions = 0, q5AvoidedExchanges = 2)
        )
        assertEquals(0, dto.q4SocialInteractions)
        assertEquals(2, dto.q5AvoidedExchanges)
    }

    @Test
    fun `resubmitting the same (student, date) is an idempotent upsert`() {
        stubAssignedMeasure()
        service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 3))
        val dto = service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 8))
        assertEquals(8, dto.q1MoodScore)
        verify(dailyShortMeasureRepository, times(2)).save(any<DailyShortMeasureEntity>())
    }

    @Test
    fun `submit without an assigned measure is rejected`() {
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        assertThrows(IllegalArgumentException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 5))
        }
    }

    // ---------- cohort management ----------

    @Test
    fun `enroll persists an active enrollment`() {
        val request = TrialEnrollRequestDto(100L, studyCode, TrialArm.CONTROL, pushDate)
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenAnswer { _ ->
            TrialEnrollmentEntity(id = 7L, studentId = 100L, studyCode = studyCode, trialArm = TrialArm.CONTROL, startDate = pushDate)
        }

        val dto = service.enroll(request)

        assertEquals(7L, dto.id)
        assertEquals(100L, dto.studentId)
        assertEquals(TrialArm.CONTROL, dto.trialArm)
        assertTrue(dto.active)
    }

    @Test
    fun `unenroll deactivates the enrollment`() {
        val e = enrollment(id = 7L, startDate = pushDate, active = true)
        whenever(trialEnrollmentRepository.findById(7L)).thenReturn(Optional.of(e))
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenAnswer { inv -> inv.getArgument(0) }

        val dto = service.unenroll(7L)

        assertFalse(dto.active)
    }

    @Test
    fun `unenroll unknown id throws`() {
        whenever(trialEnrollmentRepository.findById(42L)).thenReturn(Optional.empty())
        assertThrows(IllegalArgumentException::class.java) { service.unenroll(42L) }
    }

    // ---------- researcher results ----------

    @Test
    fun `trial results list per-student logs with completion counts`() {
        val e1 = enrollment(id = 1L, studentId = 100L, startDate = pushDate.minusDays(2), arm = TrialArm.MIST)
        val e2 = enrollment(id = 2L, studentId = 200L, startDate = pushDate.minusDays(1), arm = TrialArm.CONTROL)
        whenever(trialEnrollmentRepository.findByStudyCode(studyCode)).thenReturn(listOf(e1, e2))
        whenever(dailyShortMeasureRepository.findByStudyCode(studyCode)).thenReturn(
            listOf(
                DailyShortMeasureEntity(11L, 100L, 1L, pushDate.minusDays(1), 1, TrialArm.MIST, studyCode, "COMPLETED", "A2a_v1", 7, 2, 1, 3, 1, null),
                DailyShortMeasureEntity(12L, 100L, 1L, pushDate, 2, TrialArm.MIST, studyCode, "ASSIGNED", "A2a_v1", null, null, null, null, null, null)
            )
        )

        val results = service.getTrialResults(studyCode)

        assertEquals(studyCode, results.studyCode)
        assertEquals(2, results.students.size)
        val student100 = results.students.first { it.studentId == 100L }
        assertEquals(2L, student100.assignedCount)
        assertEquals(1L, student100.completedCount)
        assertEquals(2, student100.logs.size)
        assertEquals(7, student100.logs[0].q1MoodScore)
        assertEquals(3, student100.logs[0].q4SocialInteractions)
        assertEquals("A2a_v1", student100.logs[0].measureVersion)
        val student200 = results.students.first { it.studentId == 200L }
        assertEquals(0L, student200.assignedCount)
        assertEquals(0L, student200.completedCount)
    }
}
