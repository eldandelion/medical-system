package com.medicalsystem.backend.dto

import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size
import java.time.Instant

/**
 * Research alias layer DTOs.
 *
 * Security invariant: no trial-facing alias DTO may expose studentId.
 */
data class ResearchSubjectDto(
    val studyCode: String,
    val aliasDisplay: String,
    val active: Boolean,
    val enrolledAt: Instant,
    val note: String?
)

data class ResearchEnrollRequest(
    @field:Positive(message = "RESEARCH_STUDENT_ID_INVALID")
    val studentId: Long,

    @field:Size(max = 255, message = "RESEARCH_NOTE_TOO_LONG")
    val note: String? = null
)

data class ResearchResolveResponse(
    val studyCode: String,
    val studentId: Long
)
