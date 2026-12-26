package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import java.time.LocalDate

interface DailyShortMeasureJpaRepository : JpaRepository<DailyShortMeasureEntity, Long> {
    fun existsByStudentIdAndLogDate(studentId: Long, logDate: LocalDate): Boolean
    fun findByStudentIdAndLogDate(studentId: Long, logDate: LocalDate): DailyShortMeasureEntity?
    fun findByStudentIdOrderByLogDateDesc(studentId: Long): List<DailyShortMeasureEntity>
    fun findByStudyCode(studyCode: String): List<DailyShortMeasureEntity>
    fun findByEnrollmentIdOrderByLogDateAsc(enrollmentId: Long): List<DailyShortMeasureEntity>
    fun deleteByStudentId(studentId: Long): Int

    @Query("SELECT m.studentId FROM DailyShortMeasureEntity m WHERE m.logDate = :logDate")
    fun findStudentIdsByLogDate(logDate: LocalDate): Set<Long>
}
