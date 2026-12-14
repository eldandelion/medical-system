package com.medicalsystem.backend.security

import com.fasterxml.jackson.databind.ObjectMapper
import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import jakarta.servlet.Filter
import jakarta.servlet.FilterChain
import jakarta.servlet.ServletRequest
import jakarta.servlet.ServletResponse
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import org.springframework.web.util.UriUtils
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/**
 * 外部系统 API-key 认证过滤器：仅作用于 /api/external/ 前缀路径。
 *
 * 安全规则（fail-closed）：
 * - 未配置 medical.external.api-key（或为空白）→ 所有外部请求一律 401；
 * - 提供的 X-API-Key 与配置 key 的 SHA-256 摘要做常数时间比较（MessageDigest.isEqual），
 *   防止时序与长度侧信道；
 * - 对请求 URI / servletPath 进行解码与路径规范化（矩阵参数、双斜杠、`.`、`..`），
 *   防止路径绕过，并在解码失败或越界 `..` 时 fail-closed；
 * - 该路径不要求也不依赖任何用户会话/Token（MockAuthenticationFilter 解析出的
 *   user 上下文在此路径被忽略），外部系统只提交信号，不直接写告警/转介状态。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class ExternalApiKeyFilter(
    private val properties: ExternalRiskSignalMappingProperties
) : Filter {

    private val objectMapper = ObjectMapper()

    companion object {
        const val API_KEY_HEADER = "X-API-Key"
        private const val EXTERNAL_BASE_PATH = "/api/external"
        private const val EXTERNAL_PREFIX = "/api/external/"
    }

    override fun doFilter(request: ServletRequest, response: ServletResponse, chain: FilterChain) {
        if (request !is HttpServletRequest || response !is HttpServletResponse) {
            chain.doFilter(request, response)
            return
        }

        val rawUri = request.requestURI ?: ""
        val contextPath = request.contextPath ?: ""
        val strippedUri = if (contextPath.isNotEmpty() && rawUri.startsWith(contextPath)) {
            rawUri.substring(contextPath.length)
        } else {
            rawUri
        }
        val normalizedUri = normalizePath(strippedUri)
        if (normalizedUri == null) {
            deny(response, "Invalid request path")
            return
        }

        val servletPath = request.servletPath
        val normalizedServletPath = if (!servletPath.isNullOrBlank()) {
            normalizePath(servletPath) ?: run {
                deny(response, "Invalid request path")
                return
            }
        } else {
            null
        }

        val isExternalPath = matchesExternalPath(normalizedUri) ||
            (normalizedServletPath != null && matchesExternalPath(normalizedServletPath))

        if (isExternalPath) {
            val configured = properties.apiKey?.trim()
            if (configured.isNullOrEmpty()) {
                deny(response, "External API is not configured")
                return
            }
            val provided = request.getHeader(API_KEY_HEADER)?.trim() ?: ""
            // 比较 SHA-256 摘要，常数时间且不泄漏密钥长度
            if (!MessageDigest.isEqual(sha256(provided), sha256(configured))) {
                deny(response, "Invalid API key")
                return
            }
        }
        chain.doFilter(request, response)
    }

    private fun matchesExternalPath(normalized: String): Boolean =
        normalized == EXTERNAL_BASE_PATH || normalized.startsWith(EXTERNAL_PREFIX)

    private fun normalizePath(raw: String): String? {
        val decoded = try {
            UriUtils.decode(raw, StandardCharsets.UTF_8)
        } catch (_: IllegalArgumentException) {
            return null
        }

        val segments = ArrayDeque<String>()
        for (rawSegment in decoded.split('/')) {
            val segment = rawSegment.substringBefore(';')
            when {
                segment.isEmpty() || segment == "." -> continue
                segment == ".." -> {
                    if (segments.isEmpty()) {
                        return null
                    }
                    segments.removeLast()
                }
                else -> segments.addLast(segment)
            }
        }
        return "/" + segments.joinToString("/")
    }

    private fun sha256(value: String): ByteArray =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))

    private fun deny(response: HttpServletResponse, message: String) {
        response.status = HttpServletResponse.SC_UNAUTHORIZED
        response.contentType = "application/json;charset=UTF-8"
        response.writer.write(objectMapper.writeValueAsString(mapOf("error" to message)))
    }
}
