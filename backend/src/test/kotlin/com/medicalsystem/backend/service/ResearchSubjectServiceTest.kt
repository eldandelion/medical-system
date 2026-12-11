package com.medicalsystem.backend.service

import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.ResearchAccessAuditRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.ArgumentCaptor
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.verify
import java.net.URI
import java.time.Instant

@ExtendWith(MockitoExtension::class)
class ResearchSubjectServiceTest {

    @Mock
    private lateinit var subjectRepository: ResearchSubjectRepository

    @Mock
    private lateinit var identityMapRepository: ResearchIdentityMapRepository

    @Mock
    private lateinit var auditRepository: ResearchAccessAuditRepository

    private lateinit var service: ResearchSubjectService

    private val headCounsellor = user(999L, UserRole.HEAD_COUNSELLOR)
    private val trialAdmin = user(998L, UserRole.TRIAL_ADMIN)
    private val teacher = user(10L, UserRole.TEACHER)
    private val student = user(1L, UserRole.STUDENT)

    @BeforeEach
    fun setUp() {
        service = ResearchSubjectService(subjectRepository, identityMapRepository, auditRepository)
    }

    private fun user(id: Long, role: UserRole) = User(
        id = id, name = "User $id", email = EmailAddress("u$id@univ.edu.cn"),
        avatarUrl = URI("http://x"), role = role, status = AccountStatus.ACTIVE
    )

    private fun subject(id: Long, studyCode: String, alias: String) =
        com.medicalsystem.backend.entity.ResearchSubjectEntity(
            id = id, studyCode = studyCode, aliasDisplay = alias,
            active = true, enrolledAt = Instant.now(), note = null
        )

    // ---------- enroll ----------

    @Test
    fun `Given new student, When enroll, Then assigns next alias and creates identity map row`() {
        `when`(identityMapRepository.findByStudentId(42L)).thenReturn(null)
        `when`(subjectRepository.findAllByOrderByAliasDisplayAsc()).thenReturn(
            listOf(subject(1L, "SUB-A", "S-001"), subject(2L, "SUB-B", "S-002"))
        )
        `when`(subjectRepository.save(any())).thenAnswer { it.getArgument<com.medicalsystem.backend.entity.ResearchSubjectEntity>(0) }

        val dto = service.enroll(42L)

        assertEquals("S-003", dto.aliasDisplay)
        assertTrue(dto.studyCode.startsWith("SUB-"))
        verify(identityMapRepository).save(any())
    }

    @Test
    fun `Given student already enrolled, When enroll again, Then idempotent with existing alias`() {
        val existingMap = com.medicalsystem.backend.entity.ResearchIdentityMapEntity(id = 5L, studyCode = "SUB-EXIST", studentId = 42L)
        `when`(identityMapRepository.findByStudentId(42L)).thenReturn(existingMap)
        `when`(subjectRepository.findByStudyCode("SUB-EXIST")).thenReturn(subject(9L, "SUB-EXIST", "S-001"))

        val dto = service.enroll(42L)

        assertEquals("S-001", dto.aliasDisplay)
        assertEquals("SUB-EXIST", dto.studyCode)
        verify(subjectRepository, org.mockito.kotlin.never()).save(any())
        verify(identityMapRepository, org.mockito.kotlin.never()).save(any())
    }

    @Test
    fun `Given empty table, When enroll, Then alias sequence starts at S-001`() {
        `when`(identityMapRepository.findByStudentId(1L)).thenReturn(null)
        `when`(subjectRepository.findAllByOrderByAliasDisplayAsc()).thenReturn(emptyList())
        `when`(subjectRepository.save(any())).thenAnswer { it.getArgument<com.medicalsystem.backend.entity.ResearchSubjectEntity>(0) }

        val dto = service.enroll(1L)

        assertEquals("S-001", dto.aliasDisplay)
    }

    // ---------- resolveToStudent ----------

    @Test
    fun `Given authorized user and valid studyCode, When resolveToStudent, Then returns studentId and writes audit`() {
        val map = com.medicalsystem.backend.entity.ResearchIdentityMapEntity(id = 1L, studyCode = "SUB-EXIST", studentId = 42L)
        `when`(identityMapRepository.findByStudyCode("SUB-EXIST")).thenReturn(map)

        val studentId = service.resolveToStudent("SUB-EXIST", headCounsellor)

        assertEquals(42L, studentId)
        val captor: ArgumentCaptor<com.medicalsystem.backend.entity.ResearchAccessAuditEntity> =
            ArgumentCaptor.forClass(com.medicalsystem.backend.entity.ResearchAccessAuditEntity::class.java)
        verify(auditRepository).save(captor.capture())
        assertEquals("SUB-EXIST", captor.value.studyCode)
        assertEquals(headCounsellor.id, captor.value.operatorId)
        assertEquals("RESOLVE_TO_STUDENT", captor.value.operation)
    }

    @Test
    fun `Given teacher role, When resolveToStudent, Then forbidden and no audit written`() {
        assertThrows(ForbiddenException::class.java) {
            service.resolveToStudent("SUB-EXIST", teacher)
        }
        verify(auditRepository, org.mockito.kotlin.never()).save(any())
    }

    @Test
    fun `Given student role, When resolveToStudent, Then forbidden`() {
        assertThrows(ForbiddenException::class.java) {
            service.resolveToStudent("SUB-EXIST", student)
        }
    }

    @Test
    fun `Given trial admin and unknown studyCode, When resolveToStudent, Then not found`() {
        `when`(identityMapRepository.findByStudyCode("SUB-GHOST")).thenReturn(null)
        assertThrows(NotFoundException::class.java) {
            service.resolveToStudent("SUB-GHOST", trialAdmin)
        }
    }

    // ---------- resolveToAlias ----------

    @Test
    fun `Given enrolled student, When resolveToAlias, Then returns alias for studyCode`() {
        val map = com.medicalsystem.backend.entity.ResearchIdentityMapEntity(id = 1L, studyCode = "SUB-EXIST", studentId = 42L)
        `when`(identityMapRepository.findByStudentId(42L)).thenReturn(map)
        `when`(subjectRepository.findByStudyCode("SUB-EXIST")).thenReturn(subject(9L, "SUB-EXIST", "S-001"))

        val dto = service.resolveToAlias(42L, trialAdmin)

        assertEquals("S-001", dto.aliasDisplay)
    }

    // ---------- alias-only listing ----------

    @Test
    fun `Given subjects, When listSubjects, Then alias-only view leaks no studentId`() {
        `when`(subjectRepository.findAllByOrderByAliasDisplayAsc()).thenReturn(
            listOf(subject(1L, "SUB-A", "S-001"))
        )

        val list = service.listSubjects()

        assertEquals(1, list.size)
        val dto = list[0]
        // DTO is alias-only: no studentId field exists; reflection guards against future leakage.
        val fields = com.medicalsystem.backend.dto.ResearchSubjectDto::class.java.declaredFields.map { it.name }
        assertFalse(fields.any { it.contains("student", ignoreCase = true) })
        assertEquals("S-001", dto.aliasDisplay)
        assertNull(dto.note)
    }
}
