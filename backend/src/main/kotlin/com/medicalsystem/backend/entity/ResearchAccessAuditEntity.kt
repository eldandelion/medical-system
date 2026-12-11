package com.medicalsystem.backend.entity

import jakarta.persistence.*
import java.time.Instant

/**
 * 身份解析访问审计：每一次 studyCode -> studentId 的解析都必须留痕。
 */
@Entity
@Table(name = "research_access_audit")
class ResearchAccessAuditEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,

    @Column(name = "operator_id", nullable = false)
    val operatorId: Long,

    @Column(name = "operation", nullable = false, length = 50)
    val operation: String,

    @Column(name = "study_code", nullable = false, length = 40)
    val studyCode: String,

    @Column(name = "accessed_at", nullable = false)
    val accessedAt: Instant = Instant.now()
)
