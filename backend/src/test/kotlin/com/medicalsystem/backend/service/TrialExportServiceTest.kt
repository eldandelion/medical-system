package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralBlindRatingEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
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
import com.medicalsystem.backend.model.DailyAvoidanceReason
import com.medicalsystem.backend.model.DailyMeasureStatus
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
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import java.math.BigDecimal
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

    private fun parseCsvLine(line: String): List<String> {
        val result = mutableListOf<String>()
        val current = StringBuilder()
        var inQuotes = false
        var i = 0
        while (i < line.length) {
            val ch = line[i]
            when {
                inQuotes && ch == '"' && i + 1 < line.length && line[i + 1] == '"' -> {
                    current.append('"')
                    i++
                }
                ch == '"' -> inQuotes = !inQuotes
                ch == ',' && !inQuotes -> {
                    result.add(current.toString())
                    current.setLength(0)
                }
                else -> current.append(ch)
            }
            i++
        }
        result.add(current.toString())
        return result
    }

    private fun assignment(
        student: StudentEntity,
        batteryCode: String,
        timepoint: String,
        answersJson: String,
        status: AssessmentStatus = AssessmentStatus.COMPLETED
    ) = AssessmentAssignmentEntity(
        id = 1L,
        student = student,
        assignedByUser = mock<UserEntity>(),
        batteryCode = batteryCode,
        status = status,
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

        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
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
        verify(assignmentJpaRepository).findByStatusInAndBatteryCodeIn(
            eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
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
        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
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

    @Test
    fun `exportJson and exportCsv include BASE7 flat columns and base7NeedsTherapyReview flag`() {
        val therapyStudent = stubStudent(30L)
        val noTherapyStudent = stubStudent(31L)

        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 30L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-B7-01",
                    aliasDisplay = "B01"
                ),
                TrialCandidateEntity(
                    studentId = 31L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-B7-02",
                    aliasDisplay = "B02"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(emptyList())
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())

        val base7WithTherapy = """{"distress":8,"impact":7,"willingness":9,"expectancy":6,"preference":"互动对话","prior_tool":"用过","current_help":["一般心理咨询","心理治疗"]}"""
        val base7NoTherapy = """{"distress":5,"impact":4,"willingness":7,"expectancy":5,"preference":"阅读材料","prior_tool":"没有","current_help":["没有"]}"""

        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
            .thenReturn(
                listOf(
                    assignment(therapyStudent, "trial_baseline_covariates", "BASELINE", base7WithTherapy),
                    assignment(noTherapyStudent, "trial_baseline_covariates", "BASELINE", base7NoTherapy)
                )
            )

        val payload = service.exportJson()
        val rowsByCode = payload.rows.associateBy { it.studyCode }

        val row1 = rowsByCode.getValue("SUB-B7-01")
        assertEquals(8, row1.base7Distress)
        assertEquals(7, row1.base7Impact)
        assertEquals(9, row1.base7Willingness)
        assertEquals(6, row1.base7Expectancy)
        assertEquals("互动对话", row1.base7Preference)
        assertEquals("用过", row1.base7PriorTool)
        assertEquals("一般心理咨询;心理治疗", row1.base7CurrentHelp)
        assertTrue(row1.base7NeedsTherapyReview)

        val row2 = rowsByCode.getValue("SUB-B7-02")
        assertEquals(5, row2.base7Distress)
        assertEquals(4, row2.base7Impact)
        assertEquals(7, row2.base7Willingness)
        assertEquals(5, row2.base7Expectancy)
        assertEquals("阅读材料", row2.base7Preference)
        assertEquals("没有", row2.base7PriorTool)
        assertEquals("没有", row2.base7CurrentHelp)
        assertFalse(row2.base7NeedsTherapyReview)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }
        assertTrue(headerIdx.containsKey("base7Distress"))
        assertTrue(headerIdx.containsKey("base7NeedsTherapyReview"))
        val cols1 = parseCsvLine(lines[1])
        assertEquals("8", cols1[headerIdx.getValue("base7Distress")])
        assertEquals("true", cols1[headerIdx.getValue("base7NeedsTherapyReview")])
        val cols2 = parseCsvLine(lines[2])
        assertEquals("false", cols2[headerIdx.getValue("base7NeedsTherapyReview")])
    }

    @Test
    fun `exportJson and exportCsv export EXIT columns with nested and flat support_change and neutralize CSV formulas`() {
        val nestedStudent = stubStudent(40L)
        val flatStudent = stubStudent(41L)

        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 40L,
                    status = TrialCandidateStatus.COMPLETED,
                    consentAccepted = true,
                    studyCode = "SUB-EX-01",
                    aliasDisplay = "E01"
                ),
                TrialCandidateEntity(
                    studentId = 41L,
                    status = TrialCandidateStatus.COMPLETED,
                    consentAccepted = true,
                    studyCode = "SUB-EX-02",
                    aliasDisplay = "E02"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(emptyList())
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())

        val exitNestedJson = """{"acceptability":9,"other_tool":"否","support_change":{"counsel":"继续且未变","therapy":"新增或改变","medicine":"未用"},"comment":"=SUM(A1)"}"""
        val exitFlatJson = """{"acceptability":6,"other_tool":"是","support_change_counsel":"未用","support_change_therapy":"停止","support_change_medicine":"不愿回答","comment":"+cmd|' /C calc'!A0"}"""

        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
            .thenReturn(
                listOf(
                    assignment(nestedStudent, "trial_endpoint_feedback", "ENDPOINT", exitNestedJson),
                    assignment(flatStudent, "trial_endpoint_feedback", "ENDPOINT", exitFlatJson)
                )
            )

        val payload = service.exportJson()
        val rowsByCode = payload.rows.associateBy { it.studyCode }

        val row1 = rowsByCode.getValue("SUB-EX-01")
        assertEquals(9, row1.exitAcceptability)
        assertEquals("否", row1.exitOtherTool)
        assertEquals("继续且未变", row1.exitSupportChangeCounsel)
        assertEquals("新增或改变", row1.exitSupportChangeTherapy)
        assertEquals("未用", row1.exitSupportChangeMedicine)
        assertEquals("=SUM(A1)", row1.exitComment)

        val row2 = rowsByCode.getValue("SUB-EX-02")
        assertEquals(6, row2.exitAcceptability)
        assertEquals("是", row2.exitOtherTool)
        assertEquals("未用", row2.exitSupportChangeCounsel)
        assertEquals("停止", row2.exitSupportChangeTherapy)
        assertEquals("不愿回答", row2.exitSupportChangeMedicine)
        assertEquals("+cmd|' /C calc'!A0", row2.exitComment)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }

        val cols1 = parseCsvLine(lines[1])
        assertEquals("继续且未变", cols1[headerIdx.getValue("exitSupportChangeCounsel")])
        assertEquals("新增或改变", cols1[headerIdx.getValue("exitSupportChangeTherapy")])
        assertEquals("未用", cols1[headerIdx.getValue("exitSupportChangeMedicine")])
        assertEquals("'=SUM(A1)", cols1[headerIdx.getValue("exitComment")])

        val cols2 = parseCsvLine(lines[2])
        assertEquals("未用", cols2[headerIdx.getValue("exitSupportChangeCounsel")])
        assertEquals("停止", cols2[headerIdx.getValue("exitSupportChangeTherapy")])
        assertEquals("不愿回答", cols2[headerIdx.getValue("exitSupportChangeMedicine")])
        assertEquals("'+cmd|' /C calc'!A0", cols2[headerIdx.getValue("exitComment")])
    }

    @Test
    fun `exportJson and exportCsv export DAILY5 avoidance NA for NO_OPPORTUNITY, blank for MISSING, and numeric for COMPUTED`() {
        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 50L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-D5-01",
                    aliasDisplay = "D01"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(
            listOf(
                TrialEnrollmentEntity(
                    id = 500L,
                    studentId = 50L,
                    studyCode = "SUB-D5-01",
                    trialArm = TrialArm.MIST,
                    startDate = LocalDate.of(2026, 12, 1)
                )
            )
        )
        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
            .thenReturn(emptyList())
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())

        whenever(dailyShortMeasureRepository.findAll()).thenReturn(
            listOf(
                DailyShortMeasureEntity(
                    studentId = 50L,
                    enrollmentId = 500L,
                    logDate = LocalDate.of(2026, 12, 1),
                    trialDay = 1,
                    trialArm = TrialArm.MIST,
                    studyCode = "SUB-D5-01",
                    status = DailyMeasureStatus.COMPLETED,
                    measureVersion = "DAILY5",
                    q1MoodScore = 7,
                    interestLow = 2,
                    moodLow = 1,
                    participated = 2,
                    avoided = 1
                ),
                DailyShortMeasureEntity(
                    studentId = 50L,
                    enrollmentId = 500L,
                    logDate = LocalDate.of(2026, 12, 2),
                    trialDay = 2,
                    trialArm = TrialArm.MIST,
                    studyCode = "SUB-D5-01",
                    status = DailyMeasureStatus.COMPLETED,
                    measureVersion = "DAILY5",
                    q1MoodScore = 6,
                    interestLow = 1,
                    moodLow = 1,
                    participated = 0,
                    avoided = 0
                ),
                DailyShortMeasureEntity(
                    studentId = 50L,
                    enrollmentId = 500L,
                    logDate = LocalDate.of(2026, 12, 3),
                    trialDay = 3,
                    trialArm = TrialArm.MIST,
                    studyCode = "SUB-D5-01",
                    status = DailyMeasureStatus.ASSIGNED,
                    measureVersion = "DAILY5",
                    q1MoodScore = null,
                    interestLow = null,
                    moodLow = null,
                    participated = null,
                    avoided = null
                )
            )
        )

        val payload = service.exportJson()
        val row = payload.rows.single()
        val day1 = row.dailyMeasures.getValue("day1")
        assertEquals("DAILY5", day1.measureVersion)
        assertEquals(7, day1.moodNow)
        assertEquals(2, day1.interestLow)
        assertEquals(1, day1.moodLow)
        assertEquals(2, day1.participated)
        assertEquals(1, day1.avoided)
        assertEquals(3, day1.symptomScore)
        assertEquals(BigDecimal("33.33"), day1.avoidancePercent)
        assertEquals(DailyAvoidanceReason.COMPUTED, day1.avoidanceReason)

        val day2 = row.dailyMeasures.getValue("day2")
        assertNull(day2.avoidancePercent)
        assertEquals(DailyAvoidanceReason.NO_OPPORTUNITY, day2.avoidanceReason)

        val day3 = row.dailyMeasures.getValue("day3")
        assertNull(day3.avoidancePercent)
        assertEquals(DailyAvoidanceReason.MISSING, day3.avoidanceReason)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }
        val cols = parseCsvLine(lines[1])

        assertEquals("33.33", cols[headerIdx.getValue("day1_avoidance_percent")])
        assertEquals("COMPUTED", cols[headerIdx.getValue("day1_avoidance_reason")])
        assertEquals("3", cols[headerIdx.getValue("day1_symptom_score")])
        assertEquals("N/A", cols[headerIdx.getValue("day2_avoidance_percent")])
        assertEquals("NO_OPPORTUNITY", cols[headerIdx.getValue("day2_avoidance_reason")])
        assertEquals("", cols[headerIdx.getValue("day3_avoidance_percent")])
        assertEquals("MISSING", cols[headerIdx.getValue("day3_avoidance_reason")])
    }

    @Test
    fun `exportJson and exportCsv keep same-day POST_SESSION mood 3 separate from DAILY5 mood 7`() {
        val student = stubStudent(60L)

        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 60L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-ISO-01",
                    aliasDisplay = "I01"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(
            listOf(
                TrialEnrollmentEntity(
                    id = 600L,
                    studentId = 60L,
                    studyCode = "SUB-ISO-01",
                    trialArm = TrialArm.MIST,
                    startDate = LocalDate.of(2026, 12, 1)
                )
            )
        )
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())

        whenever(dailyShortMeasureRepository.findAll()).thenReturn(
            listOf(
                DailyShortMeasureEntity(
                    studentId = 60L,
                    enrollmentId = 600L,
                    logDate = LocalDate.of(2026, 12, 2),
                    trialDay = 2,
                    trialArm = TrialArm.MIST,
                    studyCode = "SUB-ISO-01",
                    status = DailyMeasureStatus.COMPLETED,
                    measureVersion = "DAILY5",
                    q1MoodScore = 7,
                    interestLow = 1,
                    moodLow = 1,
                    participated = 1,
                    avoided = 0
                )
            )
        )
        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
            .thenReturn(
                listOf(
                    assignment(
                        student,
                        "post_session",
                        "DAY_2",
                        """{"mood_now":3,"burden":6,"difficulty":["紧张或受挫"]}"""
                    )
                )
            )

        val payload = service.exportJson()
        val row = payload.rows.single()
        assertEquals(7, row.dailyMeasures.getValue("day2").moodNow)
        assertEquals(1, row.postSessionCount)
        assertEquals(1, row.postSessionRecords.size)
        val ps = row.postSessionRecords.single()
        assertEquals("DAY_2", ps.timepoint)
        assertEquals(3, ps.moodNow)
        assertEquals(6, ps.burden)
        assertEquals("紧张或受挫", ps.difficulty)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }
        val cols = parseCsvLine(lines[1])
        assertEquals("7", cols[headerIdx.getValue("day2_mood_now")])
        assertEquals("1", cols[headerIdx.getValue("postSessionCount")])
        assertTrue(cols[headerIdx.getValue("postSessionSummary")].contains("\"moodNow\":3"))
    }

    @Test
    fun `exportJson and exportCsv include TRANSFER_AB order scenario codes and nullable-safe dual-rater means`() {
        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 70L,
                    status = TrialCandidateStatus.COMPLETED,
                    consentAccepted = true,
                    studyCode = "SUB-TR-01",
                    aliasDisplay = "T01",
                    transferOrder = "BA"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(emptyList())
        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
            .thenReturn(emptyList())
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())

        whenever(behavioralTaskRepository.findAll()).thenReturn(
            listOf(
                BehavioralTaskEntity(
                    id = 701L,
                    blindToken = "BLIND-BASE-70",
                    studentId = 70L,
                    studyCode = "SUB-TR-01",
                    trialArm = TrialArm.MIST,
                    timepoint = BehavioralTaskTimepoint.BASELINE,
                    scenarioCode = "TRANSFER_B",
                    turn1UserText = "u1",
                    turn1NpcReply = "n1"
                ),
                BehavioralTaskEntity(
                    id = 702L,
                    blindToken = "BLIND-END-70",
                    studentId = 70L,
                    studyCode = "SUB-TR-01",
                    trialArm = TrialArm.MIST,
                    timepoint = BehavioralTaskTimepoint.ENDPOINT,
                    scenarioCode = "TRANSFER_A",
                    turn1UserText = "u2",
                    turn1NpcReply = "n2"
                )
            )
        )
        whenever(blindRatingRepository.findAll()).thenReturn(
            listOf(
                BehavioralBlindRatingEntity(
                    id = 1L,
                    taskId = 701L,
                    blindToken = "BLIND-BASE-70",
                    raterUserId = 1001L,
                    raterSlot = 1,
                    criterion1Score = null,
                    criterion2Score = null,
                    totalScore = null
                ),
                BehavioralBlindRatingEntity(
                    id = 2L,
                    taskId = 701L,
                    blindToken = "BLIND-BASE-70",
                    raterUserId = 1002L,
                    raterSlot = 2,
                    criterion1Score = 1,
                    criterion2Score = 2,
                    totalScore = 3
                ),
                BehavioralBlindRatingEntity(
                    id = 3L,
                    taskId = 702L,
                    blindToken = "BLIND-END-70",
                    raterUserId = 1001L,
                    raterSlot = 1,
                    criterion1Score = null,
                    criterion2Score = null,
                    totalScore = null
                ),
                BehavioralBlindRatingEntity(
                    id = 4L,
                    taskId = 702L,
                    blindToken = "BLIND-END-70",
                    raterUserId = 1002L,
                    raterSlot = 2,
                    criterion1Score = null,
                    criterion2Score = null,
                    totalScore = null
                )
            )
        )

        val payload = service.exportJson()
        val row = payload.rows.single()
        assertEquals("BA", row.transferOrder)
        assertEquals("TRANSFER_B", row.baselineScenarioCode)
        assertEquals("TRANSFER_A", row.endpointScenarioCode)
        assertNull(row.baselineRater1)
        assertEquals(3, row.baselineRater2)
        assertEquals(3.0, row.baselineMean)
        assertNull(row.endpointRater1)
        assertNull(row.endpointRater2)
        assertNull(row.endpointMean)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }
        val cols = parseCsvLine(lines[1])
        assertEquals("BA", cols[headerIdx.getValue("transferOrder")])
        assertEquals("TRANSFER_B", cols[headerIdx.getValue("baselineScenarioCode")])
        assertEquals("TRANSFER_A", cols[headerIdx.getValue("endpointScenarioCode")])
        assertEquals("3.0", cols[headerIdx.getValue("baselineMean")])
        assertEquals("", cols[headerIdx.getValue("endpointMean")])
    }

    @Test
    fun `exportCsv neutralizes pipe newline and leading-whitespace formula prefixes and deduplicates current_help`() {
        val student = stubStudent(80L)
        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 80L,
                    status = TrialCandidateStatus.COMPLETED,
                    consentAccepted = true,
                    studyCode = "SUB-SEC-01",
                    aliasDisplay = "  =SUM(A1:A2)",
                    deferralReason = "|cmd /c calc",
                    dropoutReason = "\n=1+1"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(emptyList())
        whenever(behavioralTaskRepository.findAll()).thenReturn(emptyList())
        whenever(blindRatingRepository.findAll()).thenReturn(emptyList())
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())
        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        )
            .thenReturn(
                listOf(
                    assignment(
                        student,
                        "trial_baseline_covariates",
                        "BASELINE",
                        """{"current_help":["一般心理咨询","心理治疗","一般心理咨询","  心理治疗  "]}"""
                    )
                )
            )

        val payload = service.exportJson()
        assertEquals("一般心理咨询;心理治疗", payload.rows.single().base7CurrentHelp)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }
        val cols = parseCsvLine(lines[1])
        assertEquals("'  =SUM(A1:A2)", cols[headerIdx.getValue("aliasDisplay")])
        assertEquals("'|cmd /c calc", cols[headerIdx.getValue("deferralReason")])
        assertEquals("'\n=1+1", cols[headerIdx.getValue("dropoutReason")])
        assertEquals("一般心理咨询;心理治疗", cols[headerIdx.getValue("base7CurrentHelp")])
    }

    @Test
    fun `exportJson and exportCsv include SKIPPED BASE7 POST_SESSION EXIT and DAILY5 without counting SKIPPED as completed`() {
        val student = stubStudent(90L)
        whenever(candidateRepository.findAll()).thenReturn(
            listOf(
                TrialCandidateEntity(
                    studentId = 90L,
                    status = TrialCandidateStatus.ACTIVE,
                    consentAccepted = true,
                    studyCode = "SUB-SKIP-01",
                    aliasDisplay = "K01"
                )
            )
        )
        whenever(trialEnrollmentRepository.findAll()).thenReturn(
            listOf(
                TrialEnrollmentEntity(
                    id = 900L,
                    studentId = 90L,
                    studyCode = "SUB-SKIP-01",
                    trialArm = TrialArm.MIST,
                    startDate = LocalDate.of(2026, 12, 1)
                )
            )
        )
        whenever(practiceLogRepository.findAll()).thenReturn(emptyList())
        whenever(practiceSessionRepository.findAll()).thenReturn(emptyList())
        whenever(sessionReportRepository.findAll()).thenReturn(emptyList())
        whenever(dailyShortMeasureRepository.findAll()).thenReturn(
            listOf(
                DailyShortMeasureEntity(
                    studentId = 90L,
                    enrollmentId = 900L,
                    logDate = LocalDate.of(2026, 12, 2),
                    trialDay = 2,
                    trialArm = TrialArm.MIST,
                    studyCode = "SUB-SKIP-01",
                    status = DailyMeasureStatus.SKIPPED,
                    measureVersion = "DAILY5"
                )
            )
        )
        whenever(
            assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
                eq(listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED)),
                any()
            )
        ).thenReturn(
            listOf(
                assignment(student, "trial_baseline_covariates", "BASELINE", "{}", AssessmentStatus.SKIPPED),
                assignment(student, "post_session", "DAY_2", "{}", AssessmentStatus.SKIPPED),
                assignment(student, "trial_endpoint_feedback", "ENDPOINT", "{}", AssessmentStatus.SKIPPED)
            )
        )

        val payload = service.exportJson()
        val row = payload.rows.single()
        assertEquals(AssessmentStatus.SKIPPED, row.base7Status)
        assertFalse(row.base7NeedsTherapyReview)
        assertEquals(AssessmentStatus.SKIPPED, row.exitStatus)
        assertEquals(1, row.postSessionCount)
        assertEquals(AssessmentStatus.SKIPPED, row.postSessionRecords.single().status)
        assertEquals(DailyMeasureStatus.SKIPPED, row.dailyMeasures.getValue("day2").status)
        assertEquals(0, row.dailyCompletedCount)
        assertEquals(0, row.missedDays)

        val csv = service.exportCsv().removePrefix("\uFEFF")
        val lines = csv.trim().split("\r\n")
        val headers = parseCsvLine(lines[0])
        val headerIdx = headers.withIndex().associate { (i, h) -> h to i }
        val cols = parseCsvLine(lines[1])
        assertEquals("SKIPPED", cols[headerIdx.getValue("base7Status")])
        assertEquals("SKIPPED", cols[headerIdx.getValue("exitStatus")])
        assertEquals("SKIPPED", cols[headerIdx.getValue("day2_status")])
        assertTrue(cols[headerIdx.getValue("postSessionSummary")].contains("\"status\":\"SKIPPED\""))
    }
}
