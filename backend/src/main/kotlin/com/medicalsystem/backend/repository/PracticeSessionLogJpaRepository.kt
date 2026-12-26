package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query

interface PracticeSessionLogJpaRepository : JpaRepository<PracticeSessionLogEntity, Long> {

    fun findByStudyCodeAndSessionDateAndPracticeNumber(
        studyCode: String,
        sessionDate: java.time.LocalDate,
        practiceNumber: Int
    ): PracticeSessionLogEntity?

    fun findAllByStudyCode(studyCode: String): List<PracticeSessionLogEntity>

    fun findAllByStudyCodeIn(studyCodes: Collection<String>): List<PracticeSessionLogEntity>

    fun countByStudyCode(studyCode: String): Long

    fun deleteByStudyCodeIn(studyCodes: Collection<String>): Int

    /** 全量聚合视图：按 studyCode 汇总练习次数、活跃秒数、故障秒数、有效轮次、重练次数及故障次数 */
    @Query(
        """
        select p.studyCode as studyCode,
               count(p) as practicesCompleted,
               coalesce(sum(p.activeSeconds), 0) as totalActiveSeconds,
               coalesce(sum(p.issueSeconds), 0) as totalIssueSeconds,
               sum(p.effectiveTurns) as totalEffectiveTurns,
               sum(p.repracticeCount) as totalRepracticeCount,
               coalesce(sum(case when p.hadTechnicalIssue = true then 1 else 0 end), 0) as technicalIssueCount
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
    val totalIssueSeconds: Long
    val totalEffectiveTurns: Long?
    val totalRepracticeCount: Long?
    val technicalIssueCount: Long
}
