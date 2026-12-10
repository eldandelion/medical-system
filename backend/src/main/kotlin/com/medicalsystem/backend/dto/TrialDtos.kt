package com.medicalsystem.backend.dto

import com.medicalsystem.backend.model.TrialArm
import java.time.LocalDate

data class TrialEnrollRequestDto(
    val studentId: Long,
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
    val status: String,
    val moodScore: Int?,
    val hadOpportunity: Boolean?,
    val tried: Boolean?,
    val tensionScore: Int?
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
