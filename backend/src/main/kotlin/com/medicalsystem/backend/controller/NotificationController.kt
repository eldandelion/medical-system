package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.NotificationDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.security.CurrentUser
import com.medicalsystem.backend.service.NotificationService
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.*

@RestController
@RequestMapping("/api/notifications")
class NotificationController(
    private val notificationService: NotificationService
) {
    @GetMapping
    fun getNotifications(@CurrentUser user: User?): ResponseEntity<List<NotificationDto>> {
        val currentUser = user ?: throw ForbiddenException("Authorized user not found")
        val dtos = notificationService.getNotificationDtosForUser(currentUser.id)
        return ResponseEntity.ok(dtos)
    }

    @PatchMapping("/read-all")
    fun markAllAsRead(@CurrentUser user: User?): ResponseEntity<Void> {
        val currentUser = user ?: throw ForbiddenException("Authorized user not found")
        notificationService.markAllAsRead(currentUser.id)
        return ResponseEntity.noContent().build()
    }

    @PatchMapping("/{id}/read")
    fun markAsRead(@PathVariable id: Long, @CurrentUser user: User?): ResponseEntity<Void> {
        val currentUser = user ?: throw ForbiddenException("Authorized user not found")
        notificationService.markAsRead(id, currentUser.id)
        return ResponseEntity.ok().build()
    }
}