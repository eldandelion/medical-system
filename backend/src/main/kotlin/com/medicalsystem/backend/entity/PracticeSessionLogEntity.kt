package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import jakarta.persistence.*
import java.time.LocalDate
import java.time.LocalDateTime

/**
 * 练习行为日志（MIST 练习舱上报 / 人工补录）。
 *
 * 试验协议要求按学生记录：练习完成次数、实际活跃时长、有效轮次、重练记录，
 * 且技术故障时长需单独列示（issueSeconds），不计入有效练习统计。
 *
 * 幂等键：(studyCode, sessionDate, practiceNumber)，唯一约束见 @Table。
 */
enum class PracticeLogSource { MIST, MANUAL, READING }

@Entity
@Table(
    name = "practice_session_logs",
    uniqueConstraints = [
        UniqueConstraint(name = "uk_practice_log_session", columnNames = ["study_code", "session_date", "practice_number"])
    ]
)
class PracticeSessionLogEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    /** 按约定关联学生（studyCode 是跨系统外部标识，不设 JPA 外键） */
    @Column(name = "study_code", nullable = false, length = 40)
    val studyCode: String,

    @Column(name = "session_date", nullable = false)
    val sessionDate: LocalDate,

    /** 第几次练习，1..3 */
    @Column(name = "practice_number", nullable = false)
    val practiceNumber: Int,

    /** 实际活跃秒数 */
    @Column(name = "active_seconds", nullable = false)
    var activeSeconds: Int,

    /** 有效轮次（阅读对照组为 null） */
    @Column(name = "effective_turns", nullable = true)
    var effectiveTurns: Int?,

    /** 重练次数（阅读对照组为 null） */
    @Column(name = "repractice_count", nullable = true)
    var repracticeCount: Int?,

    @Column(name = "had_technical_issue", nullable = false)
    var hadTechnicalIssue: Boolean,

    /** 技术故障持续秒数（单独列示：无技术故障时必须为 0，有技术故障时需 > 0） */
    @Column(name = "issue_seconds", nullable = false)
    var issueSeconds: Int,

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 16)
    var source: PracticeLogSource,

    @Column(name = "first_response", columnDefinition = "TEXT")
    var firstResponse: String? = null,

    @Column(name = "prompt_adopted")
    var promptAdopted: Boolean? = null,

    @Column(name = "repractice_outcome", length = 64)
    var repracticeOutcome: String? = null,

    @Column(name = "post_mood")
    var postMood: Int? = null,

    @Column(name = "post_burden")
    var postBurden: Int? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now(),

    @Column(name = "updated_at", nullable = false)
    var updatedAt: LocalDateTime = LocalDateTime.now()
) {
    companion object {
        private const val MAX_STUDY_CODE_LENGTH = 40

        fun validateInvariants(
            studyCode: String,
            practiceNumber: Int,
            activeSeconds: Int,
            effectiveTurns: Int?,
            repracticeCount: Int?,
            hadTechnicalIssue: Boolean,
            issueSeconds: Int
        ) {
            if (studyCode.isBlank() || studyCode.length > MAX_STUDY_CODE_LENGTH) {
                throw ValidationException("INVALID_STUDY_CODE")
            }
            if (practiceNumber !in 1..3) throw ValidationException("INVALID_PRACTICE_NUMBER")
            if (activeSeconds < 0) throw ValidationException("NEGATIVE_ACTIVE_SECONDS")
            if (effectiveTurns != null && effectiveTurns < 0) throw ValidationException("NEGATIVE_EFFECTIVE_TURNS")
            if (repracticeCount != null && repracticeCount < 0) throw ValidationException("NEGATIVE_REPRACTICE_COUNT")
            if (issueSeconds < 0) throw ValidationException("NEGATIVE_ISSUE_SECONDS")
            if (hadTechnicalIssue && issueSeconds <= 0) {
                throw ValidationException("ISSUE_SECONDS_REQUIRED")
            }
            if (!hadTechnicalIssue && issueSeconds != 0) {
                throw ValidationException("ISSUE_SECONDS_FORBIDDEN")
            }
        }
    }

    init {
        validateInvariants(
            studyCode = studyCode,
            practiceNumber = practiceNumber,
            activeSeconds = activeSeconds,
            effectiveTurns = effectiveTurns,
            repracticeCount = repracticeCount,
            hadTechnicalIssue = hadTechnicalIssue,
            issueSeconds = issueSeconds
        )
    }

    fun updateFrom(
        activeSeconds: Int,
        effectiveTurns: Int?,
        repracticeCount: Int?,
        hadTechnicalIssue: Boolean,
        issueSeconds: Int,
        source: PracticeLogSource,
        firstResponse: String? = this.firstResponse,
        promptAdopted: Boolean? = this.promptAdopted,
        repracticeOutcome: String? = this.repracticeOutcome,
        postMood: Int? = this.postMood,
        postBurden: Int? = this.postBurden
    ) {
        validateInvariants(
            studyCode = studyCode,
            practiceNumber = practiceNumber,
            activeSeconds = activeSeconds,
            effectiveTurns = effectiveTurns,
            repracticeCount = repracticeCount,
            hadTechnicalIssue = hadTechnicalIssue,
            issueSeconds = issueSeconds
        )
        this.activeSeconds = activeSeconds
        this.effectiveTurns = effectiveTurns
        this.repracticeCount = repracticeCount
        this.hadTechnicalIssue = hadTechnicalIssue
        this.issueSeconds = issueSeconds
        this.source = source
        this.firstResponse = firstResponse
        this.promptAdopted = promptAdopted
        this.repracticeOutcome = repracticeOutcome
        this.postMood = postMood
        this.postBurden = postBurden
        this.updatedAt = LocalDateTime.now()
    }
}
