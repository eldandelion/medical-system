package com.medicalsystem.backend.event

import com.medicalsystem.backend.dto.CreateReferralDto
import com.medicalsystem.backend.dto.ReferralDto
import com.medicalsystem.backend.dto.ReferredByDto
import com.medicalsystem.backend.entity.UserEntity
import com.medicalsystem.backend.mapper.UserMapper
import com.medicalsystem.backend.model.*
import com.medicalsystem.backend.repository.ReferralRepository
import com.medicalsystem.backend.repository.StudentHealthProfileRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import com.medicalsystem.backend.service.ReferralService
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.*
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.AbstractPlatformTransactionManager
import org.springframework.transaction.support.DefaultTransactionStatus
import java.time.LocalDateTime
import java.util.Optional

@ExtendWith(MockitoExtension::class)
class StudentHealthProfileRiskListenerTest {

    private class NoOpTransactionManager : AbstractPlatformTransactionManager() {
        override fun doGetTransaction(): Any = Any()
        override fun doBegin(transaction: Any, definition: TransactionDefinition) {}
        override fun doCommit(status: DefaultTransactionStatus) {}
        override fun doRollback(status: DefaultTransactionStatus) {}
    }

    @Mock
    private lateinit var healthProfileRepository: StudentHealthProfileRepository

    @Mock
    private lateinit var referralRepository: ReferralRepository

    @Mock
    private lateinit var userJpaRepository: UserJpaRepository

    @Mock
    private lateinit var referralService: ReferralService

    private val userMapper = UserMapper()

    private lateinit var listener: StudentHealthProfileRiskListener

    private val studentId = 81L
    private val referralId = 501L

    @BeforeEach
    fun setUp() {
        listener = StudentHealthProfileRiskListener(
            healthProfileRepository = healthProfileRepository,
            referralRepository = referralRepository,
            userJpaRepository = userJpaRepository,
            userMapper = userMapper,
            referralService = referralService,
            transactionManager = NoOpTransactionManager()
        )
    }

    @Test
    fun `onReferralInitiated raises profile risk when referral risk is higher`() {
        val referral = mock<Referral>()
        whenever(referral.riskLevel).thenReturn(RiskStatus.HIGH)
        whenever(referralRepository.findById(referralId)).thenReturn(Optional.of(referral))

        val profile = mock<StudentHealthProfile>()
        whenever(profile.riskStatus).thenReturn(RiskStatus.LOW)
        whenever(healthProfileRepository.findByStudentId(studentId)).thenReturn(Optional.of(profile))

        listener.onReferralInitiated(
            ReferralInitiatedEvent(
                referralId = referralId,
                studentId = studentId,
                initiatorId = 16L
            )
        )

        verify(profile).riskStatus = RiskStatus.HIGH
        verify(healthProfileRepository).save(profile)
    }

    @Test
    fun `onReferralInitiated does not lower profile risk when referral risk is lower`() {
        val referral = mock<Referral>()
        whenever(referral.riskLevel).thenReturn(RiskStatus.LOW)
        whenever(referralRepository.findById(referralId)).thenReturn(Optional.of(referral))

        val profile = mock<StudentHealthProfile>()
        whenever(profile.riskStatus).thenReturn(RiskStatus.HIGH)
        whenever(healthProfileRepository.findByStudentId(studentId)).thenReturn(Optional.of(profile))

        listener.onReferralInitiated(
            ReferralInitiatedEvent(
                referralId = referralId,
                studentId = studentId,
                initiatorId = 16L
            )
        )

        verify(profile, never()).riskStatus = any()
        verify(healthProfileRepository, never()).save(any())
    }

    @Test
    fun `onStudentRegistered executes safely without exceptions`() {
        assertDoesNotThrow {
            listener.onStudentRegistered(
                StudentRegisteredEvent(
                    studentId = studentId,
                    riskLevel = "LOW"
                )
            )
        }
    }

    @Test
    fun `onStudentRiskStatusChanged HIGH with no open referral and active HEAD_COUNSELLOR initiates referral`() {
        val counsellorEntity = UserEntity(
            id = 99L,
            name = "Head Counsellor",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hc@example.com"),
            status = AccountStatus.ACTIVE
        )
        val createdDto = ReferralDto(
            id = "1001",
            studentId = studentId,
            studentName = "Test Student",
            studentNumber = "S2026001",
            type = ReferralType.INITIAL,
            date = LocalDateTime.now(),
            title = "高风险学生自动转介 (Auto referral: HIGH risk)",
            description = "auto",
            riskLevel = RiskStatus.HIGH,
            status = ReferralStatus.AWAITING_APPROVAL,
            referredBy = ReferredByDto("Head Counsellor")
        )

        whenever(referralRepository.hasOpenReferralForStudent(studentId)).thenReturn(false)
        whenever(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(listOf(counsellorEntity))
        whenever(referralService.initiateReferral(any(), any())).thenReturn(createdDto)

        listener.onStudentRiskStatusChanged(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH,
                riskFlags = listOf("MIST_SELF_HARM_MENTION"),
                scaleCode = "MIST_EXTERNAL"
            )
        )

        val dtoCaptor = argumentCaptor<CreateReferralDto>()
        val userCaptor = argumentCaptor<User>()
        verify(referralService).initiateReferral(dtoCaptor.capture(), userCaptor.capture())
        assertEquals(studentId, dtoCaptor.firstValue.studentId)
        assertEquals("submit", dtoCaptor.firstValue.actionType)
        assertEquals(RiskStatus.HIGH, dtoCaptor.firstValue.riskLevel)
        assertEquals(99L, userCaptor.firstValue.id)
        assertEquals(UserRole.HEAD_COUNSELLOR, userCaptor.firstValue.role)
    }

    @Test
    fun `onStudentRiskStatusChanged HIGH with existing open referral skips initiateReferral and userJpaRepository`() {
        whenever(referralRepository.hasOpenReferralForStudent(studentId)).thenReturn(true)

        listener.onStudentRiskStatusChanged(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.HIGH
            )
        )

        verifyNoInteractions(userJpaRepository)
        verify(referralService, never()).initiateReferral(any(), any())
    }

    @Test
    fun `onStudentRiskStatusChanged HIGH with no active HEAD_COUNSELLOR skips initiateReferral without throwing`() {
        whenever(referralRepository.hasOpenReferralForStudent(studentId)).thenReturn(false)
        whenever(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(emptyList())

        assertDoesNotThrow {
            listener.onStudentRiskStatusChanged(
                StudentRiskStatusChangedEvent(
                    studentId = studentId,
                    oldStatus = RiskStatus.LOW,
                    newStatus = RiskStatus.HIGH
                )
            )
        }

        verify(referralService, never()).initiateReferral(any(), any())
    }

    @Test
    fun `onStudentRiskStatusChanged MEDIUM skips hasOpenReferralForStudent and initiateReferral`() {
        listener.onStudentRiskStatusChanged(
            StudentRiskStatusChangedEvent(
                studentId = studentId,
                oldStatus = RiskStatus.LOW,
                newStatus = RiskStatus.MEDIUM
            )
        )

        verify(referralRepository, never()).hasOpenReferralForStudent(any())
        verifyNoInteractions(userJpaRepository)
        verify(referralService, never()).initiateReferral(any(), any())
    }

    @Test
    fun `onStudentRiskStatusChanged HIGH catches initiateReferral exception and remains fail-open`() {
        val counsellorEntity = UserEntity(
            id = 99L,
            name = "Head Counsellor",
            role = UserRole.HEAD_COUNSELLOR,
            email = EmailAddress("hc@example.com"),
            status = AccountStatus.ACTIVE
        )
        whenever(referralRepository.hasOpenReferralForStudent(studentId)).thenReturn(false)
        whenever(
            userJpaRepository.findByRoleAndStatusAndDeletedAtIsNullOrderByIdAsc(
                UserRole.HEAD_COUNSELLOR,
                AccountStatus.ACTIVE
            )
        ).thenReturn(listOf(counsellorEntity))
        whenever(referralService.initiateReferral(any(), any()))
            .thenThrow(RuntimeException("simulated initiateReferral failure"))

        assertDoesNotThrow {
            listener.onStudentRiskStatusChanged(
                StudentRiskStatusChangedEvent(
                    studentId = studentId,
                    oldStatus = RiskStatus.LOW,
                    newStatus = RiskStatus.HIGH
                )
            )
        }
    }
}
