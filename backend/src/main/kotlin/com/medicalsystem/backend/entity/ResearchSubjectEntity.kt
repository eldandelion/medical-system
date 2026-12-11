package com.medicalsystem.backend.entity

import jakarta.persistence.*
import java.time.Instant

/**
 * 研究受试者（研究编号维度）。
 *
 * 依试验方案"研究编号与身份映射分开保存"：
 * 本实体只保存研究编号（studyCode）与展示别名（aliasDisplay），
 * 与真实身份（studentId）的映射保存在独立的 ResearchIdentityMapEntity 中，
 * 只能通过 ResearchSubjectService 进行受审计的解析。
 */
@Entity
@Table(name = "research_subjects")
class ResearchSubjectEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,

    @Column(name = "study_code", unique = true, nullable = false, length = 40)
    val studyCode: String,

    @Column(name = "alias_display", unique = true, nullable = false, length = 20)
    var aliasDisplay: String,

    @Column(nullable = false)
    var active: Boolean = true,

    @Column(name = "enrolled_at", nullable = false)
    val enrolledAt: Instant = Instant.now(),

    @Column
    var note: String? = null
)
