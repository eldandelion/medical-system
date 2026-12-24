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
import java.time.LocalDateTime

/**
 * Persistent variable-block 1:1 randomization slot (blockSize in {4, 6}, balanced MIST/CONTROL).
 */
@Entity
@Table(
    name = "trial_randomization_slots",
    uniqueConstraints = [
        UniqueConstraint(name = "uk_trial_rand_block_slot", columnNames = ["block_index", "slot_index"])
    ],
    indexes = [
        Index(name = "idx_trial_rand_assigned_candidate", columnList = "assigned_candidate_id")
    ]
)
class TrialRandomizationSlotEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "block_index", nullable = false)
    val blockIndex: Int,

    @Column(name = "block_size", nullable = false)
    val blockSize: Int,

    @Column(name = "slot_index", nullable = false)
    val slotIndex: Int,

    @Enumerated(EnumType.STRING)
    @Column(name = "trial_arm", nullable = false, length = 16)
    val trialArm: TrialArm,

    @Column(name = "transfer_order", length = 8)
    val transferOrder: String? = null,

    @Column(name = "assigned_candidate_id")
    var assignedCandidateId: Long? = null,

    @Column(name = "assigned_at")
    var assignedAt: LocalDateTime? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now()
)
