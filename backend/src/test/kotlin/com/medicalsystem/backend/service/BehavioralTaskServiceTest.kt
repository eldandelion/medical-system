package com.medicalsystem.backend.service

import com.medicalsystem.backend.config.BehavioralRubric
import com.medicalsystem.backend.config.BehavioralTaskDefinition
import com.medicalsystem.backend.config.TrialScriptCatalog
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.kotlin.mock
import org.mockito.kotlin.whenever
import java.time.Clock
import java.time.Instant
import java.time.ZoneId

class BehavioralTaskServiceTest {

    private val behavioralTaskRepository: BehavioralTaskJpaRepository = mock()
    private val blindRatingRepository: BehavioralBlindRatingJpaRepository = mock()
    private val candidateRepository: TrialCandidateJpaRepository = mock()
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository = mock()
    private val studentRepository: StudentJpaRepository = mock()
    private val scriptCatalog: TrialScriptCatalog = mock()
    private val clock: Clock = Clock.fixed(Instant.parse("2026-12-26T08:00:00Z"), ZoneId.of("Asia/Shanghai"))

    private val service = BehavioralTaskService(
        behavioralTaskRepository = behavioralTaskRepository,
        blindRatingRepository = blindRatingRepository,
        candidateRepository = candidateRepository,
        trialEnrollmentRepository = trialEnrollmentRepository,
        studentRepository = studentRepository,
        scriptCatalog = scriptCatalog,
        clock = clock
    )

    private val scenarioA = BehavioralTaskDefinition(
        timepoint = "BASELINE",
        dayNumber = 1,
        scenarioCode = "TRANSFER_A_BORROW_STAND",
        title = "借用展示架（情景 A）",
        prompt = "情景 A 提示",
        turn1FixedNpcReply = "回复 A",
        secondPrompt = "二轮 A",
        turn2ClosingNpcReply = "结束 A",
        rubric = BehavioralRubric()
    )

    private val scenarioB = BehavioralTaskDefinition(
        timepoint = "ENDPOINT",
        dayNumber = 7,
        scenarioCode = "TRANSFER_B_VOLUNTEER_SWAP",
        title = "志愿者换班（情景 B）",
        prompt = "情景 B 提示",
        turn1FixedNpcReply = "回复 B",
        secondPrompt = "二轮 B",
        turn2ClosingNpcReply = "结束 B",
        rubric = BehavioralRubric()
    )

    @Test
    fun `getDefinitionForStudent derives dayNumber from timepoint instead of scenario definition (QA-15)`() {
        val studentId = 42L
        val baCandidate = TrialCandidateEntity(
            id = 1L,
            studentId = studentId,
            status = TrialCandidateStatus.ACTIVE,
            transferOrder = BehavioralTaskService.ORDER_BA
        )

        whenever(studentRepository.existsById(studentId)).thenReturn(true)
        whenever(candidateRepository.findByStudentId(studentId)).thenReturn(baCandidate)
        whenever(behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, BehavioralTaskTimepoint.ENDPOINT))
            .thenReturn(null)
        whenever(behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, BehavioralTaskTimepoint.BASELINE))
            .thenReturn(null)
        whenever(scriptCatalog.getBehavioralTaskByKey("A")).thenReturn(scenarioA)
        whenever(scriptCatalog.getBehavioralTaskByKey("B")).thenReturn(scenarioB)

        val endpoint = service.getDefinitionForStudent(studentId, "ENDPOINT")
        assertEquals("ENDPOINT", endpoint.timepoint)
        assertEquals("TRANSFER_A_BORROW_STAND", endpoint.scenarioCode)
        assertEquals(7, endpoint.dayNumber)

        val baseline = service.getDefinitionForStudent(studentId, "BASELINE")
        assertEquals("BASELINE", baseline.timepoint)
        assertEquals("TRANSFER_B_VOLUNTEER_SWAP", baseline.scenarioCode)
        assertEquals(1, baseline.dayNumber)
    }
}
