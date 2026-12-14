package com.medicalsystem.backend.controller

import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.service.ExternalRiskEventService
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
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
        @field:NotBlank
        @field:Size(max = 40)
        val studyCode: String?,

        @field:NotBlank
        @field:Size(max = 128)
        val eventId: String?,

        @field:NotBlank
        @field:Size(max = 64)
        val signalType: String?,

        @field:NotBlank
        @field:Size(max = 32)
        val severity: String?,

        @field:Size(max = 500)
        val note: String? = null
    )

    data class ExternalRiskEventResponse(
        val eventId: String,
        val duplicate: Boolean,
        val resolvedRiskStatus: RiskStatus
    )

    @PostMapping("/risk-events")
    fun submitRiskEvent(@Valid @RequestBody request: ExternalRiskEventRequest): ResponseEntity<ExternalRiskEventResponse> {
        val result = externalRiskEventService.submit(
            studyCode = request.studyCode ?: "",
            eventId = request.eventId ?: "",
            signalType = request.signalType ?: "",
            severity = request.severity ?: "",
            note = request.note
        )
        return ResponseEntity.ok(
            ExternalRiskEventResponse(
                eventId = result.eventId,
                duplicate = result.duplicate,
                resolvedRiskStatus = result.resolvedRiskStatus
            )
        )
    }
}
