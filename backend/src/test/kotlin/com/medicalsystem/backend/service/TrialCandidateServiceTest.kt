package com.medicalsystem.backend.service

import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.config.AssessmentCatalogLoader
import com.medicalsystem.backend.dto.AssessmentSubmissionResponseDto
import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.dto.SubmitAssessmentRequest
import com.medicalsystem.backend.dto.TrialEnrollRequestDto
import com.medicalsystem.backend.dto.TrialEnrollmentDto
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskStatus
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialRandomizationSlotEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.AssessmentScale
import com.medicalsystem.backend.model.AssessmentSection
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialRandomizationSlotJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.eq
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Optional
import java.util.concurrent.atomic.AtomicLong
import kotlin.random.Random

@ExtendWith(MockitoExtension::class)
class TrialCandidateServiceTest {

    @Mock
    private lateinit var candidateRepository: TrialCandidateJpaRepository

    @Mock
    private lateinit var slotRepository: TrialRandomizationSlotJpaRepository

    @Mock
    private lateinit var studentRepository: StudentJpaRepository

    @Mock
    private lateinit var userRepository: UserJpaRepository

    @Mock
    private lateinit var assignmentJpaRepository: AssessmentAssignmentJpaRepository

    @Mock
    private lateinit var catalogLoader: AssessmentCatalogLoader

    @Mock
    private lateinit var assessmentService: AssessmentService

    @Mock
    private lateinit var researchSubjectService: ResearchSubjectService

    @Mock
    private lateinit var trialDailyPushService: TrialDailyPushService

    @Mock
    private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository

    @Mock
    private lateinit var researchIdentityMapRepository: ResearchIdentityMapRepository

    @Mock
    private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository

    private lateinit var service: TrialCandidateService
    private val objectMapper = jacksonObjectMapper().registerModule(JavaTimeModule())
    private val fixedInstant = Instant.parse("2025-06-10T12:00:00Z")
    private val fixedZone = ZoneId.of("Asia/Shanghai")
    private val fixedDate = LocalDate.ofInstant(fixedInstant, fixedZone)

    private val college = CollegeEntity(id = 1L, name = "CS")
    private val major = MajorEntity(id = 1L, name = "SE", college = college)

    @BeforeEach
    fun setUp() {
        service = TrialCandidateService(
            candidateRepository = candidateRepository,
            slotRepository = slotRepository,
            studentRepository = studentRepository,
            userRepository = userRepository,
            assignmentJpaRepository = assignmentJpaRepository,
            catalogLoader = catalogLoader,
            assessmentService = assessmentService,
            researchSubjectService = researchSubjectService,
            trialDailyPushService = trialDailyPushService,
            trialEnrollmentRepository = trialEnrollmentRepository,
            researchIdentityMapRepository = researchIdentityMapRepository,
            behavioralTaskRepository = behavioralTaskRepository,
            transactionManager = null,
            pushZone = "Asia/Shanghai",
            clock = Clock.fixed(fixedInstant, fixedZone)
        )
        service.random = Random(42)
    }

    private fun makeUser(id: Long) = UserEntity(
        id = id,
        name = "Student $id",
        role = UserRole.STUDENT,
        email = EmailAddress("s$id@univ.edu.cn"),
        status = AccountStatus.ACTIVE
    )

    private fun makeStudent(id: Long) = StudentEntity(
        id = id,
        studentNumber = "202500$id",
        name = "Student $id",
        major = major,
        enrollmentDate = LocalDate.of(2024, 9, 1)
    )

    private fun lsasAnswersWithTotal(targetTotal: Int): Map<String, Int> {
        val map = mutableMapOf<String, Int>()
        var remaining = targetTotal
        for (i in 1..24) {
            val fear = minOf(3, remaining)
            remaining -= fear
            val avoidance = minOf(3, remaining)
            remaining -= avoidance
            map["lsas_%02d_fear".format(i)] = fear
            map["lsas_%02d_avoidance".format(i)] = avoidance
        }
        return map
    }

    @Test
    fun `LSAS-SR score 37 and score 38 both set BASELINE_PENDING while recording threshold metadata`() {
        val student1 = makeStudent(101L)
        val user1 = makeUser(101L)
        val assignment37 = AssessmentAssignmentEntity(
            id = 501L,
            student = student1,
            assignedByUser = user1,
            batteryCode = "lsas_sr",
            status = AssessmentStatus.COMPLETED,
            answersJson = objectMapper.writeValueAsString(lsasAnswersWithTotal(37)),
            trialTimepoint = "BASELINE"
        )
        whenever(studentRepository.existsById(101L)).thenReturn(true)
        whenever(assignmentJpaRepository.findById(501L)).thenReturn(Optional.of(assignment37))
        whenever(candidateRepository.findByStudentId(101L)).thenReturn(null)
        whenever(candidateRepository.save(any<TrialCandidateEntity>())).thenAnswer { it.getArgument(0) }

        val belowThreshold = service.recordScreeningFromLsas(101L, 501L)
        assertEquals(TrialCandidateStatus.BASELINE_PENDING, belowThreshold.status)
        assertEquals(37, belowThreshold.lsasTotalScore)
        assertEquals(false, belowThreshold.meetsLsasThreshold)

        val student2 = makeStudent(102L)
        val user2 = makeUser(102L)
        val assignment38 = AssessmentAssignmentEntity(
            id = 502L,
            student = student2,
            assignedByUser = user2,
            batteryCode = "lsas_sr",
            status = AssessmentStatus.COMPLETED,
            answersJson = objectMapper.writeValueAsString(lsasAnswersWithTotal(38)),
            trialTimepoint = "BASELINE"
        )
        whenever(studentRepository.existsById(102L)).thenReturn(true)
        whenever(assignmentJpaRepository.findById(502L)).thenReturn(Optional.of(assignment38))
        whenever(candidateRepository.findByStudentId(102L)).thenReturn(null)

        val eligible = service.recordScreeningFromLsas(102L, 502L)
        assertEquals(TrialCandidateStatus.BASELINE_PENDING, eligible.status)
        assertEquals(38, eligible.lsasTotalScore)
        assertEquals(true, eligible.meetsLsasThreshold)
    }

    @Test
    fun `randomizeEligibleStudent rejects unconsented, missing covariates, and missing Day 1 task but allows low LSAS`() {
        whenever(studentRepository.existsById(100L)).thenReturn(true)

        // 1. No candidate / unconsented
        whenever(candidateRepository.findByStudentId(100L)).thenReturn(null)
        val exConsent = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(100L)
        }
        assertEquals(TrialCandidateService.ERROR_CONSENT_REQUIRED, exConsent.message)

        // 1b. Consented but LSAS-SR not completed at all is rejected
        val unscreened = TrialCandidateEntity(
            id = 1L,
            studentId = 100L,
            status = TrialCandidateStatus.CONSENTED,
            consentAccepted = true,
            meetsLsasThreshold = null,
            lsasTotalScore = null,
            lsasAssignmentId = null,
            baselineCovariatesCompleted = false
        )
        whenever(candidateRepository.findByStudentId(100L)).thenReturn(unscreened)
        val exLsasMissing = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(100L)
        }
        assertEquals(TrialCandidateService.ERROR_LSAS_NOT_COMPLETED, exLsasMissing.message)

        // 2. Consented with LSAS threshold not met should NOT be rejected for LSAS; proceeds to check covariates
        val candidate = TrialCandidateEntity(
            id = 1L,
            studentId = 100L,
            status = TrialCandidateStatus.SCREENED_INELIGIBLE,
            consentAccepted = true,
            meetsLsasThreshold = false,
            baselineCovariatesCompleted = false
        )
        whenever(candidateRepository.findByStudentId(100L)).thenReturn(candidate)
        val exCovLowLsas = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(100L)
        }
        assertEquals(TrialCandidateService.ERROR_BASELINE_COVARIATES_INCOMPLETE, exCovLowLsas.message)

        // 3. LSAS met, missing baseline covariates
        candidate.status = TrialCandidateStatus.BASELINE_PENDING
        candidate.meetsLsasThreshold = true
        candidate.baselineCovariatesCompleted = false
        val exCov = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(100L)
        }
        assertEquals(TrialCandidateService.ERROR_BASELINE_COVARIATES_INCOMPLETE, exCov.message)

        // 4. Baseline covariates met, missing Day 1 behavioral task
        candidate.baselineCovariatesCompleted = true
        candidate.day1BehavioralTaskCompleted = false
        val exDay1 = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(100L)
        }
        assertEquals(TrialCandidateService.ERROR_DAY1_TASK_INCOMPLETE, exDay1.message)

        // 5. Day 1 task met, missing BFNE-12 baseline completion
        candidate.day1BehavioralTaskCompleted = true
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                100L,
                TrialCandidateService.SCALE_BFNE_12,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(emptyList())
        val exBfne = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(100L)
        }
        assertEquals(TrialCandidateService.ERROR_BFNE_12_INCOMPLETE, exBfne.message)

        verify(researchSubjectService, never()).enroll(any(), any())
    }

    @Test
    fun `randomizeEligibleStudent is idempotent when already ACTIVE`() {
        val activeCandidate = TrialCandidateEntity(
            id = 5L,
            studentId = 100L,
            status = TrialCandidateStatus.ACTIVE,
            consentAccepted = true,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = true,
            day1BehavioralTaskCompleted = true,
            studyCode = "SUB-EXISTING",
            aliasDisplay = "S-005",
            trialArm = TrialArm.MIST,
            enrollmentId = 99L
        )
        whenever(studentRepository.existsById(100L)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(100L)).thenReturn(activeCandidate)

        val result = service.randomizeEligibleStudent(100L)
        assertEquals(TrialCandidateStatus.ACTIVE, result.status)
        assertEquals("SUB-EXISTING", result.studyCode)
        assertEquals(TrialArm.MIST, result.trialArm)
        verify(researchSubjectService, never()).enroll(any(), any())
        verify(trialDailyPushService, never()).enroll(any())
    }

    @Test
    fun `variable-block 1-to-1 randomizer balances MIST and CONTROL within every block of 4 or 6`() {
        val candidatesByStudent = mutableMapOf<Long, TrialCandidateEntity>()
        val slots = mutableListOf<TrialRandomizationSlotEntity>()
        val slotIdSeq = AtomicLong(1L)
        val enrollmentIdSeq = AtomicLong(1L)

        whenever(studentRepository.existsById(any())).thenReturn(true)
        whenever(candidateRepository.findByStudentId(any())).thenAnswer { inv ->
            candidatesByStudent[inv.getArgument<Long>(0)]
        }
        whenever(candidateRepository.saveAndFlush(any<TrialCandidateEntity>())).thenAnswer { inv ->
            val entity = inv.getArgument<TrialCandidateEntity>(0)
            candidatesByStudent[entity.studentId] = entity
            entity
        }
        whenever(slotRepository.findFirstByAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc()).thenAnswer {
            slots.filter { it.assignedCandidateId == null }
                .minWithOrNull(compareBy({ it.blockIndex }, { it.slotIndex }))
        }
        whenever(slotRepository.findTopByOrderByBlockIndexDesc()).thenAnswer {
            slots.maxByOrNull { it.blockIndex }
        }
        whenever(slotRepository.saveAll(any<Iterable<TrialRandomizationSlotEntity>>())).thenAnswer { inv ->
            val saved = inv.getArgument<Iterable<TrialRandomizationSlotEntity>>(0).map { s ->
                TrialRandomizationSlotEntity(
                    id = slotIdSeq.getAndIncrement(),
                    blockIndex = s.blockIndex,
                    blockSize = s.blockSize,
                    slotIndex = s.slotIndex,
                    trialArm = s.trialArm,
                    assignedCandidateId = s.assignedCandidateId,
                    assignedAt = s.assignedAt,
                    createdAt = s.createdAt
                )
            }
            slots.addAll(saved)
            saved
        }
        whenever(slotRepository.saveAndFlush(any<TrialRandomizationSlotEntity>())).thenAnswer { inv ->
            val updated = inv.getArgument<TrialRandomizationSlotEntity>(0)
            val idx = slots.indexOfFirst { it.id == updated.id }
            if (idx >= 0) {
                slots[idx] = updated
            }
            updated
        }
        whenever(researchSubjectService.enroll(any(), eq(null))).thenAnswer { inv ->
            val sid = inv.getArgument<Long>(0)
            ResearchSubjectDto(
                studyCode = "SUB-%04d".format(sid),
                aliasDisplay = "S-%03d".format(sid),
                active = true,
                enrolledAt = Instant.now(),
                note = null
            )
        }
        whenever(trialDailyPushService.enroll(any<TrialEnrollRequestDto>())).thenAnswer { inv ->
            val req = inv.getArgument<TrialEnrollRequestDto>(0)
            TrialEnrollmentDto(
                id = enrollmentIdSeq.getAndIncrement(),
                studentId = req.studentId,
                studyCode = req.studyCode,
                trialArm = req.trialArm,
                startDate = req.startDate,
                active = true
            )
        }

        val totalStudents = 24
        for (i in 1..totalStudents) {
            val sid = i.toLong()
            whenever(
                assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                    sid,
                    TrialCandidateService.SCALE_BFNE_12,
                    TrialCandidateService.TIMEPOINT_BASELINE
                )
            ).thenReturn(
                listOf(
                    AssessmentAssignmentEntity(
                        id = 1000L + sid,
                        student = makeStudent(sid),
                        assignedByUser = makeUser(sid),
                        batteryCode = TrialCandidateService.SCALE_BFNE_12,
                        status = AssessmentStatus.COMPLETED,
                        trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
                    )
                )
            )
            candidatesByStudent[sid] = TrialCandidateEntity(
                id = sid,
                studentId = sid,
                status = TrialCandidateStatus.BASELINE_PENDING,
                consentAccepted = true,
                meetsLsasThreshold = true,
                baselineCovariatesCompleted = true,
                day1BehavioralTaskCompleted = true
            )
            val res = service.randomizeEligibleStudent(sid)
            assertEquals(TrialCandidateStatus.ACTIVE, res.status)
            assertNotNull(res.trialArm)
            verify(trialDailyPushService).dispatchTodayForStudent(sid)
        }

        val assignedSlots = slots.filter { it.assignedCandidateId != null }
        assertEquals(totalStudents, assignedSlots.size)

        val slotsByBlock = slots.groupBy { it.blockIndex }
        assertTrue(slotsByBlock.size >= 4)
        for ((_, blockSlots) in slotsByBlock) {
            val blockSize = blockSlots.first().blockSize
            assertTrue(blockSize == 4 || blockSize == 6)
            assertEquals(blockSize, blockSlots.size)
            val mistCount = blockSlots.count { it.trialArm == TrialArm.MIST }
            val controlCount = blockSlots.count { it.trialArm == TrialArm.CONTROL }
            assertEquals(blockSize / 2, mistCount)
            assertEquals(blockSize / 2, controlCount)
        }
    }

    @Test
    fun `deferCandidate and markDropout update statuses and deactivate active enrollment`() {
        val candidate = TrialCandidateEntity(
            id = 10L,
            studentId = 200L,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            studyCode = "SUB-DEFER-1",
            aliasDisplay = "S-010"
        )
        whenever(candidateRepository.findByStudyCode("SUB-DEFER-1")).thenReturn(candidate)
        whenever(candidateRepository.save(any<TrialCandidateEntity>())).thenAnswer { it.getArgument(0) }

        val deferred = service.deferCandidate("SUB-DEFER-1", "Exam week")
        assertEquals(TrialCandidateStatus.DEFERRED, deferred.status)
        assertEquals("Exam week", deferred.deferralReason)
        assertNotNull(deferred.deferredAt)

        val activeCandidate = TrialCandidateEntity(
            id = 11L,
            studentId = 201L,
            status = TrialCandidateStatus.ACTIVE,
            studyCode = "SUB-DROP-1",
            aliasDisplay = "S-011",
            trialArm = TrialArm.MIST,
            enrollmentId = 88L
        )
        val activeEnrollment = TrialEnrollmentEntity(
            id = 88L,
            studentId = 201L,
            studyCode = "SUB-DROP-1",
            trialArm = TrialArm.MIST,
            startDate = fixedDate.minusDays(2),
            active = true
        )
        whenever(candidateRepository.findByStudyCode("SUB-DROP-1")).thenReturn(activeCandidate)
        whenever(trialEnrollmentRepository.findById(88L)).thenReturn(Optional.of(activeEnrollment))
        whenever(trialEnrollmentRepository.findByStudentIdAndActiveTrue(201L)).thenReturn(null)
        whenever(trialEnrollmentRepository.save(any<TrialEnrollmentEntity>())).thenAnswer { it.getArgument(0) }

        val dropped = service.markDropout("SUB-DROP-1", "Withdrew consent", "DAY_3")
        assertEquals(TrialCandidateStatus.DROPPED_OUT, dropped.status)
        assertEquals("Withdrew consent", dropped.dropoutReason)
        assertEquals("DAY_3", dropped.dropoutStage)
        assertNotNull(dropped.droppedAt)
        assertFalse(activeEnrollment.active)
        verify(trialEnrollmentRepository).save(activeEnrollment)
    }

    @Test
    fun `prepareTrialAssessment and submitTrialAssessment handle timepoints, conflicts, and baseline hooks`() {
        val studentId = 300L
        val student = makeStudent(studentId)
        val user = makeUser(studentId)
        val covScale = AssessmentScale(
            batteryCode = "trial_baseline_covariates",
            title = "Baseline Covariates",
            subtitle = null,
            description = "",
            duration = "3 分钟",
            estimatedMinutes = 3,
            instructions = "",
            introItems = emptyList(),
            orderNum = 1,
            sections = listOf(
                AssessmentSection(
                    code = "trial_baseline_covariates",
                    title = "Baseline Covariates",
                    subtitle = null,
                    description = null,
                    orderNum = 1,
                    questionCount = 0,
                    questions = emptyList()
                )
            )
        )

        whenever(catalogLoader.getScaleDetail("trial_baseline_covariates")).thenReturn(covScale)
        whenever(assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId, "trial_baseline_covariates", "BASELINE"
        )).thenReturn(emptyList())
        whenever(studentRepository.findById(studentId)).thenReturn(Optional.of(student))
        whenever(userRepository.findById(studentId)).thenReturn(Optional.of(user))
        whenever(assignmentJpaRepository.saveAndFlush(any<AssessmentAssignmentEntity>())).thenAnswer { inv ->
            val a = inv.getArgument<AssessmentAssignmentEntity>(0)
            AssessmentAssignmentEntity(
                id = 777L,
                student = a.student,
                assignedByUser = a.assignedByUser,
                batteryCode = a.batteryCode,
                status = a.status,
                assignedAt = a.assignedAt,
                trialTimepoint = a.trialTimepoint
            )
        }

        val prepared = service.prepareTrialAssessment(studentId, "baseline", "trial_baseline_covariates")
        assertEquals(777L, prepared.assignmentId)
        assertEquals("BASELINE", prepared.timepoint)
        assertEquals("trial_baseline_covariates", prepared.scaleCode)
        assertEquals(AssessmentStatus.PENDING, prepared.status)

        val candidate = TrialCandidateEntity(
            id = 20L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            meetsLsasThreshold = true
        )
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(candidateRepository.save(any<TrialCandidateEntity>())).thenAnswer { it.getArgument(0) }
        whenever(
            assessmentService.submitAssessment(
                eq(777L),
                any<SubmitAssessmentRequest>(),
                any<User>()
            )
        ).thenReturn(
            AssessmentSubmissionResponseDto(
                success = true,
                assignmentId = 777L,
                totalQuestionsAnswered = 6,
                completedAt = LocalDateTime.ofInstant(fixedInstant, fixedZone)
            )
        )

        val submitted = service.submitTrialAssessment(
            studentId = studentId,
            timepoint = "baseline",
            code = "trial_baseline_covariates",
            answers = mapOf("distress" to 5)
        )
        assertTrue(submitted.success)
        assertEquals("COMPLETED", submitted.status)
        assertTrue(candidate.baselineCovariatesCompleted)
        assertEquals(true, submitted.onboarding?.baselineCovariatesCompleted)

        val completedAssignment = AssessmentAssignmentEntity(
            id = 777L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_baseline_covariates",
            status = AssessmentStatus.COMPLETED,
            trialTimepoint = "BASELINE"
        )
        whenever(assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId, "trial_baseline_covariates", "BASELINE"
        )).thenReturn(listOf(completedAssignment))

        val conflict = assertThrows(ConflictException::class.java) {
            service.prepareTrialAssessment(studentId, "BASELINE", "trial_baseline_covariates")
        }
        assertEquals(TrialCandidateService.ERROR_SCALE_ALREADY_COMPLETED, conflict.message)
    }

    @Test
    fun `prepareTrialAssessment returns earliest PENDING row when duplicate PENDING assignments exist`() {
        val studentId = 301L
        val student = makeStudent(studentId)
        val user = makeUser(studentId)
        val covScale = AssessmentScale(
            batteryCode = "trial_baseline_covariates",
            title = "Baseline Covariates",
            subtitle = null,
            description = "",
            duration = "3 分钟",
            estimatedMinutes = 3,
            instructions = "",
            introItems = emptyList(),
            orderNum = 1,
            sections = listOf(
                AssessmentSection(
                    code = "trial_baseline_covariates",
                    title = "Baseline Covariates",
                    subtitle = null,
                    description = null,
                    orderNum = 1,
                    questionCount = 0,
                    questions = emptyList()
                )
            )
        )
        val earliestPending = AssessmentAssignmentEntity(
            id = 801L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_baseline_covariates",
            status = AssessmentStatus.PENDING,
            trialTimepoint = "BASELINE"
        )
        val duplicatePending = AssessmentAssignmentEntity(
            id = 802L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_baseline_covariates",
            status = AssessmentStatus.PENDING,
            trialTimepoint = "BASELINE"
        )

        whenever(catalogLoader.getScaleDetail("trial_baseline_covariates")).thenReturn(covScale)
        whenever(assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId, "trial_baseline_covariates", "BASELINE"
        )).thenReturn(listOf(earliestPending, duplicatePending))

        val prepared = service.prepareTrialAssessment(studentId, "BASELINE", "trial_baseline_covariates")
        assertEquals(801L, prepared.assignmentId)
        assertEquals(AssessmentStatus.PENDING, prepared.status)
        verify(assignmentJpaRepository, never()).saveAndFlush(any<AssessmentAssignmentEntity>())
    }

    @Test
    fun `prepareTrialAssessment throws ConflictException when duplicate rows include PENDING and COMPLETED`() {
        val studentId = 302L
        val student = makeStudent(studentId)
        val user = makeUser(studentId)
        val covScale = AssessmentScale(
            batteryCode = "trial_baseline_covariates",
            title = "Baseline Covariates",
            subtitle = null,
            description = "",
            duration = "3 分钟",
            estimatedMinutes = 3,
            instructions = "",
            introItems = emptyList(),
            orderNum = 1,
            sections = listOf(
                AssessmentSection(
                    code = "trial_baseline_covariates",
                    title = "Baseline Covariates",
                    subtitle = null,
                    description = null,
                    orderNum = 1,
                    questionCount = 0,
                    questions = emptyList()
                )
            )
        )
        val pendingRow = AssessmentAssignmentEntity(
            id = 811L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_baseline_covariates",
            status = AssessmentStatus.PENDING,
            trialTimepoint = "BASELINE"
        )
        val completedRow = AssessmentAssignmentEntity(
            id = 812L,
            student = student,
            assignedByUser = user,
            batteryCode = "trial_baseline_covariates",
            status = AssessmentStatus.COMPLETED,
            trialTimepoint = "BASELINE"
        )

        whenever(catalogLoader.getScaleDetail("trial_baseline_covariates")).thenReturn(covScale)
        whenever(assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId, "trial_baseline_covariates", "BASELINE"
        )).thenReturn(listOf(pendingRow, completedRow))

        val conflict = assertThrows(ConflictException::class.java) {
            service.prepareTrialAssessment(studentId, "BASELINE", "trial_baseline_covariates")
        }
        assertEquals(TrialCandidateService.ERROR_SCALE_ALREADY_COMPLETED, conflict.message)
        verify(assignmentJpaRepository, never()).saveAndFlush(any<AssessmentAssignmentEntity>())
    }

    @Test
    fun `getMyOnboardingState sets commSelfEfficacyCompleted when comm_self_efficacy BASELINE is completed`() {
        val studentId = 302L
        val student = makeStudent(studentId)
        val user = makeUser(studentId)
        val candidate = TrialCandidateEntity(
            id = 302L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = false
        )
        val completedCse = AssessmentAssignmentEntity(
            id = 901L,
            student = student,
            assignedByUser = user,
            batteryCode = "comm_self_efficacy",
            status = AssessmentStatus.COMPLETED,
            trialTimepoint = "BASELINE"
        )
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
            studentId, "comm_self_efficacy", "BASELINE"
        )).thenReturn(listOf(completedCse))

        val onboarding = service.getMyOnboardingState(studentId)
        assertTrue(onboarding.commSelfEfficacyCompleted)
        assertFalse(onboarding.baselineCovariatesCompleted)
    }

    @Test
    fun `getFunnelSummary and listCandidates aggregate accurately without exposing studentId`() {
        val c1 = TrialCandidateEntity(
            id = 1L,
            studentId = 1001L,
            status = TrialCandidateStatus.ACTIVE,
            studyCode = "SUB-001",
            aliasDisplay = "S-001",
            trialArm = TrialArm.MIST,
            lsasTotalScore = 62,
            meetsLsasThreshold = true
        )
        val c2 = TrialCandidateEntity(
            id = 2L,
            studentId = 1002L,
            status = TrialCandidateStatus.SCREENED_INELIGIBLE,
            lsasTotalScore = 30,
            meetsLsasThreshold = false
        )
        whenever(candidateRepository.findAllByOrderByCreatedAtDesc()).thenReturn(listOf(c1, c2))

        val funnel = service.getFunnelSummary()
        assertEquals(2L, funnel.totalCandidates)
        assertEquals(1L, funnel.mistCount)
        assertEquals(0L, funnel.controlCount)
        assertEquals(1L, funnel.countsByStatus[TrialCandidateStatus.ACTIVE])
        assertEquals(1L, funnel.countsByStatus[TrialCandidateStatus.SCREENED_INELIGIBLE])
        assertEquals(0L, funnel.countsByStatus[TrialCandidateStatus.DEFERRED])

        val list = service.listCandidates()
        assertEquals(2, list.size)
        assertEquals("SUB-001", list[0].studyCode)
        assertEquals("S-001", list[0].aliasDisplay)
        val serialized = objectMapper.writeValueAsString(list)
        assertFalse(serialized.contains("studentId"))
        assertFalse(serialized.contains("1001"))
        assertFalse(serialized.contains("1002"))
    }

    @Test
    fun `getMyOnboardingState reconciles day1BehavioralTaskCompleted when BASELINE task exists`() {
        val studentId = 42L
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        val candidate = TrialCandidateEntity(
            id = 10L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            lsasTotalScore = 54,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = true,
            day1BehavioralTaskCompleted = false
        )
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                TrialCandidateService.SCALE_BFNE_12,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(
            listOf(
                AssessmentAssignmentEntity(
                    id = 990L,
                    student = makeStudent(studentId),
                    assignedByUser = makeUser(studentId),
                    batteryCode = TrialCandidateService.SCALE_BFNE_12,
                    status = AssessmentStatus.COMPLETED,
                    trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
                )
            )
        )
        whenever(behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, BehavioralTaskTimepoint.BASELINE))
            .thenReturn(
                BehavioralTaskEntity(
                    id = 99L,
                    studentId = studentId,
                    timepoint = BehavioralTaskTimepoint.BASELINE,
                    scenarioCode = "S1",
                    blindToken = "BLIND-099",
                    turn1UserText = "t1",
                    turn1NpcReply = "n1",
                    turn2UserText = "t2",
                    turn2NpcReply = "n2",
                    submittedAt = LocalDateTime.ofInstant(fixedInstant, fixedZone)
                )
            )

        val state = service.getMyOnboardingState(studentId)

        assertTrue(state.day1BehavioralTaskCompleted)
        assertTrue(state.bfne12Completed)
        assertTrue(state.eligibleForRandomization)
    }

    @Test
    fun `getMyOnboardingState gates eligibleForRandomization on bfne12Completed with legacy exemption`() {
        val studentId = 43L
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        val pendingCandidate = TrialCandidateEntity(
            id = 43L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            lsasTotalScore = 54,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = true,
            day1BehavioralTaskCompleted = true
        )
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(pendingCandidate)
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                TrialCandidateService.SCALE_BFNE_12,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(emptyList())

        val pendingState = service.getMyOnboardingState(studentId)
        assertFalse(pendingState.bfne12Completed)
        assertFalse(pendingState.eligibleForRandomization)

        // Legacy candidates already RANDOMIZED or ACTIVE are exempt from BFNE-12 gating
        for (legacyStatus in listOf(TrialCandidateStatus.RANDOMIZED, TrialCandidateStatus.ACTIVE)) {
            pendingCandidate.status = legacyStatus
            val legacyState = service.getMyOnboardingState(studentId)
            assertFalse(legacyState.bfne12Completed)
            assertTrue(legacyState.eligibleForRandomization, "Expected $legacyStatus to be exempt from BFNE-12 gating")
        }
    }

    @Test
    fun `randomizeEligibleStudent succeeds and syncs flag when BASELINE task exists despite false flag`() {
        val studentId = 42L
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        val candidate = TrialCandidateEntity(
            id = 10L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            lsasTotalScore = 54,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = true,
            day1BehavioralTaskCompleted = false
        )
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                TrialCandidateService.SCALE_BFNE_12,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(
            listOf(
                AssessmentAssignmentEntity(
                    id = 991L,
                    student = makeStudent(studentId),
                    assignedByUser = makeUser(studentId),
                    batteryCode = TrialCandidateService.SCALE_BFNE_12,
                    status = AssessmentStatus.COMPLETED,
                    trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
                )
            )
        )
        whenever(behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, BehavioralTaskTimepoint.BASELINE))
            .thenReturn(
                BehavioralTaskEntity(
                    id = 99L,
                    studentId = studentId,
                    timepoint = BehavioralTaskTimepoint.BASELINE,
                    scenarioCode = "S1",
                    blindToken = "BLIND-099",
                    turn1UserText = "t1",
                    turn1NpcReply = "n1",
                    turn2UserText = "t2",
                    turn2NpcReply = "n2",
                    submittedAt = LocalDateTime.ofInstant(fixedInstant, fixedZone)
                )
            )
        whenever(researchSubjectService.enroll(studentId)).thenReturn(
            ResearchSubjectDto(
                studyCode = "MIST-042",
                aliasDisplay = "S-042",
                active = true,
                enrolledAt = fixedInstant,
                note = null
            )
        )
        val slot = TrialRandomizationSlotEntity(
            id = 1L,
            blockIndex = 1,
            blockSize = 4,
            slotIndex = 0,
            trialArm = TrialArm.MIST,
            createdAt = LocalDateTime.ofInstant(fixedInstant, fixedZone)
        )
        whenever(slotRepository.findFirstByAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc())
            .thenReturn(slot)
        whenever(slotRepository.saveAndFlush(any<TrialRandomizationSlotEntity>())).thenAnswer { it.arguments[0] }
        whenever(trialDailyPushService.enroll(any<TrialEnrollRequestDto>())).thenReturn(
            TrialEnrollmentDto(
                id = 555L,
                studentId = studentId,
                studyCode = "MIST-042",
                trialArm = TrialArm.MIST,
                startDate = fixedDate.minusDays(1),
                active = true
            )
        )
        whenever(candidateRepository.saveAndFlush(any<TrialCandidateEntity>())).thenAnswer { it.arguments[0] }

        val result = service.randomizeEligibleStudent(studentId)

        assertTrue(result.day1BehavioralTaskCompleted)
        assertTrue(candidate.day1BehavioralTaskCompleted)
        assertEquals(TrialArm.MIST, result.trialArm)
        assertEquals("MIST-042", result.studyCode)
    }

    @Test
    fun `TURN1_SUBMITTED baseline task does not satisfy Day 1 behavioral task gate`() {
        val studentId = 43L
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        val candidate = TrialCandidateEntity(
            id = 11L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            lsasTotalScore = 54,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = true,
            day1BehavioralTaskCompleted = false,
            transferOrder = "AB"
        )
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                TrialCandidateService.SCALE_BFNE_12,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(
            listOf(
                AssessmentAssignmentEntity(
                    id = 992L,
                    student = makeStudent(studentId),
                    assignedByUser = makeUser(studentId),
                    batteryCode = TrialCandidateService.SCALE_BFNE_12,
                    status = AssessmentStatus.COMPLETED,
                    trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
                )
            )
        )
        whenever(behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, BehavioralTaskTimepoint.BASELINE))
            .thenReturn(
                BehavioralTaskEntity(
                    id = 100L,
                    studentId = studentId,
                    timepoint = BehavioralTaskTimepoint.BASELINE,
                    scenarioCode = "TRANSFER_A_BORROW_STAND",
                    blindToken = "BLIND-100",
                    turn1UserText = "t1",
                    turn1NpcReply = "n1",
                    turn2UserText = null,
                    turn2NpcReply = null,
                    status = BehavioralTaskStatus.TURN1_SUBMITTED,
                    submittedAt = LocalDateTime.ofInstant(fixedInstant, fixedZone)
                )
            )

        val status = service.getMyOnboardingState(studentId)
        assertFalse(status.day1BehavioralTaskCompleted)
        assertFalse(status.eligibleForRandomization)

        val ex = assertThrows(ValidationException::class.java) {
            service.randomizeEligibleStudent(studentId)
        }
        assertEquals(TrialCandidateService.ERROR_DAY1_TASK_INCOMPLETE, ex.message)
    }

    @Test
    fun `stratified randomization balances AB and BA within MIST and CONTROL with globally monotonic blockIndex`() {
        val slotsStore = mutableListOf<TrialRandomizationSlotEntity>()
        val slotIdSeq = AtomicLong(1L)
        val blockSlotKeys = mutableSetOf<Pair<Int, Int>>()

        whenever(slotRepository.findFirstByTransferOrderAndAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc(any()))
            .thenAnswer { inv ->
                val order = inv.getArgument<String>(0)
                slotsStore
                    .filter { it.transferOrder == order && it.assignedCandidateId == null }
                    .minWithOrNull(compareBy({ it.blockIndex }, { it.slotIndex }))
            }
        whenever(slotRepository.findTopByOrderByBlockIndexDesc())
            .thenAnswer { slotsStore.maxByOrNull { it.blockIndex } }
        whenever(slotRepository.saveAll(any<Iterable<TrialRandomizationSlotEntity>>()))
            .thenAnswer { inv ->
                val list = inv.getArgument<Iterable<TrialRandomizationSlotEntity>>(0).toList()
                list.forEach { slot ->
                    val key = slot.blockIndex to slot.slotIndex
                    assertTrue(blockSlotKeys.add(key), "Duplicate (block_index, slot_index): $key")
                    slotsStore.add(slot)
                }
                list
            }
        whenever(slotRepository.saveAndFlush(any<TrialRandomizationSlotEntity>()))
            .thenAnswer { inv -> inv.getArgument<TrialRandomizationSlotEntity>(0) }

        service.random = Random(7)

        val candidatesByOrder = mapOf(
            "AB" to (1..12).map { it.toLong() },
            "BA" to (13..24).map { it.toLong() }
        )

        val assignments = mutableListOf<Pair<String, TrialArm>>()

        for (i in 0 until 12) {
            for (order in listOf("AB", "BA")) {
                val sid = candidatesByOrder.getValue(order)[i]
                val candidate = TrialCandidateEntity(
                    id = sid,
                    studentId = sid,
                    status = TrialCandidateStatus.BASELINE_PENDING,
                    consentAccepted = true,
                    lsasTotalScore = 50,
                    meetsLsasThreshold = true,
                    baselineCovariatesCompleted = true,
                    day1BehavioralTaskCompleted = true,
                    transferOrder = order
                )
                whenever(studentRepository.existsById(sid)).thenReturn(true)
                whenever(candidateRepository.findByStudentId(sid)).thenReturn(candidate)
                whenever(
                    assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                        sid,
                        TrialCandidateService.SCALE_BFNE_12,
                        TrialCandidateService.TIMEPOINT_BASELINE
                    )
                ).thenReturn(
                    listOf(
                        AssessmentAssignmentEntity(
                            id = 1000L + sid,
                            student = makeStudent(sid),
                            assignedByUser = makeUser(sid),
                            batteryCode = TrialCandidateService.SCALE_BFNE_12,
                            status = AssessmentStatus.COMPLETED,
                            trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
                        )
                    )
                )
                whenever(researchSubjectService.enroll(sid)).thenReturn(
                    ResearchSubjectDto(
                        studyCode = "MIST-%03d".format(sid),
                        aliasDisplay = "S-%03d".format(sid),
                        active = true,
                        enrolledAt = fixedInstant,
                        note = null
                    )
                )
                whenever(trialDailyPushService.enroll(any<TrialEnrollRequestDto>())).thenAnswer { inv ->
                    val req = inv.getArgument<TrialEnrollRequestDto>(0)
                    TrialEnrollmentDto(
                        id = 2000L + sid,
                        studentId = req.studentId,
                        studyCode = req.studyCode,
                        trialArm = req.trialArm,
                        startDate = req.startDate,
                        active = true
                    )
                }
                whenever(candidateRepository.saveAndFlush(any<TrialCandidateEntity>()))
                    .thenAnswer { inv -> inv.getArgument<TrialCandidateEntity>(0) }

                val dto = service.randomizeEligibleStudent(sid)
                assignments.add(order to dto.trialArm!!)
            }
        }

        // Globally monotonic unique (block_index, slot_index) already enforced on saveAll.
        val blockIndices = slotsStore.map { it.blockIndex }.distinct().sorted()
        assertEquals((1..blockIndices.size).toList(), blockIndices)

        // Every block has strictly one transferOrder and balanced MIST/CONTROL
        slotsStore.groupBy { it.blockIndex }.forEach { (_, blockSlots) ->
            assertEquals(1, blockSlots.map { it.transferOrder }.distinct().size)
            val mistCount = blockSlots.count { it.trialArm == TrialArm.MIST }
            val controlCount = blockSlots.count { it.trialArm == TrialArm.CONTROL }
            assertEquals(mistCount, controlCount)
        }

        // Across assigned candidates, AB and BA are balanced inside both MIST and CONTROL
        for (arm in listOf(TrialArm.MIST, TrialArm.CONTROL)) {
            val abCount = assignments.count { it.second == arm && it.first == "AB" }
            val baCount = assignments.count { it.second == arm && it.first == "BA" }
            assertEquals(abCount, baCount, "Expected AB==BA inside arm $arm, got AB=$abCount BA=$baCount")
        }
    }

    @Test
    fun `submitTrialAssessment with SKIPPED BASE7 sets baselineCovariatesCompleted true and returns SKIPPED status`() {
        val studentId = 77L
        val student = makeStudent(studentId)
        val user = makeUser(studentId)
        val scale = AssessmentScale(
            batteryCode = TrialCandidateService.SCALE_BASELINE_COVARIATES,
            title = "BASE7",
            duration = "3 分钟",
            orderNum = 1,
            noPrefill = true,
            sections = listOf(
                AssessmentSection(
                    code = TrialCandidateService.SCALE_BASELINE_COVARIATES,
                    title = "BASE7",
                    orderNum = 1,
                    questions = emptyList()
                )
            )
        )
        val pending = AssessmentAssignmentEntity(
            id = 500L,
            student = student,
            assignedByUser = user,
            batteryCode = TrialCandidateService.SCALE_BASELINE_COVARIATES,
            status = AssessmentStatus.PENDING,
            trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
        )
        val candidate = TrialCandidateEntity(
            id = 77L,
            studentId = studentId,
            status = TrialCandidateStatus.BASELINE_PENDING,
            consentAccepted = true,
            meetsLsasThreshold = true,
            baselineCovariatesCompleted = false
        )

        whenever(catalogLoader.getScaleDetail(TrialCandidateService.SCALE_BASELINE_COVARIATES)).thenReturn(scale)
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                TrialCandidateService.SCALE_BASELINE_COVARIATES,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(listOf(pending))
        whenever(
            assessmentService.submitAssessment(
                eq(500L),
                any<SubmitAssessmentRequest>(),
                any<User>()
            )
        ).thenReturn(
            AssessmentSubmissionResponseDto(
                success = true,
                assignmentId = 500L,
                totalQuestionsAnswered = 0,
                completedAt = LocalDateTime.ofInstant(fixedInstant, fixedZone),
                status = "SKIPPED"
            )
        )
        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(candidate)
        whenever(candidateRepository.save(any<TrialCandidateEntity>())).thenAnswer { inv -> inv.getArgument(0) }

        val res = service.submitTrialAssessment(
            studentId = studentId,
            timepoint = "BASELINE",
            code = TrialCandidateService.SCALE_BASELINE_COVARIATES,
            answers = emptyMap<String, Any>()
        )

        assertEquals("SKIPPED", res.status)
        assertTrue(candidate.baselineCovariatesCompleted)
        assertTrue(res.onboarding!!.baselineCovariatesCompleted)
    }

    @Test
    fun `prepareTrialAssessment rejects resubmitting already SKIPPED assignment with ConflictException`() {
        val studentId = 78L
        val student = makeStudent(studentId)
        val user = makeUser(studentId)
        val scale = AssessmentScale(
            batteryCode = TrialCandidateService.SCALE_BASELINE_COVARIATES,
            title = "BASE7",
            duration = "3 分钟",
            orderNum = 1,
            noPrefill = true,
            sections = emptyList()
        )
        val skipped = AssessmentAssignmentEntity(
            id = 501L,
            student = student,
            assignedByUser = user,
            batteryCode = TrialCandidateService.SCALE_BASELINE_COVARIATES,
            status = AssessmentStatus.SKIPPED,
            trialTimepoint = TrialCandidateService.TIMEPOINT_BASELINE
        )
        whenever(catalogLoader.getScaleDetail(TrialCandidateService.SCALE_BASELINE_COVARIATES)).thenReturn(scale)
        whenever(
            assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                TrialCandidateService.SCALE_BASELINE_COVARIATES,
                TrialCandidateService.TIMEPOINT_BASELINE
            )
        ).thenReturn(listOf(skipped))

        assertThrows(ConflictException::class.java) {
            service.prepareTrialAssessment(studentId, "BASELINE", TrialCandidateService.SCALE_BASELINE_COVARIATES)
        }
    }
}
