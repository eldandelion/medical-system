package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import org.springframework.data.jpa.repository.JpaRepository

interface DailyShortMeasureJpaRepository : JpaRepository<DailyShortMeasureEntity, Long> {
    fun existsByStudentIdAndLogDate(studentId: Long, logDate: java.time.LocalDate): Boolean
    fun findByStudentIdAndLogDate(studentId: Long, logDate: java.time.LocalDate): DailyShortMeasureEntity?
    fun findByStudyCode(studyCode: String): List<DailyShortMeasureEntity>
    fun findByEnrollmentIdOrderByLogDateAsc(enrollmentId: Long): List<DailyShortMeasureEntity>
}
