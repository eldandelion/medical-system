package com.medicalsystem.backend.controller

import com.medicalsystem.backend.dto.ResearchEnrollRequest
import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.UnauthorizedException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.service.ResearchSubjectService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.InjectMocks
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.ArgumentMatchers.nullable
import org.mockito.kotlin.any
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
    private val doctor = user(20L, UserRole.DOCTOR)
    private val systemAdmin = user(30L, UserRole.SYSTEM_ADMIN)
    private val student = user(1L, UserRole.STUDENT)

    @BeforeEach
    fun setUp() {
        // no-op; per-test stubbing
    }

    private fun user(id: Long, role: UserRole) = User(
        id = id,
        name = "User $id",
        email = EmailAddress("u$id@univ.edu.cn"),
        avatarUrl = URI("http://x"),
        role = role,
        status = AccountStatus.ACTIVE
    )

    private fun sampleDto() = ResearchSubjectDto(
        studyCode = "SUB-ABC123",
        aliasDisplay = "S-001",
        active = true,
        enrolledAt = Instant.now(),
        note = null
    )

    // ---------- enroll ----------

    @Test
    fun `Given null user, When enroll, Then unauthorized`() {
        val ex = assertThrows(UnauthorizedException::class.java) {
            researchController.enroll(ResearchEnrollRequest(studentId = 42L), null)
        }
        assertEquals(ResearchSubjectService.ERROR_UNAUTHORIZED, ex.message)
        verify(researchSubjectService, never()).enroll(any(), nullable(String::class.java))
    }

    @Test
    fun `Given trial admin, When enroll, Then returns CREATED with alias-only dto`() {
        val request = ResearchEnrollRequest(studentId = 42L)
        `when`(researchSubjectService.enroll(eq(42L), eq(null))).thenReturn(sampleDto())

        val response = researchController.enroll(request, trialAdmin)

        assertEquals(201, response.statusCode.value())
        assertEquals("S-001", response.body?.aliasDisplay)
    }

    @Test
    fun `Given head counsellor, When enroll, Then returns CREATED`() {
        val request = ResearchEnrollRequest(studentId = 42L, note = "cohort-a")
        `when`(researchSubjectService.enroll(eq(42L), eq("cohort-a"))).thenReturn(sampleDto())

        val response = researchController.enroll(request, headCounsellor)

        assertEquals(201, response.statusCode.value())
    }

    @Test
    fun `Given non-enroll roles (student, teacher, doctor, system admin), When enroll, Then forbidden`() {
        listOf(student, teacher, doctor, systemAdmin).forEach { actor ->
            val ex = assertThrows(ForbiddenException::class.java) {
                researchController.enroll(ResearchEnrollRequest(studentId = 42L), actor)
            }
            assertEquals(ResearchSubjectService.ERROR_ACCESS_DENIED, ex.message)
        }
        verify(researchSubjectService, never()).enroll(any(), nullable(String::class.java))
    }

    // ---------- listSubjects ----------

    @Test
    fun `Given null user, When listSubjects, Then unauthorized`() {
        val ex = assertThrows(UnauthorizedException::class.java) {
            researchController.listSubjects(null)
        }
        assertEquals(ResearchSubjectService.ERROR_UNAUTHORIZED, ex.message)
        verify(researchSubjectService, never()).listSubjects()
    }

    @Test
    fun `Given teacher, When listSubjects, Then alias-only list returned`() {
        `when`(researchSubjectService.listSubjects()).thenReturn(listOf(sampleDto()))

        val response = researchController.listSubjects(teacher)

        assertEquals(200, response.statusCode.value())
        assertEquals(1, response.body?.size)
        val jsonFields = response.body?.firstOrNull()?.javaClass?.declaredFields?.map { it.name } ?: emptyList()
        assertFalse(jsonFields.any { it.contains("student", ignoreCase = true) })
    }

    @Test
    fun `Given excluded roles (student, doctor, system admin), When listSubjects, Then forbidden`() {
        listOf(student, doctor, systemAdmin).forEach { actor ->
            val ex = assertThrows(ForbiddenException::class.java) {
                researchController.listSubjects(actor)
            }
            assertEquals(ResearchSubjectService.ERROR_ACCESS_DENIED, ex.message)
        }
        verify(researchSubjectService, never()).listSubjects()
    }

    // ---------- resolve ----------

    @Test
    fun `Given null user, When resolve, Then unauthorized`() {
        val ex = assertThrows(UnauthorizedException::class.java) {
            researchController.resolve("SUB-ABC123", null)
        }
        assertEquals(ResearchSubjectService.ERROR_UNAUTHORIZED, ex.message)
        verify(researchSubjectService, never()).resolveToStudent(any(), any())
    }

    @Test
    fun `Given head counsellor and lowercase studyCode with whitespace, When resolve, Then normalizes and returns studentId`() {
        `when`(researchSubjectService.resolveToStudent(eq("SUB-ABC123"), eq(headCounsellor))).thenReturn(42L)

        val response = researchController.resolve("  sub-abc123 ", headCounsellor)

        assertEquals(200, response.statusCode.value())
        assertEquals("SUB-ABC123", response.body?.studyCode)
        assertEquals(42L, response.body?.studentId)
    }

    @Test
    fun `Given non-resolve roles (teacher, student, doctor, system admin), When resolve, Then forbidden and service not invoked`() {
        listOf(teacher, student, doctor, systemAdmin).forEach { actor ->
            val ex = assertThrows(ForbiddenException::class.java) {
                researchController.resolve("SUB-ABC123", actor)
            }
            assertEquals(ResearchSubjectService.ERROR_ACCESS_DENIED, ex.message)
        }
        verify(researchSubjectService, never()).resolveToStudent(any(), any())
    }
}
