package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.TrialArm
import jakarta.persistence.*
import java.time.LocalDateTime

enum class BehavioralTaskTimepoint {
    BASELINE,
    ENDPOINT
}

enum class BehavioralTaskStatus {
    TURN1_SUBMITTED,
    SUBMITTED
}

@Entity
@Table(
    name = "trial_behavioral_tasks",
    uniqueConstraints = [
        UniqueConstraint(name = "uk_behavioral_task_blind_token", columnNames = ["blind_token"]),
        UniqueConstraint(name = "uk_behavioral_task_student_timepoint", columnNames = ["student_id", "timepoint"])
    ],
    indexes = [
        Index(name = "idx_behavioral_task_study_code", columnList = "study_code")
    ]
)
class BehavioralTaskEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "blind_token", nullable = false, unique = true, length = 32)
    val blindToken: String,

    @Column(name = "student_id", nullable = false)
    val studentId: Long,

    @Column(name = "study_code", length = 40)
    var studyCode: String? = null,

    @Enumerated(EnumType.STRING)
    @Column(name = "trial_arm", length = 16)
    var trialArm: TrialArm? = null,

    @Enumerated(EnumType.STRING)
    @Column(name = "timepoint", nullable = false, length = 16)
    val timepoint: BehavioralTaskTimepoint,

    @Column(name = "scenario_code", nullable = false, length = 64)
    val scenarioCode: String,

    @Column(name = "turn1_user_text", nullable = false, columnDefinition = "TEXT")
    val turn1UserText: String,

    @Column(name = "turn1_npc_reply", nullable = false, columnDefinition = "TEXT")
    val turn1NpcReply: String,

    @Column(name = "turn2_user_text", columnDefinition = "TEXT")
    var turn2UserText: String? = null,

    @Column(name = "turn2_npc_reply", columnDefinition = "TEXT")
    var turn2NpcReply: String? = null,

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 24)
    var status: BehavioralTaskStatus = BehavioralTaskStatus.SUBMITTED,

    @Column(name = "submitted_at", nullable = false)
    var submittedAt: LocalDateTime = LocalDateTime.now()
) {
    init {
        if (!blindToken.startsWith("BLIND-") || blindToken.length > 32) {
            throw ValidationException("INVALID_BLIND_TOKEN")
        }
        if (scenarioCode.isBlank()) throw ValidationException("SCENARIO_CODE_REQUIRED")
    }
}
