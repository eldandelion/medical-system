package com.medicalsystem.backend.service

import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import com.medicalsystem.backend.entity.ExternalRiskEventEntity
import com.medicalsystem.backend.entity.StudentHealthProfileEntity
import com.medicalsystem.backend.event.DomainEvent
import com.medicalsystem.backend.event.DomainEventPublisher
import com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.kotlin.any
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.AbstractPlatformTransactionManager
import org.springframework.transaction.support.DefaultTransactionStatus
import java.util.Optional

/**
 * 外部风险信号服务测试：幂等、未知 studyCode、severity/signal 映射、事件发布与并发竞态处理。
 */
@ExtendWith(MockitoExtension::class)
class ExternalRiskEventServiceTest {

    @Mock
    private lateinit var externalRiskEventRepository: ExternalRiskEventRepository

    @Mock
    private lateinit var researchSubjectService: ResearchSubjectService

    @Mock
    private lateinit var studentHealthProfileJpaRepository: StudentHealthProfileJpaRepository

    private lateinit var mapping: ExternalRiskSignalMappingProperties

    private lateinit var service: ExternalRiskEventService

    private val eventPublisher = CapturingPublisher()

    private class NoOpTransactionManager : AbstractPlatformTransactionManager() {
        override fun doGetTransaction(): Any = Any()
        override fun doBegin(transaction: Any, definition: TransactionDefinition) {}
        override fun doCommit(status: DefaultTransactionStatus) {}
        override fun doRollback(status: DefaultTransactionStatus) {}
    }

    class CapturingPublisher : DomainEventPublisher {
        val published = mutableListOf<Any>()
        override fun publish(event: DomainEvent) {
            published.add(event)
        }
    }

    @BeforeEach
    fun setUp() {
        eventPublisher.published.clear()
        mapping = ExternalRiskSignalMappingProperties()
        service = ExternalRiskEventService(
            externalRiskEventRepository,
            researchSubjectService,
            studentHealthProfileJpaRepository,
            mapping,
            eventPublisher,
            NoOpTransactionManager()
        )
    }

    @Test
    fun `Given new event, When submitted, Then savesAndFlushes entity and publishes StudentRiskStatusChangedEvent`() {
        `when`(externalRiskEventRepository.findByEventId("evt-1")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())
        `when`(studentHealthProfileJpaRepository.save(any<StudentHealthProfileEntity>())).thenAnswer { it.arguments[0] }

        val result = service.submit("SUB-ABC", "evt-1", "MIST_DISTRESS", "MEDIUM", "看起来情绪低落")

        assertFalse(result.duplicate)
        assertEquals(RiskStatus.MEDIUM, result.resolvedRiskStatus)
        verify(externalRiskEventRepository).saveAndFlush(any<ExternalRiskEventEntity>())
        verify(studentHealthProfileJpaRepository).save(any<StudentHealthProfileEntity>())
        val event = eventPublisher.published.filterIsInstance<StudentRiskStatusChangedEvent>().single()
        assertEquals(42L, event.studentId)
        assertEquals(RiskStatus.LOW, event.oldStatus)
        assertEquals(RiskStatus.MEDIUM, event.newStatus)
    }

    @Test
    fun `Given existing LOW profile, When elevated to MEDIUM or HIGH, Then profile riskStatus is raised`() {
        val profile = StudentHealthProfileEntity(id = 10L, studentId = 42L, riskStatus = RiskStatus.LOW)
        `when`(externalRiskEventRepository.findByEventId("evt-elevate-med")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.of(profile))

        val medResult = service.submit("SUB-ABC", "evt-elevate-med", "MIST_DISTRESS", "MEDIUM", null)
        assertEquals(RiskStatus.MEDIUM, medResult.resolvedRiskStatus)
        assertEquals(RiskStatus.MEDIUM, profile.riskStatus)
        verify(studentHealthProfileJpaRepository).save(profile)

        `when`(externalRiskEventRepository.findByEventId("evt-elevate-high")).thenReturn(null)
        val highResult = service.submit("SUB-ABC", "evt-elevate-high", "MIST_SELF_HARM_MENTION", "MEDIUM", null)
        assertEquals(RiskStatus.HIGH, highResult.resolvedRiskStatus)
        assertEquals(RiskStatus.HIGH, profile.riskStatus)

        val events = eventPublisher.published.filterIsInstance<StudentRiskStatusChangedEvent>()
        assertEquals(2, events.size)
        assertEquals(RiskStatus.LOW, events[0].oldStatus)
        assertEquals(RiskStatus.MEDIUM, events[0].newStatus)
        assertEquals(RiskStatus.MEDIUM, events[1].oldStatus)
        assertEquals(RiskStatus.HIGH, events[1].newStatus)
    }

    @Test
    fun `Given duplicate eventId, When submitted again, Then returns duplicate true and no reprocessing`() {
        `when`(externalRiskEventRepository.findByEventId("evt-1")).thenReturn(
            ExternalRiskEventEntity(
                id = 1L, eventId = "evt-1", studyCode = "SUB-ABC", studentId = 42L,
                signalType = "MIST_DISTRESS", severity = "MEDIUM", resolvedRiskStatus = "MEDIUM"
            )
        )

        val result = service.submit("SUB-ABC", "evt-1", "MIST_DISTRESS", "MEDIUM", null)

        assertTrue(result.duplicate)
        assertEquals(RiskStatus.MEDIUM, result.resolvedRiskStatus)
        verify(researchSubjectService, never()).resolveToStudentForExternalSystem(any())
        verify(externalRiskEventRepository, never()).saveAndFlush(any<ExternalRiskEventEntity>())
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given concurrent DataIntegrityViolationException on saveAndFlush, When re-reading findByEventId, Then returns duplicate true without publishing event`() {
        val existing = ExternalRiskEventEntity(
            id = 99L, eventId = "evt-race", studyCode = "SUB-ABC", studentId = 42L,
            signalType = "MIST_SELF_HARM_MENTION", severity = "HIGH", resolvedRiskStatus = "HIGH"
        )
        `when`(externalRiskEventRepository.findByEventId("evt-race"))
            .thenReturn(null, null, existing)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(externalRiskEventRepository.saveAndFlush(any<ExternalRiskEventEntity>()))
            .thenThrow(DataIntegrityViolationException("uk_external_risk_events_event_id"))

        val result = service.submit("SUB-ABC", "evt-race", "MIST_SELF_HARM_MENTION", "HIGH", null)

        assertTrue(result.duplicate)
        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given concurrent StudentHealthProfile creation DataIntegrityViolationException with distinct eventId, When retried once, Then succeeds`() {
        val committedProfile = StudentHealthProfileEntity(id = 10L, studentId = 42L, riskStatus = RiskStatus.HIGH)
        `when`(externalRiskEventRepository.findByEventId("evt-profile-race"))
            .thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L))
            .thenReturn(Optional.empty(), Optional.of(committedProfile))
        `when`(studentHealthProfileJpaRepository.save(any<StudentHealthProfileEntity>()))
            .thenThrow(DataIntegrityViolationException("uk_student_health_profiles_student_id"))

        val result = service.submit("SUB-ABC", "evt-profile-race", "MIST_DISTRESS", "MEDIUM", null)

        assertFalse(result.duplicate)
        assertEquals(RiskStatus.MEDIUM, result.resolvedRiskStatus)
        val event = eventPublisher.published.filterIsInstance<StudentRiskStatusChangedEvent>().single()
        assertEquals(RiskStatus.HIGH, event.oldStatus)
        assertEquals(RiskStatus.MEDIUM, event.newStatus)
    }

    @Test
    fun `Given repeated DataIntegrityViolationException with findByEventId still null, When submitted, Then throws ConflictException EXTERNAL_RISK_CONFLICT`() {
        `when`(externalRiskEventRepository.findByEventId("evt-conflict"))
            .thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())
        `when`(studentHealthProfileJpaRepository.save(any<StudentHealthProfileEntity>()))
            .thenThrow(DataIntegrityViolationException("uk_student_health_profiles_student_id"))

        val ex = assertThrows(ConflictException::class.java) {
            service.submit("SUB-ABC", "evt-conflict", "MIST_DISTRESS", "MEDIUM", null)
        }
        assertEquals("EXTERNAL_RISK_CONFLICT", ex.message)
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given unknown studyCode, When submitted, Then NotFoundException RESEARCH_SUBJECT_NOT_FOUND and nothing saved`() {
        `when`(externalRiskEventRepository.findByEventId("evt-2")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-GHOST"))
            .thenThrow(NotFoundException(ResearchSubjectService.ERROR_RESEARCH_SUBJECT_NOT_FOUND))

        val ex = assertThrows(NotFoundException::class.java) {
            service.submit("SUB-GHOST", "evt-2", "MIST_DISTRESS", "HIGH", null)
        }
        assertEquals(ResearchSubjectService.ERROR_RESEARCH_SUBJECT_NOT_FOUND, ex.message)
        verify(externalRiskEventRepository, never()).saveAndFlush(any<ExternalRiskEventEntity>())
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given default mapping, When MIST_SELF_HARM_MENTION with MEDIUM severity, Then resolved HIGH`() {
        // 默认协议映射：仅 MIST_SELF_HARM_MENTION -> HIGH（其余信号取 severity 基础映射）
        `when`(externalRiskEventRepository.findByEventId("evt-3")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())
        `when`(studentHealthProfileJpaRepository.save(any<StudentHealthProfileEntity>())).thenAnswer { it.arguments[0] }

        val result = service.submit("SUB-ABC", "evt-3", "MIST_SELF_HARM_MENTION", "MEDIUM", null)

        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
        val event = eventPublisher.published.filterIsInstance<StudentRiskStatusChangedEvent>().single()
        assertEquals(RiskStatus.HIGH, event.newStatus)
    }

    @Test
    fun `Given override mapping config, When custom signal mapped to HIGH with MEDIUM severity, Then config honored`() {
        // 映射是配置：协作方签字确认后，允许把某个信号提为 HIGH（无需改代码）
        mapping.signalToRisk["MIST_NEW_SIGNAL"] = "HIGH"
        `when`(externalRiskEventRepository.findByEventId("evt-4")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())
        `when`(studentHealthProfileJpaRepository.save(any<StudentHealthProfileEntity>())).thenAnswer { it.arguments[0] }

        val result = service.submit("SUB-ABC", "evt-4", "MIST_NEW_SIGNAL", "MEDIUM", null)

        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
    }

    @Test
    fun `Given LOW resolved signal, When submitted, Then savesAndFlushes without updating profile or publishing event`() {
        mapping.signalToRisk["MIST_LOW_SIGNAL"] = "LOW"
        `when`(externalRiskEventRepository.findByEventId("evt-low")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())

        val result = service.submit("SUB-ABC", "evt-low", "MIST_LOW_SIGNAL", "LOW", null)

        assertFalse(result.duplicate)
        assertEquals(RiskStatus.LOW, result.resolvedRiskStatus)
        verify(externalRiskEventRepository).saveAndFlush(any<ExternalRiskEventEntity>())
        verify(studentHealthProfileJpaRepository, never()).save(any<StudentHealthProfileEntity>())
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given unknown or unmapped signalType, When submitted, Then ValidationException UNSUPPORTED_SIGNAL_TYPE`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.submit("SUB-ABC", "evt-unknown-sig", "MIST_UNKNOWN_SIGNAL", "MEDIUM", null)
        }
        assertEquals("UNSUPPORTED_SIGNAL_TYPE", ex.message)
        verify(externalRiskEventRepository, never()).saveAndFlush(any<ExternalRiskEventEntity>())
    }

    @Test
    fun `Given note longer than 500 chars, When submitted, Then ValidationException NOTE_TOO_LONG`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.submit("SUB-ABC", "evt-5", "MIST_DISTRESS", "LOW", "x".repeat(501))
        }
        assertEquals("NOTE_TOO_LONG", ex.message)
        verify(externalRiskEventRepository, never()).saveAndFlush(any<ExternalRiskEventEntity>())
    }

    @Test
    fun `Given invalid severity, When submitted, Then ValidationException INVALID_SEVERITY`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.submit("SUB-ABC", "evt-6", "MIST_DISTRESS", "CRITICAL", null)
        }
        assertEquals("INVALID_SEVERITY", ex.message)
        verify(externalRiskEventRepository, never()).saveAndFlush(any<ExternalRiskEventEntity>())
    }

    @Test
    fun `Given default mapping, When HIGH severity non-self-harm signal, Then resolved HIGH (severity base map)`() {
        `when`(externalRiskEventRepository.findByEventId("evt-7")).thenReturn(null)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())
        `when`(studentHealthProfileJpaRepository.save(any<StudentHealthProfileEntity>())).thenAnswer { it.arguments[0] }

        val result = service.submit("SUB-ABC", "evt-7", "MIST_HELP_REQUEST", "HIGH", null)

        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
    }

    @Test
    fun `validateMappings succeeds with valid trimmed and lowercase risk values`() {
        val props = ExternalRiskSignalMappingProperties(
            severityToRisk = mutableMapOf("HIGH" to " high ", "MEDIUM" to "medium", "LOW" to " Low "),
            signalToRisk = mutableMapOf("MIST_DISTRESS" to " medium ", "MIST_SELF_HARM_MENTION" to "high")
        )

        props.validateMappings()
    }

    @Test
    fun `validateMappings throws IllegalStateException for invalid severityToRisk value`() {
        val props = ExternalRiskSignalMappingProperties(
            severityToRisk = mutableMapOf("HIGH" to "URGENT")
        )

        val ex = assertThrows(IllegalStateException::class.java) {
            props.validateMappings()
        }
        assertTrue(ex.message?.contains("severity-to-risk") == true)
    }

    @Test
    fun `validateMappings throws IllegalStateException for invalid signalToRisk value`() {
        val props = ExternalRiskSignalMappingProperties(
            signalToRisk = mutableMapOf("MIST_DISTRESS" to "CRITICAL")
        )

        val ex = assertThrows(IllegalStateException::class.java) {
            props.validateMappings()
        }
        assertTrue(ex.message?.contains("signal-to-risk") == true)
    }
}
