package com.medicalsystem.backend.entity

import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.DailyShortMeasureContent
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
 * Items: 4-item protocol (measureVersion 'PROTOCOL_20261207_v1'):
 * q1 mood NRS 0-10; q2 boolean social opportunity; conditional q3 boolean avoided; q4 tension NRS 0-10.
 * Legacy A2a_v1 columns (q2_anhedonia..q5_avoided_exchanges) are retained as nullable @Deprecated fields
 * for MySQL ddl-auto=update schema compatibility.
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
    @Column(name = "status", nullable = false, length = 32)
    @Enumerated(EnumType.STRING)
    var status: DailyMeasureStatus = DailyMeasureStatus.ASSIGNED,

    /** Version marker of the measure content (PROTOCOL_20261207_v1). */
    @Column(name = "measure_version", nullable = false, length = 32)
    var measureVersion: String = DailyShortMeasureContent.MEASURE_VERSION,

    /** Q1 此刻: 今天此时此刻，你的总体心情怎么样？请从 0–10 中选择一个数字。(0=很差, 10=很好). */
    @Column(name = "q1_mood_score")
    var q1MoodScore: Int? = null,

    /** Q2 今天: 今天你是否有与真人交往或开口沟通的机会？(0=无机会, 1=有机会). */
    @Column(name = "q2_had_opportunity")
    var q2HadOpportunity: Boolean? = null,

    /** Q3 今天 · 若有机会: 若有交往机会，你当时最终选择了尝试沟通还是回避？(0=尝试, 1=回避). */
    @Column(name = "q3_avoided")
    var q3Avoided: Boolean? = null,

    /** Q4 今天 · 若有机会: 面对该次交往机会时，你的紧张程度是多少（0–10）？(0=无, 10=极强). */
    @Column(name = "q4_tension_score")
    var q4TensionScore: Int? = null,

    @Column(name = "answered_at")
    var answeredAt: LocalDateTime? = null,

    @Deprecated("Legacy A2a_v1 column retained for MySQL ddl-auto=update compatibility")
    @Column(name = "q2_anhedonia")
    var q2Anhedonia: Int? = null,

    @Deprecated("Legacy A2a_v1 column retained for MySQL ddl-auto=update compatibility")
    @Column(name = "q3_low_mood")
    var q3LowMood: Int? = null,

    @Deprecated("Legacy A2a_v1 column retained for MySQL ddl-auto=update compatibility")
    @Column(name = "q4_social_interactions")
    var q4SocialInteractions: Int? = null,

    @Deprecated("Legacy A2a_v1 column retained for MySQL ddl-auto=update compatibility")
    @Column(name = "q5_avoided_exchanges")
    var q5AvoidedExchanges: Int? = null
)
