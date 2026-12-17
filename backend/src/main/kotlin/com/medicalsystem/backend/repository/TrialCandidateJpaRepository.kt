package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.TrialCandidateEntity
import org.springframework.data.jpa.repository.JpaRepository

interface TrialCandidateJpaRepository : JpaRepository<TrialCandidateEntity, Long> {
    fun findByStudentId(studentId: Long): TrialCandidateEntity?
    fun findByStudyCode(studyCode: String): TrialCandidateEntity?
    fun findAllByOrderByCreatedAtDesc(): List<TrialCandidateEntity>
}
