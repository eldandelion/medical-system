package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.ResearchEnrollRequest
import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.ResearchSubjectService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.eq
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import java.net.URI
import java.time.Instant

@ExtendWith(MockitoExtension::class)
class ResearchControllerTest {

    @Mock
    private lateinit var researchSubjectService: ResearchSubjectService

    @InjectMocks
    private lateinit var researchController: ResearchController

    private val trialAdmin = user(998L, UserRole.TRIAL_ADMIN)
    private val headCounsellor = user(999L, UserRole.HEAD_COUNSELLOR)
    private val teacher = user(10L, UserRole.TEACHER)
    private val student = user(1L, UserRole.STUDENT)

    @BeforeEach
    fun setUp() {
        // no-op; per-test stubbing
    }

    private fun user(id: Long, role: UserRole) = User(
        id = id, name = "User $id", email = EmailAddress("u$id@univ.edu.cn"),
        avatarUrl = URI("http://x"), role = role, status = AccountStatus.ACTIVE
    )

    private fun sampleDto() = ResearchSubjectDto(
        studyCode = "SUB-ABC123", aliasDisplay = "S-001",
        active = true, enrolledAt = Instant.now(), note = null
    )

    @Test
    fun `Given trial admin, When enroll, Then returns CREATED with alias-only dto`() {
        val request = ResearchEnrollRequest(studentId = 42L)
        `when`(researchSubjectService.enroll(eq(42L), eq(null))).thenReturn(sampleDto())

        val response = researchController.enroll(request, trialAdmin)

        assertEquals(201, response.statusCode.value())
        assertEquals("S-001", response.body?.aliasDisplay)
    }

    @Test
    fun `Given student role, When enroll, Then forbidden`() {
        assertThrows(ForbiddenException::class.java) {
            researchController.enroll(ResearchEnrollRequest(studentId = 42L), student)
        }
        verify(researchSubjectService, never()).enroll(org.mockito.kotlin.any(), org.mockito.kotlin.any())
    }

    @Test
    fun `Given null user, When listSubjects, Then forbidden (no public exposure)`() {
        assertThrows(ForbiddenException::class.java) {
            researchController.listSubjects(null)
        }
        verify(researchSubjectService, never()).listSubjects()
    }

    @Test
    fun `Given teacher, When listSubjects, Then alias-only list returned`() {
        `when`(researchSubjectService.listSubjects()).thenReturn(listOf(sampleDto()))

        val response = researchController.listSubjects(teacher)

        assertEquals(200, response.statusCode.value())
        assertEquals(1, response.body?.size)
        // alias-only: no studentId in payload
        val jsonFields = response.body?.firstOrNull()?.let { it.javaClass.declaredFields.map { f -> f.name } } ?: emptyList()
        org.junit.jupiter.api.Assertions.assertFalse(jsonFields.any { it.contains("student", ignoreCase = true) })
    }

    @Test
    fun `Given head counsellor, When resolve, Then returns studentId`() {
        `when`(researchSubjectService.resolveToStudent(eq("SUB-ABC123"), eq(headCounsellor))).thenReturn(42L)

        val response = researchController.resolve("SUB-ABC123", headCounsellor)

        assertEquals(200, response.statusCode.value())
        assertEquals(42L, response.body?.studentId)
    }

    @Test
    fun `Given teacher, When resolve, Then forbidden and service not invoked`() {
        assertThrows(ForbiddenException::class.java) {
            researchController.resolve("SUB-ABC123", teacher)
        }
        verify(researchSubjectService, never()).resolveToStudent(org.mockito.kotlin.any(), org.mockito.kotlin.any())
    }
}
