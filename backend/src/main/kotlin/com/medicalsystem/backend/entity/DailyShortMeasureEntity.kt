package com.medicalsystem.backend.entity

import com.medicalsystem.backend.model.TrialArm
import jakarta.persistence.*
import java.time.LocalDate
import java.time.LocalDateTime

/**
 * Daily short measure (每日情绪/社交情境短测) for trial day 1-7.
 *
 * Doubles as the assignment record AND the answer record:
 * - Created by the scheduler with status ASSIGNED (this row is the idempotency marker,
 *   enforced by the unique (student_id, log_date) constraint).
 * - Updated to COMPLETED once the student submits answers.
 *
 * Items: 总体心情 0-10 (moodScore); if the student had a social-interaction opportunity:
 * 是否尝试/回避 (tried) + 该次紧张程度 0-10 (tensionScore).
 */
@Entity
@Table(
    name = "daily_short_measures",
    uniqueConstraints = [UniqueConstraint(name = "uk_daily_measure_student_date", columnNames = ["student_id", "log_date"])],
    indexes = [
        Index(name = "idx_daily_measure_enrollment", columnList = "enrollment_id"),
        Index(name = "idx_daily_measure_date", columnList = "log_date")
    ]
)
class DailyShortMeasureEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "student_id", nullable = false)
    val studentId: Long,

    @Column(name = "enrollment_id", nullable = false)
    val enrollmentId: Long,

    /** The calendar date the measure targets (the push date). */
    @Column(name = "log_date", nullable = false)
    val logDate: LocalDate,

    /** Trial day number (1-7). */
    @Column(name = "trial_day", nullable = false)
    val trialDay: Int,

    @Column(name = "trial_arm", nullable = false)
    @Enumerated(EnumType.STRING)
    val trialArm: TrialArm,

    @Column(name = "study_code", nullable = false, length = 64)
    val studyCode: String,

    /** ASSIGNED until the student answers, then COMPLETED. */
    @Column(nullable = false)
    var status: String = "ASSIGNED",

    /** 总体心情 0-10 (0=很差, 10=很好). */
    @Column(name = "mood_score")
    var moodScore: Int? = null,

    /** Whether the student had a social-interaction opportunity that day. */
    @Column(name = "had_opportunity")
    var hadOpportunity: Boolean? = null,

    /** If opportunity: true=尝试, false=回避. Null when no opportunity. */
    @Column(name = "tried")
    var tried: Boolean? = null,

    /** If opportunity: 该次紧张程度 0-10. Null when no opportunity. */
    @Column(name = "tension_score")
    var tensionScore: Int? = null,

    @Column(name = "answered_at")
    var answeredAt: LocalDateTime? = null
)
