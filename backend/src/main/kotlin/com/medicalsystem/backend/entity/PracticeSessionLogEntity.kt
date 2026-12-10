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
enum class PracticeLogSource { MIST, MANUAL }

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
    @Column(name = "study_code", nullable = false, length = 64)
    val studyCode: String,

    @Column(name = "session_date", nullable = false)
    val sessionDate: LocalDate,

    /** 第几次练习，1..3 */
    @Column(name = "practice_number", nullable = false)
    val practiceNumber: Int,

    /** 实际活跃秒数 */
    @Column(name = "active_seconds", nullable = false)
    var activeSeconds: Int,

    /** 有效轮次 */
    @Column(name = "effective_turns", nullable = false)
    var effectiveTurns: Int,

    /** 重练次数 */
    @Column(name = "repractice_count", nullable = false)
    var repracticeCount: Int,

    @Column(name = "had_technical_issue", nullable = false)
    var hadTechnicalIssue: Boolean,

    /** 技术故障持续秒数（单列，技术故障时可为 0） */
    @Column(name = "issue_seconds", nullable = false)
    var issueSeconds: Int,

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 16)
    var source: PracticeLogSource,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now()
) {
    init {
        if (practiceNumber !in 1..3) throw ValidationException("practiceNumber must be in 1..3")
        if (activeSeconds < 0) throw ValidationException("activeSeconds must be >= 0")
        if (effectiveTurns < 0) throw ValidationException("effectiveTurns must be >= 0")
        if (repracticeCount < 0) throw ValidationException("repracticeCount must be >= 0")
        if (issueSeconds < 0) throw ValidationException("issueSeconds must be >= 0")
        if (hadTechnicalIssue && issueSeconds <= 0) {
            throw ValidationException("issueSeconds must be > 0 when hadTechnicalIssue is true")
        }
        if (!hadTechnicalIssue && issueSeconds != 0) {
            throw ValidationException("issueSeconds must be 0 when hadTechnicalIssue is false")
        }
    }
}
