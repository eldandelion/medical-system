package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.ReferralEntity
import com.medicalsystem.backend.model.ReferralStatus
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.EntityGraph
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.util.Optional

interface DoctorReferralCountProjection {
    fun getDoctorId(): Long
    fun getReferralCount(): Long
}

@Repository
interface ReferralJpaRepository : JpaRepository<ReferralEntity, Long>, JpaSpecificationExecutor<ReferralEntity> {

    @EntityGraph(attributePaths = ["steps", "attachments"])
    override fun findAll(): List<ReferralEntity>

    @EntityGraph(attributePaths = ["steps", "attachments"])
    override fun findAll(spec: Specification<ReferralEntity>): List<ReferralEntity>

    @EntityGraph(attributePaths = ["steps", "attachments"])
    override fun findById(id: Long): Optional<ReferralEntity>

    fun countByDestinationHospitalId(hospitalId: Long): Long
    fun countByDestinationDepartmentId(departmentId: Long): Long

    fun findTop5ByStatusInOrderByCreatedAtDesc(statuses: List<ReferralStatus>): List<ReferralEntity>

    @Query("SELECT DISTINCT r.studentId FROM ReferralEntity r WHERE r.studentId IN :studentIds AND r.status NOT IN :terminalStatuses")
    fun findStudentIdsWithOpenReferral(
        @Param("studentIds") studentIds: Collection<Long>,
        @Param("terminalStatuses") terminalStatuses: Collection<ReferralStatus>
    ): Set<Long>

    @Query(
        """
        SELECT r.destination.doctor.userId AS doctorId, COUNT(r.id) AS referralCount
        FROM ReferralEntity r
        WHERE r.destination.doctor.userId IN :doctorIds
          AND r.status NOT IN :terminalStatuses
        GROUP BY r.destination.doctor.userId
        """
    )
    fun countActiveReferralsGroupedByDoctor(
        @Param("doctorIds") doctorIds: Collection<Long>,
        @Param("terminalStatuses") terminalStatuses: Collection<ReferralStatus>
    ): List<DoctorReferralCountProjection>

    fun existsByStudentIdAndStatusNotIn(
        studentId: Long,
        statuses: Collection<ReferralStatus>
    ): Boolean

    @Query("SELECT r.id FROM ReferralEntity r WHERE r.studentId = :studentId AND r.status NOT IN :terminalStatuses ORDER BY r.id ASC")
    fun findOpenReferralIdsByStudentId(
        @Param("studentId") studentId: Long,
        @Param("terminalStatuses") terminalStatuses: Collection<ReferralStatus>
    ): List<Long>
}
