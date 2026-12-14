package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.TrialDailyLogSubmitDto
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.DailyShortMeasureContent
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
            any(),
            isNull()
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
        verify(notificationService, times(1)).createNotification(eq(102L), any(), any(), any(), isNull())
        verify(notificationService, never()).createNotification(eq(101L), any(), any(), any(), isNull())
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

    // ---------- official A2a 5-item measure content ----------

    @Test
    fun `measure definition contains exactly the 5 verbatim A2a items`() {
        val def = service.getDailyMeasureDefinition()
        assertEquals("A2a_v1", def.measureVersion)
        assertEquals(listOf("q1", "q2", "q3", "q4", "q5"), def.items.map { it.id })
        assertEquals("此时此刻，你的心情怎么样？请圈出一个数字。", def.items[0].prompt)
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
        assertTrue(def.countingGuidance.contains("记不清可以留空"))
    }

    // ---------- answer ingestion ----------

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
    fun `partial submit is accepted, marks measure completed, and sets answeredAt in pushZone`() {
        val measure = stubAssignedMeasure()
        val dto = service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 6))

        assertEquals(DailyMeasureStatus.COMPLETED, dto.status)
        assertEquals(6, dto.q1MoodScore)
        assertEquals(DailyShortMeasureContent.MEASURE_VERSION, dto.measureVersion)
        assertNull(dto.q2Anhedonia)
        assertNull(dto.q4SocialInteractions)
        assertEquals(LocalDateTime.ofInstant(pushInstant, ZoneId.of("Asia/Shanghai")), measure.answeredAt)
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

        val dto = zonedService.submitDailyLog(100L, null, TrialDailyLogSubmitDto(q1MoodScore = 7))

        assertEquals(shanghaiDate, dto.logDate)
        assertEquals(LocalDateTime.of(2025, 6, 11, 1, 0), measure.answeredAt)
    }

    @Test
    fun `submitting all-null answers throws ValidationException`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto())
        }
        assertEquals(TrialDailyPushService.ERROR_EMPTY_ANSWERS, ex.message)
    }

    @Test
    fun `q1 boundary validation rejects -1 and 11 with ValidationException and accepts 0 and 10`() {
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = -1))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 11))
        }
        stubAssignedMeasure()
        assertEquals(0, service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 0)).q1MoodScore)
        assertEquals(10, service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 10)).q1MoodScore)
    }

    @Test
    fun `q2 and q3 reject out-of-range values with ValidationException and accept 0 and 4`() {
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q2Anhedonia = -1))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q2Anhedonia = 5))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q3LowMood = -1))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q3LowMood = 5))
        }
        stubAssignedMeasure()
        val dto = service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q2Anhedonia = 0, q3LowMood = 4))
        assertEquals(0, dto.q2Anhedonia)
        assertEquals(4, dto.q3LowMood)
    }

    @Test
    fun `q4 and q5 reject negative counts with ValidationException but accept zero`() {
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q4SocialInteractions = -1))
        }
        assertThrows(ValidationException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q5AvoidedExchanges = -3))
        }
        stubAssignedMeasure()
        val dto = service.submitDailyLog(
            100L,
            pushDate,
            TrialDailyLogSubmitDto(q4SocialInteractions = 0, q5AvoidedExchanges = 2)
        )
        assertEquals(0, dto.q4SocialInteractions)
        assertEquals(2, dto.q5AvoidedExchanges)
    }

    @Test
    fun `partial resubmit preserves previously saved answers and updates measureVersion`() {
        val measure = stubAssignedMeasure()

        service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 3, q2Anhedonia = 2))
        val second = service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q4SocialInteractions = 5))

        assertEquals(3, second.q1MoodScore)
        assertEquals(2, second.q2Anhedonia)
        assertEquals(5, second.q4SocialInteractions)
        assertNull(second.q3LowMood)
        assertEquals(DailyShortMeasureContent.MEASURE_VERSION, measure.measureVersion)
        verify(dailyShortMeasureRepository, times(2)).save(any<DailyShortMeasureEntity>())
    }

    @Test
    fun `submit without an assigned measure throws NotFoundException`() {
        whenever(dailyShortMeasureRepository.findByStudentIdAndLogDate(100L, pushDate)).thenReturn(null)
        val ex = assertThrows(NotFoundException::class.java) {
            service.submitDailyLog(100L, pushDate, TrialDailyLogSubmitDto(q1MoodScore = 5))
        }
        assertEquals(TrialDailyPushService.ERROR_MEASURE_NOT_FOUND, ex.message)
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
    fun `trial results group logs by enrollmentId so re-enrolled student records are not double-counted`() {
        val priorEnrollment = enrollment(id = 1L, studentId = 100L, startDate = pushDate.minusDays(10), arm = TrialArm.MIST, active = false)
        val currentEnrollment = enrollment(id = 2L, studentId = 100L, startDate = pushDate.minusDays(2), arm = TrialArm.CONTROL, active = true)
        val otherStudent = enrollment(id = 3L, studentId = 200L, startDate = pushDate.minusDays(1), arm = TrialArm.CONTROL)

        whenever(trialEnrollmentRepository.findByStudyCode(studyCode)).thenReturn(listOf(priorEnrollment, currentEnrollment, otherStudent))
        whenever(dailyShortMeasureRepository.findByStudyCode(studyCode)).thenReturn(
            listOf(
                DailyShortMeasureEntity(
                    11L, 100L, 1L, pushDate.minusDays(9), 1, TrialArm.MIST, studyCode,
                    DailyMeasureStatus.COMPLETED, "A2a_v1", 7, 2, 1, 3, 1, null
                ),
                DailyShortMeasureEntity(
                    12L, 100L, 2L, pushDate.minusDays(1), 1, TrialArm.CONTROL, studyCode,
                    DailyMeasureStatus.COMPLETED, "A2a_v1", 8, 1, 0, 4, 0, null
                ),
                DailyShortMeasureEntity(
                    13L, 100L, 2L, pushDate, 2, TrialArm.CONTROL, studyCode,
                    DailyMeasureStatus.ASSIGNED, "A2a_v1", null, null, null, null, null, null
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
        assertEquals(listOf(pushDate.minusDays(9)), priorResult.logs.map { it.logDate })

        val currentResult = results.students[1]
        assertTrue(currentResult.active)
        assertEquals(2L, currentResult.assignedCount)
        assertEquals(1L, currentResult.completedCount)
        assertEquals(listOf(pushDate.minusDays(1), pushDate), currentResult.logs.map { it.logDate })

        val student200 = results.students[2]
        assertEquals(0L, student200.assignedCount)
        assertEquals(0L, student200.completedCount)
    }
}
