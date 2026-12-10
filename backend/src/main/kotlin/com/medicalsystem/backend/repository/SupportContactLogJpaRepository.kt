package com.medicalsystem.backend.repository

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
}
