package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.ResearchAccessAuditEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.stereotype.Repository

@Repository
interface ResearchSubjectRepository : JpaRepository<ResearchSubjectEntity, Long> {
    fun findByStudyCode(studyCode: String): ResearchSubjectEntity?
    fun findAllByStudyCodeIn(studyCodes: Collection<String>): List<ResearchSubjectEntity>
    fun findByAliasDisplay(aliasDisplay: String): ResearchSubjectEntity?
    fun findAllByOrderByAliasSeqAsc(): List<ResearchSubjectEntity>

    @Query("SELECT COALESCE(MAX(s.aliasSeq), 0) FROM ResearchSubjectEntity s")
    fun findMaxAliasSeq(): Int?
}

@Repository
interface ResearchIdentityMapRepository : JpaRepository<ResearchIdentityMapEntity, Long> {
    fun findByStudyCode(studyCode: String): ResearchIdentityMapEntity?
    fun findByStudentId(studentId: Long): ResearchIdentityMapEntity?
}

@Repository
interface ResearchAccessAuditRepository : JpaRepository<ResearchAccessAuditEntity, Long> {
    fun findByStudyCodeOrderByAccessedAtDesc(studyCode: String): List<ResearchAccessAuditEntity>
    fun findByOperatorIdOrderByAccessedAtDesc(operatorId: Long): List<ResearchAccessAuditEntity>
}
