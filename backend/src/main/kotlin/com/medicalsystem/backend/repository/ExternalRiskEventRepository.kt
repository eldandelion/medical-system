package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.ExternalRiskEventEntity
import org.springframework.data.jpa.repository.JpaRepository

interface ExternalRiskEventRepository : JpaRepository<ExternalRiskEventEntity, Long> {
    fun existsByEventId(eventId: String): Boolean
    fun findByEventId(eventId: String): ExternalRiskEventEntity?
}
