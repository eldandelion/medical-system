package com.medicalsystem.backend.entity

import com.medicalsystem.backend.model.TrialArm
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Index
import jakarta.persistence.Table
import jakarta.persistence.UniqueConstraint
import java.time.Instant

@Entity
@Table(
    name = "trial_session_reports",
    uniqueConstraints = [
        UniqueConstraint(name = "uk_tsr_session_id", columnNames = ["session_id"]),
        UniqueConstraint(name = "uk_tsr_root_attempt", columnNames = ["root_session_id", "attempt_number"])
    ],
    indexes = [
        Index(name = "idx_tsr_student_practice", columnList = "student_id, practice_number")
    ]
)
class TrialSessionReportEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,

    @Column(name = "session_id", nullable = false)
    val sessionId: Long,

    @Column(name = "root_session_id", nullable = false)
    val rootSessionId: Long,

    @Column(name = "student_id", nullable = false)
    val studentId: Long,

    @Column(name = "study_code", nullable = false, length = 40)
    val studyCode: String,

    @Enumerated(EnumType.STRING)
    @Column(name = "trial_arm", nullable = false, length = 16)
    val trialArm: TrialArm,

    @Column(name = "trial_day", nullable = false)
    val trialDay: Int,

    @Column(name = "practice_number", nullable = false)
    val practiceNumber: Int,

    @Column(name = "attempt_number", nullable = false)
    val attemptNumber: Int = 1,

    @Column(name = "mist_conversation_id", length = 128)
    val mistConversationId: String? = null,

    @Column(name = "report_json", nullable = false, columnDefinition = "TEXT")
    val reportJson: String,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: Instant = Instant.now()
)
