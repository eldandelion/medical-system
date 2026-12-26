package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.TrialRandomizationSlotEntity
import org.springframework.data.jpa.repository.JpaRepository

interface TrialRandomizationSlotJpaRepository : JpaRepository<TrialRandomizationSlotEntity, Long> {
    fun findFirstByAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc(): TrialRandomizationSlotEntity?
    fun findFirstByTransferOrderAndAssignedCandidateIdIsNullOrderByBlockIndexAscSlotIndexAsc(
        transferOrder: String
    ): TrialRandomizationSlotEntity?
    fun findTopByOrderByBlockIndexDesc(): TrialRandomizationSlotEntity?
    fun findByBlockIndexOrderBySlotIndexAsc(blockIndex: Int): List<TrialRandomizationSlotEntity>
    fun findByAssignedCandidateId(candidateId: Long): List<TrialRandomizationSlotEntity>
}
