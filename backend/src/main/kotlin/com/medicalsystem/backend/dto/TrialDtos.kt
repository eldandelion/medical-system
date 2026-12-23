package com.medicalsystem.backend.dto

import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.TrialArm
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size
import java.time.LocalDate
import java.time.LocalDateTime

data class TrialEnrollRequestDto(
    @field:Positive(message = "TRIAL_STUDENT_ID_INVALID")
    val studentId: Long,

    @field:NotBlank(message = "TRIAL_STUDY_CODE_BLANK")
    @field:Size(max = 64, message = "TRIAL_STUDY_CODE_TOO_LONG")
    val studyCode: String,

    val trialArm: TrialArm,
    val startDate: LocalDate,
    val immediateDayOne: Boolean? = null
)

data class TrialEnrollmentDto(
    val id: Long,
    val studentId: Long,
    val studyCode: String,
    val trialArm: TrialArm,
    val startDate: LocalDate,
    val active: Boolean
)

data class TrialDailyLogDto(
    val id: Long,
    val studentId: Long,
    val trialDay: Int,
    val logDate: LocalDate,
    val trialArm: TrialArm,
    val status: DailyMeasureStatus,
    val measureVersion: String,
    val q1MoodScore: Int?,
    val q2HadOpportunity: Boolean?,
    val q3Avoided: Boolean?,
    val q4TensionScore: Int?,
    val answeredAt: LocalDateTime?
)

data class TrialStudentResultsDto(
    val studentId: Long,
    val studyCode: String,
    val trialArm: TrialArm,
    val startDate: LocalDate,
    val active: Boolean,
    val assignedCount: Long,
    val completedCount: Long,
    val logs: List<TrialDailyLogDto>,
    val avoidanceRate: Double? = null,
    val avoidedOpportunityDays: Long = 0L,
    val opportunityAnsweredDays: Long = 0L,
    val noOpportunityDays: Long = 0L,
    val missedDays: Long = 0L
)

data class TrialResultsDto(
    val studyCode: String,
    val students: List<TrialStudentResultsDto>
)

/** Student submit payload for the daily 4-item short measure (PROTOCOL_20261207_v1). */
data class TrialDailyLogSubmitDto(
    val q1MoodScore: Int? = null,
    val q2HadOpportunity: Boolean? = null,
    val q3Avoided: Boolean? = null,
    val q4TensionScore: Int? = null
)

/** Measure definition served to the client (verbatim content + guidance). */
data class TrialDailyMeasureDefinitionDto(
    val measureVersion: String,
    val items: List<TrialDailyMeasureItemDto>,
    val countingGuidance: String,
    val guidance: String
)

data class TrialDailyMeasureItemDto(
    val id: String,
    val scope: String,
    val prompt: String,
    val type: String,
    val min: Int,
    val max: Int,
    val anchors: List<String>,
    val conditionalOn: String? = null
)

data class TrialConsentRequestDto(
    val accepted: Boolean,
    @field:Size(max = 64, message = "TRIAL_CONSENT_VERSION_TOO_LONG")
    val consentVersion: String? = null
)

data class TrialWithdrawConsentRequestDto(
    @field:Size(max = 512, message = "TRIAL_DROPOUT_REASON_TOO_LONG")
    val reason: String? = null
)

data class TrialScreeningSyncRequestDto(
    val lsasAssignmentId: Long? = null
)

data class TrialRandomizeRequestDto(
    val startDate: LocalDate? = null
)

data class TrialDeferRequestDto(
    @field:Size(max = 512, message = "TRIAL_DEFERRAL_REASON_TOO_LONG")
    val reason: String? = null
)

data class TrialDropoutRequestDto(
    @field:Size(max = 512, message = "TRIAL_DROPOUT_REASON_TOO_LONG")
    val reason: String? = null,
    @field:Size(max = 64, message = "TRIAL_DROPOUT_STAGE_TOO_LONG")
    val stage: String? = null
)

data class TrialOnboardingStatusDto(
    val status: TrialCandidateStatus? = null,
    val consentAccepted: Boolean = false,
    val consentedAt: LocalDateTime? = null,
    val consentVersion: String? = null,
    val lsasTotalScore: Int? = null,
    val lsasFearScore: Int? = null,
    val lsasAvoidanceScore: Int? = null,
    val meetsLsasThreshold: Boolean? = null,
    val lsasAssignmentId: Long? = null,
    val commSelfEfficacyCompleted: Boolean = false,
    val bfne12Completed: Boolean = false,
    val baselineCovariatesCompleted: Boolean = false,
    val day1BehavioralTaskCompleted: Boolean = false,
    val eligibleForRandomization: Boolean = false,
    val studyCode: String? = null,
    val aliasDisplay: String? = null,
    val trialArm: TrialArm? = null,
    val enrollmentId: Long? = null,
    val randomizedAt: LocalDateTime? = null,
    val deferralReason: String? = null,
    val deferredAt: LocalDateTime? = null,
    val dropoutReason: String? = null,
    val dropoutStage: String? = null,
    val droppedAt: LocalDateTime? = null
)

data class TrialFunnelSummaryDto(
    val totalCandidates: Long,
    val countsByStatus: Map<TrialCandidateStatus, Long>,
    val mistCount: Long,
    val controlCount: Long
)

/**
 * Anonymized candidate row for researcher cohort oversight.
 * Never includes studentId or student PII.
 */
data class TrialCandidateSummaryDto(
    val studyCode: String?,
    val aliasDisplay: String?,
    val status: TrialCandidateStatus,
    val trialArm: TrialArm?,
    val lsasTotalScore: Int?,
    val meetsLsasThreshold: Boolean?,
    val baselineCovariatesCompleted: Boolean,
    val day1BehavioralTaskCompleted: Boolean,
    val deferralReason: String?,
    val dropoutReason: String?,
    val dropoutStage: String?,
    val consentedAt: LocalDateTime?,
    val randomizedAt: LocalDateTime?,
    val deferredAt: LocalDateTime?,
    val droppedAt: LocalDateTime?,
    val createdAt: LocalDateTime,
    val updatedAt: LocalDateTime
)

data class TrialAssessmentPrepareResponseDto(
    val assignmentId: Long,
    val timepoint: String,
    val scaleCode: String,
    val status: AssessmentStatus,
    val assessment: AssessmentDetailsDto
)

data class TrialAssessmentSubmitRequestDto(
    val answers: Any? = null
)

data class TrialAssessmentSubmitResponseDto(
    val success: Boolean = true,
    val assignmentId: Long,
    val timepoint: String,
    val scaleCode: String,
    val status: String = "COMPLETED",
    val totalQuestionsAnswered: Int,
    val completedAt: LocalDateTime,
    val onboarding: TrialOnboardingStatusDto? = null
)
