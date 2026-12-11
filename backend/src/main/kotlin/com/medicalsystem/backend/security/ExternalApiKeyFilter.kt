package com.medicalsystem.backend.security

import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import jakarta.servlet.Filter
import jakarta.servlet.FilterChain
import jakarta.servlet.ServletRequest
import jakarta.servlet.ServletResponse
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.stereotype.Component
import java.security.MessageDigest

/**
 * 外部系统 API-key 认证过滤器：仅作用于 /api/external/ 前缀路径。
 *
 * 安全规则（fail-closed）：
 * - 未配置 medical.external.api-key（或为空白）→ 所有外部请求一律 401；
 * - 提供的 X-API-Key 与配置 key 做常数时间比较（MessageDigest.isEqual），
 *   防止时序侧信道；
 * - 该路径不要求也不依赖任何用户会话/Token（MockAuthenticationFilter 解析出的
 *   user 上下文在此路径被忽略），外部系统只提交信号，不直接写告警/转介状态。
 */
@Component
class ExternalApiKeyFilter(
    private val properties: ExternalRiskSignalMappingProperties
) : Filter {

    companion object {
        const val API_KEY_HEADER = "X-API-Key"
        private const val EXTERNAL_PREFIX = "/api/external/"
    }

    override fun doFilter(request: ServletRequest, response: ServletResponse, chain: FilterChain) {
        val httpRequest = request as HttpServletRequest
        if (httpRequest.requestURI.startsWith(EXTERNAL_PREFIX)) {
            val configured = properties.apiKey?.trim()
            if (configured.isNullOrEmpty()) {
                deny(response as HttpServletResponse, "External API is not configured")
                return
            }
            val provided = httpRequest.getHeader(API_KEY_HEADER)?.trim() ?: ""
            val configuredBytes = configured.toByteArray(Charsets.UTF_8)
            val providedBytes = provided.toByteArray(Charsets.UTF_8)
            // MessageDigest.isEqual 是常数时间比较（长度不同也不泄漏前缀匹配信息）
            if (providedBytes.size != configuredBytes.size ||
                !MessageDigest.isEqual(providedBytes, configuredBytes)
            ) {
                deny(response as HttpServletResponse, "Invalid API key")
                return
            }
        }
        chain.doFilter(request, response as HttpServletResponse)
    }

    private fun deny(response: HttpServletResponse, message: String) {
        response.status = HttpServletResponse.SC_UNAUTHORIZED
        response.contentType = "application/json;charset=UTF-8"
        response.writer.write("""{"error":"$message"}""")
    }
}
