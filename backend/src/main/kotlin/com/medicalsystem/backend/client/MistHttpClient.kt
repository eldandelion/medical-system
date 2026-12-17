package com.medicalsystem.backend.client

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.NullNode
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.config.MistClientProperties
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.stereotype.Service
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException
import java.time.Duration

class MistUpstreamException(
    val statusCode: Int,
    val code: String,
    message: String
) : RuntimeException(message)

data class MistHealthResult(
    val status: String,
    val scenarios: Int = 0,
    val promptVersion: String? = null
)

data class MistScenarioInfo(
    val title: String,
    val description: String = "",
    val userGoal: String = ""
)

data class MistRiskSignal(
    val signalType: String,
    val severity: String,
    val matchedRule: String? = null
)

data class MistChatMetadata(
    val promptVersion: String? = null,
    val riskSignals: List<MistRiskSignal> = emptyList()
)

data class MistChatResult(
    val conversationId: String,
    val messageId: String?,
    val data: JsonNode,
    val metadata: MistChatMetadata = MistChatMetadata()
)

interface MistClientPort {
    fun health(): MistHealthResult

    fun listScenarios(): List<MistScenarioInfo>

    fun sendChatMessage(
        custom: Int,
        title: String?,
        query: String?,
        conversationId: String?,
        userAlias: String,
        idempotencyKey: String
    ): MistChatResult
}

@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
@EnableConfigurationProperties(MistClientProperties::class)
class MistHttpClient(
    private val props: MistClientProperties
) : MistClientPort {

    private val logger = LoggerFactory.getLogger(MistHttpClient::class.java)
    private val objectMapper: ObjectMapper = jacksonObjectMapper()

    private val httpClient: HttpClient = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofMillis(props.connectTimeoutMs.coerceAtLeast(1_000L)))
        .build()

    private val normalizedBaseUrl: String
        get() = props.baseUrl.trim().trimEnd('/')

    private val requestTimeout: Duration
        get() = Duration.ofMillis(props.requestTimeoutMs.coerceAtLeast(1_000L))

    override fun health(): MistHealthResult {
        val requestBuilder = HttpRequest.newBuilder()
            .uri(URI.create("$normalizedBaseUrl/health"))
            .timeout(requestTimeout)
            .GET()
        attachAuthIfConfigured(requestBuilder)

        val response = execute(requestBuilder.build(), "/health")
        val root = parseJsonObject(response.body(), "/health")
        return MistHealthResult(
            status = root.path("status").asText("unknown"),
            scenarios = root.path("scenarios").asInt(0),
            promptVersion = root.get("prompt_version")?.takeIf { !it.isNull }?.asText()
        )
    }

    override fun listScenarios(): List<MistScenarioInfo> {
        val requestBuilder = HttpRequest.newBuilder()
            .uri(URI.create("$normalizedBaseUrl/v1/scenarios"))
            .timeout(requestTimeout)
            .GET()
        attachAuthIfConfigured(requestBuilder)

        val response = execute(requestBuilder.build(), "/v1/scenarios")
        val root = parseJsonObject(response.body(), "/v1/scenarios")
        val dataNode = root.get("data")
        if (dataNode == null || !dataNode.isArray) {
            throw MistUpstreamException(502, "invalid_upstream_response", "MIST scenarios response missing data array")
        }
        return dataNode.map { item ->
            MistScenarioInfo(
                title = item.path("title").asText(""),
                description = item.path("description").asText(""),
                userGoal = item.path("user_goal").asText("")
            )
        }
    }

    override fun sendChatMessage(
        custom: Int,
        title: String?,
        query: String?,
        conversationId: String?,
        userAlias: String,
        idempotencyKey: String
    ): MistChatResult {
        val inputs = linkedMapOf<String, Any>("Custom" to custom)
        if (!title.isNullOrBlank()) {
            inputs["title"] = title
        }

        val payload = linkedMapOf<String, Any>(
            "inputs" to inputs,
            "user" to userAlias.ifBlank { "local" },
            "response_mode" to "blocking"
        )
        if (!query.isNullOrBlank()) {
            payload["query"] = query
        }
        if (!conversationId.isNullOrBlank()) {
            payload["conversation_id"] = conversationId
        }

        val bodyJson = objectMapper.writeValueAsString(payload)
        val requestBuilder = HttpRequest.newBuilder()
            .uri(URI.create("$normalizedBaseUrl/v1/chat-messages"))
            .timeout(requestTimeout)
            .header("Content-Type", "application/json")
            .header("Idempotency-Key", idempotencyKey)
            .POST(HttpRequest.BodyPublishers.ofString(bodyJson))
        attachAuthIfConfigured(requestBuilder)

        val response = execute(requestBuilder.build(), "/v1/chat-messages")
        val root = parseJsonObject(response.body(), "/v1/chat-messages")

        val resolvedConversationId = root.get("conversation_id")?.takeIf { !it.isNull }?.asText()?.trim().orEmpty()
        if (resolvedConversationId.isEmpty()) {
            throw MistUpstreamException(502, "invalid_upstream_response", "MIST response missing conversation_id")
        }
        val messageId = root.get("message_id")?.takeIf { !it.isNull }?.asText()
            ?: root.get("id")?.takeIf { !it.isNull }?.asText()
        val dataNode = root.get("data") ?: NullNode.instance
        val metadata = parseMetadata(root.get("metadata"))

        return MistChatResult(
            conversationId = resolvedConversationId,
            messageId = messageId,
            data = dataNode,
            metadata = metadata
        )
    }

    private fun attachAuthIfConfigured(builder: HttpRequest.Builder) {
        val apiKey = props.apiKey.trim()
        if (apiKey.isNotEmpty()) {
            builder.header("Authorization", "Bearer $apiKey")
        }
    }

    private fun execute(request: HttpRequest, endpoint: String): HttpResponse<String> {
        val response = try {
            httpClient.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (ex: HttpTimeoutException) {
            logger.warn("MIST upstream timeout on {}: {}", endpoint, ex.javaClass.simpleName)
            throw MistUpstreamException(503, "mist_timeout", "MIST request timed out")
        } catch (ex: InterruptedException) {
            Thread.currentThread().interrupt()
            logger.warn("MIST upstream call interrupted on {}", endpoint)
            throw MistUpstreamException(503, "mist_unavailable", "MIST request interrupted")
        } catch (ex: IOException) {
            logger.warn("MIST upstream unavailable on {}: {}", endpoint, ex.javaClass.simpleName)
            throw MistUpstreamException(503, "mist_unavailable", "MIST service unavailable")
        }

        if (response.statusCode() >= 400) {
            val errorCode = extractErrorCode(response.body(), response.statusCode())
            val mappedStatus = if (response.statusCode() == 503) 503 else 502
            logger.warn("MIST upstream HTTP {} on {} code={}", response.statusCode(), endpoint, errorCode)
            throw MistUpstreamException(mappedStatus, errorCode, "MIST upstream error: $errorCode")
        }
        return response
    }

    private fun parseJsonObject(rawBody: String, endpoint: String): JsonNode {
        return try {
            val tree = objectMapper.readTree(rawBody)
            if (tree == null || !tree.isObject) {
                throw MistUpstreamException(502, "invalid_upstream_response", "Invalid JSON object from MIST $endpoint")
            }
            tree
        } catch (ex: MistUpstreamException) {
            throw ex
        } catch (ex: Exception) {
            logger.warn("Failed parsing MIST JSON response on {}: {}", endpoint, ex.javaClass.simpleName)
            throw MistUpstreamException(502, "invalid_upstream_response", "Malformed JSON from MIST $endpoint")
        }
    }

    private fun extractErrorCode(rawBody: String, statusCode: Int): String {
        val parsed = runCatching { objectMapper.readTree(rawBody) }.getOrNull()
        val code = parsed?.get("code")?.takeIf { !it.isNull }?.asText()?.trim()
        if (!code.isNullOrEmpty()) return code
        return "mist_upstream_$statusCode"
    }

    private fun parseMetadata(metadataNode: JsonNode?): MistChatMetadata {
        if (metadataNode == null || metadataNode.isNull || !metadataNode.isObject) {
            return MistChatMetadata()
        }
        val promptVersion = metadataNode.get("prompt_version")?.takeIf { !it.isNull }?.asText()
        val signalsNode = metadataNode.get("risk_signals")
        val signals = if (signalsNode != null && signalsNode.isArray) {
            signalsNode.mapNotNull { item ->
                val signalType = item.get("signal_type")?.takeIf { !it.isNull }?.asText()?.trim()
                val severity = item.get("severity")?.takeIf { !it.isNull }?.asText()?.trim()
                if (signalType.isNullOrEmpty() || severity.isNullOrEmpty()) {
                    null
                } else {
                    MistRiskSignal(
                        signalType = signalType,
                        severity = severity,
                        matchedRule = item.get("matched_rule")?.takeIf { !it.isNull }?.asText()
                    )
                }
            }
        } else {
            emptyList()
        }
        return MistChatMetadata(promptVersion = promptVersion, riskSignals = signals)
    }
}
