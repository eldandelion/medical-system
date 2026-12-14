package com.medicalsystem.backend.security

import com.fasterxml.jackson.databind.ObjectMapper
import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import jakarta.servlet.FilterChain
import jakarta.servlet.ServletRequest
import jakarta.servlet.ServletResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.never
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse

/**
 * 外部 API-key 认证过滤器测试：missing/wrong/unset key 一律 401（fail-closed），
 * 正确 key 放行。常数时间比较本身不可测（MessageDigest.isEqual）。
 */
@ExtendWith(MockitoExtension::class)
class ExternalApiKeyFilterTest {

    @Mock
    private lateinit var filterChain: FilterChain

    private lateinit var response: MockHttpServletResponse
    private val objectMapper = ObjectMapper()

    @BeforeEach
    fun setUp() {
        response = MockHttpServletResponse()
    }

    private fun filter(apiKey: String?): ExternalApiKeyFilter {
        val props = ExternalRiskSignalMappingProperties()
        props.apiKey = apiKey
        return ExternalApiKeyFilter(props)
    }

    private fun request(uri: String = "/api/external/risk-events", key: String? = null): MockHttpServletRequest {
        val req = MockHttpServletRequest("POST", uri)
        key?.let { req.addHeader("X-API-Key", it) }
        return req
    }

    private fun assertValidJsonErrorResponse(res: MockHttpServletResponse, expectedMessage: String? = null) {
        assertEquals(401, res.status)
        assertTrue(res.contentType?.startsWith("application/json") == true)
        val json = objectMapper.readTree(res.contentAsString)
        assertTrue(json.isObject)
        assertTrue(json.has("error"))
        assertTrue(json.get("error").isTextual)
        assertTrue(json.get("error").asText().isNotBlank())
        if (expectedMessage != null) {
            assertEquals(expectedMessage, json.get("error").asText())
        }
    }

    @Test
    fun `ExternalApiKeyFilter has Order HIGHEST_PRECEDENCE`() {
        val order = ExternalApiKeyFilter::class.java.getAnnotation(Order::class.java)
        assertNotNull(order)
        assertEquals(Ordered.HIGHEST_PRECEDENCE, order.value)
    }

    @Test
    fun `Given non-HTTP ServletRequest or ServletResponse, Then passes through chain`() {
        val nonHttpReq = mock<ServletRequest>()
        val nonHttpRes = mock<ServletResponse>()

        filter("secret-key").doFilter(nonHttpReq, nonHttpRes, filterChain)

        verify(filterChain).doFilter(nonHttpReq, nonHttpRes)
    }

    @Test
    fun `Given missing key, When calling external path, Then 401 with valid JSON error and chain not invoked`() {
        filter("secret-key").doFilter(request(key = null), response, filterChain)
        assertValidJsonErrorResponse(response, "Invalid API key")
        verify(filterChain, never()).doFilter(any(), any())
    }

    @Test
    fun `Given wrong key, When calling external path, Then 401 with valid JSON error and chain not invoked`() {
        filter("secret-key").doFilter(request(key = "wrong-key"), response, filterChain)
        assertValidJsonErrorResponse(response, "Invalid API key")
        verify(filterChain, never()).doFilter(any(), any())
    }

    @Test
    fun `Given unset configured key, When calling external path, Then 401 even with matching header (fail-closed)`() {
        filter(null).doFilter(request(key = "anything"), response, filterChain)
        assertValidJsonErrorResponse(response, "External API is not configured")

        val blankResponse = MockHttpServletResponse()
        filter("").doFilter(request(key = "anything"), blankResponse, filterChain)
        assertValidJsonErrorResponse(blankResponse, "External API is not configured")

        verify(filterChain, never()).doFilter(any(), any())
    }

    @Test
    fun `Given correct key, When calling external path, Then chain invoked`() {
        filter("secret-key").doFilter(request(key = "secret-key"), response, filterChain)
        assertEquals(200, response.status)
        verify(filterChain).doFilter(any(), any())
    }

    @Test
    fun `Given path normalization bypass attempts, When key missing or wrong then 401 and when valid then passes`() {
        val bypassPaths = listOf(
            "/api/external;x=1/risk-events",
            "/api//external/risk-events",
            "/api/./external/risk-events",
            "/api/foo/../external/risk-events",
            "/api/external",
            "/api/external/"
        )

        bypassPaths.forEach { path ->
            val missingKeyRes = MockHttpServletResponse()
            filter("secret-key").doFilter(request(uri = path, key = null), missingKeyRes, filterChain)
            assertValidJsonErrorResponse(missingKeyRes, "Invalid API key")

            val wrongKeyRes = MockHttpServletResponse()
            filter("secret-key").doFilter(request(uri = path, key = "wrong-key"), wrongKeyRes, filterChain)
            assertValidJsonErrorResponse(wrongKeyRes, "Invalid API key")
        }
        verify(filterChain, never()).doFilter(any(), any())

        bypassPaths.forEach { path ->
            val validRes = MockHttpServletResponse()
            filter("secret-key").doFilter(request(uri = path, key = "secret-key"), validRes, filterChain)
            assertEquals(200, validRes.status)
        }
        verify(filterChain, times(bypassPaths.size)).doFilter(any(), any())
    }

    @Test
    fun `Given non-external paths without key, When filtering, Then filter passes through`() {
        val allowedPaths = listOf("/api/external-other", "/api/students")

        allowedPaths.forEach { path ->
            val res = MockHttpServletResponse()
            filter("secret-key").doFilter(request(uri = path, key = null), res, filterChain)
            assertEquals(200, res.status)
        }
        verify(filterChain, times(allowedPaths.size)).doFilter(any(), any())
    }

    @Test
    fun `Given malformed request path, When filtering, Then 401 with valid JSON error`() {
        filter("secret-key").doFilter(request(uri = "/../api/external/risk-events", key = "secret-key"), response, filterChain)
        assertValidJsonErrorResponse(response, "Invalid request path")
        verify(filterChain, never()).doFilter(any(), any())
    }
}
