package com.medicalsystem.backend.service

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.dto.TrialExportDailyMeasureDto
import com.medicalsystem.backend.dto.TrialExportPayloadDto
import com.medicalsystem.backend.dto.TrialExportPostSessionDto
import com.medicalsystem.backend.dto.TrialExportRowDto
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralBlindRatingEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialSessionReportEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.model.AssessmentScoringEngine
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.DailyAvoidanceReason
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.DailyShortMeasureContent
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
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDateTime
import java.time.ZoneId

@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialExportService(
    private val candidateRepository: TrialCandidateJpaRepository,
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val researchSubjectRepository: ResearchSubjectRepository,
    private val researchIdentityMapRepository: ResearchIdentityMapRepository,
    private val assignmentJpaRepository: AssessmentAssignmentJpaRepository,
    private val behavioralTaskRepository: BehavioralTaskJpaRepository,
    private val blindRatingRepository: BehavioralBlindRatingJpaRepository,
    private val dailyShortMeasureRepository: DailyShortMeasureJpaRepository,
    private val practiceLogRepository: PracticeSessionLogJpaRepository,
    private val supportLogRepository: SupportContactLogJpaRepository,
    private val helpRequestRepository: TrialHelpRequestJpaRepository,
    private val mistAuditRepository: MistFeedbackAuditJpaRepository,
    private val externalRiskEventRepository: ExternalRiskEventRepository,
    private val practiceSessionRepository: TrialPracticeSessionJpaRepository,
    private val sessionReportRepository: TrialSessionReportJpaRepository,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    companion object {
        internal const val UTF8_BOM = "\uFEFF"
        private const val CSV_NOT_APPLICABLE = "N/A"
        private const val SCALE_LSAS_SR = "lsas_sr"
        private const val SCALE_COMM_SELF_EFFICACY = "comm_self_efficacy"
        private const val SCALE_BFNE_12 = "bfne_12"
        private const val SCALE_POST_SESSION = "post_session"
        private const val SCALE_BASELINE_COVARIATES = "trial_baseline_covariates"
        private const val SCALE_ENDPOINT_FEEDBACK = "trial_endpoint_feedback"
        private const val TIMEPOINT_BASELINE = "BASELINE"
        private const val TIMEPOINT_ENDPOINT = "ENDPOINT"
        private val EXPORT_SCALE_CODES = listOf(
            SCALE_LSAS_SR,
            SCALE_COMM_SELF_EFFICACY,
            SCALE_BFNE_12,
            SCALE_POST_SESSION,
            SCALE_BASELINE_COVARIATES,
            SCALE_ENDPOINT_FEEDBACK
        )
        internal val FORMULA_PREFIX_CHARS = setOf('=', '+', '-', '@', '\t', '\r', '\n', '|')
        private val ZONE_SHANGHAI = ZoneId.of("Asia/Shanghai")
    }

    private val objectMapper: ObjectMapper = jacksonObjectMapper()
        .findAndRegisterModules()
        .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
    private val mapTypeRef = object : TypeReference<Map<String, Any>>() {}
    private val listTypeRef = object : TypeReference<List<Any?>>() {}

    private data class ParticipantRef(
        val studentId: Long?,
        val studyCode: String?
    )

    private fun now(): LocalDateTime = LocalDateTime.now(clock.withZone(ZONE_SHANGHAI))

    @Transactional(readOnly = true)
    fun exportJson(): TrialExportPayloadDto {
        // Batch-load all required tables into in-memory maps (zero N+1)
        val candidates = candidateRepository.findAll()
        val enrollments = trialEnrollmentRepository.findAll()
        val subjects = researchSubjectRepository.findAll()
        val identityMaps = researchIdentityMapRepository.findAll()
        val completedAssignments = assignmentJpaRepository.findByStatusInAndBatteryCodeIn(
            listOf(AssessmentStatus.COMPLETED, AssessmentStatus.SKIPPED),
            EXPORT_SCALE_CODES
        )
        val behavioralTasks = behavioralTaskRepository.findAll()
        val blindRatings = blindRatingRepository.findAll()
        val dailyMeasures = dailyShortMeasureRepository.findAll()
        val practiceLogs = practiceLogRepository.findAll()
        val supportLogs = supportLogRepository.findAll()
        val helpRequests = helpRequestRepository.findAll()
        val mistAudits = mistAuditRepository.findAll()
        val riskEvents = externalRiskEventRepository.findAll()
        val practiceSessions = practiceSessionRepository.findAll()
        val sessionReports = sessionReportRepository.findAll()

        val candidateByStudentId = candidates.associateBy { it.studentId }
        val enrollmentsByStudentId = enrollments.groupBy { it.studentId }
        val enrollmentByStudyCode = enrollments.associateBy { it.studyCode }
        val subjectByCode = subjects.associateBy { it.studyCode }
        val studyCodeByStudentId = identityMaps.associate { it.studentId to it.studyCode }
        val studentIdByStudyCode = identityMaps.associate { it.studyCode to it.studentId }

        val assignmentsByStudentId = completedAssignments.groupBy { it.student.id }
        val tasksByStudentId = behavioralTasks.groupBy { it.studentId }
        val tasksByStudyCode = behavioralTasks.filter { !it.studyCode.isNullOrBlank() }.groupBy { it.studyCode!! }
        val ratingsByTaskId = blindRatings.groupBy { it.taskId }

        val measuresByStudyCode = dailyMeasures.groupBy { it.studyCode }
        val measuresByStudentId = dailyMeasures.groupBy { it.studentId }
        val practiceLogsByStudyCode = practiceLogs.groupBy { it.studyCode }
        val supportLogsByStudyCode = supportLogs.groupBy { it.studyCode }
        val helpRequestsByStudyCode = helpRequests.filter { !it.studyCode.isNullOrBlank() }.groupBy { it.studyCode!! }
        val helpRequestsByStudentId = helpRequests.groupBy { it.studentId }
        val auditsByStudyCode = mistAudits.groupBy { it.studyCode }
        val riskEventsByStudyCode = riskEvents.groupBy { it.studyCode }
        val riskEventsByStudentId = riskEvents.groupBy { it.studentId }
        val sessionsByStudyCode = practiceSessions.groupBy { it.studyCode }
        val sessionsByStudentId = practiceSessions.groupBy { it.studentId }
        val reportsByStudyCode = sessionReports.groupBy { it.studyCode }
        val reportsByStudentId = sessionReports.groupBy { it.studentId }

        // Assemble distinct participant refs without leaking studentId
        val participantRefs = linkedListOfParticipants(
            candidates = candidates,
            enrollments = enrollments,
            subjects = subjects,
            studyCodeByStudentId = studyCodeByStudentId,
            studentIdByStudyCode = studentIdByStudyCode,
            enrollmentsByStudentId = enrollmentsByStudentId
        )

        var cohortDualRatedCount = 0
        var cohortExactMatches = 0

        val rows = participantRefs.map { ref ->
            val candidate = ref.studentId?.let(candidateByStudentId::get)
            val enrollment = ref.studentId?.let { sid ->
                enrollmentsByStudentId[sid]?.firstOrNull { it.active }
                    ?: enrollmentsByStudentId[sid]?.maxByOrNull { it.startDate }
            } ?: ref.studyCode?.let(enrollmentByStudyCode::get)
            val studyCode = ref.studyCode
            val subject = studyCode?.let(subjectByCode::get)
            val aliasDisplay = candidate?.aliasDisplay ?: subject?.aliasDisplay

            val studentAssignments = ref.studentId?.let(assignmentsByStudentId::get).orEmpty()
            val baselineLsas = findAssignment(studentAssignments, SCALE_LSAS_SR, TIMEPOINT_BASELINE)
                ?: studentAssignments.firstOrNull {
                    it.batteryCode.equals(SCALE_LSAS_SR, ignoreCase = true) && it.trialTimepoint == null
                }
            val endpointLsas = findAssignment(studentAssignments, SCALE_LSAS_SR, TIMEPOINT_ENDPOINT)
            val baselineLsasDetails = baselineLsas?.let { scoreLsasFromAssignment(it) }
            val endpointLsasDetails = endpointLsas?.let { scoreLsasFromAssignment(it) }

            val baselineCse = findAssignment(studentAssignments, SCALE_COMM_SELF_EFFICACY, TIMEPOINT_BASELINE)
                ?: studentAssignments.firstOrNull {
                    it.batteryCode.equals(SCALE_COMM_SELF_EFFICACY, ignoreCase = true) && it.trialTimepoint == null
                }
            val endpointCse = findAssignment(studentAssignments, SCALE_COMM_SELF_EFFICACY, TIMEPOINT_ENDPOINT)

            val baselineBfne = findAssignment(studentAssignments, SCALE_BFNE_12, TIMEPOINT_BASELINE)
                ?: studentAssignments.firstOrNull {
                    it.batteryCode.equals(SCALE_BFNE_12, ignoreCase = true) && it.trialTimepoint == null
                }
            val endpointBfne = findAssignment(studentAssignments, SCALE_BFNE_12, TIMEPOINT_ENDPOINT)

            val covariatesAssignment = findAssignment(studentAssignments, SCALE_BASELINE_COVARIATES, TIMEPOINT_BASELINE)
                ?: studentAssignments.firstOrNull {
                    it.batteryCode.equals(SCALE_BASELINE_COVARIATES, ignoreCase = true)
                }
            val base7Answers = covariatesAssignment?.let { parseAnswersMap(it.answersJson) }
            val base7Fields = extractBase7Fields(base7Answers)

            val endpointFeedbackAssignment = findAssignment(studentAssignments, SCALE_ENDPOINT_FEEDBACK, TIMEPOINT_ENDPOINT)
                ?: studentAssignments.firstOrNull {
                    it.batteryCode.equals(SCALE_ENDPOINT_FEEDBACK, ignoreCase = true)
                }
            val exitAnswers = endpointFeedbackAssignment?.let { parseAnswersMap(it.answersJson) }
            val exitFields = extractExitFields(exitAnswers)

            val postSessionRecords = studentAssignments
                .filter { it.batteryCode.equals(SCALE_POST_SESSION, ignoreCase = true) }
                .sortedWith(compareBy<AssessmentAssignmentEntity> { it.completedAt ?: it.assignedAt }.thenBy { it.id ?: 0L })
                .map { extractPostSessionRecord(it) }

            val tasks = when {
                ref.studentId != null && !tasksByStudentId[ref.studentId].isNullOrEmpty() ->
                    tasksByStudentId[ref.studentId].orEmpty()
                studyCode != null -> tasksByStudyCode[studyCode].orEmpty()
                else -> emptyList()
            }
            val baselineTask = tasks.firstOrNull { it.timepoint == BehavioralTaskTimepoint.BASELINE }
            val endpointTask = tasks.firstOrNull { it.timepoint == BehavioralTaskTimepoint.ENDPOINT }
            val baselineRatings = baselineTask?.id?.let(ratingsByTaskId::get).orEmpty().sortedBy { it.raterSlot }
            val endpointRatings = endpointTask?.id?.let(ratingsByTaskId::get).orEmpty().sortedBy { it.raterSlot }

            var rowDualPairs = 0
            var rowExactMatches = 0
            for (pair in listOf(baselineRatings, endpointRatings)) {
                if (pair.size >= 2) {
                    val s1 = pair[0].totalScore
                    val s2 = pair[1].totalScore
                    if (s1 != null && s2 != null) {
                        rowDualPairs++
                        cohortDualRatedCount++
                        if (s1 == s2) {
                            rowExactMatches++
                            cohortExactMatches++
                        }
                    }
                }
            }

            val studentMeasures = resolveMeasures(
                studyCode = studyCode,
                studentId = ref.studentId,
                measuresByStudyCode = measuresByStudyCode,
                measuresByStudentId = measuresByStudentId
            )
            val dailyMap = (1..7).mapNotNull { day ->
                val match = studentMeasures.firstOrNull { it.trialDay == day } ?: return@mapNotNull null
                val symptomScore = DailyShortMeasureContent.computeSymptomScore(match.interestLow, match.moodLow)
                val (avoidancePercent, avoidanceReason) = DailyShortMeasureContent.computeAvoidance(
                    match.participated,
                    match.avoided
                )
                "day$day" to TrialExportDailyMeasureDto(
                    trialDay = match.trialDay,
                    status = match.status,
                    measureVersion = match.measureVersion,
                    q1MoodScore = match.q1MoodScore,
                    q2HadOpportunity = match.q2HadOpportunity,
                    q3Avoided = match.q3Avoided,
                    q4TensionScore = match.q4TensionScore,
                    moodNow = match.q1MoodScore,
                    interestLow = match.interestLow,
                    moodLow = match.moodLow,
                    participated = match.participated,
                    avoided = match.avoided,
                    symptomScore = symptomScore,
                    avoidancePercent = avoidancePercent,
                    avoidanceReason = avoidanceReason
                )
            }.toMap()

            val completedMeasures = studentMeasures.filter { it.status == DailyMeasureStatus.COMPLETED }
            val avoidedOpportunityDays = completedMeasures.count { it.q2HadOpportunity == true && it.q3Avoided == true }
            val opportunityAnsweredDays = completedMeasures.count { it.q2HadOpportunity == true && it.q3Avoided != null }
            val noOpportunityDays = completedMeasures.count { it.q2HadOpportunity == false }
            val missedDays = studentMeasures.count { it.status == DailyMeasureStatus.ASSIGNED }
            val avoidanceRate = if (opportunityAnsweredDays > 0) {
                avoidedOpportunityDays.toDouble() / opportunityAnsweredDays
            } else {
                null
            }

            val pLogs = studyCode?.let(practiceLogsByStudyCode::get).orEmpty()
            val sLogs = studyCode?.let(supportLogsByStudyCode::get).orEmpty()
            val hReqs = when {
                ref.studentId != null && !helpRequestsByStudentId[ref.studentId].isNullOrEmpty() ->
                    helpRequestsByStudentId[ref.studentId].orEmpty()
                studyCode != null -> helpRequestsByStudyCode[studyCode].orEmpty()
                else -> emptyList()
            }
            val audits = studyCode?.let(auditsByStudyCode::get).orEmpty()
            val risks = when {
                studyCode != null && !riskEventsByStudyCode[studyCode].isNullOrEmpty() ->
                    riskEventsByStudyCode[studyCode].orEmpty()
                ref.studentId != null -> riskEventsByStudentId[ref.studentId].orEmpty()
                else -> emptyList()
            }
            val pSessions = when {
                studyCode != null && !sessionsByStudyCode[studyCode].isNullOrEmpty() ->
                    sessionsByStudyCode[studyCode].orEmpty()
                ref.studentId != null -> sessionsByStudentId[ref.studentId].orEmpty()
                else -> emptyList()
            }
            val sReports = when {
                studyCode != null && !reportsByStudyCode[studyCode].isNullOrEmpty() ->
                    reportsByStudyCode[studyCode].orEmpty()
                ref.studentId != null -> reportsByStudentId[ref.studentId].orEmpty()
                else -> emptyList()
            }

            val effectiveArm = enrollment?.trialArm ?: candidate?.trialArm
            val readingSessions = pSessions.filter { it.taskCode != null }
            val hasLegacyTurnsOrReports =
                pLogs.any { it.effectiveTurns != null || it.repracticeCount != null } || sReports.isNotEmpty()
            val isControlReading =
                effectiveArm == TrialArm.CONTROL && (readingSessions.isNotEmpty() || !hasLegacyTurnsOrReports)

            val totalIssueSeconds = pLogs.sumOf { it.issueSeconds }

            TrialExportRowDto(
                studyCode = studyCode,
                aliasDisplay = aliasDisplay,
                status = candidate?.status,
                trialArm = effectiveArm,
                consentAccepted = candidate?.consentAccepted ?: false,
                lsasScreenScore = candidate?.lsasTotalScore ?: baselineLsasDetails?.totalScore,
                lsasFearScore = candidate?.lsasFearScore ?: baselineLsasDetails?.fearScore,
                lsasAvoidanceScore = candidate?.lsasAvoidanceScore ?: baselineLsasDetails?.avoidanceScore,
                commSelfEfficacyBaseline = baselineCse?.let { scoreCseFromAssignment(it) },
                commSelfEfficacyEndpoint = endpointCse?.let { scoreCseFromAssignment(it) },
                bfne12Baseline = baselineBfne?.let { scoreBfneFromAssignment(it) },
                bfne12Endpoint = endpointBfne?.let { scoreBfneFromAssignment(it) },
                bfne12BaselineRawAnswers = baselineBfne?.let { summarizeAnswers(it.answersJson) },
                bfne12EndpointRawAnswers = endpointBfne?.let { summarizeAnswers(it.answersJson) },
                lsasEndpointScore = endpointLsasDetails?.totalScore,
                covariatesSummary = covariatesAssignment?.let { summarizeAnswers(it.answersJson) },
                endpointFeedbackSummary = endpointFeedbackAssignment?.let { summarizeAnswers(it.answersJson) },
                base7Status = covariatesAssignment?.status,
                exitStatus = endpointFeedbackAssignment?.status,
                base7Distress = base7Fields.distress,
                base7Impact = base7Fields.impact,
                base7Willingness = base7Fields.willingness,
                base7Expectancy = base7Fields.expectancy,
                base7Preference = base7Fields.preference,
                base7PriorTool = base7Fields.priorTool,
                base7CurrentHelp = base7Fields.currentHelp,
                base7NeedsTherapyReview = base7Fields.needsTherapyReview,
                exitAcceptability = exitFields.acceptability,
                exitOtherTool = exitFields.otherTool,
                exitSupportChangeCounsel = exitFields.supportChangeCounsel,
                exitSupportChangeTherapy = exitFields.supportChangeTherapy,
                exitSupportChangeMedicine = exitFields.supportChangeMedicine,
                exitComment = exitFields.comment,
                transferOrder = candidate?.transferOrder,
                baselineScenarioCode = baselineTask?.scenarioCode,
                endpointScenarioCode = endpointTask?.scenarioCode,
                postSessionRecords = postSessionRecords,
                postSessionCount = postSessionRecords.size,
                deferralReason = candidate?.deferralReason,
                dropoutReason = candidate?.dropoutReason,
                dropoutStage = candidate?.dropoutStage,
                baselineRater1 = baselineRatings.firstOrNull { it.raterSlot == 1 }?.totalScore,
                baselineRater2 = baselineRatings.firstOrNull { it.raterSlot == 2 }?.totalScore,
                baselineMean = computeMeanScore(baselineRatings),
                endpointRater1 = endpointRatings.firstOrNull { it.raterSlot == 1 }?.totalScore,
                endpointRater2 = endpointRatings.firstOrNull { it.raterSlot == 2 }?.totalScore,
                endpointMean = computeMeanScore(endpointRatings),
                raterAgreementRate = if (rowDualPairs > 0) rowExactMatches.toDouble() / rowDualPairs else null,
                dailyMeasures = dailyMap,
                dailyAssignedCount = studentMeasures.size,
                dailyCompletedCount = completedMeasures.size,
                avoidanceRate = avoidanceRate,
                avoidedOpportunityDays = avoidedOpportunityDays,
                opportunityAnsweredDays = opportunityAnsweredDays,
                noOpportunityDays = noOpportunityDays,
                missedDays = missedDays,
                practicesCompleted = pLogs.size,
                totalActiveSeconds = pLogs.sumOf { it.activeSeconds },
                totalEffectiveTurns = if (isControlReading) null else pLogs.sumOf { it.effectiveTurns ?: 0 },
                totalReportCount = if (isControlReading) null else sReports.size,
                totalRepracticeCount = if (isControlReading) null else pLogs.sumOf { it.repracticeCount ?: 0 },
                readingSessionsCompleted = if (isControlReading) {
                    readingSessions.count { it.state == TrialSessionState.COMPLETED }
                } else {
                    null
                },
                readingSessionsPartial = if (isControlReading) {
                    readingSessions.count { it.state == TrialSessionState.ABANDONED }
                } else {
                    null
                },
                readingTotalVisibleSeconds = if (isControlReading) {
                    readingSessions.sumOf { it.activeSeconds }
                } else {
                    null
                },
                readingTotalPauseSeconds = if (isControlReading) {
                    readingSessions.sumOf { it.pauseSeconds }
                } else {
                    null
                },
                readingTotalWaitSeconds = if (isControlReading) {
                    readingSessions.sumOf { it.technicalIssueSeconds }
                } else {
                    null
                },
                readingDistinctPagesTotal = if (isControlReading) {
                    readingSessions.sumOf { countDistinctPages(it.viewedPagesJson) }
                } else {
                    null
                },
                readingMaterialVersion = if (isControlReading) {
                    readingSessions
                        .mapNotNull { it.materialVersion?.trim()?.takeIf(String::isNotEmpty) }
                        .distinct()
                        .takeIf { it.isNotEmpty() }
                        ?.joinToString(";")
                } else {
                    null
                },
                hadTechnicalIssue = totalIssueSeconds > 0 || pLogs.any { it.hadTechnicalIssue },
                totalIssueSeconds = totalIssueSeconds,
                supportContactCount = sLogs.size,
                totalSupportMinutes = sLogs.sumOf { it.minutes },
                helpRequestCount = hReqs.size,
                mistAuditCount = audits.size,
                externalRiskEventCount = risks.size
            )
        }

        val cohortAgreement = if (cohortDualRatedCount > 0) {
            cohortExactMatches.toDouble() / cohortDualRatedCount
        } else {
            null
        }

        return TrialExportPayloadDto(
            generatedAt = now(),
            totalRows = rows.size,
            cohortRaterAgreementRate = cohortAgreement,
            rows = rows
        )
    }

    @Transactional(readOnly = true)
    fun exportCsv(): String {
        val payload = exportJson()
        val headers = buildList {
            addAll(
                listOf(
                    "studyCode",
                    "aliasDisplay",
                    "status",
                    "trialArm",
                    "consentAccepted",
                    "lsasScreenScore",
                    "lsasFearScore",
                    "lsasAvoidanceScore",
                    "commSelfEfficacyBaseline",
                    "commSelfEfficacyEndpoint",
                    "bfne12Baseline",
                    "bfne12Endpoint",
                    "bfne12BaselineRawAnswers",
                    "bfne12EndpointRawAnswers",
                    "lsasEndpointScore",
                    "covariatesSummary",
                    "endpointFeedbackSummary",
                    "base7Status",
                    "exitStatus",
                    "base7Distress",
                    "base7Impact",
                    "base7Willingness",
                    "base7Expectancy",
                    "base7Preference",
                    "base7PriorTool",
                    "base7CurrentHelp",
                    "base7NeedsTherapyReview",
                    "exitAcceptability",
                    "exitOtherTool",
                    "exitSupportChangeCounsel",
                    "exitSupportChangeTherapy",
                    "exitSupportChangeMedicine",
                    "exitComment",
                    "transferOrder",
                    "baselineScenarioCode",
                    "endpointScenarioCode",
                    "postSessionCount",
                    "postSessionSummary",
                    "deferralReason",
                    "dropoutReason",
                    "dropoutStage",
                    "baselineRater1",
                    "baselineRater2",
                    "baselineMean",
                    "endpointRater1",
                    "endpointRater2",
                    "endpointMean",
                    "raterAgreementRate",
                    "dailyAssignedCount",
                    "dailyCompletedCount",
                    "avoidanceRate",
                    "avoidedOpportunityDays",
                    "opportunityAnsweredDays",
                    "noOpportunityDays",
                    "missedDays"
                )
            )
            for (day in 1..7) {
                add("day${day}_status")
                add("day${day}_q1_mood")
                add("day${day}_q2_opp")
                add("day${day}_q3_avoided")
                add("day${day}_q4_tension")
                add("day${day}_measure_version")
                add("day${day}_mood_now")
                add("day${day}_interest_low")
                add("day${day}_mood_low")
                add("day${day}_participated")
                add("day${day}_avoided")
                add("day${day}_symptom_score")
                add("day${day}_avoidance_percent")
                add("day${day}_avoidance_reason")
            }
            addAll(
                listOf(
                    "practicesCompleted",
                    "totalActiveSeconds",
                    "totalEffectiveTurns",
                    "totalReportCount",
                    "totalRepracticeCount",
                    "readingSessionsCompleted",
                    "readingSessionsPartial",
                    "readingTotalVisibleSeconds",
                    "readingTotalPauseSeconds",
                    "readingTotalWaitSeconds",
                    "readingDistinctPagesTotal",
                    "readingMaterialVersion",
                    "hadTechnicalIssue",
                    "totalIssueSeconds",
                    "supportContactCount",
                    "totalSupportMinutes",
                    "helpRequestCount",
                    "mistAuditCount",
                    "externalRiskEventCount"
                )
            )
        }

        val sb = StringBuilder()
        sb.append(UTF8_BOM)
        sb.append(headers.joinToString(",") { formatCsvCell(it, neutralizeFormula = false) })
        sb.append("\r\n")

        for (row in payload.rows) {
            val cells = buildList<String> {
                add(formatCsvCell(row.studyCode, neutralizeFormula = true))
                add(formatCsvCell(row.aliasDisplay, neutralizeFormula = true))
                add(formatCsvCell(row.status?.name, neutralizeFormula = false))
                add(formatCsvCell(row.trialArm?.name, neutralizeFormula = false))
                add(formatCsvCell(row.consentAccepted.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.lsasScreenScore?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.lsasFearScore?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.lsasAvoidanceScore?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.commSelfEfficacyBaseline?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.commSelfEfficacyEndpoint?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.bfne12Baseline?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.bfne12Endpoint?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.bfne12BaselineRawAnswers, neutralizeFormula = true))
                add(formatCsvCell(row.bfne12EndpointRawAnswers, neutralizeFormula = true))
                add(formatCsvCell(row.lsasEndpointScore?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.covariatesSummary, neutralizeFormula = true))
                add(formatCsvCell(row.endpointFeedbackSummary, neutralizeFormula = true))
                add(formatCsvCell(row.base7Status?.name, neutralizeFormula = false))
                add(formatCsvCell(row.exitStatus?.name, neutralizeFormula = false))
                add(formatCsvCell(row.base7Distress?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.base7Impact?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.base7Willingness?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.base7Expectancy?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.base7Preference, neutralizeFormula = true))
                add(formatCsvCell(row.base7PriorTool, neutralizeFormula = true))
                add(formatCsvCell(row.base7CurrentHelp, neutralizeFormula = true))
                add(formatCsvCell(row.base7NeedsTherapyReview.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.exitAcceptability?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.exitOtherTool, neutralizeFormula = true))
                add(formatCsvCell(row.exitSupportChangeCounsel, neutralizeFormula = true))
                add(formatCsvCell(row.exitSupportChangeTherapy, neutralizeFormula = true))
                add(formatCsvCell(row.exitSupportChangeMedicine, neutralizeFormula = true))
                add(formatCsvCell(row.exitComment, neutralizeFormula = true))
                add(formatCsvCell(row.transferOrder, neutralizeFormula = false))
                add(formatCsvCell(row.baselineScenarioCode, neutralizeFormula = false))
                add(formatCsvCell(row.endpointScenarioCode, neutralizeFormula = false))
                add(formatCsvCell(row.postSessionCount.toString(), neutralizeFormula = false))
                add(
                    formatCsvCell(
                        row.postSessionRecords.takeIf { it.isNotEmpty() }?.let { objectMapper.writeValueAsString(it) },
                        neutralizeFormula = true
                    )
                )
                add(formatCsvCell(row.deferralReason, neutralizeFormula = true))
                add(formatCsvCell(row.dropoutReason, neutralizeFormula = true))
                add(formatCsvCell(row.dropoutStage, neutralizeFormula = true))
                add(formatCsvCell(row.baselineRater1?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.baselineRater2?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.baselineMean?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.endpointRater1?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.endpointRater2?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.endpointMean?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.raterAgreementRate?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.dailyAssignedCount.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.dailyCompletedCount.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.avoidanceRate?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.avoidedOpportunityDays.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.opportunityAnsweredDays.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.noOpportunityDays.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.missedDays.toString(), neutralizeFormula = false))

                for (day in 1..7) {
                    val m = row.dailyMeasures["day$day"]
                    add(formatCsvCell(m?.status?.name, neutralizeFormula = false))
                    add(formatCsvCell(m?.q1MoodScore?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.q2HadOpportunity?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.q3Avoided?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.q4TensionScore?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.measureVersion, neutralizeFormula = false))
                    add(formatCsvCell(m?.moodNow?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.interestLow?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.moodLow?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.participated?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.avoided?.toString(), neutralizeFormula = false))
                    add(formatCsvCell(m?.symptomScore?.toString(), neutralizeFormula = false))
                    val avoidanceCsv = when (m?.avoidanceReason) {
                        DailyAvoidanceReason.NO_OPPORTUNITY -> CSV_NOT_APPLICABLE
                        DailyAvoidanceReason.COMPUTED -> m.avoidancePercent?.toPlainString()
                        DailyAvoidanceReason.MISSING, null -> ""
                    }
                    add(formatCsvCell(avoidanceCsv, neutralizeFormula = false))
                    add(formatCsvCell(m?.avoidanceReason?.name, neutralizeFormula = false))
                }

                val isControlRow = row.trialArm == TrialArm.CONTROL
                add(formatCsvCell(row.practicesCompleted.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.totalActiveSeconds.toString(), neutralizeFormula = false))
                add(
                    formatCsvCell(
                        row.totalEffectiveTurns?.toString() ?: if (isControlRow) CSV_NOT_APPLICABLE else null,
                        neutralizeFormula = false
                    )
                )
                add(
                    formatCsvCell(
                        row.totalReportCount?.toString() ?: if (isControlRow) CSV_NOT_APPLICABLE else null,
                        neutralizeFormula = false
                    )
                )
                add(
                    formatCsvCell(
                        row.totalRepracticeCount?.toString() ?: if (isControlRow) CSV_NOT_APPLICABLE else null,
                        neutralizeFormula = false
                    )
                )
                add(formatCsvCell(row.readingSessionsCompleted?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.readingSessionsPartial?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.readingTotalVisibleSeconds?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.readingTotalPauseSeconds?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.readingTotalWaitSeconds?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.readingDistinctPagesTotal?.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.readingMaterialVersion, neutralizeFormula = true))
                add(formatCsvCell(row.hadTechnicalIssue.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.totalIssueSeconds.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.supportContactCount.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.totalSupportMinutes.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.helpRequestCount.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.mistAuditCount.toString(), neutralizeFormula = false))
                add(formatCsvCell(row.externalRiskEventCount.toString(), neutralizeFormula = false))
            }
            sb.append(cells.joinToString(","))
            sb.append("\r\n")
        }

        return sb.toString()
    }

    private fun linkedListOfParticipants(
        candidates: List<TrialCandidateEntity>,
        enrollments: List<TrialEnrollmentEntity>,
        subjects: List<com.medicalsystem.backend.entity.ResearchSubjectEntity>,
        studyCodeByStudentId: Map<Long, String>,
        studentIdByStudyCode: Map<String, Long>,
        enrollmentsByStudentId: Map<Long, List<TrialEnrollmentEntity>>
    ): List<ParticipantRef> {
        val seenStudentIds = mutableSetOf<Long>()
        val seenStudyCodes = mutableSetOf<String>()
        val result = mutableListOf<ParticipantRef>()

        for (c in candidates) {
            val code = c.studyCode
                ?: enrollmentsByStudentId[c.studentId]?.firstOrNull()?.studyCode
                ?: studyCodeByStudentId[c.studentId]
            seenStudentIds.add(c.studentId)
            if (code != null) seenStudyCodes.add(code)
            result.add(ParticipantRef(studentId = c.studentId, studyCode = code))
        }

        for (e in enrollments) {
            if (e.studentId !in seenStudentIds && e.studyCode !in seenStudyCodes) {
                seenStudentIds.add(e.studentId)
                seenStudyCodes.add(e.studyCode)
                result.add(ParticipantRef(studentId = e.studentId, studyCode = e.studyCode))
            }
        }

        for (s in subjects) {
            if (s.studyCode !in seenStudyCodes) {
                val sid = studentIdByStudyCode[s.studyCode]
                seenStudyCodes.add(s.studyCode)
                if (sid != null) seenStudentIds.add(sid)
                result.add(ParticipantRef(studentId = sid, studyCode = s.studyCode))
            }
        }

        return result.sortedWith(compareBy<ParticipantRef> { it.studyCode ?: "~" }.thenBy { it.studentId ?: Long.MAX_VALUE })
    }

    private fun findAssignment(
        assignments: List<AssessmentAssignmentEntity>,
        batteryCode: String,
        timepoint: String
    ): AssessmentAssignmentEntity? {
        return assignments
            .filter {
                it.batteryCode.equals(batteryCode, ignoreCase = true) &&
                    it.trialTimepoint.equals(timepoint, ignoreCase = true)
            }
            .maxByOrNull { it.completedAt ?: it.assignedAt }
    }

    private fun scoreLsasFromAssignment(assignment: AssessmentAssignmentEntity): AssessmentScoringEngine.LsasDetails? {
        val answersMap = parseAnswersMap(assignment.answersJson) ?: return null
        return AssessmentScoringEngine.scoreLsasDetails(answersMap)
    }

    private fun scoreBfneFromAssignment(assignment: AssessmentAssignmentEntity): Int? {
        val answersMap = parseAnswersMap(assignment.answersJson) ?: return null
        val details = AssessmentScoringEngine.scoreBfneDetails(answersMap)
        return if (details.isComplete) details.totalScore else null
    }

    private fun countDistinctPages(viewedPagesJson: String?): Int {
        if (viewedPagesJson.isNullOrBlank()) return 0
        val pages = runCatching { objectMapper.readValue(viewedPagesJson, listTypeRef) }.getOrNull() ?: return 0
        return pages
            .filterNotNull()
            .map { it.toString().trim() }
            .filter { it.isNotEmpty() }
            .toSet()
            .size
    }

    private fun scoreCseFromAssignment(assignment: AssessmentAssignmentEntity): Int? {
        val answersMap = parseAnswersMap(assignment.answersJson) ?: return null
        val itemScores = answersMap.entries
            .filter { (key, _) -> !key.startsWith("__note_") }
            .mapNotNull { (_, value) ->
                when (value) {
                    is Number -> value.toInt()
                    is String -> value.toIntOrNull()
                    else -> null
                }
            }
        return if (itemScores.isNotEmpty()) itemScores.sum() else null
    }

    private fun summarizeAnswers(answersJson: String?): String? {
        val answersMap = parseAnswersMap(answersJson) ?: return null
        val filtered = answersMap.entries
            .filter { (key, _) -> !key.startsWith("__note_") }
            .sortedBy { it.key }
            .associate { it.key to it.value }
        if (filtered.isEmpty()) return null
        return objectMapper.writeValueAsString(filtered)
    }

    private fun parseAnswersMap(json: String?): Map<String, Any>? {
        if (json.isNullOrBlank()) return null
        return runCatching { objectMapper.readValue(json, mapTypeRef) }.getOrNull()
    }

    private data class Base7Fields(
        val distress: Int? = null,
        val impact: Int? = null,
        val willingness: Int? = null,
        val expectancy: Int? = null,
        val preference: String? = null,
        val priorTool: String? = null,
        val currentHelp: String? = null,
        val needsTherapyReview: Boolean = false
    )

    private data class ExitFields(
        val acceptability: Int? = null,
        val otherTool: String? = null,
        val supportChangeCounsel: String? = null,
        val supportChangeTherapy: String? = null,
        val supportChangeMedicine: String? = null,
        val comment: String? = null
    )

    private fun extractInt(value: Any?): Int? = when (value) {
        is Number -> value.toInt()
        is String -> value.trim().toIntOrNull()
        else -> null
    }

    private fun extractStringListJoined(value: Any?): String? {
        val list = value as? Collection<*> ?: return null
        return list
            .mapNotNull { it?.toString()?.trim()?.takeIf(String::isNotEmpty) }
            .distinct()
            .takeIf { it.isNotEmpty() }
            ?.joinToString(";")
    }

    private fun extractBase7Fields(answers: Map<String, Any>?): Base7Fields {
        if (answers == null) return Base7Fields()
        return Base7Fields(
            distress = extractInt(answers["distress"]),
            impact = extractInt(answers["impact"]),
            willingness = extractInt(answers["willingness"]),
            expectancy = extractInt(answers["expectancy"]),
            preference = answers["preference"] as? String,
            priorTool = answers["prior_tool"] as? String,
            currentHelp = extractStringListJoined(answers["current_help"]),
            needsTherapyReview = AssessmentScoringEngine.base7RequiresTherapyReview(answers)
        )
    }

    private fun extractExitFields(answers: Map<String, Any>?): ExitFields {
        if (answers == null) return ExitFields()
        val supportChange = answers["support_change"] as? Map<*, *>
        return ExitFields(
            acceptability = extractInt(answers["acceptability"]),
            otherTool = answers["other_tool"] as? String,
            supportChangeCounsel = (supportChange?.get("counsel") as? String)
                ?: (answers["support_change_counsel"] as? String),
            supportChangeTherapy = (supportChange?.get("therapy") as? String)
                ?: (answers["support_change_therapy"] as? String),
            supportChangeMedicine = (supportChange?.get("medicine") as? String)
                ?: (answers["support_change_medicine"] as? String),
            comment = answers["comment"] as? String
        )
    }

    private fun extractPostSessionRecord(assignment: AssessmentAssignmentEntity): TrialExportPostSessionDto {
        val answers = parseAnswersMap(assignment.answersJson)
        return TrialExportPostSessionDto(
            timepoint = assignment.trialTimepoint,
            recordedAt = assignment.completedAt ?: assignment.assignedAt,
            status = assignment.status,
            moodNow = extractInt(answers?.get("mood_now")),
            burden = extractInt(answers?.get("burden")),
            difficulty = extractStringListJoined(answers?.get("difficulty")),
            difficultyOther = answers?.get("difficulty_other") as? String
        )
    }

    private fun computeMeanScore(ratings: List<BehavioralBlindRatingEntity>): Double? {
        val scores = ratings.mapNotNull { it.totalScore }
        if (scores.isEmpty()) return null
        return scores.average()
    }

    private fun resolveMeasures(
        studyCode: String?,
        studentId: Long?,
        measuresByStudyCode: Map<String, List<DailyShortMeasureEntity>>,
        measuresByStudentId: Map<Long, List<DailyShortMeasureEntity>>
    ): List<DailyShortMeasureEntity> {
        if (studyCode != null) {
            val byCode = measuresByStudyCode[studyCode]
            if (!byCode.isNullOrEmpty()) return byCode
        }
        if (studentId != null) {
            return measuresByStudentId[studentId].orEmpty()
        }
        return emptyList()
    }

    private fun formatCsvCell(raw: String?, neutralizeFormula: Boolean): String =
        formatCsvCellValue(raw, neutralizeFormula)
}

internal fun formatCsvCellValue(raw: String?, neutralizeFormula: Boolean): String {
    val base = raw ?: ""
    val sanitized = if (
        neutralizeFormula &&
        base.isNotEmpty() &&
        (base[0] in TrialExportService.FORMULA_PREFIX_CHARS || base.trimStart().firstOrNull() in TrialExportService.FORMULA_PREFIX_CHARS)
    ) {
        "'$base"
    } else {
        base
    }
    val needsQuotes = sanitized.any { it == ',' || it == '"' || it == '\n' || it == '\r' }
    return if (needsQuotes) {
        "\"" + sanitized.replace("\"", "\"\"") + "\""
    } else {
        sanitized
    }
}
