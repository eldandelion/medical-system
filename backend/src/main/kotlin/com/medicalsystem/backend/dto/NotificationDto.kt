package com.medicalsystem.backend.dto

import com.fasterxml.jackson.annotation.JsonProperty
import java.time.LocalDateTime

data class NotificationDto(
    val id: Long,
    val userId: Long,
    val messageCode: String,
    val payload: Map<String, Any>,
    @get:JsonProperty("isRead")
    val isRead: Boolean,
    val createdAt: LocalDateTime,
    val actionType: String,
    val actionTargetId: Long?,
    @get:JsonProperty("isActionAvailable")
    val isActionAvailable: Boolean,
    val canCreateReferral: Boolean? = null
)
