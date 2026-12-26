package com.medicalsystem.backend.service

import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.CollegeEntity
import com.medicalsystem.backend.entity.DegreeLevelEntity
import com.medicalsystem.backend.entity.MajorEntity
import com.medicalsystem.backend.entity.ResearchIdentityMapEntity
import com.medicalsystem.backend.entity.ResearchSubjectEntity
import com.medicalsystem.backend.entity.StudentDemographicsEntity
import com.medicalsystem.backend.entity.StudentEntity
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.model.EmailAddress
import com.medicalsystem.backend.model.Gender
import com.medicalsystem.backend.model.ResearchAuditOperation
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.model.UserRole
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.ResearchIdentityMapRepository
import com.medicalsystem.backend.repository.ResearchSubjectRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.eq
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@ExtendWith(MockitoExtension::class)
class TrialIdentityMapExportServiceTest {

    @Mock private lateinit var candidateRepository: TrialCandidateJpaRepository
    @Mock private lateinit var trialEnrollmentRepository: TrialEnrollmentJpaRepository
    @Mock private lateinit var researchSubjectRepository: ResearchSubjectRepository
    @Mock private lateinit var researchIdentityMapRepository: ResearchIdentityMapRepository
    @Mock private lateinit var behavioralTaskRepository: BehavioralTaskJpaRepository
    @Mock private lateinit var studentJpaRepository: StudentJpaRepository
    @Mock private lateinit var userJpaRepository: UserJpaRepository
    @Mock private lateinit var researchAccessAuditService: ResearchAccessAuditService

    private val fixedClock = Clock.fixed(Instant.parse("2026-12-27T02:00:00Z"), ZoneOffset.UTC)
    private lateinit var service: TrialIdentityMapExportService

    @BeforeEach
    fun setUp() {
        service = TrialIdentityMapExportService(
            candidateRepository = candidateRepository,
            trialEnrollmentRepository = trialEnrollmentRepository,
            researchSubjectRepository = researchSubjectRepository,
            researchIdentityMapRepository = researchIdentityMapRepository,
            behavioralTaskRepository = behavioralTaskRepository,
            studentJpaRepository = studentJpaRepository,
            userJpaRepository = userJpaRepository,
            researchAccessAuditService = researchAccessAuditService,
            clock = fixedClock
        )
    }

    @Test
    fun `exportJson returns joined identity mapping rows and records audit log`() {
        val college = CollegeEntity(id = 1L, name = "计算机学院")
        val major = MajorEntity(id = 2L, name = "软件工程", college = college)
        val degree = DegreeLevelEntity(id = 3L, name = "本科")
        val demographics = StudentDemographicsEntity(
            gender = Gender.FEMALE,
            contactNumber = "13800001111",
            email = "alice@edu.cn",
            idCardNumber = "110101200001011234",
            homeAddress = "Private Home Address",
            emergencyContactName = "Emergency Parent",
            emergencyContactPhone = "13900009999"
        )
        val student = StudentEntity(
            id = 101L,
            studentNumber = "20230001",
            name = "张三",
            major = major,
            enrollmentDate = LocalDate.of(2023, 9, 1),
            demographics = demographics,
            degreeLevel = degree
        )
        val user = UserEntity(
            id = 101L,
            name = "张三",
            role = UserRole.STUDENT,
            email = EmailAddress("alice.user@edu.cn"),
            phone = "13811112222",
            passwordHash = "hashed-secret"
        )

        val subject = ResearchSubjectEntity(
            studyCode = "SUB-AAA111",
            aliasSeq = 1,
            aliasDisplay = "S-001",
            active = true
        )
        val identityMap = ResearchIdentityMapEntity(
            studyCode = "SUB-AAA111",
            studentId = 101L
        )
        val candidate = TrialCandidateEntity(
            studentId = 101L,
            studyCode = "SUB-AAA111",
            aliasDisplay = "S-001",
            status = TrialCandidateStatus.ACTIVE,
            trialArm = TrialArm.MIST,
            transferOrder = "AB"
        )
        val enrollment = TrialEnrollmentEntity(
            studentId = 101L,
            studyCode = "SUB-AAA111",
            trialArm = TrialArm.MIST,
            startDate = LocalDate.of(2026, 12, 1),
            active = true
        )
        val baselineTask = BehavioralTaskEntity(
            blindToken = "BLIND-BASE-01",
            studentId = 101L,
            studyCode = "SUB-AAA111",
            trialArm = TrialArm.MIST,
            timepoint = BehavioralTaskTimepoint.BASELINE,
            scenarioCode = "A",
            turn1UserText = "你好",
            turn1NpcReply = "你好，有什么事吗？"
        )
        val endpointTask = BehavioralTaskEntity(
            blindToken = "BLIND-END-01",
            studentId = 101L,
            studyCode = "SUB-AAA111",
            trialArm = TrialArm.MIST,
            timepoint = BehavioralTaskTimepoint.ENDPOINT,
            scenarioCode = "B",
            turn1UserText = "你好",
            turn1NpcReply = "请问？"
        )

        whenever(researchSubjectRepository.findAll()).thenReturn(listOf(subject))
        whenever(researchIdentityMapRepository.findAll()).thenReturn(listOf(identityMap))
        whenever(candidateRepository.findAll()).thenReturn(listOf(candidate))
        whenever(trialEnrollmentRepository.findAll()).thenReturn(listOf(enrollment))
        whenever(behavioralTaskRepository.findAll()).thenReturn(listOf(baselineTask, endpointTask))
        whenever(studentJpaRepository.findAllWithIdentityByIdIn(any())).thenReturn(listOf(student))
        whenever(userJpaRepository.findAllById(any())).thenReturn(listOf(user))

        val payload = service.exportJson(operatorId = 77L)

        assertEquals(1, payload.totalRows)
        val row = payload.rows.single()
        assertEquals("SUB-AAA111", row.studyCode)
        assertEquals("S-001", row.aliasDisplay)
        assertEquals(true, row.active)
        assertEquals("ACTIVE", row.status)
        assertEquals("MIST", row.trialArm)
        assertEquals("AB", row.transferOrder)
        assertEquals("BLIND-BASE-01", row.baselineBlindToken)
        assertEquals("BLIND-END-01", row.endpointBlindToken)
        assertEquals(101L, row.studentId)
        assertEquals("20230001", row.studentNumber)
        assertEquals("张三", row.studentName)
        assertEquals("FEMALE", row.gender)
        assertEquals("计算机学院", row.college)
        assertEquals("软件工程", row.major)
        assertEquals("本科", row.degreeLevel)
        assertEquals("13811112222", row.phone)
        assertEquals("alice.user@edu.cn", row.email)

        verify(researchAccessAuditService).record(
            operatorId = eq(77L),
            operation = eq(ResearchAuditOperation.EXPORT_IDENTITY_MAP),
            studyCode = eq(null),
            targetStudentId = eq(null),
            found = eq(true)
        )
    }

    @Test
    fun `exportCsv includes UTF-8 BOM, neutralizes formulas, omits ultra-sensitive fields, and audits empty export`() {
        val college = CollegeEntity(id = 1L, name = "=CMD|' /C calc'!A0")
        val major = MajorEntity(id = 2L, name = "Math", college = college)
        val student = StudentEntity(
            id = 202L,
            studentNumber = "20230002",
            name = "+HYPERLINK(\"http://evil\")",
            major = major,
            enrollmentDate = LocalDate.of(2023, 9, 1),
            demographics = StudentDemographicsEntity(
                idCardNumber = "SECRET_ID_CARD",
                homeAddress = "SECRET_ADDRESS",
                emergencyContactName = "SECRET_CONTACT",
                emergencyContactPhone = "SECRET_PHONE"
            )
        )
        whenever(researchSubjectRepository.findAll()).thenReturn(listOf(
            ResearchSubjectEntity(studyCode = "SUB-BBB222", aliasSeq = 2, aliasDisplay = "S-002", active = true)
        ))
        whenever(researchIdentityMapRepository.findAll()).thenReturn(listOf(
            ResearchIdentityMapEntity(studyCode = "SUB-BBB222", studentId = 202L)
        ))
        whenever(candidateRepository.findAll()).thenReturn(emptyList())
        whenever(trialEnrollmentRepository.findAll()).thenReturn(emptyList())
        whenever(behavioralTaskRepository.findAll()).thenReturn(emptyList())
        whenever(studentJpaRepository.findAllWithIdentityByIdIn(any())).thenReturn(listOf(student))
        whenever(userJpaRepository.findAllById(any())).thenReturn(emptyList())

        val csv = service.exportCsv(operatorId = 88L)

        assertTrue(csv.startsWith("\uFEFFstudyCode,aliasDisplay,active,status,trialArm,transferOrder,baselineBlindToken,endpointBlindToken,studentId,studentNumber,studentName,gender,college,major,degreeLevel,phone,email\r\n"))
        assertTrue(csv.contains("'=CMD|' /C calc'!A0"))
        assertTrue(csv.contains("'+HYPERLINK(\"\"http://evil\"\")"))
        assertFalse(csv.contains("SECRET_ID_CARD"))
        assertFalse(csv.contains("SECRET_ADDRESS"))
        assertFalse(csv.contains("SECRET_CONTACT"))
        assertFalse(csv.contains("SECRET_PHONE"))
        verify(researchAccessAuditService).record(
            operatorId = eq(88L),
            operation = eq(ResearchAuditOperation.EXPORT_IDENTITY_MAP),
            studyCode = eq(null),
            targetStudentId = eq(null),
            found = eq(true)
        )
    }

    @Test
    fun `exportJson audits with found false when no participants exist`() {
        whenever(researchSubjectRepository.findAll()).thenReturn(emptyList())
        whenever(researchIdentityMapRepository.findAll()).thenReturn(emptyList())
        whenever(candidateRepository.findAll()).thenReturn(emptyList())
        whenever(trialEnrollmentRepository.findAll()).thenReturn(emptyList())
        whenever(behavioralTaskRepository.findAll()).thenReturn(emptyList())

        val payload = service.exportJson(operatorId = 99L)

        assertEquals(0, payload.totalRows)
        assertTrue(payload.rows.isEmpty())
        assertNull(payload.rows.firstOrNull())
        verify(researchAccessAuditService).record(
            operatorId = eq(99L),
            operation = eq(ResearchAuditOperation.EXPORT_IDENTITY_MAP),
            studyCode = eq(null),
            targetStudentId = eq(null),
            found = eq(false)
        )
    }
}
