package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface TrialEnrollmentJpaRepository : JpaRepository<TrialEnrollmentEntity, Long> {
    fun findAllByActiveTrue(): List<TrialEnrollmentEntity>
    fun findByStudyCode(studyCode: String): List<TrialEnrollmentEntity>
    fun findByStudentId(studentId: Long): List<TrialEnrollmentEntity>
    fun findByStudentIdAndActiveTrue(studentId: Long): TrialEnrollmentEntity?

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM TrialEnrollmentEntity e WHERE e.studentId = :studentId AND e.active = true")
    fun findByStudentIdAndActiveTrueForUpdate(@Param("studentId") studentId: Long): TrialEnrollmentEntity?

    fun existsByStudentIdAndActiveTrue(studentId: Long): Boolean
}
