package com.medicalsystem.backend.entity

import jakarta.persistence.*
import java.time.LocalDateTime

@Entity
@Table(
    name = "trial_reading_events",
    uniqueConstraints = [
        UniqueConstraint(name = "uk_tre_session_event", columnNames = ["session_id", "event_id"])
    ],
    indexes = [
        Index(name = "idx_tre_session_created", columnList = "session_id, created_at")
    ]
)
class TrialReadingEventEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long? = null,

    @Column(name = "session_id", nullable = false)
    val sessionId: Long,

    @Column(name = "event_id", nullable = false, length = 128)
    val eventId: String,

    @Column(name = "event_type", nullable = false, length = 32)
    val eventType: String,

    @Column(name = "page_number")
    val pageNumber: Int? = null,

    @Column(name = "visible_sec")
    val visibleSec: Int? = null,

    @Column(name = "pause_sec")
    val pauseSec: Int? = null,

    @Column(name = "wait_sec")
    val waitSec: Int? = null,

    @Column(name = "confirmed")
    val confirmed: Boolean? = null,

    @Column(name = "device_session_token", length = 64)
    val deviceSessionToken: String? = null,

    @Column(name = "created_at", nullable = false, updatable = false)
    val createdAt: LocalDateTime = LocalDateTime.now()
)
