package com.medicalsystem.backend.dto

import com.medicalsystem.backend.model.TrialArm

data class TrialDevResetProgressResponseDto(
    val reset: Boolean,
    val studentId: Long,
    val studyCode: String?,
    val trialArm: TrialArm?,
    val deletedCounts: TrialDevResetDeletedCountsDto
)

data class TrialDevResetDeletedCountsDto(
    val readingEvents: Int,
    val sessionReports: Int,
    val practiceSessions: Int,
    val practiceSessionLogs: Int,
    val dailyShortMeasures: Int,
    val behavioralTasks: Int,
    val behavioralBlindRatings: Int,
    val trialAssignments: Int,
    val scaleDrafts: Int,
    val dailyMeasureNotifications: Int,
    val randomizationSlotsReleased: Int,
    val enrollments: Int,
    val candidates: Int,
    val identityMappings: Int,
    val researchSubjects: Int
)
