package com.medicalsystem.backend.repository

import com.medicalsystem.backend.entity.NotificationEntity
import com.medicalsystem.backend.model.NotificationActionType
import com.medicalsystem.backend.model.NotificationMessageCode
import jakarta.persistence.EntityManager
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDateTime

@SpringBootTest
@Transactional
class NotificationRepositoryAdapterIntegrationTest {

    @Autowired
    private lateinit var entityManager: EntityManager

    @Autowired
    private lateinit var notificationRepositoryAdapter: NotificationRepositoryAdapter

    @Test
    fun `markAllAsRead marks only target user unread notifications as read and clears persistence context`() {
        val targetUserId = 900101L
        val otherUserId = 900102L
        val now = LocalDateTime.now()

        val managedUnread = NotificationEntity(
            userId = targetUserId,
            messageCode = NotificationMessageCode.ASSESSMENT_ASSIGNED_STUDENT,
            payload = "{}",
            isRead = false,
            createdAt = now.minusMinutes(10),
            actionType = NotificationActionType.NONE,
            isActionAvailable = false
        )
        entityManager.persist(managedUnread)
        entityManager.persist(
            NotificationEntity(
                userId = targetUserId,
                messageCode = NotificationMessageCode.REFERRAL_SUBMITTED_INITIATOR,
                payload = "{}",
                isRead = false,
                createdAt = now.minusMinutes(5),
                actionType = NotificationActionType.VIEW_REFERRAL,
                actionTargetId = 1L,
                isActionAvailable = true
            )
        )
        entityManager.persist(
            NotificationEntity(
                userId = targetUserId,
                messageCode = NotificationMessageCode.EVALUATION_COMPLETED,
                payload = "{}",
                isRead = true,
                createdAt = now.minusMinutes(1),
                actionType = NotificationActionType.NONE,
                isActionAvailable = false
            )
        )
        entityManager.persist(
            NotificationEntity(
                userId = otherUserId,
                messageCode = NotificationMessageCode.STUDENT_ASSIGNED_TEACHER,
                payload = "{}",
                isRead = false,
                createdAt = now,
                actionType = NotificationActionType.VIEW_STUDENT,
                actionTargetId = 2L,
                isActionAvailable = true
            )
        )
        entityManager.flush()
        assertTrue(entityManager.contains(managedUnread))

        notificationRepositoryAdapter.markAllAsRead(targetUserId)

        assertFalse(entityManager.contains(managedUnread))
        assertEquals(0L, notificationRepositoryAdapter.countUnreadByUserId(targetUserId))
        val targetNotifications = notificationRepositoryAdapter.findByUserIdOrderByCreatedAtDesc(targetUserId)
        assertEquals(3, targetNotifications.size)
        assertTrue(targetNotifications.all { it.isRead })

        assertEquals(1L, notificationRepositoryAdapter.countUnreadByUserId(otherUserId))
        val otherNotifications = notificationRepositoryAdapter.findByUserIdOrderByCreatedAtDesc(otherUserId)
        assertEquals(1, otherNotifications.size)
        assertFalse(otherNotifications.single().isRead)
    }
}
