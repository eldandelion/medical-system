package com.medicalsystem.backend.controller

import com.medicalsystem.backend.service.ExternalRiskEventResult
import com.medicalsystem.backend.service.ExternalRiskEventService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * MIST 外部系统风险信号上报端点。
 *
 * 认证：不走用户认证链，由 ExternalApiKeyFilter 对 /api/external/ 下的所有路径做 X-API-Key 校验。
 * 本控制器不得引入 @CurrentUser（外部系统无用户上下文）。
 */
@RestController
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
@RequestMapping("/api/external")
class ExternalRiskEventController(
    private val externalRiskEventService: ExternalRiskEventService
) {

    data class ExternalRiskEventRequest(
        val studyCode: String?,
        val eventId: String?,
        val signalType: String?,
        val severity: String?,
        val note: String? = null
    )

    @PostMapping("/risk-events")
    fun submitRiskEvent(@RequestBody request: ExternalRiskEventRequest): ResponseEntity<Map<String, Any?>> {
        val result: ExternalRiskEventResult = externalRiskEventService.submit(
            studyCode = request.studyCode ?: "",
            eventId = request.eventId ?: "",
            signalType = request.signalType ?: "",
            severity = request.severity ?: "",
            note = request.note
        )
        return ResponseEntity.ok(
            mapOf(
                "eventId" to result.eventId,
                "duplicate" to result.duplicate,
                "resolvedRiskStatus" to result.resolvedRiskStatus.name
            )
        )
    }
}
