package com.medicalsystem.backend.dto

import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.SupportCategory
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.LocalDate

data class PracticeLogIngestRequest(
    @field:NotBlank
    @field:Size(max = 40)
    val studyCode: String,

    @field:NotNull
    val sessionDate: LocalDate,

    @field:NotNull
    @field:Min(1)
    @field:Max(3)
    val practiceNumber: Int,

    @field:NotNull
    @field:Min(0)
    val activeSeconds: Int,

    @field:NotNull
    @field:Min(0)
    val effectiveTurns: Int,

    @field:NotNull
    @field:Min(0)
    val repracticeCount: Int = 0,

    val hadTechnicalIssue: Boolean = false,

    @field:Min(0)
    val issueSeconds: Int = 0,

    @field:NotNull
    val source: PracticeLogSource = PracticeLogSource.MIST
)

data class PracticeLogBulkIngestRequest(
    @field:Valid
    @field:NotEmpty
    @field:Size(max = 500)
    val logs: List<PracticeLogIngestRequest>
)

data class PracticeLogIngestResult(
    val accepted: Int,
    val upserted: Int
)

data class SupportContactLogRequest(
    @field:NotBlank
    @field:Size(max = 40)
    val studyCode: String,

    @field:NotNull
    val contactDate: LocalDate,

    @field:NotNull
    @field:Min(1)
    @field:Max(1440)
    val minutes: Int,

    @field:NotNull
    val category: SupportCategory,

    @field:Size(max = 1024)
    val note: String? = null
)

data class SupportContactLogResponse(
    val id: Long,
    val studyCode: String,
    val contactDate: LocalDate,
    val minutes: Int,
    val category: SupportCategory,
    val note: String?,
    val staffId: Long
)

data class SupportMinutesTotalResponse(
    val studyCode: String,
    val totalMinutes: Long,
    val byCategory: Map<SupportCategory, Long>
)

data class TrialProgressRow(
    val studyCode: String,
    val aliasDisplay: String,
    val practicesCompleted: Long,
    val totalActiveMinutes: Long,
    val totalSupportMinutes: Long,
    val flags: Map<String, Boolean>,
    val totalIssueSeconds: Long = 0,
    val totalEffectiveTurns: Long? = null,
    val totalRepracticeCount: Long? = null
)
