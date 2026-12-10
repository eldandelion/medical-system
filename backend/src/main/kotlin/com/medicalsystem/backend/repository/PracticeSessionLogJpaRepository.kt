package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface PracticeSessionLogJpaRepository : JpaRepository<PracticeSessionLogEntity, Long> {

    fun findByStudyCodeAndSessionDateAndPracticeNumber(
        studyCode: String,
        sessionDate: java.time.LocalDate,
        practiceNumber: Int
    ): PracticeSessionLogEntity?

    fun findAllByStudyCode(studyCode: String): List<PracticeSessionLogEntity>

    fun findAllByStudyCodeIn(studyCodes: Collection<String>): List<PracticeSessionLogEntity>

    fun countByStudyCode(studyCode: String): Long

    /** 全量聚合视图：按 studyCode 汇总练习次数与活跃秒数 */
    @Query(
        """
        select p.studyCode as studyCode,
               count(p) as practicesCompleted,
               coalesce(sum(p.activeSeconds), 0) as totalActiveSeconds
        from PracticeSessionLogEntity p
        group by p.studyCode
        """
    )
    fun aggregateByStudyCode(): List<PracticeLogAggregateRow>
}

interface PracticeLogAggregateRow {
    val studyCode: String
    val practicesCompleted: Long
    val totalActiveSeconds: Long
}
