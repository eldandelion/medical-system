package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import jakarta.persistence.*
import java.time.LocalDateTime

@Entity
@Table(
    name = "trial_mist_feedback_audits",
    indexes = [
        Index(name = "idx_mist_audit_session", columnList = "practice_session_id"),
        Index(name = "idx_mist_audit_study", columnList = "study_code")
    ]
)
class MistFeedbackAuditEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "practice_session_id", nullable = false)
    val practiceSessionId: Long,

    @Column(name = "study_code", nullable = false, length = 40)
    val studyCode: String,

    @Column(name = "auditor_staff_id", nullable = false)
    val auditorStaffId: Long,

    @Column(name = "turn_number")
    val turnNumber: Int? = null,

    @Column(name = "coaching_accurate")
    val coachingAccurate: Boolean? = null,

    @Column(name = "tone_appropriate")
    val toneAppropriate: Boolean? = null,

    @Column(name = "report_accurate")
    val reportAccurate: Boolean? = null,

    @Column(name = "issue_category", length = 64)
    val issueCategory: String? = null,

    @Column(name = "note", length = 1024)
    val note: String? = null,

    @Column(name = "audited_at", nullable = false)
    val auditedAt: LocalDateTime = LocalDateTime.now()
) {
    init {
        if (studyCode.isBlank() || studyCode.length > 40) throw ValidationException("INVALID_STUDY_CODE")
    }
}
