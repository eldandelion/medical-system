package com.medicalsystem.backend.entity

import jakarta.persistence.*

/**
 * 研究编号 <-> 真实身份（studentId）映射表。
 *
 * 与 research_subjects 分表保存；studentId 一列绝对不能出现在任何
 * 面向试验仪表盘的别名视图 DTO 中，只能经 ResearchSubjectService
 * 的受审计解析方法访问。
 */
@Entity
@Table(name = "research_identity_map")
class ResearchIdentityMapEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,

    @Column(name = "study_code", unique = true, nullable = false, length = 40)
    val studyCode: String,

    @Column(name = "student_id", unique = true, nullable = false)
    val studentId: Long
)
