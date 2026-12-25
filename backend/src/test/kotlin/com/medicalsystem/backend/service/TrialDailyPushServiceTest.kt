package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.DailyAvoidanceReason
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.DailyShortMeasureContent
import java.math.BigDecimal
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.ArgumentCaptor
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.anyOrNull
import org.mockito.kotlin.check
import org.mockito.kotlin.eq
import org.mockito.kotlin.isNull
import org.mockito.kotlin.never
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.whenever
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.TransactionStatus
import org.springframework.transaction.support.SimpleTransactionStatus
import java.time.Clock
import java.time.DateTimeException
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Optional

@ExtendWith(MockitoExtension::class)
class TrialDailyPushServiceTest {

    @Mock
    private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository

    @Mock
    private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository

    @Mock
    private lateinit var studentRepository: StudentJpaRepository

    @Mock
    private lateinit var notificationService: NotificationService

    private var txCommits = 0
    private var txRollbacks = 0
    private var lastRequestedPropagation: Int? = null

    private val transactionManager = object : PlatformTransactionManager {
        override fun getTransaction(definition: TransactionDefinition?): TransactionStatus {
            lastRequestedPropagation = definition?.propagationBehavior
            return SimpleTransactionStatus()
        }

        override fun commit(status: TransactionStatus) {
            txCommits++
        }

        override fun rollback(status: TransactionStatus) {
            txRollbacks++
        }
    }

    private lateinit var service: TrialDailyPushService

    private val studyCode = "MIST-2025-01"
    private val pushInstant = Instant.parse("2025-06-10T12:00:00Z") // 20:00 Asia/Shanghai
    private val pushDate = LocalDate.parse("2025-06-10")

    @BeforeEach
    fun setUp() {
        txCommits = 0
        txRollbacks = 0
        lastRequestedPropagation = null
        service = TrialDailyPushService(
            trialEnrollmentRepository,
            dailyShortMeasureRepository,
            studentRepository,
            notificationService,
            transactionManager,
            "Asia/Shanghai",
            fixedClock()
        )
    }

    private fun fixedClock(
        instant: Instant = pushInstant,
        zone: ZoneId = ZoneId.of("Asia/Shanghai")
    ): Clock = Clock.fixed(instant, zone)

    private fun enrollment(
        id: Long = 1L,
        studentId: Long = 100L,
        startDate: LocalDate,
        arm: TrialArm = TrialArm.MIST,
        active: Boolean = true
    ): TrialEnrollmentEntity =
        TrialEnrollmentEntity(id, studentId, studyCode, arm, startDate, active)

    private fun stubMeasureSave() {
        whenever(dailyShortMeasureRepository.save(any<DailyShortMeasureEntity>())).thenAnswer { inv ->
            val arg = inv.getArgument<DailyShortMeasureEntity>(0)
            DailyShortMeasureEntity(
                id = 999L,
                studentId = arg.studentId,
                enrollmentId = arg.enrollmentId,
                logDate = arg.logDate,
                trialDay = arg.trialDay,
                trialArm = arg.trialArm,
                studyCode = arg.studyCode,
                status = arg.status,
                measureVersion = arg.measureVersion
            )
        }
    }

    // ---------- constructor validation ----------

    @Test
    fun `invalid pushZone fails fast in constructor`() {
        assertThrows(DateTimeException::class.java) {
            TrialDailyPushService(
                trialEnrollmentRepository,
                dailyShortMeasureRepository,
                studentRepository,
                notificationService,
                transactionManager,
                "Invalid/Timezone",
                fixedClock()
            )
        }
    }

    // ---------- scheduler dispatch ----------

    @Test
    fun `dispatches short measure and structured notification on trial day 3 without backend text`() {
        val e = enrollment(startDate = pushDate.minusDays(3))
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(trialEnrollmentRepository.count()).thenReturn(1L)
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(pushDate)).thenReturn(emptySet())
        stubMeasureSave()

        val summary = service.runDailyPush(fixedClock())

        assertEquals(1, summary.pushed)
        assertEquals(0, summary.failed)
        assertEquals(TransactionDefinition.PROPAGATION_REQUIRES_NEW, lastRequestedPropagation)
        assertEquals(1, txCommits)

        val captor = ArgumentCaptor.forClass(DailyShortMeasureEntity::class.java)
        verify(dailyShortMeasureRepository).save(captor.capture())
        assertEquals(e.studentId, captor.value.studentId)
        assertEquals(pushDate, captor.value.logDate)
        assertEquals(3, captor.value.trialDay)
        assertEquals(DailyMeasureStatus.ASSIGNED, captor.value.status)
        assertEquals(TrialArm.MIST, captor.value.trialArm)

        verify(notificationService).createNotification(
            eq(e.studentId),
            eq(NotificationMessageCode.DAILY_LOG_REMINDER),
            check { payload ->
                assertEquals(3, payload["dayNumber"])
                assertEquals(999L, payload["measureId"])
                assertEquals(studyCode, payload["studyCode"])
                assertEquals(DailyShortMeasureContent.MEASURE_VERSION, payload["measureVersion"])
                assertFalse(payload.containsKey("text"))
            },
            eq(NotificationActionType.OPEN_DAILY_MEASURE),
            eq(999L)
        )
    }

    @Test
    fun `exact day 1 and day 7 boundaries are pushed`() {
        val eDay1 = enrollment(id = 1L, studentId = 101L, startDate = pushDate.minusDays(1))
        val eDay7 = enrollment(id = 2L, studentId = 102L, startDate = pushDate.minusDays(7))
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(eDay1, eDay7))
        whenever(trialEnrollmentRepository.count()).thenReturn(2L)
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(pushDate)).thenReturn(emptySet())
        stubMeasureSave()

        val summary = service.runDailyPush(fixedClock())

        assertEquals(2, summary.pushed)
        assertEquals(0, summary.skippedOutsideWindow)
        verify(dailyShortMeasureRepository, times(2)).save(any<DailyShortMeasureEntity>())
    }

    @Test
    fun `same day twice creates only one assignment via batch existence check`() {
        val e = enrollment(startDate = pushDate.minusDays(2))
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(trialEnrollmentRepository.count()).thenReturn(1L)
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(pushDate)).thenReturn(emptySet())
        stubMeasureSave()
        service.runDailyPush(fixedClock())

        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(pushDate)).thenReturn(setOf(e.studentId))
        val summary = service.runDailyPush(fixedClock())

        assertEquals(0, summary.pushed)
        assertEquals(1, summary.skippedAlreadyAssigned)
        verify(dailyShortMeasureRepository, times(1)).save(any<DailyShortMeasureEntity>())
        verify(dailyShortMeasureRepository, never()).existsByStudentIdAndLogDate(any(), any())
    }

    @Test
    fun `negative trialDay, day 0, and day 8 are not pushed`() {
        val eFuture = enrollment(id = 1L, studentId = 101L, startDate = pushDate.plusDays(2)) // day -2
        val eDay0 = enrollment(id = 2L, studentId = 102L, startDate = pushDate) // day 0
        val eDay8 = enrollment(id = 3L, studentId = 103L, startDate = pushDate.minusDays(8)) // day 8
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(eFuture, eDay0, eDay8))
        whenever(trialEnrollmentRepository.count()).thenReturn(3L)
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(pushDate)).thenReturn(emptySet())

        val summary = service.runDailyPush(fixedClock())

        assertEquals(0, summary.pushed)
        assertEquals(3, summary.skippedOutsideWindow)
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
        verify(dailyShortMeasureRepository, never()).findStudentIdsByLogDate(any())
        verifyNoInteractions(notificationService)
    }

    @Test
    fun `batch failure isolation rolls back only failing student and continues others`() {
        val e1 = enrollment(id = 1L, studentId = 101L, startDate = pushDate.minusDays(1))
        val e2 = enrollment(id = 2L, studentId = 102L, startDate = pushDate.minusDays(2))
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e1, e2))
        whenever(trialEnrollmentRepository.count()).thenReturn(2L)
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(pushDate)).thenReturn(emptySet())
        whenever(dailyShortMeasureRepository.save(any<DailyShortMeasureEntity>())).thenAnswer { inv ->
            val entity = inv.getArgument<DailyShortMeasureEntity>(0)
            if (entity.studentId == 101L) {
                throw RuntimeException("simulated db error")
            }
            DailyShortMeasureEntity(
                id = 888L,
                studentId = entity.studentId,
                enrollmentId = entity.enrollmentId,
                logDate = entity.logDate,
                trialDay = entity.trialDay,
                trialArm = entity.trialArm,
                studyCode = entity.studyCode
            )
        }

        val summary = service.runDailyPush(fixedClock())

        assertEquals(1, summary.pushed)
        assertEquals(1, summary.failed)
        assertEquals(1, txRollbacks)
        assertEquals(1, txCommits)
        verify(notificationService, times(1)).createNotification(
            eq(102L),
            any(),
            any(),
            eq(NotificationActionType.OPEN_DAILY_MEASURE),
            eq(888L)
        )
        verify(notificationService, never()).createNotification(eq(101L), any(), any(), any(), any())
    }

    @Test
    fun `push date follows the configured push timezone`() {
        val boundaryInstant = Instant.parse("2025-06-10T17:00:00Z")
        val shanghaiDate = LocalDate.ofInstant(boundaryInstant, ZoneId.of("Asia/Shanghai"))
        val utcDate = LocalDate.ofInstant(boundaryInstant, ZoneId.of("UTC"))
        assertNotEquals(shanghaiDate, utcDate)

        val e = enrollment(startDate = utcDate)
        whenever(trialEnrollmentRepository.findAllByActiveTrue()).thenReturn(listOf(e))
        whenever(trialEnrollmentRepository.count()).thenReturn(1L)
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(shanghaiDate)).thenReturn(emptySet())
        stubMeasureSave()

        val shanghaiService = TrialDailyPushService(
            trialEnrollmentRepository,
            dailyShortMeasureRepository,
            studentRepository,
            notificationService,
            transactionManager,
            "Asia/Shanghai",
            Clock.fixed(boundaryInstant, ZoneId.of("UTC"))
        )
        val shanghaiSummary = shanghaiService.runDailyPush()
        assertEquals(1, shanghaiSummary.pushed)

        val utcService = TrialDailyPushService(
            trialEnrollmentRepository,
            dailyShortMeasureRepository,
            studentRepository,
            notificationService,
            transactionManager,
            "UTC",
            Clock.fixed(boundaryInstant, ZoneId.of("UTC"))
        )
        whenever(dailyShortMeasureRepository.findStudentIdsByLogDate(utcDate)).thenReturn(emptySet())
        val utcSummary = utcService.runDailyPush()
        assertEquals(0, utcSummary.pushed)
        assertEquals(1, utcSummary.skippedOutsideWindow)

        val captor = ArgumentCaptor.forClass(DailyShortMeasureEntity::class.java)
        verify(dailyShortMeasureRepository, times(1)).save(captor.capture())
        assertEquals(shanghaiDate, captor.value.logDate)
        assertEquals(1, captor.value.trialDay)
    }

    @Test
    fun `dispatchTodayForStudent dispatches once when active in window and is idempotent`() {
        val e = enrollment(startDate = pushDate.minusDays(2))
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(e)
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        stubMeasureSave()

        assertTrue(service.dispatchTodayForStudent(100L))
        verify(dailyShortMeasureRepository, times(1)).save(any<DailyShortMeasureEntity>())
        verify(notificationService, times(1)).createNotification(
            eq(100L),
            eq(NotificationMessageCode.DAILY_LOG_REMINDER),
            any(),
            eq(NotificationActionType.OPEN_DAILY_MEASURE),
            eq(999L)
        )

        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate))
            .thenReturn(assignedMeasure())
        assertFalse(service.dispatchTodayForStudent(100L))
        verify(dailyShortMeasureRepository, times(1)).save(any<DailyShortMeasureEntity>())
    }

    @Test
    fun `dispatchTodayForStudent returns false when no active enrollment or outside window`() {
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(null)
        assertFalse(service.dispatchTodayForStudent(100L))

        val outside = enrollment(startDate = pushDate.minusDays(8))
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(outside)
        assertFalse(service.dispatchTodayForStudent(100L))
        verify(dailyShortMeasureRepository, never()).save(any<DailyShortMeasureEntity>())
    }

    // ---------- DAILY5 5-item measure content ----------

    @Test
    fun `measure definition contains exactly the 5 verbatim DAILY5 items with zero conditionalOn`() {
        val def = service.getDailyMeasureDefinition()
        assertEquals("DAILY5", def.measureVersion)
        assertEquals("PROTOCOL_20261207_v1", DailyShortMeasureContent.LEGACY_MEASURE_VERSION)
        assertEquals("共5道题，约1分钟", def.guidance)
        assertEquals(
            listOf("mood_now", "interest_low", "mood_low", "participated", "avoided"),
            def.items.map { it.id }
        )
        assertTrue(def.items.all { it.conditionalOn == null })
        assertTrue(def.items.all { !it.required })

        assertEquals("此时此刻，你的心情怎么样？", def.items[0].prompt)
        assertEquals("SCALE", def.items[0].type)
        assertEquals(0, def.items[0].min)
        assertEquals(10, def.items[0].max)
        assertEquals(listOf("很差", "很好"), def.items[0].anchors)

        assertEquals("今天做事情时，你是否感到提不起劲或没有兴趣？", def.items[1].prompt)
        assertEquals("SINGLE", def.items[1].type)
        assertEquals(listOf("从不", "很少", "有时", "经常", "总是"), def.items[1].options)
        assertEquals(listOf(0, 1, 2, 3, 4), def.items[1].values)

        assertEquals("今天你是否感到心情低落、沮丧或绝望？", def.items[2].prompt)
        assertEquals("SINGLE", def.items[2].type)
        assertEquals(listOf("从不", "很少", "有时", "经常", "总是"), def.items[2].options)
        assertEquals(listOf(0, 1, 2, 3, 4), def.items[2].values)

        assertEquals("今天你实际参与了多少次与他人的社交互动？", def.items[3].prompt)
        assertEquals("INTEGER", def.items[3].type)
        assertEquals(0, def.items[3].min)
        assertNull(def.items[3].max)

        assertEquals(
            "今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？",
            def.items[4].prompt
        )
        assertEquals("INTEGER", def.items[4].type)
        assertEquals(0, def.items[4].min)
        assertNull(def.items[4].max)

        assertTrue(def.countingGuidance.contains("没有发生请填 0，记不清时可以留空。"))
    }

    @Test
    fun `computeAvoidance avoids 32-bit Int overflow for large counts`() {
        val (pct, reason) = DailyShortMeasureContent.computeAvoidance(Int.MAX_VALUE, Int.MAX_VALUE)
        assertEquals(DailyAvoidanceReason.COMPUTED, reason)
        assertEquals(java.math.BigDecimal("50.00"), pct)
    }

    // ---------- answer ingestion & student queries ----------

    private fun intNode(v: Int): Int = v

    private fun assignedMeasure(
        studentId: Long = 100L,
        date: LocalDate = pushDate
    ): DailyShortMeasureEntity =
        DailyShortMeasureEntity(
            id = 50L,
            studentId = studentId,
            enrollmentId = 1L,
            logDate = date,
            trialDay = 1,
            trialArm = TrialArm.MIST,
            studyCode = studyCode,
            measureVersion = "v0_legacy"
        )

    private fun stubAssignedMeasure(
        studentId: Long = 100L,
        date: LocalDate = pushDate,
        measure: DailyShortMeasureEntity = assignedMeasure(studentId, date)
    ): DailyShortMeasureEntity {
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(studentId, date)).thenReturn(measure)
        whenever(dailyShortMeasureRepository.save(any<DailyShortMeasureEntity>())).thenAnswer { inv -> inv.getArgument(0) }
        return measure
    }

    @Test
    fun `untouched mood saves null and never midpoint 5`() {
        val measure = stubAssignedMeasure()
        val dto = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                interestLow = intNode(1),
                moodLow = intNode(2),
                participated = intNode(3),
                avoided = intNode(0)
            )
        )

        assertEquals(DailyMeasureStatus.COMPLETED, dto.status)
        assertEquals(DailyShortMeasureContent.MEASURE_VERSION, dto.measureVersion)
        assertNull(dto.moodNow)
        assertNull(dto.q1MoodScore)
        assertNull(measure.q1MoodScore)
        assertEquals(3, dto.symptomScore)
        assertEquals(BigDecimal("0.00"), dto.avoidancePercent)
        assertEquals(DailyAvoidanceReason.COMPUTED, dto.avoidanceReason)
        assertEquals(LocalDateTime.ofInstant(pushInstant, ZoneId.of("Asia/Shanghai")), dto.answeredAt)
    }

    @Test
    fun `DAILY5 derived scoring matches CSV sample cases`() {
        stubAssignedMeasure()

        // Case 1: interestLow=0, moodLow=2, participated=2, avoided=1 -> symptomScore=2, avoidancePercent=33.33, COMPUTED
        val computed = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                interestLow = intNode(0),
                moodLow = intNode(2),
                participated = intNode(2),
                avoided = intNode(1)
            )
        )
        assertEquals(2, computed.symptomScore)
        assertEquals(BigDecimal("33.33"), computed.avoidancePercent)
        assertEquals(DailyAvoidanceReason.COMPUTED, computed.avoidanceReason)

        // Case 2: interestLow=null, moodLow=0, participated=0, avoided=0 -> symptomScore=null, avoidancePercent=null, NO_OPPORTUNITY
        val noOpp = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                interestLow = null,
                moodLow = intNode(0),
                participated = intNode(0),
                avoided = intNode(0)
            )
        )
        assertNull(noOpp.symptomScore)
        assertNull(noOpp.avoidancePercent)
        assertEquals(DailyAvoidanceReason.NO_OPPORTUNITY, noOpp.avoidanceReason)

        // Case 3: interestLow=4, moodLow=4, participated=null, avoided=1 -> symptomScore=8, avoidancePercent=null, MISSING
        val missing = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                interestLow = intNode(4),
                moodLow = intNode(4),
                participated = null,
                avoided = intNode(1)
            )
        )
        assertEquals(8, missing.symptomScore)
        assertNull(missing.avoidancePercent)
        assertEquals(DailyAvoidanceReason.MISSING, missing.avoidanceReason)
    }

    @Test
    fun `null logDate resolves today in configured pushZone using injected clock`() {
        // 2025-06-10T17:00:00Z -> 2025-06-11 01:00 in Asia/Shanghai
        val boundaryInstant = Instant.parse("2025-06-10T17:00:00Z")
        val shanghaiDate = LocalDate.of(2025, 6, 11)
        val zonedService = TrialDailyPushService(
            trialEnrollmentRepository,
            dailyShortMeasureRepository,
            studentRepository,
            notificationService,
            transactionManager,
            "Asia/Shanghai",
            Clock.fixed(boundaryInstant, ZoneId.of("UTC"))
        )
        val measure = stubAssignedMeasure(date = shanghaiDate)

        val dto = zonedService.submitDailyLog(100L, null, TrialDailyLogSubmitDto(moodNow = intNode(7)))

        assertEquals(shanghaiDate, dto.logDate)
        assertEquals(7, dto.moodNow)
        assertEquals(LocalDateTime.of(2025, 6, 11, 1, 0), measure.answeredAt)
    }

    @Test
    fun `strict integer parser rejects negatives, floats, string numbers, booleans, and out-of-range values`() {
        // Negative
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(participated = intNode(-1)))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(avoided = intNode(-1)))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(moodNow = intNode(-1)))
        }
        // Out of range
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(moodNow = intNode(11)))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(interestLow = intNode(5)))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(moodLow = intNode(-1)))
        }
        // Decimal / float truncation guard
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(avoided = 1.5))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(moodNow = 5.0))
        }
        // String number
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(participated = "2.5"))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(interestLow = "2"))
        }
        // Boolean
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(avoided = true))
        }
    }

    @Test
    fun `atomic replace clears previously saved DAILY5 fields and legacy columns to null`() {
        val measure = assignedMeasure().apply {
            q1MoodScore = 8
            interestLow = 3
            moodLow = 2
            participated = 4
            avoided = 1
            q2HadOpportunity = true
            q3Avoided = true
            q4TensionScore = 7
        }
        stubAssignedMeasure(measure = measure)

        val updated = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                moodNow = null,
                interestLow = null,
                moodLow = "   ",
                participated = intNode(0),
                avoided = intNode(0)
            )
        )

        assertNull(updated.moodNow)
        assertNull(updated.q1MoodScore)
        assertNull(updated.interestLow)
        assertNull(updated.moodLow)
        assertEquals(0, updated.participated)
        assertEquals(0, updated.avoided)
        assertNull(updated.symptomScore)
        assertNull(updated.avoidancePercent)
        assertEquals(DailyAvoidanceReason.NO_OPPORTUNITY, updated.avoidanceReason)
        assertNull(measure.q2HadOpportunity)
        assertNull(measure.q3Avoided)
        assertNull(measure.q4TensionScore)
        assertEquals(DailyShortMeasureContent.MEASURE_VERSION, measure.measureVersion)
    }

    @Test
    fun `always-open upsert auto-creates missing day row for active enrollment in trialDay 1 to 7`() {
        val e = enrollment(id = 77L, studentId = 100L, startDate = pushDate.minusDays(3)) // trialDay = 3
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(e)
        whenever(dailyShortMeasureRepository.save(any<DailyShortMeasureEntity>())).thenAnswer { inv ->
            val arg = inv.getArgument<DailyShortMeasureEntity>(0)
            DailyShortMeasureEntity(
                id = 555L,
                studentId = arg.studentId,
                enrollmentId = arg.enrollmentId,
                logDate = arg.logDate,
                trialDay = arg.trialDay,
                trialArm = arg.trialArm,
                studyCode = arg.studyCode,
                status = arg.status,
                measureVersion = arg.measureVersion,
                q1MoodScore = arg.q1MoodScore,
                interestLow = arg.interestLow,
                moodLow = arg.moodLow,
                participated = arg.participated,
                avoided = arg.avoided,
                answeredAt = arg.answeredAt
            )
        }

        val dto = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(moodNow = intNode(6), interestLow = intNode(1), moodLow = intNode(1))
        )

        assertEquals(555L, dto.id)
        assertEquals(3, dto.trialDay)
        assertEquals(6, dto.moodNow)
        assertEquals(2, dto.symptomScore)
        assertEquals(DailyMeasureStatus.COMPLETED, dto.status)
        assertEquals(DailyShortMeasureContent.MEASURE_VERSION, dto.measureVersion)
        verify(dailyShortMeasureRepository, times(1)).save(any<DailyShortMeasureEntity>())
    }

    @Test
    fun `submit without assigned measure and no active enrollment in window throws NotFoundException`() {
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(null)
        val ex = assertThrows(NotFoundException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(moodNow = intNode(5)))
        }
        assertEquals(TrialDailyPushService.ERROR_MEASURE_NOT_FOUND, ex.message)
    }

    @Test
    fun `submit outside trial day 1 to 7 without assigned measure throws NotFoundException`() {
        val outside = enrollment(id = 77L, studentId = 100L, startDate = pushDate.minusDays(8))
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(outside)
        val ex = assertThrows(NotFoundException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(moodNow = intNode(5)))
        }
        assertEquals(TrialDailyPushService.ERROR_MEASURE_NOT_FOUND, ex.message)
    }

    @Test
    fun `getTodayMeasure and getHistory return student logs in pushZone`() {
        val m1 = assignedMeasure(date = pushDate)
        val m2 = DailyShortMeasureEntity(
            id = 49L,
            studentId = 100L,
            enrollmentId = 1L,
            logDate = pushDate.minusDays(1),
            trialDay = 1,
            trialArm = TrialArm.MIST,
            studyCode = studyCode,
            status = DailyMeasureStatus.COMPLETED,
            q1MoodScore = 8,
            q2HadOpportunity = false
        )
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(m1)
        whenever(dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(100L)).thenReturn(listOf(m1, m2))

        val today = service.getTodayMeasure(100L)
        assertEquals(50L, today?.id)
        assertEquals(pushDate, today?.logDate)

        val history = service.getHistory(100L)
        assertEquals(listOf(50L, 49L), history.map { it.id })
        assertEquals(false, history[1].q2HadOpportunity)
    }

    // ---------- cohort management ----------

    @Test
    fun `enroll persists an active enrollment when student exists and is not active`() {
        val request = TrialEnrollRequestDto(100L, " $studyCode ", TrialArm.CONTROL, pushDate)
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.existsByStudentIdAndActiveTrue(100L)).thenReturn(false)
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenAnswer { inv ->
            val arg = inv.getArgument<TrialEnrollmentEntity>(0)
            TrialEnrollmentEntity(
                id = 7L,
                studentId = arg.studentId,
                studyCode = arg.studyCode,
                trialArm = arg.trialArm,
                startDate = arg.startDate
            )
        }

        val dto = service.enroll(request)

        assertEquals(7L, dto.id)
        assertEquals(100L, dto.studentId)
        assertEquals(studyCode, dto.studyCode)
        assertEquals(TrialArm.CONTROL, dto.trialArm)
        assertTrue(dto.active)
    }

    @Test
    fun `enroll throws NotFoundException when student does not exist`() {
        val request = TrialEnrollRequestDto(999L, studyCode, TrialArm.MIST, pushDate)
        whenever(studentRepository.existsById(999L)).thenReturn(false)

        val ex = assertThrows(NotFoundException::class.java) { service.enroll(request) }
        assertEquals(TrialDailyPushService.ERROR_STUDENT_NOT_FOUND, ex.message)
        verify(trialEnrollmentRepository, never()).save(any())
    }

    @Test
    fun `enroll throws ConflictException when student already has an active enrollment`() {
        val request = TrialEnrollRequestDto(100L, studyCode, TrialArm.MIST, pushDate)
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.existsByStudentIdAndActiveTrue(100L)).thenReturn(true)

        val ex = assertThrows(ConflictException::class.java) { service.enroll(request) }
        assertEquals(TrialDailyPushService.ERROR_ENROLLMENT_CONFLICT, ex.message)
        verify(trialEnrollmentRepository, never()).save(any())
    }

    @Test
    fun `enrollAndDispatchToday enrolls and dispatches today's day 1 measure`() {
        val startDate = pushDate.minusDays(1)
        val request = TrialEnrollRequestDto(100L, studyCode, TrialArm.MIST, startDate)
        val saved = enrollment(id = 7L, studentId = 100L, startDate = startDate)
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.existsByStudentIdAndActiveTrue(100L)).thenReturn(false)
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenReturn(saved)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(saved)
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        stubMeasureSave()

        val dto = service.enrollAndDispatchToday(request)

        assertEquals(7L, dto.id)
        assertEquals(100L, dto.studentId)
        assertTrue(dto.active)
        val captor = ArgumentCaptor.forClass(DailyShortMeasureEntity::class.java)
        verify(dailyShortMeasureRepository).save(captor.capture())
        assertEquals(pushDate, captor.value.logDate)
        assertEquals(1, captor.value.trialDay)
        verify(notificationService).createNotification(
            eq(100L),
            eq(NotificationMessageCode.DAILY_LOG_REMINDER),
            any(),
            eq(NotificationActionType.OPEN_DAILY_MEASURE),
            eq(999L)
        )
    }

    @Test
    fun `enrollAndDispatchToday propagates dispatch failure so the enrollment transaction rolls back`() {
        val startDate = pushDate.minusDays(1)
        val request = TrialEnrollRequestDto(100L, studyCode, TrialArm.MIST, startDate)
        val saved = enrollment(id = 7L, studentId = 100L, startDate = startDate)
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.existsByStudentIdAndActiveTrue(100L)).thenReturn(false)
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenReturn(saved)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(saved)
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        stubMeasureSave()
        whenever(notificationService.createNotification(any(), any(), any(), any(), anyOrNull()))
            .thenThrow(RuntimeException("simulated notification failure"))

        assertThrows(RuntimeException::class.java) { service.enrollAndDispatchToday(request) }
    }

    @Test
    fun `enrollAndDispatchToday does not dispatch outside trial day 1`() {
        val request = TrialEnrollRequestDto(100L, studyCode, TrialArm.MIST, pushDate)
        val saved = enrollment(id = 7L, studentId = 100L, startDate = pushDate)
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(trialEnrollmentRepository.existsByStudentIdAndActiveTrue(100L)).thenReturn(false)
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenReturn(saved)
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(100L)).thenReturn(saved)

        val dto = service.enrollAndDispatchToday(request)

        assertEquals(7L, dto.id)
        verify(dailyShortMeasureRepository, never()).save(any<DailyShortMeasureEntity>())
        verifyNoInteractions(notificationService)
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
    fun `unenroll unknown id throws NotFoundException`() {
        whenever(trialEnrollmentRepository.findById(42L)).thenReturn(Optional.empty())
        val ex = assertThrows(NotFoundException::class.java) { service.unenroll(42L) }
        assertEquals(TrialDailyPushService.ERROR_ENROLLMENT_NOT_FOUND, ex.message)
    }

    // ---------- researcher results ----------

    @Test
    fun `trial results group logs by enrollmentId and compute avoidance rate metrics`() {
        val priorEnrollment = enrollment(id = 1L, studentId = 100L, startDate = pushDate.minusDays(10), arm = TrialArm.MIST, active = false)
        val currentEnrollment = enrollment(id = 2L, studentId = 100L, startDate = pushDate.minusDays(2), arm = TrialArm.CONTROL, active = true)
        val otherStudent = enrollment(id = 3L, studentId = 200L, startDate = pushDate.minusDays(1), arm = TrialArm.CONTROL)

        whenever(trialEnrollmentRepository.findByStudyCode(studyCode)).thenReturn(listOf(priorEnrollment, currentEnrollment, otherStudent))
        whenever(dailyShortMeasureRepository.findByStudyCode(studyCode)).thenReturn(
            listOf(
                DailyShortMeasureEntity(
                    id = 11L, studentId = 100L, enrollmentId = 1L, logDate = pushDate.minusDays(9),
                    trialDay = 1, trialArm = TrialArm.MIST, studyCode = studyCode,
                    status = DailyMeasureStatus.COMPLETED, measureVersion = "PROTOCOL_20261207_v1",
                    q1MoodScore = 7, q2HadOpportunity = true, q3Avoided = true, q4TensionScore = 6
                ),
                DailyShortMeasureEntity(
                    id = 12L, studentId = 100L, enrollmentId = 2L, logDate = pushDate.minusDays(3),
                    trialDay = 1, trialArm = TrialArm.CONTROL, studyCode = studyCode,
                    status = DailyMeasureStatus.COMPLETED, measureVersion = "PROTOCOL_20261207_v1",
                    q1MoodScore = 8, q2HadOpportunity = true, q3Avoided = false, q4TensionScore = 3
                ),
                DailyShortMeasureEntity(
                    id = 13L, studentId = 100L, enrollmentId = 2L, logDate = pushDate.minusDays(2),
                    trialDay = 2, trialArm = TrialArm.CONTROL, studyCode = studyCode,
                    status = DailyMeasureStatus.COMPLETED, measureVersion = "PROTOCOL_20261207_v1",
                    q1MoodScore = 6, q2HadOpportunity = true, q3Avoided = true, q4TensionScore = 7
                ),
                DailyShortMeasureEntity(
                    id = 14L, studentId = 100L, enrollmentId = 2L, logDate = pushDate.minusDays(1),
                    trialDay = 3, trialArm = TrialArm.CONTROL, studyCode = studyCode,
                    status = DailyMeasureStatus.COMPLETED, measureVersion = "PROTOCOL_20261207_v1",
                    q1MoodScore = 9, q2HadOpportunity = false
                ),
                DailyShortMeasureEntity(
                    id = 15L, studentId = 100L, enrollmentId = 2L, logDate = pushDate,
                    trialDay = 4, trialArm = TrialArm.CONTROL, studyCode = studyCode,
                    status = DailyMeasureStatus.ASSIGNED, measureVersion = "PROTOCOL_20261207_v1"
                )
            )
        )

        val results = service.getTrialResults(studyCode)

        assertEquals(studyCode, results.studyCode)
        assertEquals(3, results.students.size)

        val priorResult = results.students[0]
        assertFalse(priorResult.active)
        assertEquals(1L, priorResult.assignedCount)
        assertEquals(1L, priorResult.completedCount)
        assertEquals(1L, priorResult.opportunityAnsweredDays)
        assertEquals(1L, priorResult.avoidedOpportunityDays)
        assertEquals(0L, priorResult.noOpportunityDays)
        assertEquals(0L, priorResult.missedDays)
        assertEquals(1.0, priorResult.avoidanceRate)
        assertEquals(listOf(pushDate.minusDays(9)), priorResult.logs.map { it.logDate })

        val currentResult = results.students[1]
        assertTrue(currentResult.active)
        assertEquals(4L, currentResult.assignedCount)
        assertEquals(3L, currentResult.completedCount)
        assertEquals(2L, currentResult.opportunityAnsweredDays)
        assertEquals(1L, currentResult.avoidedOpportunityDays)
        assertEquals(1L, currentResult.noOpportunityDays)
        assertEquals(1L, currentResult.missedDays)
        assertEquals(0.5, currentResult.avoidanceRate)

        val student200 = results.students[2]
        assertEquals(0L, student200.assignedCount)
        assertEquals(0L, student200.completedCount)
        assertNull(student200.avoidanceRate)
    }

    @Test
    fun `submitDailyLog marks SKIPPED when all 5 DAILY5 values are null or blank and allows same-day overwrite to COMPLETED`() {
        val measure = assignedMeasure().apply {
            q1MoodScore = 8
            interestLow = 2
            moodLow = 1
            participated = 3
            avoided = 1
            status = DailyMeasureStatus.COMPLETED
        }
        stubAssignedMeasure(measure = measure)

        val skipped = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                moodNow = null,
                q1MoodScore = null,
                interestLow = null,
                moodLow = "   ",
                participated = null,
                avoided = null
            )
        )

        assertEquals(DailyMeasureStatus.SKIPPED, skipped.status)
        assertEquals(LocalDateTime.ofInstant(pushInstant, ZoneId.of("Asia/Shanghai")), skipped.answeredAt)
        assertNull(skipped.moodNow)
        assertNull(skipped.interestLow)
        assertNull(skipped.moodLow)
        assertNull(skipped.participated)
        assertNull(skipped.avoided)
        assertEquals(DailyAvoidanceReason.MISSING, skipped.avoidanceReason)

        // Same-day overwrite from SKIPPED back to COMPLETED is allowed
        val completed = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(moodNow = intNode(6))
        )

        assertEquals(DailyMeasureStatus.COMPLETED, completed.status)
        assertEquals(6, completed.moodNow)
        assertEquals(LocalDateTime.ofInstant(pushInstant, ZoneId.of("Asia/Shanghai")), completed.answeredAt)
    }

    @Test
    fun `trial results exclude SKIPPED from completedCount and missedDays`() {
        val activeEnrollment = enrollment(id = 2L, studentId = 100L, startDate = pushDate.minusDays(3), arm = TrialArm.MIST, active = true)
        whenever(trialEnrollmentRepository.findByStudyCode(studyCode)).thenReturn(listOf(activeEnrollment))
        whenever(dailyShortMeasureRepository.findByStudyCode(studyCode)).thenReturn(
            listOf(
                DailyShortMeasureEntity(
                    id = 1L, studentId = 100L, enrollmentId = 2L, logDate = pushDate.minusDays(2),
                    trialDay = 1, trialArm = TrialArm.MIST, studyCode = studyCode,
                    status = DailyMeasureStatus.COMPLETED, measureVersion = "DAILY5",
                    q1MoodScore = 7
                ),
                DailyShortMeasureEntity(
                    id = 2L, studentId = 100L, enrollmentId = 2L, logDate = pushDate.minusDays(1),
                    trialDay = 2, trialArm = TrialArm.MIST, studyCode = studyCode,
                    status = DailyMeasureStatus.SKIPPED, measureVersion = "DAILY5",
                    answeredAt = LocalDateTime.ofInstant(pushInstant, ZoneId.of("Asia/Shanghai"))
                ),
                DailyShortMeasureEntity(
                    id = 3L, studentId = 100L, enrollmentId = 2L, logDate = pushDate,
                    trialDay = 3, trialArm = TrialArm.MIST, studyCode = studyCode,
                    status = DailyMeasureStatus.ASSIGNED, measureVersion = "DAILY5"
                )
            )
        )

        val result = service.getTrialResults(studyCode).students.single()
        assertEquals(3L, result.assignedCount)
        assertEquals(1L, result.completedCount)
        assertEquals(1L, result.missedDays)
    }

    @Test
    fun `submitDailyLog invalidates OPEN_DAILY_MEASURE notification actions on COMPLETED submission`() {
        val measure = stubAssignedMeasure()

        service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(moodNow = intNode(7))
        )

        verify(notificationService).invalidateActions(
            NotificationActionType.OPEN_DAILY_MEASURE,
            measure.id!!
        )
    }

    @Test
    fun `submitDailyLog invalidates OPEN_DAILY_MEASURE notification actions on explicit SKIPPED submission`() {
        val measure = stubAssignedMeasure()

        val result = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(
                moodNow = null,
                interestLow = null,
                moodLow = null,
                participated = null,
                avoided = null
            )
        )

        assertEquals(DailyMeasureStatus.SKIPPED, result.status)
        verify(notificationService).invalidateActions(
            NotificationActionType.OPEN_DAILY_MEASURE,
            measure.id!!
        )
    }
}
