package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import jakarta.persistence.*
import java.time.LocalDateTime

enum class TrialHelpRequestStatus {
    OPEN,
    IN_PROGRESS,
    RESOLVED
}

@Entity
@Table(
    name = "trial_help_requests",
    indexes = [
        Index(name = "idx_help_req_student", columnList = "student_id"),
        Index(name = "idx_help_req_status", columnList = "status")
    ]
)
class TrialHelpRequestEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "student_id", nullable = false)
    val studentId: Long,

    @Column(name = "study_code", length = 40)
    val studyCode: String? = null,

    @Column(name = "trial_day")
    val trialDay: Int? = null,

    @Column(name = "session_id")
    val sessionId: Long? = null,

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 16)
    val category: SupportCategory,

    @Column(name = "description", nullable = false, length = 2000)
    val description: String,

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 24)
    var status: TrialHelpRequestStatus = TrialHelpRequestStatus.OPEN,

    @Column(name = "handling_outcome", length = 1024)
    var handlingOutcome: String? = null,

    @Column(name = "response_minutes")
    var responseMinutes: Int? = null,

    @Column(name = "handled_by_staff_id")
    var handledByStaffId: Long? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now(),

    @Column(name = "resolved_at")
    var resolvedAt: LocalDateTime? = null
) {
    init {
        if (description.isBlank()) throw ValidationException("HELP_DESCRIPTION_REQUIRED")
    }
}
