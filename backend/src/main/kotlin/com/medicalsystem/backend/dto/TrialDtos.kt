package com.medicalsystem.backend.dto

import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.TrialArm
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size
import java.time.LocalDate

data class TrialEnrollRequestDto(
    @field:Positive(message = "TRIAL_STUDENT_ID_INVALID")
    val studentId: Long,

    @field:NotBlank(message = "TRIAL_STUDY_CODE_BLANK")
    @field:Size(max = 64, message = "TRIAL_STUDY_CODE_TOO_LONG")
    val studyCode: String,

    val trialArm: TrialArm,
    val startDate: LocalDate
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
    val studentId: Long,
    val trialDay: Int,
    val logDate: LocalDate,
    val trialArm: TrialArm,
    val status: DailyMeasureStatus,
    val measureVersion: String,
    val q1MoodScore: Int?,
    val q2Anhedonia: Int?,
    val q3LowMood: Int?,
    val q4SocialInteractions: Int?,
    val q5AvoidedExchanges: Int?
)

data class TrialStudentResultsDto(
    val studentId: Long,
    val studyCode: String,
    val trialArm: TrialArm,
    val startDate: LocalDate,
    val active: Boolean,
    val assignedCount: Long,
    val completedCount: Long,
    val logs: List<TrialDailyLogDto>
)

data class TrialResultsDto(
    val studyCode: String,
    val students: List<TrialStudentResultsDto>
)

/** Student submit payload for the daily A2a measure. All answers nullable (partial submit); at least one required. */
data class TrialDailyLogSubmitDto(
    val q1MoodScore: Int? = null,
    val q2Anhedonia: Int? = null,
    val q3LowMood: Int? = null,
    val q4SocialInteractions: Int? = null,
    val q5AvoidedExchanges: Int? = null
)

/** Measure definition served to the client (verbatim A2a content + guidance). */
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
    val anchors: List<String>
)
