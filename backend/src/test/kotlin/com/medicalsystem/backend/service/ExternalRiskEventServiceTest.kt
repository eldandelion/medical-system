package com.medicalsystem.backend.service

import com.medicalsystem.backend.config.ExternalRiskSignalMappingProperties
import com.medicalsystem.backend.entity.ExternalRiskEventEntity
import com.medicalsystem.backend.entity.StudentHealthProfileEntity
import com.medicalsystem.backend.event.StudentRiskStatusChangedEvent
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.RiskStatus
import com.medicalsystem.backend.repository.ExternalRiskEventRepository
import com.medicalsystem.backend.repository.StudentHealthProfileJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.ArgumentCaptor
import org.mockito.Mock
import org.mockito.Mockito.`when`
import org.mockito.junit.jupiter.MockitoExtension
import org.mockito.junit.jupiter.MockitoSettings
import org.mockito.quality.Strictness
import org.mockito.kotlin.any
import org.mockito.kotlin.eq
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import java.util.Optional

/**
 * 外部风险信号服务测试：幂等、未知 studyCode、severity/signal 映射、事件发布。
 */
@ExtendWith(MockitoExtension::class)
@MockitoSettings(strictness = Strictness.LENIENT)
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

    @BeforeEach
    fun setUp() {
        mapping = ExternalRiskSignalMappingProperties()
        service = ExternalRiskEventService(
            externalRiskEventRepository,
            researchSubjectService,
            studentHealthProfileJpaRepository,
            mapping,
            eventPublisher
        )
        `when`(studentHealthProfileJpaRepository.findByStudentId(42L)).thenReturn(Optional.empty())
    }

    class CapturingPublisher : com.medicalsystem.backend.event.DomainEventPublisher {
        val published = mutableListOf<Any>()
        override fun publish(event: com.medicalsystem.backend.event.DomainEvent) {
            published.add(event)
        }
    }

    @Test
    fun `Given new event, When submitted, Then saves entity and publishes StudentRiskStatusChangedEvent`() {
        `when`(externalRiskEventRepository.existsByEventId("evt-1")).thenReturn(false)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)

        val result = service.submit("SUB-ABC", "evt-1", "MIST_DISTRESS", "MEDIUM", "看起来情绪低落")

        assertEquals(false, result.duplicate)
        assertEquals(RiskStatus.MEDIUM, result.resolvedRiskStatus)
        verify(externalRiskEventRepository).save(any<ExternalRiskEventEntity>())
        val event = eventPublisher.published.filterIsInstance<StudentRiskStatusChangedEvent>().single()
        assertEquals(42L, event.studentId)
        assertEquals(RiskStatus.MEDIUM, event.newStatus)
    }

    @Test
    fun `Given duplicate eventId, When submitted again, Then returns duplicate true and no reprocessing`() {
        `when`(externalRiskEventRepository.existsByEventId("evt-1")).thenReturn(true)
        `when`(externalRiskEventRepository.findByEventId("evt-1")).thenReturn(
            ExternalRiskEventEntity(
                id = 1L, eventId = "evt-1", studyCode = "SUB-ABC", studentId = 42L,
                signalType = "MIST_DISTRESS", severity = "MEDIUM", resolvedRiskStatus = "MEDIUM"
            )
        )

        val result = service.submit("SUB-ABC", "evt-1", "MIST_DISTRESS", "MEDIUM", null)

        assertTrue(result.duplicate)
        verify(researchSubjectService, never()).resolveToStudentForExternalSystem(any())
        verify(externalRiskEventRepository, never()).save(any<ExternalRiskEventEntity>())
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given unknown studyCode, When submitted, Then NotFoundException UNKNOWN_SUBJECT and nothing saved`() {
        `when`(externalRiskEventRepository.existsByEventId("evt-2")).thenReturn(false)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-GHOST"))
            .thenThrow(NotFoundException("UNKNOWN_SUBJECT: 研究编号 SUB-GHOST 无对应身份映射"))

        val ex = assertThrows(NotFoundException::class.java) {
            service.submit("SUB-GHOST", "evt-2", "MIST_DISTRESS", "HIGH", null)
        }
        assertTrue(ex.message!!.startsWith("UNKNOWN_SUBJECT"))
        verify(externalRiskEventRepository, never()).save(any<ExternalRiskEventEntity>())
        assertTrue(eventPublisher.published.isEmpty())
    }

    @Test
    fun `Given default mapping, When MIST_SELF_HARM_MENTION with MEDIUM severity, Then resolved HIGH`() {
        // 默认协议映射：仅 MIST_SELF_HARM_MENTION -> HIGH（其余信号取 severity 基础映射）
        `when`(externalRiskEventRepository.existsByEventId("evt-3")).thenReturn(false)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)

        val result = service.submit("SUB-ABC", "evt-3", "MIST_SELF_HARM_MENTION", "MEDIUM", null)

        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
        val event = eventPublisher.published.filterIsInstance<StudentRiskStatusChangedEvent>().single()
        assertEquals(RiskStatus.HIGH, event.newStatus)
    }

    @Test
    fun `Given override mapping config, When custom signal mapped to HIGH with MEDIUM severity, Then config honored`() {
        // 映射是配置：协作方签字确认后，允许把某个信号提为 HIGH（无需改代码）
        mapping.signalToRisk["MIST_NEW_SIGNAL"] = "HIGH"
        `when`(externalRiskEventRepository.existsByEventId("evt-4")).thenReturn(false)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)

        val result = service.submit("SUB-ABC", "evt-4", "MIST_NEW_SIGNAL", "MEDIUM", null)

        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
    }

    @Test
    fun `Given note longer than 500 chars, When submitted, Then ValidationException`() {
        val ex = assertThrows(ValidationException::class.java) {
            service.submit("SUB-ABC", "evt-5", "MIST_DISTRESS", "LOW", "x".repeat(501))
        }
        assertTrue(ex.message!!.contains("500"))
        verify(externalRiskEventRepository, never()).save(any<ExternalRiskEventEntity>())
    }

    @Test
    fun `Given invalid severity, When submitted, Then ValidationException`() {
        assertThrows(ValidationException::class.java) {
            service.submit("SUB-ABC", "evt-6", "MIST_DISTRESS", "CRITICAL", null)
        }
        verify(externalRiskEventRepository, never()).save(any<ExternalRiskEventEntity>())
    }

    @Test
    fun `Given default mapping, When HIGH severity non-self-harm signal, Then resolved HIGH (severity base map)`() {
        `when`(externalRiskEventRepository.existsByEventId("evt-7")).thenReturn(false)
        `when`(researchSubjectService.resolveToStudentForExternalSystem("SUB-ABC")).thenReturn(42L)

        val result = service.submit("SUB-ABC", "evt-7", "MIST_HELP_REQUEST", "HIGH", null)

        assertEquals(RiskStatus.HIGH, result.resolvedRiskStatus)
    }
}
