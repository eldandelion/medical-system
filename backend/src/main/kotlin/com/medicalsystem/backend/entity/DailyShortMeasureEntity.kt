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
 * Items: official MIST A2a 5-item set (measureVersion 'A2a_v1'):
 * q1 mood NRS 0-10; q2/q3 frequency 0-4; q4/q5 non-negative interaction counts.
 * All answers nullable (partial submits allowed); at least one answer required on submit.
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

    /** Version marker of the measure content (official A2a set = 'A2a_v1'). */
    @Column(name = "measure_version", nullable = false, length = 32)
    var measureVersion: String = DailyShortMeasureContent.MEASURE_VERSION,

    /** Q1 此刻: 此时此刻，你的心情怎么样？请圈出一个数字。(0=很差, 10=很好). */
    @Column(name = "q1_mood_score")
    var q1MoodScore: Int? = null,

    /** Q2 今天: 今天做事情时，你是否感到提不起劲或没有兴趣？(0 从不 - 4 总是). */
    @Column(name = "q2_anhedonia")
    var q2Anhedonia: Int? = null,

    /** Q3 今天: 今天你是否感到心情低落、沮丧或绝望？(0 从不 - 4 总是). */
    @Column(name = "q3_low_mood")
    var q3LowMood: Int? = null,

    /** Q4 今天: 今天你实际参与了多少次与他人的社交互动？(non-negative count). */
    @Column(name = "q4_social_interactions")
    var q4SocialInteractions: Int? = null,

    /** Q5 今天: 今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？(non-negative count). */
    @Column(name = "q5_avoided_exchanges")
    var q5AvoidedExchanges: Int? = null,

    @Column(name = "answered_at")
    var answeredAt: LocalDateTime? = null
)
