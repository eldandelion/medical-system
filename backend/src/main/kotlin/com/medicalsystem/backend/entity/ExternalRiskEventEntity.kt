package com.medicalsystem.backend.entity

import jakarta.persistence.*
import java.time.LocalDateTime

/**
 * 外部系统（MIST）上报的风险信号事件。
 * 幂等：eventId 唯一约束，重复上报不再重复处理。
 */
@Entity
@Table(
    name = "external_risk_events",
    indexes = [Index(name = "idx_external_risk_events_student", columnList = "student_id")]
)
class ExternalRiskEventEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "event_id", nullable = false, unique = true)
    val eventId: String,

    @Column(name = "study_code", nullable = false, length = 64)
    val studyCode: String,

    @Column(name = "student_id", nullable = false)
    val studentId: Long,

    @Column(name = "signal_type", nullable = false, length = 64)
    val signalType: String,

    @Column(name = "severity", nullable = false, length = 32)
    val severity: String,

    @Column(name = "resolved_risk_status", nullable = false, length = 16)
    val resolvedRiskStatus: String,

    @Column(name = "note", length = 500)
    val note: String? = null,

    @Column(name = "received_at", nullable = false)
    val receivedAt: LocalDateTime = LocalDateTime.now()
)
