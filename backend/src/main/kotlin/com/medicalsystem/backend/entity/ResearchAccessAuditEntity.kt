package com.medicalsystem.backend.entity

import com.medicalsystem.backend.model.ResearchAuditOperation
import jakarta.persistence.*
import java.time.Instant

/**
 * Identity resolution access audit log.
 *
 * Every attempt to resolve studyCode -> studentId or studentId -> alias
 * (both hits and misses) must be durably persisted.
 */
@Entity
@Table(
    name = "research_access_audit",
    indexes = [
        Index(name = "idx_research_audit_study_code_accessed_at", columnList = "study_code, accessed_at"),
        Index(name = "idx_research_audit_operator_id", columnList = "operator_id")
    ]
)
class ResearchAccessAuditEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,

    @Column(name = "operator_id", nullable = false)
    val operatorId: Long,

    @Enumerated(EnumType.STRING)
    @Column(name = "operation", nullable = false, length = 50)
    val operation: ResearchAuditOperation,

    @Column(name = "study_code", length = 40)
    val studyCode: String? = null,

    @Column(name = "target_student_id")
    val targetStudentId: Long? = null,

    @Column(name = "found", nullable = false)
    val found: Boolean,

    @Column(name = "accessed_at", nullable = false)
    val accessedAt: Instant = Instant.now()
)
