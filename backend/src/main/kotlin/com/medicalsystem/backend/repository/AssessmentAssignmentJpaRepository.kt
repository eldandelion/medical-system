package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.model.AssessmentStatus
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.EntityGraph
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import org.springframework.stereotype.Repository
import java.util.Optional

@Repository
interface AssessmentAssignmentJpaRepository : JpaRepository<AssessmentAssignmentEntity, Long>, JpaSpecificationExecutor<AssessmentAssignmentEntity> {
    @EntityGraph(attributePaths = ["student"])
    override fun findAll(spec: Specification<AssessmentAssignmentEntity>, pageable: Pageable): Page<AssessmentAssignmentEntity>

    fun findByStudentIdOrderByAssignedAtDesc(studentId: Long, pageable: Pageable): Page<AssessmentAssignmentEntity>
    fun findByStudentId(studentId: Long): List<AssessmentAssignmentEntity>
    fun findByStudentIdAndStatus(studentId: Long, status: AssessmentStatus): List<AssessmentAssignmentEntity>
    fun findByAssignedByUserId(userId: Long): List<AssessmentAssignmentEntity>

    fun findByStudentIdAndBatteryCodeAndStatus(
        studentId: Long,
        batteryCode: String,
        status: AssessmentStatus
    ): Optional<AssessmentAssignmentEntity>

    fun findByStudentIdAndBatteryCodeAndTrialTimepoint(
        studentId: Long,
        batteryCode: String,
        trialTimepoint: String
    ): AssessmentAssignmentEntity?

    fun findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
        studentId: Long,
        batteryCode: String,
        trialTimepoint: String
    ): List<AssessmentAssignmentEntity>

    fun findByStudentIdInAndBatteryCodeAndStatus(
        studentIds: List<Long>,
        batteryCode: String,
        status: AssessmentStatus
    ): List<AssessmentAssignmentEntity>

    @EntityGraph(attributePaths = ["student"])
    fun findByStatusAndBatteryCodeIn(
        status: AssessmentStatus,
        batteryCodes: Collection<String>
    ): List<AssessmentAssignmentEntity>

    @EntityGraph(attributePaths = ["student"])
    fun findByStatusInAndBatteryCodeIn(
        statuses: Collection<AssessmentStatus>,
        batteryCodes: Collection<String>
    ): List<AssessmentAssignmentEntity>

    fun countByStatus(status: AssessmentStatus): Long
    fun countByStudentIdAndStatus(studentId: Long, status: AssessmentStatus): Long
    fun findTop5ByStudentIdAndStatusOrderByAssignedAtDesc(studentId: Long, status: AssessmentStatus): List<AssessmentAssignmentEntity>
    fun findTop5ByStatusOrderByAssignedAtDesc(status: AssessmentStatus): List<AssessmentAssignmentEntity>
}
