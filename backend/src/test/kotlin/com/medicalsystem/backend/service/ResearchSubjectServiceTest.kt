package com.medicalsystem.backend.service

import com.medicalsystem.backend.dto.ResearchSubjectDto
import com.medicalsystem.backend.entity.ResearchAccessAuditEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.model.AccountStatus
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.model.User
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.ArgumentMatchers.nullable
import org.mockito.kotlin.any
import org.mockito.kotlin.eq
import org.mockito.kotlin.isNull
import org.mockito.kotlin.never
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.TransactionStatus
import org.springframework.transaction.support.SimpleTransactionStatus
import java.net.URI
import java.time.Instant

@ExtendWith(MockitoExtension::class)
class ResearchSubjectServiceTest {

    @Mock
    private lateinit var subjectRepository: ResearchSubjectRepository

    @Mock
    private lateinit var identityMapRepository: ResearchIdentityMapRepository

    @Mock
    private lateinit var studentRepository: StudentJpaRepository

    @Mock
    private lateinit var auditService: ResearchAccessAuditService

    private val transactionManager = object : PlatformTransactionManager {
        override fun getTransaction(definition: TransactionDefinition?): TransactionStatus = SimpleTransactionStatus()
        override fun commit(status: TransactionStatus) {}
        override fun rollback(status: TransactionStatus) {}
    }

    private lateinit var service: ResearchSubjectService

    private val headCounsellor = user(999L, UserRole.HEAD_COUNSELLOR)
    private val trialAdmin = user(998L, UserRole.TRIAL_ADMIN)
    private val teacher = user(10L, UserRole.TEACHER)
    private val doctor = user(20L, UserRole.DOCTOR)
    private val systemAdmin = user(30L, UserRole.SYSTEM_ADMIN)
    private val student = user(1L, UserRole.STUDENT)

    @BeforeEach
    fun setUp() {
        service = ResearchSubjectService(
            subjectRepository,
            identityMapRepository,
            studentRepository,
            auditService,
            transactionManager
        )
    }

    private fun user(id: Long, role: UserRole) = User(
        id = id,
        name = "User $id",
        email = EmailAddress("u$id@univ.edu.cn"),
        avatarUrl = URI("http://x"),
        role = role,
        status = AccountStatus.ACTIVE
    )

    private fun subject(id: Long, studyCode: String, aliasSeq: Int, alias: String) =
        ResearchSubjectEntity(
            id = id,
            studyCode = studyCode,
            aliasSeq = aliasSeq,
            aliasDisplay = alias,
            active = true,
            enrolledAt = Instant.now(),
            note = null
        )

    private fun dummyAudit(
        operatorId: Long,
        operation: ResearchAuditOperation,
        studyCode: String?,
        targetStudentId: Long?,
        found: Boolean
    ) = ResearchAccessAuditEntity(
        id = 1L,
        operatorId = operatorId,
        operation = operation,
        studyCode = studyCode,
        targetStudentId = targetStudentId,
        found = found
    )

    // ---------- enroll ----------

    @Test
    fun `Given nonexistent student, When enroll, Then throws NotFoundException`() {
        `when`(studentRepository.existsById(404L)).thenReturn(false)

        val ex = assertThrows(NotFoundException::class.java) {
            service.enroll(404L)
        }
        assertEquals(ResearchSubjectService.ERROR_STUDENT_NOT_FOUND, ex.message)
        verify(subjectRepository, never()).saveAndFlush(any())
        verify(identityMapRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `Given new student, When enroll, Then assigns next alias via maxAliasSeq and creates identity map row`() {
        `when`(studentRepository.existsById(42L)).thenReturn(true)
        `when`(identityMapRepository.findByStudentId(42L)).thenReturn(null)
        `when`(subjectRepository.findMaxAliasSeq()).thenReturn(2)
        `when`(subjectRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchSubjectEntity>(0) }
        `when`(identityMapRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchIdentityMapEntity>(0) }

        val dto = service.enroll(42L)

        assertEquals("S-003", dto.aliasDisplay)
        assertTrue(dto.studyCode.startsWith("SUB-"))
        verify(identityMapRepository).saveAndFlush(any())
    }

    @Test
    fun `Given S-009 and S-999 boundaries, When enroll, Then formats S-010 and S-1000 properly`() {
        `when`(studentRepository.existsById(9L)).thenReturn(true)
        `when`(studentRepository.existsById(999L)).thenReturn(true)
        `when`(identityMapRepository.findByStudentId(any())).thenReturn(null)
        `when`(subjectRepository.findMaxAliasSeq()).thenReturn(9, 999)
        `when`(subjectRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchSubjectEntity>(0) }
        `when`(identityMapRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchIdentityMapEntity>(0) }

        val tenth = service.enroll(9L)
        val thousandth = service.enroll(999L)

        assertEquals("S-010", tenth.aliasDisplay)
        assertEquals("S-1000", thousandth.aliasDisplay)
    }

    @Test
    fun `Given student already enrolled, When enroll again, Then idempotent with existing alias`() {
        `when`(studentRepository.existsById(42L)).thenReturn(true)
        val existingMap = ResearchIdentityMapEntity(id = 5L, studyCode = "SUB-EXIST", studentId = 42L)
        `when`(identityMapRepository.findByStudentId(42L)).thenReturn(existingMap)
        `when`(subjectRepository.findByStudyCode("SUB-EXIST")).thenReturn(subject(9L, "SUB-EXIST", 1, "S-001"))

        val dto = service.enroll(42L)

        assertEquals("S-001", dto.aliasDisplay)
        assertEquals("SUB-EXIST", dto.studyCode)
        verify(subjectRepository, never()).saveAndFlush(any())
        verify(identityMapRepository, never()).saveAndFlush(any())
    }

    @Test
    fun `Given empty table, When enroll, Then alias sequence starts at S-001`() {
        `when`(studentRepository.existsById(1L)).thenReturn(true)
        `when`(identityMapRepository.findByStudentId(1L)).thenReturn(null)
        `when`(subjectRepository.findMaxAliasSeq()).thenReturn(0)
        `when`(subjectRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchSubjectEntity>(0) }
        `when`(identityMapRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchIdentityMapEntity>(0) }

        val dto = service.enroll(1L)

        assertEquals("S-001", dto.aliasDisplay)
    }

    @Test
    fun `Given alias sequence race, When enroll hits DataIntegrityViolationException, Then retries and succeeds`() {
        `when`(studentRepository.existsById(55L)).thenReturn(true)
        `when`(identityMapRepository.findByStudentId(55L)).thenReturn(null)
        `when`(subjectRepository.findMaxAliasSeq()).thenReturn(4, 5)
        `when`(subjectRepository.saveAndFlush(any()))
            .thenThrow(DataIntegrityViolationException("duplicate alias_seq"))
            .thenAnswer { it.getArgument<ResearchSubjectEntity>(0) }
        `when`(identityMapRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchIdentityMapEntity>(0) }

        val dto = service.enroll(55L)

        assertEquals("S-006", dto.aliasDisplay)
        verify(subjectRepository, times(2)).saveAndFlush(any())
    }

    @Test
    fun `Given concurrent same-student race, When enroll hits DataIntegrityViolationException, Then returns existing idempotently`() {
        val existingMap = ResearchIdentityMapEntity(id = 7L, studyCode = "SUB-RACE", studentId = 77L)
        `when`(studentRepository.existsById(77L)).thenReturn(true)
        `when`(identityMapRepository.findByStudentId(77L))
            .thenReturn(null) // fast-path
            .thenReturn(null) // inside enroll attempt
            .thenReturn(existingMap) // recovery re-read after DataIntegrityViolationException
        `when`(subjectRepository.findMaxAliasSeq()).thenReturn(0)
        `when`(subjectRepository.saveAndFlush(any())).thenAnswer { it.getArgument<ResearchSubjectEntity>(0) }
        `when`(identityMapRepository.saveAndFlush(any())).thenThrow(DataIntegrityViolationException("duplicate student_id"))
        `when`(subjectRepository.findByStudyCode("SUB-RACE")).thenReturn(subject(7L, "SUB-RACE", 1, "S-001"))

        val dto = service.enroll(77L)

        assertEquals("SUB-RACE", dto.studyCode)
        assertEquals("S-001", dto.aliasDisplay)
    }

    @Test
    fun `Given repeated collisions exhausting retries, When enroll, Then throws ConflictException instead of 500`() {
        `when`(studentRepository.existsById(88L)).thenReturn(true)
        `when`(identityMapRepository.findByStudentId(88L)).thenReturn(null)
        `when`(subjectRepository.findMaxAliasSeq()).thenReturn(1)
        `when`(subjectRepository.saveAndFlush(any())).thenThrow(DataIntegrityViolationException("conflict"))

        val ex = assertThrows(ConflictException::class.java) {
            service.enroll(88L)
        }
        assertEquals(ResearchSubjectService.ERROR_ENROLL_CONFLICT, ex.message)
    }

    // ---------- resolveToStudent ----------

    @Test
    fun `Given authorized user and valid studyCode with whitespace and lowercase, When resolveToStudent, Then normalizes and writes hit audit`() {
        val map = ResearchIdentityMapEntity(id = 1L, studyCode = "SUB-EXIST", studentId = 42L)
        `when`(identityMapRepository.findByStudyCode("SUB-EXIST")).thenReturn(map)
        `when`(auditService.record(any(), any(), nullable(String::class.java), nullable(Long::class.javaObjectType), any())).thenReturn(
            dummyAudit(headCounsellor.id, ResearchAuditOperation.RESOLVE_TO_STUDENT, "SUB-EXIST", 42L, true)
        )

        val studentId = service.resolveToStudent("  sub-exist ", headCounsellor)

        assertEquals(42L, studentId)
        verify(auditService).record(
            operatorId = eq(headCounsellor.id),
            operation = eq(ResearchAuditOperation.RESOLVE_TO_STUDENT),
            studyCode = eq("SUB-EXIST"),
            targetStudentId = eq(42L),
            found = eq(true)
        )
    }

    @Test
    fun `Given excluded roles (teacher, student, doctor, system admin), When resolveToStudent, Then forbidden and no audit written`() {
        listOf(teacher, student, doctor, systemAdmin).forEach { actor ->
            val ex = assertThrows(ForbiddenException::class.java) {
                service.resolveToStudent("SUB-EXIST", actor)
            }
            assertEquals(ResearchSubjectService.ERROR_ACCESS_DENIED, ex.message)
        }
        verify(auditService, never()).record(any(), any(), nullable(String::class.java), nullable(Long::class.javaObjectType), any())
    }

    @Test
    fun `Given trial admin and unknown studyCode, When resolveToStudent, Then records miss audit and throws NotFoundException`() {
        `when`(identityMapRepository.findByStudyCode("SUB-GHOST")).thenReturn(null)
        `when`(auditService.record(any(), any(), nullable(String::class.java), nullable(Long::class.javaObjectType), any())).thenReturn(
            dummyAudit(trialAdmin.id, ResearchAuditOperation.RESOLVE_TO_STUDENT, "SUB-GHOST", null, false)
        )

        val ex = assertThrows(NotFoundException::class.java) {
            service.resolveToStudent(" sub-ghost ", trialAdmin)
        }
        assertEquals(ResearchSubjectService.ERROR_RESEARCH_SUBJECT_NOT_FOUND, ex.message)
        verify(auditService).record(
            operatorId = eq(trialAdmin.id),
            operation = eq(ResearchAuditOperation.RESOLVE_TO_STUDENT),
            studyCode = eq("SUB-GHOST"),
            targetStudentId = isNull(),
            found = eq(false)
        )
    }

    // ---------- resolveToAlias ----------

    @Test
    fun `Given enrolled student, When resolveToAlias, Then returns alias and writes hit audit`() {
        val map = ResearchIdentityMapEntity(id = 1L, studyCode = "SUB-EXIST", studentId = 42L)
        `when`(identityMapRepository.findByStudentId(42L)).thenReturn(map)
        `when`(subjectRepository.findByStudyCode("SUB-EXIST")).thenReturn(subject(9L, "SUB-EXIST", 1, "S-001"))
        `when`(auditService.record(any(), any(), nullable(String::class.java), nullable(Long::class.javaObjectType), any())).thenReturn(
            dummyAudit(trialAdmin.id, ResearchAuditOperation.RESOLVE_TO_ALIAS, "SUB-EXIST", 42L, true)
        )

        val dto = service.resolveToAlias(42L, trialAdmin)

        assertEquals("S-001", dto.aliasDisplay)
        verify(auditService).record(
            operatorId = eq(trialAdmin.id),
            operation = eq(ResearchAuditOperation.RESOLVE_TO_ALIAS),
            studyCode = eq("SUB-EXIST"),
            targetStudentId = eq(42L),
            found = eq(true)
        )
    }

    @Test
    fun `Given unenrolled student, When resolveToAlias, Then writes miss audit and throws NotFoundException`() {
        `when`(identityMapRepository.findByStudentId(999L)).thenReturn(null)
        `when`(auditService.record(any(), any(), nullable(String::class.java), nullable(Long::class.javaObjectType), any())).thenReturn(
            dummyAudit(headCounsellor.id, ResearchAuditOperation.RESOLVE_TO_ALIAS, null, 999L, false)
        )

        val ex = assertThrows(NotFoundException::class.java) {
            service.resolveToAlias(999L, headCounsellor)
        }
        assertEquals(ResearchSubjectService.ERROR_RESEARCH_SUBJECT_NOT_FOUND, ex.message)
        verify(auditService).record(
            operatorId = eq(headCounsellor.id),
            operation = eq(ResearchAuditOperation.RESOLVE_TO_ALIAS),
            studyCode = isNull(),
            targetStudentId = eq(999L),
            found = eq(false)
        )
    }

    @Test
    fun `Given excluded roles, When resolveToAlias, Then forbidden and no audit written`() {
        listOf(teacher, student, doctor, systemAdmin).forEach { actor ->
            assertThrows(ForbiddenException::class.java) {
                service.resolveToAlias(42L, actor)
            }
        }
        verify(auditService, never()).record(any(), any(), nullable(String::class.java), nullable(Long::class.javaObjectType), any())
    }

    // ---------- alias-only listing ----------

    @Test
    fun `Given subjects across S-009, S-010, S-999, S-1000, When listSubjects, Then returns numeric aliasSeq order and leaks no studentId`() {
        `when`(subjectRepository.findAllByOrderByAliasSeqAsc()).thenReturn(
            listOf(
                subject(1L, "SUB-9", 9, "S-009"),
                subject(2L, "SUB-10", 10, "S-010"),
                subject(3L, "SUB-999", 999, "S-999"),
                subject(4L, "SUB-1000", 1000, "S-1000")
            )
        )

        val list = service.listSubjects()

        assertEquals(listOf("S-009", "S-010", "S-999", "S-1000"), list.map { it.aliasDisplay })
        val fields = ResearchSubjectDto::class.java.declaredFields.map { it.name }
        assertFalse(fields.any { it.contains("student", ignoreCase = true) })
        assertNull(list.first().note)
    }
}
