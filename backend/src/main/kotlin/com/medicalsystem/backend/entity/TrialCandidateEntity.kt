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
import java.time.LocalDateTime

enum class TrialCandidateStatus {
    SCREENED_INELIGIBLE,
    CONSENTED,
    DEFERRED,
    BASELINE_PENDING,
    RANDOMIZED,
    ACTIVE,
    DROPPED_OUT,
    COMPLETED
}

/**
 * Screening, baseline-readiness, randomization, and retention state for a MIST trial candidate.
 */
@Entity
@Table(
    name = "trial_candidates",
    indexes = [
        Index(name = "idx_trial_candidate_status", columnList = "status"),
        Index(name = "idx_trial_candidate_study_code", columnList = "study_code")
    ]
)
class TrialCandidateEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "student_id", nullable = false, unique = true)
    val studentId: Long,

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32)
    var status: TrialCandidateStatus = TrialCandidateStatus.CONSENTED,

    @Column(name = "consent_accepted", nullable = false)
    var consentAccepted: Boolean = false,

    @Column(name = "consented_at")
    var consentedAt: LocalDateTime? = null,

    @Column(name = "consent_version", length = 64)
    var consentVersion: String? = null,

    @Column(name = "lsas_total_score")
    var lsasTotalScore: Int? = null,

    @Column(name = "lsas_fear_score")
    var lsasFearScore: Int? = null,

    @Column(name = "lsas_avoidance_score")
    var lsasAvoidanceScore: Int? = null,

    @Column(name = "meets_lsas_threshold")
    var meetsLsasThreshold: Boolean? = null,

    @Column(name = "lsas_assignment_id")
    var lsasAssignmentId: Long? = null,

    @Column(name = "baseline_covariates_completed", nullable = false)
    var baselineCovariatesCompleted: Boolean = false,

    @Column(name = "day1_behavioral_task_completed", nullable = false)
    var day1BehavioralTaskCompleted: Boolean = false,

    @Column(name = "study_code", length = 64, unique = true)
    var studyCode: String? = null,

    @Column(name = "alias_display", length = 32)
    var aliasDisplay: String? = null,

    @Enumerated(EnumType.STRING)
    @Column(name = "trial_arm", length = 16)
    var trialArm: TrialArm? = null,

    @Column(name = "transfer_order", length = 8)
    var transferOrder: String? = null,

    @Column(name = "enrollment_id")
    var enrollmentId: Long? = null,

    @Column(name = "randomized_at")
    var randomizedAt: LocalDateTime? = null,

    @Column(name = "deferral_reason", length = 512)
    var deferralReason: String? = null,

    @Column(name = "deferred_at")
    var deferredAt: LocalDateTime? = null,

    @Column(name = "dropout_reason", length = 512)
    var dropoutReason: String? = null,

    @Column(name = "dropout_stage", length = 64)
    var dropoutStage: String? = null,

    @Column(name = "dropped_at")
    var droppedAt: LocalDateTime? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now(),

    @Column(name = "updated_at", nullable = false)
    var updatedAt: LocalDateTime = LocalDateTime.now()
)
