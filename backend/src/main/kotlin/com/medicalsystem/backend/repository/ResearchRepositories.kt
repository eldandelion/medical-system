package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.ResearchAccessAuditEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.stereotype.Repository

@Repository
interface ResearchSubjectRepository : JpaRepository<ResearchSubjectEntity, Long> {
    fun findByStudyCode(studyCode: String): ResearchSubjectEntity?
    fun findByAliasDisplay(aliasDisplay: String): ResearchSubjectEntity?
    fun findAllByOrderByAliasDisplayAsc(): List<ResearchSubjectEntity>
}

@Repository
interface ResearchIdentityMapRepository : JpaRepository<ResearchIdentityMapEntity, Long> {
    fun findByStudyCode(studyCode: String): ResearchIdentityMapEntity?
    fun findByStudentId(studentId: Long): ResearchIdentityMapEntity?
}

@Repository
interface ResearchAccessAuditRepository : JpaRepository<ResearchAccessAuditEntity, Long> {
    fun findByStudyCodeOrderByAccessedAtDesc(studyCode: String): List<ResearchAccessAuditEntity>
}
