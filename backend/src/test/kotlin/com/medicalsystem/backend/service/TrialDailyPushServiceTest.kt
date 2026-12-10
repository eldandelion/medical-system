package com.medicalsystem.backend.service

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
                DailyShortMeasureEntity(11L, 100L, 1L, pushDate.minusDays(1), 1, TrialArm.MIST, studyCode, "COMPLETED", 7, true, true, 4, null),
                DailyShortMeasureEntity(12L, 100L, 1L, pushDate, 2, TrialArm.MIST, studyCode, "ASSIGNED", null, null, null, null, null)
            )
        )

        val results = service.getTrialResults(studyCode)

        assertEquals(studyCode, results.studyCode)
        assertEquals(2, results.students.size)
        val student100 = results.students.first { it.studentId == 100L }
        assertEquals(2L, student100.assignedCount)
        assertEquals(1L, student100.completedCount)
        assertEquals(2, student100.logs.size)
        assertEquals(7, student100.logs[0].moodScore)
        assertEquals(true, student100.logs[0].tried)
        val student200 = results.students.first { it.studentId == 200L }
        assertEquals(0L, student200.assignedCount)
        assertEquals(0L, student200.completedCount)
    }
}
