package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.TrialReadingEventEntity
import org.springframework.data.jpa.repository.JpaRepository

interface TrialReadingEventJpaRepository : JpaRepository<TrialReadingEventEntity, Long> {
    fun existsBySessionIdAndEventId(sessionId: Long, eventId: String): Boolean
    fun findBySessionIdOrderByCreatedAtAscIdAsc(sessionId: Long): List<TrialReadingEventEntity>
    fun deleteBySessionIdIn(sessionIds: Collection<Long>): Int
}
