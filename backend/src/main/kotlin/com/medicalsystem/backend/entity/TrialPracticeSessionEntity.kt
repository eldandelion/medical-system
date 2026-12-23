package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.TrialArm
import jakarta.persistence.*
import java.time.LocalDate
import java.time.LocalDateTime

enum class TrialSessionState {
    ACTIVE,
    PAUSED,
    SKIPPED,
    ABANDONED,
    COMPLETED
}

@Entity
@Table(
    name = "trial_practice_sessions",
    indexes = [
        Index(name = "idx_tps_student_practice", columnList = "student_id, practice_number"),
        Index(name = "idx_tps_study_date_practice", columnList = "study_code, session_date, practice_number"),
        Index(name = "idx_tps_root_session", columnList = "root_session_id")
    ]
)
class TrialPracticeSessionEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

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

    @Column(name = "session_date", nullable = false)
    val sessionDate: LocalDate,

    @Column(name = "scenario_title", nullable = false, length = 256)
    val scenarioTitle: String,

    @Column(name = "root_session_id")
    var rootSessionId: Long? = null,

    @Column(name = "attempt_number", nullable = false)
    var attemptNumber: Int = 1,

    @Enumerated(EnumType.STRING)
    @Column(name = "state", nullable = false, length = 24)
    var state: TrialSessionState = TrialSessionState.ACTIVE,

    @Column(name = "mist_conversation_id", length = 128)
    var mistConversationId: String? = null,

    @Column(name = "transcript_json", nullable = false, columnDefinition = "TEXT")
    var transcriptJson: String = "[]",

    @Column(name = "coaching_history_json", nullable = false, columnDefinition = "TEXT")
    var coachingHistoryJson: String = "[]",

    @Column(name = "report_json", columnDefinition = "TEXT")
    var reportJson: String? = null,

    @Column(name = "first_response", columnDefinition = "TEXT")
    var firstResponse: String? = null,

    @Column(name = "prompt_adopted")
    var promptAdopted: Boolean? = null,

    @Column(name = "repractice_count", nullable = false)
    var repracticeCount: Int = 0,

    @Column(name = "repractice_outcome", length = 64)
    var repracticeOutcome: String? = null,

    @Column(name = "active_seconds", nullable = false)
    var activeSeconds: Int = 0,

    @Column(name = "technical_issue_seconds", nullable = false)
    var technicalIssueSeconds: Int = 0,

    @Column(name = "had_technical_issue", nullable = false)
    var hadTechnicalIssue: Boolean = false,

    @Column(name = "post_mood")
    var postMood: Int? = null,

    @Column(name = "post_burden")
    var postBurden: Int? = null,

    @Column(name = "last_client_event_at")
    var lastClientEventAt: LocalDateTime? = null,

    @Column(name = "task_code", length = 32)
    var taskCode: String? = null,

    @Column(name = "material_version", length = 64)
    var materialVersion: String? = null,

    @Column(name = "viewed_pages_json", columnDefinition = "TEXT")
    var viewedPagesJson: String? = null,

    @Column(name = "current_page")
    var currentPage: Int? = null,

    @Column(name = "pause_seconds", nullable = false)
    var pauseSeconds: Int = 0,

    @Column(name = "reading_confirmed", nullable = false)
    var readingConfirmed: Boolean = false,

    @Column(name = "completed_at")
    var completedAt: LocalDateTime? = null,

    @Column(name = "active_device_token", length = 64)
    var activeDeviceToken: String? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now(),

    @Column(name = "updated_at", nullable = false)
    var updatedAt: LocalDateTime = LocalDateTime.now()
) {
    init {
        if (studyCode.isBlank() || studyCode.length > 40) throw ValidationException("INVALID_STUDY_CODE")
        if (practiceNumber !in 1..3) throw ValidationException("INVALID_PRACTICE_NUMBER")
        if (activeSeconds < 0) throw ValidationException("NEGATIVE_ACTIVE_SECONDS")
        if (technicalIssueSeconds < 0) throw ValidationException("NEGATIVE_ISSUE_SECONDS")
        if (repracticeCount < 0) throw ValidationException("NEGATIVE_REPRACTICE_COUNT")
    }
}
