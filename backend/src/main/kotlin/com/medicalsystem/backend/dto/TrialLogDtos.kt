package com.medicalsystem.backend.dto

import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.SupportCategory
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.LocalDate

data class PracticeLogIngestRequest(
    @field:NotBlank
    @field:Size(max = 64)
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
    @field:NotNull
    val logs: List<PracticeLogIngestRequest>
)

data class PracticeLogIngestResult(
    val accepted: Int,
    val upserted: Int
)

data class SupportContactLogRequest(
    @field:NotBlank
    @field:Size(max = 64)
    val studyCode: String,

    @field:NotNull
    val contactDate: LocalDate,

    @field:NotNull
    @field:Min(0)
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
    /** TODO(alias-module): 并行的 alias 工作区落地后，在此 join 学生别名映射；
     *  有别名时显示 aliasDisplay，否则回退为 studyCode（当前实现恒为回退值）。 */
    val aliasDisplay: String,
    val practicesCompleted: Long,
    val totalActiveMinutes: Long,
    val totalSupportMinutes: Long,
    val flags: Map<String, Boolean>
)
