package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.SupportCategory
import com.medicalsystem.backend.entity.SupportContactLogEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param

interface SupportContactLogJpaRepository : JpaRepository<SupportContactLogEntity, Long> {

    fun findAllByStudyCodeOrderByContactDateDesc(studyCode: String): List<SupportContactLogEntity>

    fun findAllByStudyCodeIn(studyCodes: Collection<String>): List<SupportContactLogEntity>

    /** 单个学生的支持分钟总数 */
    @Query("select coalesce(sum(s.minutes), 0) from SupportContactLogEntity s where s.studyCode = :studyCode")
    fun sumMinutesByStudyCode(@Param("studyCode") studyCode: String): Long

    /** 全量聚合视图：按 studyCode 汇总支持分钟总数 */
    @Query(
        """
        select s.studyCode as studyCode,
               coalesce(sum(s.minutes), 0) as totalMinutes
        from SupportContactLogEntity s
        group by s.studyCode
        """
    )
    fun aggregateMinutesByStudyCode(): List<SupportMinutesAggregateRow>

    /** 单个学生的支持分钟按类别聚合 */
    @Query(
        """
        select s.category as category,
               coalesce(sum(s.minutes), 0) as totalMinutes
        from SupportContactLogEntity s
        where s.studyCode = :studyCode
        group by s.category
        """
    )
    fun sumMinutesByCategoryForStudyCode(@Param("studyCode") studyCode: String): List<SupportCategoryMinutesRow>
}

interface SupportMinutesAggregateRow {
    val studyCode: String
    val totalMinutes: Long
}

interface SupportCategoryMinutesRow {
    val category: SupportCategory
    val totalMinutes: Long
}
