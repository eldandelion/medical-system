package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionReportEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.MistFeedbackAuditJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.SupportContactLogJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialHelpRequestJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialSessionReportJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.eq
import org.mockito.kotlin.mock
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneOffset

@ExtendWith(MockitoExtension::class)
class TrialExportServiceTest {

    @Mock
    private lateinit var candidateRepository: TrialCandidateJpaRepository

    @Mock
    private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository

    @Mock
    private lateinit var researchSubjectRepository: ResearchSubjectRepository

    @Mock
    private lateinit var researchIdentityMapRepository: ResearchIdentityMapRepository

    @Mock
    private lateinit var assignmentJpaRepository: AssessmentAssignmentJpaRepository

    @Mock
    private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository

    @Mock
    private lateinit var blindRatingRepository: BehavioralBlindRatingJpaRepository

    @Mock
    private lateinit var dailyShortMeasureRepository: DailyShortMeasureJpaRepository

    @Mock
    private lateinit var practiceLogRepository: PracticeSessionLogJpaRepository

    @Mock
    private lateinit var supportLogRepository: SupportContactLogJpaRepository

    @Mock
    private lateinit var helpRequestRepository: TrialHelpRequestJpaRepository

    @Mock
    private lateinit var mistAuditRepository: MistFeedbackAuditJpaRepository

    @Mock
    private lateinit var externalRiskEventRepository: ExternalRiskEventRepository

    @Mock
    private lateinit var practiceSessionRepository: TrialPracticeSessionJpaRepository

    @Mock
    private lateinit var sessionReportRepository: TrialSessionReportJpaRepository

    private lateinit var service: TrialExportService

    private val fixedClock = Clock.fixed(Instant.parse("2026-12-10T08:00:00Z"), ZoneOffset.UTC)

    @BeforeEach
    fun setUp() {
        service = TrialExportService(
            candidateRepository = candidateRepository,
            trialEnrollmentRepository = trialEnrollmentRepository,
            researchSubjectRepository = researchSubjectRepository,
            researchIdentityMapRepository = researchIdentityMapRepository,
            assignmentJpaRepository = assignmentJpaRepository,
            behavioralTaskRepository = behavioralTaskRepository,
            blindRatingRepository = blindRatingRepository,
            dailyShortMeasureRepository = dailyShortMeasureRepository,
            practiceLogRepository = practiceLogRepository,
            supportLogRepository = supportLogRepository,
            helpRequestRepository = helpRequestRepository,
            mistAuditRepository = mistAuditRepository,
            externalRiskEventRepository = externalRiskEventRepository,
            practiceSessionRepository = practiceSessionRepository,
            sessionReportRepository = sessionReportRepository,
            clock = fixedClock
        )

        whenever(researchSubjectRepository.findAll()).thenReturn(emptyList())
        whenever(researchIdentityMapRepository.findAll()).thenReturn(emptyList())
        whenever(behavioralTaskRepository.findAll()).thenReturn(emptyList())
        whenever(blindRatingRepository.findAll()).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findAll()).thenReturn(emptyList())
        whenever(supportLogRepository.findAll()).thenReturn(emptyList())
        whenever(helpRequestRepository.findAll()).thenReturn(emptyList())
        whenever(mistAuditRepository.findAll()).thenReturn(emptyList())
        whenever(externalRiskEventRepository.findAll()).thenReturn(emptyList())
    }

    private fun stubStudent(id: Long): StudentEntity {
        val student = mock<StudentEntity>()
        whenever(student.id).thenReturn(id)
        return student
    }

    private fun assignment(
        student: StudentEntity,
        batteryCode: String,
        timepoint: String,
        answersJson: String
    ) = AssessmentAssignmentEntity(
        id = 1L,
        student = student,
        assignedByUser = mock<UserEntity>(),
        batteryCode = batteryCode,
        status = AssessmentStatus.COMPLETED,
        answersJson = answersJson,
        trialTimepoint = timepoint,
        completedAt = LocalDateTime.of(2026, 12, 5, 10, 0)
    )

    @Test
    fun `exportJson scores complete BFNE-12 and returns null when missing one item while preserving raw answers`() {
        val mistStudent = stubStudent(10L)
        val controlStudent = stubStudent(20L)

        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 10L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-MIST-01",
                    aliasDisplay = "M01"
                ),
                TrialCandidateEntity(
                    studentId = 20L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-CTRL-01",
                    aliasDisplay = "C01"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(
            listOf(
                TrialEnrollmentEntity(
                    studentId = 10L,
                    studyCode = "SUB-MIST-01",
                    trialArm = TrialArm.MIST,
                    startDate = LocalDate.of(2026, 12, 1)
                ),
                TrialEnrollmentEntity(
                    studentId = 20L,
                    studyCode = "SUB-CTRL-01",
                    trialArm = TrialArm.CONTROL,
                    startDate = LocalDate.of(2026, 12, 1)
                )
            )
        )

        // Complete BFNE-12 baseline for MIST: all 12 items = 4
        // Reverse items (02, 04, 07, 10) become 6-4=2 (4*2=8); forward 8 items = 4 (8*4=32) -> total = 40
        val completeBaselineJson = """{"bfne_01":4,"bfne_02":4,"bfne_03":4,"bfne_04":4,"bfne_05":4,"bfne_06":4,"bfne_07":4,"bfne_08":4,"bfne_09":4,"bfne_10":4,"bfne_11":4,"bfne_12":4}"""
        // Complete BFNE-12 endpoint for MIST: all 12 items = 2
        // Reverse items = 4 (4*4=16); forward 8 items = 2 (8*2=16) -> total = 32
        val completeEndpointJson = """{"bfne_01":2,"bfne_02":2,"bfne_03":2,"bfne_04":2,"bfne_05":2,"bfne_06":2,"bfne_07":2,"bfne_08":2,"bfne_09":2,"bfne_10":2,"bfne_11":2,"bfne_12":2}"""
        // Missing bfne_12 for CONTROL baseline -> score must be null, raw answers preserved
        val incompleteBaselineJson = """{"bfne_01":3,"bfne_02":3,"bfne_03":3,"bfne_04":3,"bfne_05":3,"bfne_06":3,"bfne_07":3,"bfne_08":3,"bfne_09":3,"bfne_10":3,"bfne_11":3}"""

        whenever(assignmentJpaRepository.findByStatusAndBatteryCodeIn(eq(AssessmentStatus.COMPLETED), any()))
            .thenReturn(
                listOf(
                    assignment(mistStudent, "bfne_12", "BASELINE", completeBaselineJson),
                    assignment(mistStudent, "bfne_12", "ENDPOINT", completeEndpointJson),
                    assignment(controlStudent, "bfne_12", "BASELINE", incompleteBaselineJson)
                )
            )
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())

        val payload = service.exportJson()

        val scaleCodesCaptor = argumentCaptor<Collection<String>>()
        verify(assignmentJpaRepository).findByStatusAndBatteryCodeIn(
            eq(AssessmentStatus.COMPLETED),
            scaleCodesCaptor.capture()
        )
        assertTrue(scaleCodesCaptor.firstValue.contains("bfne_12"))
        assertTrue(scaleCodesCaptor.firstValue.contains("post_session"))

        val rowsByCode = payload.rows.associateBy { it.studyCode }
        val mistRow = rowsByCode.getValue("SUB-MIST-01")
        assertEquals(40, mistRow.bfne12Baseline)
        assertEquals(32, mistRow.bfne12Endpoint)
        assertNotNull(mistRow.bfne12BaselineRawAnswers)
        assertNotNull(mistRow.bfne12EndpointRawAnswers)
        assertTrue(mistRow.bfne12BaselineRawAnswers!!.contains("\"bfne_12\":4"))

        val ctrlRow = rowsByCode.getValue("SUB-CTRL-01")
        assertNull(ctrlRow.bfne12Baseline)
        assertNull(ctrlRow.bfne12Endpoint)
        assertNotNull(ctrlRow.bfne12BaselineRawAnswers)
        assertTrue(ctrlRow.bfne12BaselineRawAnswers!!.contains("\"bfne_11\":3"))
        assertNull(ctrlRow.bfne12EndpointRawAnswers)
    }

    @Test
    fun `exportJson and exportCsv distinguish CONTROL reading arm nulls and NA from MIST numeric metrics`() {
        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 10L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-MIST-01",
                    aliasDisplay = "M01"
                ),
                TrialCandidateEntity(
                    studentId = 20L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-CTRL-01",
                    aliasDisplay = "C01"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(
            listOf(
                TrialEnrollmentEntity(
                    studentId = 10L,
                    studyCode = "SUB-MIST-01",
                    trialArm = TrialArm.MIST,
                    startDate = LocalDate.of(2026, 12, 1)
                ),
                TrialEnrollmentEntity(
                    studentId = 20L,
                    studyCode = "SUB-CTRL-01",
                    trialArm = TrialArm.CONTROL,
                    startDate = LocalDate.of(2026, 12, 1)
                )
            )
        )
        whenever(assignmentJpaRepository.findByStatusAndBatteryCodeIn(eq(AssessmentStatus.COMPLETED), any()))
            .thenReturn(emptyList())

        whenever(practiceLogRepository.findAll()).thenReturn(
            listOf(
                PracticeSessionLogEntity(
                    studyCode = "SUB-MIST-01",
                    sessionDate = LocalDate.of(2026, 12, 2),
                    practiceNumber = 1,
                    activeSeconds = 600,
                    effectiveTurns = 7,
                    repracticeCount = 2,
                    hadTechnicalIssue = false,
                    issueSeconds = 0,
                    source = PracticeLogSource.MIST
                ),
                PracticeSessionLogEntity(
                    studyCode = "SUB-CTRL-01",
                    sessionDate = LocalDate.of(2026, 12, 2),
                    practiceNumber = 1,
                    activeSeconds = 420,
                    effectiveTurns = null,
                    repracticeCount = null,
                    hadTechnicalIssue = false,
                    issueSeconds = 0,
                    source = PracticeLogSource.READING
                )
            )
        )

        whenever(sessionReportRepository.findAll()).thenReturn(
            listOf(
                TrialSessionReportEntity(
                    id = 1L,
                    sessionId = 101L,
                    rootSessionId = 101L,
                    studentId = 10L,
                    studyCode = "SUB-MIST-01",
                    trialArm = TrialArm.MIST,
                    trialDay = 2,
                    practiceNumber = 1,
                    reportJson = """{"score":88}"""
                ),
                TrialSessionReportEntity(
                    id = 2L,
                    sessionId = 102L,
                    rootSessionId = 102L,
                    studentId = 10L,
                    studyCode = "SUB-MIST-01",
                    trialArm = TrialArm.MIST,
                    trialDay = 4,
                    practiceNumber = 2,
                    reportJson = """{"score":91}"""
                )
            )
        )

        whenever(practiceSessionRepository.findAll()).thenReturn(
            listOf(
                TrialPracticeSessionEntity(
                    id = 201L,
                    studentId = 20L,
                    studyCode = "SUB-CTRL-01",
                    trialArm = TrialArm.CONTROL,
                    trialDay = 2,
                    practiceNumber = 1,
                    sessionDate = LocalDate.of(2026, 12, 2),
                    scenarioTitle = "Reading 1",
                    state = TrialSessionState.COMPLETED,
                    activeSeconds = 300,
                    pauseSeconds = 45,
                    technicalIssueSeconds = 12,
                    taskCode = "CTRL-R1",
                    materialVersion = "ctrl_v1",
                    viewedPagesJson = "[1,2,2,3]"
                ),
                TrialPracticeSessionEntity(
                    id = 202L,
                    studentId = 20L,
                    studyCode = "SUB-CTRL-01",
                    trialArm = TrialArm.CONTROL,
                    trialDay = 4,
                    practiceNumber = 2,
                    sessionDate = LocalDate.of(2026, 12, 4),
                    scenarioTitle = "Reading 2",
                    state = TrialSessionState.ABANDONED,
                    activeSeconds = 120,
                    pauseSeconds = 15,
                    technicalIssueSeconds = 8,
                    taskCode = "CTRL-R2",
                    materialVersion = "ctrl_v1",
                    viewedPagesJson = "[1,4]"
                )
            )
        )

        val payload = service.exportJson()
        verify(practiceSessionRepository, times(1)).findAll()
        verify(sessionReportRepository, times(1)).findAll()

        val rowsByCode = payload.rows.associateBy { it.studyCode }
        val ctrlRow = rowsByCode.getValue("SUB-CTRL-01")
        assertNull(ctrlRow.totalEffectiveTurns)
        assertNull(ctrlRow.totalReportCount)
        assertNull(ctrlRow.totalRepracticeCount)
        assertEquals(1, ctrlRow.readingSessionsCompleted)
        assertEquals(1, ctrlRow.readingSessionsPartial)
        assertEquals(420, ctrlRow.readingTotalVisibleSeconds)
        assertEquals(60, ctrlRow.readingTotalPauseSeconds)
        assertEquals(20, ctrlRow.readingTotalWaitSeconds)
        assertEquals(5, ctrlRow.readingDistinctPagesTotal)
        assertEquals("ctrl_v1", ctrlRow.readingMaterialVersion)

        val mistRow = rowsByCode.getValue("SUB-MIST-01")
        assertEquals(7, mistRow.totalEffectiveTurns)
        assertEquals(2, mistRow.totalReportCount)
        assertEquals(2, mistRow.totalRepracticeCount)
        assertNull(mistRow.readingSessionsCompleted)
        assertNull(mistRow.readingSessionsPartial)
        assertNull(mistRow.readingTotalVisibleSeconds)
        assertNull(mistRow.readingTotalPauseSeconds)
        assertNull(mistRow.readingTotalWaitSeconds)
        assertNull(mistRow.readingDistinctPagesTotal)
        assertNull(mistRow.readingMaterialVersion)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        assertEquals(3, lines.size)
        val headers = lines[0].split(",")
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }

        assertTrue(headerIdx.containsKey("bfne12Baseline"))
        assertTrue(headerIdx.containsKey("bfne12Endpoint"))
        assertTrue(headerIdx.containsKey("bfne12BaselineRawAnswers"))
        assertTrue(headerIdx.containsKey("bfne12EndpointRawAnswers"))
        assertTrue(headerIdx.containsKey("totalReportCount"))
        assertTrue(headerIdx.containsKey("readingSessionsCompleted"))
        assertTrue(headerIdx.containsKey("readingSessionsPartial"))
        assertTrue(headerIdx.containsKey("readingTotalVisibleSeconds"))
        assertTrue(headerIdx.containsKey("readingTotalPauseSeconds"))
        assertTrue(headerIdx.containsKey("readingTotalWaitSeconds"))
        assertTrue(headerIdx.containsKey("readingDistinctPagesTotal"))
        assertTrue(headerIdx.containsKey("readingMaterialVersion"))

        val ctrlCols = lines[1].split(",")
        assertEquals("SUB-CTRL-01", ctrlCols[headerIdx.getValue("studyCode")])
        assertEquals("N/A", ctrlCols[headerIdx.getValue("totalEffectiveTurns")])
        assertEquals("N/A", ctrlCols[headerIdx.getValue("totalReportCount")])
        assertEquals("N/A", ctrlCols[headerIdx.getValue("totalRepracticeCount")])
        assertEquals("1", ctrlCols[headerIdx.getValue("readingSessionsCompleted")])
        assertEquals("1", ctrlCols[headerIdx.getValue("readingSessionsPartial")])
        assertEquals("420", ctrlCols[headerIdx.getValue("readingTotalVisibleSeconds")])
        assertEquals("60", ctrlCols[headerIdx.getValue("readingTotalPauseSeconds")])
        assertEquals("20", ctrlCols[headerIdx.getValue("readingTotalWaitSeconds")])
        assertEquals("5", ctrlCols[headerIdx.getValue("readingDistinctPagesTotal")])
        assertEquals("ctrl_v1", ctrlCols[headerIdx.getValue("readingMaterialVersion")])

        val mistCols = lines[2].split(",")
        assertEquals("SUB-MIST-01", mistCols[headerIdx.getValue("studyCode")])
        assertEquals("7", mistCols[headerIdx.getValue("totalEffectiveTurns")])
        assertEquals("2", mistCols[headerIdx.getValue("totalReportCount")])
        assertEquals("2", mistCols[headerIdx.getValue("totalRepracticeCount")])
        assertEquals("", mistCols[headerIdx.getValue("readingSessionsCompleted")])
    }
}
