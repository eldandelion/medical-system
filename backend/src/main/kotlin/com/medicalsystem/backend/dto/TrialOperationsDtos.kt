package com.medicalsystem.backend.dto

import com.medicalsystem.backend.config.BehavioralRubric
import com.medicalsystem.backend.entity.BehavioralTaskStatus
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialHelpRequestStatus
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.DailyAvoidanceReason
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.TrialArm
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime

// ---------- Behavioral Task & Blind Rating (Task 3.3) ----------

data class BehavioralTaskTurn1SubmitRequestDto(
    val turn1UserText: String = ""
)

data class BehavioralTaskSubmitRequestDto(
    val turn1UserText: String = "",
    val turn2UserText: String = ""
)

data class BehavioralTaskSubmissionDto(
    val taskId: Long,
    val blindToken: String,
    val timepoint: BehavioralTaskTimepoint,
    val scenarioCode: String,
    val turn1UserText: String,
    val turn1NpcReply: String,
    val turn2UserText: String? = null,
    val turn2NpcReply: String? = null,
    val status: BehavioralTaskStatus,
    val submittedAt: LocalDateTime
)

data class BehavioralTaskDefinitionResponseDto(
    val timepoint: String,
    val dayNumber: Int,
    val scenarioCode: String,
    val title: String,
    val prompt: String,
    val turn1FixedNpcReply: String? = null,
    val secondPrompt: String? = null,
    val turn2ClosingNpcReply: String? = null,
    val rubric: BehavioralRubric? = null,
    val turn1Submitted: Boolean = false,
    val submitted: Boolean = false,
    val submission: BehavioralTaskSubmissionDto? = null
)

data class BlindRatingSubmitRequestDto(
    val criterion1Score: Int? = null,
    val criterion2Score: Int? = null,
    val note: String? = null
)

data class BlindRatingSummaryDto(
    val ratingId: Long,
    val raterSlot: Int,
    val criterion1Score: Int? = null,
    val criterion2Score: Int? = null,
    val totalScore: Int? = null,
    val note: String? = null,
    val ratedAt: LocalDateTime
)

/**
 * Blinded rater queue item.
 * SECURITY INVARIANT: Must NEVER expose studentId, studyCode, aliasDisplay, trialArm, timepoint, transferOrder, or submittedAt.
 */
data class BlindQueueItemDto(
    val blindToken: String,
    val scenarioTitle: String,
    val scenarioPrompt: String,
    val secondPrompt: String? = null,
    val rubric: BehavioralRubric? = null,
    val turn1UserText: String,
    val turn1NpcReply: String,
    val turn2UserText: String,
    val ratingsCount: Int,
    val myRating: BlindRatingSummaryDto? = null
)

data class BlindRatingResultDto(
    val ratingId: Long,
    val blindToken: String,
    val raterSlot: Int,
    val criterion1Score: Int? = null,
    val criterion2Score: Int? = null,
    val totalScore: Int? = null,
    val note: String? = null,
    val ratedAt: LocalDateTime,
    val ratingsCount: Int,
    val exactMatch: Boolean? = null,
    val withinOnePoint: Boolean? = null,
    val meanScore: Double? = null
)

// ---------- Help Requests & MIST Feedback Audit (Task 3.4) ----------

data class TrialHelpRequestCreateDto(
    val category: SupportCategory,
    val description: String = "",
    val trialDay: Int? = null,
    val sessionId: Long? = null
)

data class TrialHelpRequestResolveDto(
    val handlingOutcome: String = "",
    val responseMinutes: Int? = 0,
    val supportMinutes: Int? = null,
    val note: String? = null
)

data class TrialHelpRequestDto(
    val id: Long,
    val studyCode: String? = null,
    val aliasDisplay: String? = null,
    val trialDay: Int? = null,
    val sessionId: Long? = null,
    val category: SupportCategory,
    val description: String,
    val status: TrialHelpRequestStatus,
    val handlingOutcome: String? = null,
    val responseMinutes: Int? = null,
    val handledByStaffId: Long? = null,
    val createdAt: LocalDateTime,
    val resolvedAt: LocalDateTime? = null
)

data class MistFeedbackAuditCreateDto(
    val practiceSessionId: Long,
    val turnNumber: Int? = null,
    val coachingAccurate: Boolean? = null,
    val toneAppropriate: Boolean? = null,
    val reportAccurate: Boolean? = null,
    val issueCategory: String? = null,
    val note: String? = null
)

data class MistFeedbackAuditDto(
    val id: Long,
    val practiceSessionId: Long,
    val studyCode: String,
    val auditorStaffId: Long,
    val turnNumber: Int? = null,
    val coachingAccurate: Boolean? = null,
    val toneAppropriate: Boolean? = null,
    val reportAccurate: Boolean? = null,
    val issueCategory: String? = null,
    val note: String? = null,
    val auditedAt: LocalDateTime
)

data class MistAuditAgreementMetricsDto(
    val totalAudits: Long,
    val coachingAccurateRate: Double? = null,
    val toneAppropriateRate: Double? = null,
    val reportAccurateRate: Double? = null,
    val coachingAgreementRate: Double? = null,
    val toneAgreementRate: Double? = null,
    val reportAgreementRate: Double? = null
)

data class MistFeedbackAuditResponseDto(
    val audit: MistFeedbackAuditDto,
    val metrics: MistAuditAgreementMetricsDto
)

data class MistAuditSessionDto(
    val sessionId: Long,
    val studyCode: String,
    val aliasDisplay: String,
    val trialDay: Int,
    val practiceNumber: Int,
    val sessionDate: LocalDate,
    val scenarioTitle: String,
    val state: TrialSessionState,
    val transcript: List<TrialSessionTranscriptTurnDto> = emptyList(),
    val coachingHistory: List<TrialSessionCoachingEntryDto> = emptyList(),
    val report: Map<String, Any?>? = null,
    val audits: List<MistFeedbackAuditDto> = emptyList()
)

// ---------- Research Export (Task 3.5) ----------

data class TrialExportDailyMeasureDto(
    val trialDay: Int,
    val status: DailyMeasureStatus,
    val measureVersion: String? = null,
    val q1MoodScore: Int? = null,
    val q2HadOpportunity: Boolean? = null,
    val q3Avoided: Boolean? = null,
    val q4TensionScore: Int? = null,
    val moodNow: Int? = null,
    val interestLow: Int? = null,
    val moodLow: Int? = null,
    val participated: Int? = null,
    val avoided: Int? = null,
    val symptomScore: Int? = null,
    val avoidancePercent: BigDecimal? = null,
    val avoidanceReason: DailyAvoidanceReason = DailyAvoidanceReason.MISSING
)

data class TrialExportPostSessionDto(
    val timepoint: String? = null,
    val recordedAt: LocalDateTime? = null,
    val status: AssessmentStatus? = null,
    val moodNow: Int? = null,
    val burden: Int? = null,
    val difficulty: String? = null,
    val difficultyOther: String? = null
)

/**
 * De-identified trial research export row keyed strictly by studyCode / aliasDisplay.
 * ZERO PII (never includes studentId, studentNumber, name, phone, idCardNumber, email).
 */
data class TrialExportRowDto(
    val studyCode: String? = null,
    val aliasDisplay: String? = null,
    val status: TrialCandidateStatus? = null,
    val trialArm: TrialArm? = null,
    val consentAccepted: Boolean = false,
    val lsasScreenScore: Int? = null,
    val lsasFearScore: Int? = null,
    val lsasAvoidanceScore: Int? = null,
    val commSelfEfficacyBaseline: Int? = null,
    val commSelfEfficacyEndpoint: Int? = null,
    val bfne12Baseline: Int? = null,
    val bfne12Endpoint: Int? = null,
    val bfne12BaselineRawAnswers: String? = null,
    val bfne12EndpointRawAnswers: String? = null,
    val lsasEndpointScore: Int? = null,
    val covariatesSummary: String? = null,
    val endpointFeedbackSummary: String? = null,
    val base7Status: AssessmentStatus? = null,
    val exitStatus: AssessmentStatus? = null,
    val base7Distress: Int? = null,
    val base7Impact: Int? = null,
    val base7Willingness: Int? = null,
    val base7Expectancy: Int? = null,
    val base7Preference: String? = null,
    val base7PriorTool: String? = null,
    val base7CurrentHelp: String? = null,
    val base7NeedsTherapyReview: Boolean = false,
    val exitAcceptability: Int? = null,
    val exitOtherTool: String? = null,
    val exitSupportChangeCounsel: String? = null,
    val exitSupportChangeTherapy: String? = null,
    val exitSupportChangeMedicine: String? = null,
    val exitComment: String? = null,
    val transferOrder: String? = null,
    val baselineScenarioCode: String? = null,
    val endpointScenarioCode: String? = null,
    val postSessionRecords: List<TrialExportPostSessionDto> = emptyList(),
    val postSessionCount: Int = 0,
    val deferralReason: String? = null,
    val dropoutReason: String? = null,
    val dropoutStage: String? = null,
    val baselineRater1: Int? = null,
    val baselineRater2: Int? = null,
    val baselineMean: Double? = null,
    val endpointRater1: Int? = null,
    val endpointRater2: Int? = null,
    val endpointMean: Double? = null,
    val raterAgreementRate: Double? = null,
    val dailyMeasures: Map<String, TrialExportDailyMeasureDto> = emptyMap(),
    val dailyAssignedCount: Int = 0,
    val dailyCompletedCount: Int = 0,
    val avoidanceRate: Double? = null,
    val avoidedOpportunityDays: Int = 0,
    val opportunityAnsweredDays: Int = 0,
    val noOpportunityDays: Int = 0,
    val missedDays: Int = 0,
    val practicesCompleted: Int = 0,
    val totalActiveSeconds: Int = 0,
    val totalEffectiveTurns: Int? = null,
    val totalReportCount: Int? = null,
    val totalRepracticeCount: Int? = null,
    val readingSessionsCompleted: Int? = null,
    val readingSessionsPartial: Int? = null,
    val readingTotalVisibleSeconds: Int? = null,
    val readingTotalPauseSeconds: Int? = null,
    val readingTotalWaitSeconds: Int? = null,
    val readingDistinctPagesTotal: Int? = null,
    val readingMaterialVersion: String? = null,
    val hadTechnicalIssue: Boolean = false,
    val totalIssueSeconds: Int = 0,
    val supportContactCount: Int = 0,
    val totalSupportMinutes: Int = 0,
    val helpRequestCount: Int = 0,
    val mistAuditCount: Int = 0,
    val externalRiskEventCount: Int = 0
)

data class TrialExportPayloadDto(
    val generatedAt: LocalDateTime,
    val totalRows: Int,
    val cohortRaterAgreementRate: Double? = null,
    val rows: List<TrialExportRowDto>
)
