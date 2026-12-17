package com.medicalsystem.backend.config

import org.springframework.boot.context.properties.ConfigurationProperties

/**
 * Configuration properties for the upstream MIST conversational training service.
 * Supports both `mist.api.key` and `mist.api.api-key` bindings via relaxed setter.
 */
@ConfigurationProperties(prefix = "mist.api")
data class MistClientProperties(
    var baseUrl: String = "http://mist:8765",
    var apiKey: String = "",
    var connectTimeoutMs: Long = 10_000L,
    var requestTimeoutMs: Long = 900_000L
) {
    var key: String
        get() = apiKey
        set(value) {
            if (value.isNotBlank() || apiKey.isBlank()) {
                apiKey = value
            }
        }
}
