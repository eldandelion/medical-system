package com.medicalsystem.backend.security

import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import jakarta.servlet.FilterChain
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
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

    @Test
    fun `Given missing key, When calling external path, Then 401 and chain not invoked`() {
        filter("secret-key").doFilter(request(key = null), response, filterChain)
        assertEquals(401, response.status)
        verify(filterChain, never()).doFilter(any(), any())
    }

    @Test
    fun `Given wrong key, When calling external path, Then 401 and chain not invoked`() {
        filter("secret-key").doFilter(request(key = "wrong-key"), response, filterChain)
        assertEquals(401, response.status)
        verify(filterChain, never()).doFilter(any(), any())
    }

    @Test
    fun `Given unset configured key, When calling external path, Then 401 even with matching header (fail-closed)`() {
        filter(null).doFilter(request(key = "anything"), response, filterChain)
        assertEquals(401, response.status)
        filter("").doFilter(request(key = "anything"), response, filterChain)
        assertEquals(401, response.status)
        verify(filterChain, never()).doFilter(any(), any())
    }

    @Test
    fun `Given correct key, When calling external path, Then chain invoked`() {
        filter("secret-key").doFilter(request(key = "secret-key"), response, filterChain)
        assertEquals(200, response.status)
        verify(filterChain).doFilter(any(), any())
    }

    @Test
    fun `Given no key configured check, When calling non-external path, Then filter passes through`() {
        filter("secret-key").doFilter(request(uri = "/api/students", key = null), response, filterChain)
        verify(filterChain).doFilter(any(), any())
    }
}
