package com.medicalsystem.backend.entity

import com.medicalsystem.backend.exception.ValidationException
import jakarta.persistence.*
import java.time.LocalDateTime

@Entity
@Table(
    name = "trial_behavioral_blind_ratings",
    uniqueConstraints = [
        UniqueConstraint(name = "uk_blind_rating_task_rater", columnNames = ["task_id", "rater_user_id"]),
        UniqueConstraint(name = "uk_blind_rating_task_slot", columnNames = ["task_id", "rater_slot"])
    ],
    indexes = [
        Index(name = "idx_blind_rating_token", columnList = "blind_token")
    ]
)
class BehavioralBlindRatingEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "task_id", nullable = false)
    val taskId: Long,

    @Column(name = "blind_token", nullable = false, length = 32)
    val blindToken: String,

    @Column(name = "rater_user_id", nullable = false)
    val raterUserId: Long,

    @Column(name = "rater_slot", nullable = false)
    val raterSlot: Int,

    @Column(name = "criterion1_score")
    var criterion1Score: Int? = null,

    @Column(name = "criterion2_score")
    var criterion2Score: Int? = null,

    @Column(name = "total_score")
    var totalScore: Int? = null,

    @Column(name = "note", length = 1024)
    var note: String? = null,

    @Column(name = "rated_at", nullable = false)
    var ratedAt: LocalDateTime = LocalDateTime.now()
) {
    init {
        validateScores(raterSlot, criterion1Score, criterion2Score, totalScore)
    }

    companion object {
        fun validateScores(raterSlot: Int, c1: Int?, c2: Int?, total: Int?) {
            if (raterSlot !in 1..2) throw ValidationException("INVALID_RATER_SLOT")
            if (c1 != null && c1 !in 0..2) throw ValidationException("INVALID_RUBRIC_SCORE")
            if (c2 != null && c2 !in 0..2) throw ValidationException("INVALID_RUBRIC_SCORE")
            if (c1 != null && c2 != null) {
                if (total == null || total !in 0..4 || total != c1 + c2) {
                    throw ValidationException("INVALID_TOTAL_SCORE")
                }
            } else if (total != null) {
                throw ValidationException("INVALID_TOTAL_SCORE")
            }
        }
    }
}
