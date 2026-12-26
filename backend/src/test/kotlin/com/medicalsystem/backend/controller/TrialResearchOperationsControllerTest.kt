package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.TrialIdentityMapExportPayloadDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.BehavioralTaskService
import com.medicalsystem.backend.service.TrialExportService
import com.medicalsystem.backend.service.TrialHelpAndAuditService
import com.medicalsystem.backend.service.TrialIdentityMapExportService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.whenever
import org.springframework.http.HttpHeaders

@ExtendWith(MockitoExtension::class)
class TrialResearchOperationsControllerTest {

    @Mock private lateinit var behavioralTaskService: BehavioralTaskService
    @Mock private lateinit var trialHelpAndAuditService: TrialHelpAndAuditService
    @Mock private lateinit var trialExportService: TrialExportService
    @Mock private lateinit var trialIdentityMapExportService: TrialIdentityMapExportService

    private lateinit var controller: TrialResearchOperationsController

    @BeforeEach
    fun setUp() {
        controller = TrialResearchOperationsController(
            behavioralTaskService = behavioralTaskService,
            trialHelpAndAuditService = trialHelpAndAuditService,
            trialExportService = trialExportService,
            trialIdentityMapExportService = trialIdentityMapExportService
        )
    }

    private fun userWithRole(id: Long, role: UserRole): User = User(
        id = id,
        name = "Test User",
        email = EmailAddress("user$id@edu.cn"),
        role = role
    )

    @Test
    fun `exportIdentityMap rejects unauthenticated caller`() {
        assertThrows(UnauthorizedException::class.java) {
            controller.exportIdentityMap(format = "csv", user = null)
        }
        verifyNoInteractions(trialIdentityMapExportService)
    }

    @Test
    fun `exportIdentityMap rejects SYSTEM_ADMIN, DOCTOR, TEACHER, and STUDENT`() {
        val disallowedRoles = listOf(
            UserRole.SYSTEM_ADMIN,
            UserRole.DOCTOR,
            UserRole.TEACHER,
            UserRole.STUDENT
        )
        disallowedRoles.forEach { role ->
            assertThrows(ForbiddenException::class.java) {
                controller.exportIdentityMap(format = "csv", user = userWithRole(1L, role))
            }
        }
        verifyNoInteractions(trialIdentityMapExportService)
    }

    @Test
    fun `exportIdentityMap allows TRIAL_ADMIN and returns CSV with no-store headers`() {
        val csv = "\uFEFFstudyCode\r\nSUB-001\r\n"
        whenever(trialIdentityMapExportService.exportCsv(10L)).thenReturn(csv)

        val response = controller.exportIdentityMap(format = "csv", user = userWithRole(10L, UserRole.TRIAL_ADMIN))

        assertEquals(200, response.statusCode.value())
        assertEquals(csv, response.body)
        assertEquals("text/csv; charset=utf-8", response.headers.getFirst(HttpHeaders.CONTENT_TYPE))
        assertEquals(
            "attachment; filename=\"mist-trial-identity-map.csv\"",
            response.headers.getFirst(HttpHeaders.CONTENT_DISPOSITION)
        )
        assertEquals("no-store", response.headers.getFirst(HttpHeaders.CACHE_CONTROL))
        assertEquals("no-cache", response.headers.getFirst(HttpHeaders.PRAGMA))
        verify(trialIdentityMapExportService).exportCsv(10L)
    }

    @Test
    fun `exportIdentityMap allows HEAD_COUNSELLOR and returns JSON with no-store headers`() {
        val payload = TrialIdentityMapExportPayloadDto(
            generatedAt = "2026-12-27T10:00:00",
            totalRows = 0,
            rows = emptyList()
        )
        whenever(trialIdentityMapExportService.exportJson(20L)).thenReturn(payload)

        val response = controller.exportIdentityMap(format = "json", user = userWithRole(20L, UserRole.HEAD_COUNSELLOR))

        assertEquals(200, response.statusCode.value())
        assertEquals(payload, response.body)
        assertEquals("no-store", response.headers.getFirst(HttpHeaders.CACHE_CONTROL))
        assertEquals("no-cache", response.headers.getFirst(HttpHeaders.PRAGMA))
        verify(trialIdentityMapExportService).exportJson(20L)
    }

    @Test
    fun `exportIdentityMap rejects unsupported format`() {
        assertThrows(ValidationException::class.java) {
            controller.exportIdentityMap(format = "xlsx", user = userWithRole(10L, UserRole.TRIAL_ADMIN))
        }
        verifyNoInteractions(trialIdentityMapExportService)
    }
}
