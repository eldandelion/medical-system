package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.NotificationEntity
import com.medicalsystem.backend.model.NotificationActionType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository

@Repository
interface NotificationJpaRepository : JpaRepository<NotificationEntity, Long> {
    fun findAllByUserIdOrderByCreatedAtDesc(userId: Long): List<NotificationEntity>
    fun countByUserIdAndIsReadFalse(userId: Long): Long
    fun findTop5ByUserIdAndIsReadFalseOrderByCreatedAtDesc(userId: Long): List<NotificationEntity>
    
    @Modifying
    @Query("UPDATE NotificationEntity n SET n.isActionAvailable = false WHERE n.actionType = :actionType AND n.actionTargetId = :targetId")
    fun invalidateActionsForTarget(actionType: NotificationActionType, targetId: Long)

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE NotificationEntity n SET n.isRead = true WHERE n.userId = :userId AND n.isRead = false")
    fun markAllAsReadByUserId(@Param("userId") userId: Long): Int

    fun deleteByUserIdAndActionType(userId: Long, actionType: NotificationActionType): Int
}
