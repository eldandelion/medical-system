package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import org.springframework.data.jpa.repository.JpaRepository

interface TrialEnrollmentJpaRepository : JpaRepository<TrialEnrollmentEntity, Long> {
    fun findAllByActiveTrue(): List<TrialEnrollmentEntity>
    fun findByStudyCode(studyCode: String): List<TrialEnrollmentEntity>
    fun findByStudentId(studentId: Long): List<TrialEnrollmentEntity>
    fun findByStudentIdAndActiveTrue(studentId: Long): TrialEnrollmentEntity?
    fun existsByStudentIdAndActiveTrue(studentId: Long): Boolean
}
