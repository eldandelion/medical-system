package com.medicalsystem.backend.service

import com.medicalsystem.backend.config.BehavioralTaskDefinition
import com.medicalsystem.backend.config.TrialScriptCatalog
import com.medicalsystem.backend.dto.BehavioralTaskDefinitionResponseDto
import com.medicalsystem.backend.dto.BehavioralTaskSubmissionDto
import com.medicalsystem.backend.dto.BlindQueueItemDto
import com.medicalsystem.backend.dto.BlindRatingResultDto
import com.medicalsystem.backend.dto.BlindRatingSummaryDto
import com.medicalsystem.backend.entity.BehavioralBlindRatingEntity
import com.medicalsystem.backend.entity.BehavioralTaskEntity
import com.medicalsystem.backend.entity.BehavioralTaskStatus
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.TrialCandidateEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.repository.BehavioralBlindRatingJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.SecureRandom
import java.time.Clock
import java.time.LocalDateTime
import java.time.ZoneId
import kotlin.math.abs

@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class BehavioralTaskService(
    private val behavioralTaskRepository: BehavioralTaskJpaRepository,
    private val blindRatingRepository: BehavioralBlindRatingJpaRepository,
    private val candidateRepository: TrialCandidateJpaRepository,
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val studentRepository: StudentJpaRepository,
    private val scriptCatalog: TrialScriptCatalog,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    companion object {
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"
        const val ERROR_INVALID_TIMEPOINT = "INVALID_BEHAVIORAL_TIMEPOINT"
        const val ERROR_TASK_NOT_FOUND = "BEHAVIORAL_TASK_NOT_FOUND"
        const val ERROR_RESPONSE_REQUIRED = "BEHAVIORAL_TASK_RESPONSE_REQUIRED"
        const val ERROR_RESPONSE_TOO_LONG = "BEHAVIORAL_TASK_RESPONSE_TOO_LONG"
        const val ERROR_ALREADY_SUBMITTED = "BEHAVIORAL_TASK_ALREADY_SUBMITTED"
        const val ERROR_INVALID_RUBRIC_SCORE = "INVALID_RUBRIC_SCORE"
        const val ERROR_DUPLICATE_RATER_SUBMISSION = "DUPLICATE_RATER_SUBMISSION"
        const val ERROR_MAX_RATERS_REACHED = "MAX_RATERS_REACHED"

        const val MAX_TURN_TEXT_LENGTH = 2000

        const val ORDER_AB = "AB"
        const val ORDER_BA = "BA"

        private const val BLIND_TOKEN_PREFIX = "BLIND-"
        private const val BLIND_TOKEN_CHARS = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ"
        private const val BLIND_TOKEN_LENGTH = 8
        private const val MAX_TOKEN_ATTEMPTS = 20
        private val ZONE_SHANGHAI = ZoneId.of("Asia/Shanghai")
    }

    private val secureRandom = SecureRandom()

    private fun now(): LocalDateTime = LocalDateTime.now(clock.withZone(ZONE_SHANGHAI))

    fun getDefinition(timepoint: String): BehavioralTaskDefinition {
        val tp = parseTimepoint(timepoint)
        return scriptCatalog.getBehavioralTask(tp.name)
            ?: throw NotFoundException(ERROR_TASK_NOT_FOUND)
    }

    @Transactional
    fun resolveOrAssignTransferOrder(candidate: TrialCandidateEntity): String {
        val existingOrder = candidate.transferOrder?.trim()?.uppercase()
        if (existingOrder == ORDER_AB || existingOrder == ORDER_BA) {
            return existingOrder
        }
        val pool = if (candidate.trialArm != null) {
            candidateRepository.findAll().filter { it.trialArm == candidate.trialArm }
        } else {
            candidateRepository.findAll().filter { it.transferOrder != null }
        }
        val abCount = pool.count { it.transferOrder == ORDER_AB }
        val baCount = pool.count { it.transferOrder == ORDER_BA }
        val chosen = if (abCount <= baCount) ORDER_AB else ORDER_BA
        candidate.transferOrder = chosen
        candidate.updatedAt = now()
        candidateRepository.save(candidate)
        return chosen
    }

    private fun resolveTaskKey(transferOrder: String, timepoint: BehavioralTaskTimepoint): String =
        when (transferOrder.uppercase()) {
            ORDER_BA -> if (timepoint == BehavioralTaskTimepoint.BASELINE) "B" else "A"
            else -> if (timepoint == BehavioralTaskTimepoint.BASELINE) "A" else "B"
        }

    private fun resolveActiveDefinition(candidate: TrialCandidateEntity, tp: BehavioralTaskTimepoint): BehavioralTaskDefinition {
        val order = resolveOrAssignTransferOrder(candidate)
        val taskKey = resolveTaskKey(order, tp)
        return scriptCatalog.getBehavioralTaskByKey(taskKey)
            ?: scriptCatalog.getBehavioralTask(tp.name)
            ?: throw NotFoundException(ERROR_TASK_NOT_FOUND)
    }

    private fun ensureCandidate(studentId: Long): TrialCandidateEntity {
        val existing = candidateRepository.findByStudentId(studentId)
        if (existing != null) return existing
        val timestamp = now()
        return candidateRepository.save(
            TrialCandidateEntity(
                studentId = studentId,
                status = TrialCandidateStatus.CONSENTED,
                createdAt = timestamp,
                updatedAt = timestamp
            )
        )
    }

    private fun computeBalancedTransferOrder(candidate: TrialCandidateEntity?): String {
        val existingOrder = candidate?.transferOrder?.trim()?.uppercase()
        if (existingOrder == ORDER_AB || existingOrder == ORDER_BA) {
            return existingOrder
        }
        val pool = if (candidate?.trialArm != null) {
            candidateRepository.findAll().filter { it.trialArm == candidate.trialArm }
        } else {
            candidateRepository.findAll().filter { it.transferOrder != null }
        }
        val abCount = pool.count { it.transferOrder == ORDER_AB }
        val baCount = pool.count { it.transferOrder == ORDER_BA }
        return if (abCount <= baCount) ORDER_AB else ORDER_BA
    }

    private fun resolvePreviewDefinition(
        candidate: TrialCandidateEntity?,
        tp: BehavioralTaskTimepoint
    ): BehavioralTaskDefinition {
        val order = computeBalancedTransferOrder(candidate)
        val taskKey = resolveTaskKey(order, tp)
        return scriptCatalog.getBehavioralTaskByKey(taskKey)
            ?: scriptCatalog.getBehavioralTask(tp.name)
            ?: throw NotFoundException(ERROR_TASK_NOT_FOUND)
    }

    @Transactional(readOnly = true)
    fun getDefinitionForStudent(studentId: Long, timepoint: String): BehavioralTaskDefinitionResponseDto {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
        val tp = parseTimepoint(timepoint)
        val existing = behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, tp)
        val candidate = candidateRepository.findByStudentId(studentId)
        val definition = existing?.let { scriptCatalog.getBehavioralTaskByScenarioCode(it.scenarioCode) }
            ?: resolvePreviewDefinition(candidate, tp)
        val revealed = existing != null &&
            (existing.status == BehavioralTaskStatus.TURN1_SUBMITTED ||
                existing.status == BehavioralTaskStatus.SUBMITTED)
        return buildDefinitionResponse(definition, tp, existing, revealed)
    }

    @Transactional
    fun submitTurn1(
        studentId: Long,
        timepoint: String,
        turn1UserText: String
    ): BehavioralTaskDefinitionResponseDto {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
        val tp = parseTimepoint(timepoint)
        val cleanTurn1 = turn1UserText.trim()
        if (cleanTurn1.isEmpty()) {
            throw ValidationException(ERROR_RESPONSE_REQUIRED)
        }
        if (cleanTurn1.length > MAX_TURN_TEXT_LENGTH) {
            throw ValidationException(ERROR_RESPONSE_TOO_LONG)
        }

        val existing = behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, tp)
        if (existing != null) {
            if (existing.status == BehavioralTaskStatus.SUBMITTED) {
                throw ConflictException(ERROR_ALREADY_SUBMITTED)
            }
            val def = scriptCatalog.getBehavioralTaskByScenarioCode(existing.scenarioCode)
                ?: resolveActiveDefinition(ensureCandidate(studentId), tp)
            return buildDefinitionResponse(def, tp, existing, revealed = true)
        }

        val candidate = ensureCandidate(studentId)
        val definition = resolveActiveDefinition(candidate, tp)
        val enrollment = trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)
            ?: trialEnrollmentRepository.findByStudentId(studentId).maxByOrNull { it.startDate }

        val blindToken = generateUniqueBlindToken()
        val timestamp = now()

        val saved = try {
            behavioralTaskRepository.saveAndFlush(
                BehavioralTaskEntity(
                    blindToken = blindToken,
                    studentId = studentId,
                    studyCode = enrollment?.studyCode ?: candidate.studyCode,
                    trialArm = enrollment?.trialArm ?: candidate.trialArm,
                    timepoint = tp,
                    scenarioCode = definition.scenarioCode,
                    turn1UserText = cleanTurn1,
                    turn1NpcReply = definition.turn1FixedNpcReply,
                    turn2UserText = null,
                    turn2NpcReply = null,
                    status = BehavioralTaskStatus.TURN1_SUBMITTED,
                    submittedAt = timestamp
                )
            )
        } catch (_: DataIntegrityViolationException) {
            val reloaded = behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, tp)
                ?: throw ConflictException(ERROR_ALREADY_SUBMITTED)
            if (reloaded.status == BehavioralTaskStatus.SUBMITTED) {
                throw ConflictException(ERROR_ALREADY_SUBMITTED)
            }
            return buildDefinitionResponse(definition, tp, reloaded, revealed = true)
        }

        return buildDefinitionResponse(definition, tp, saved, revealed = true)
    }

    private fun buildDefinitionResponse(
        definition: BehavioralTaskDefinition,
        tp: BehavioralTaskTimepoint,
        existing: BehavioralTaskEntity?,
        revealed: Boolean
    ): BehavioralTaskDefinitionResponseDto {
        val turn1Submitted = existing != null &&
            (existing.status == BehavioralTaskStatus.TURN1_SUBMITTED ||
                existing.status == BehavioralTaskStatus.SUBMITTED)
        val submitted = existing != null && existing.status == BehavioralTaskStatus.SUBMITTED
        return BehavioralTaskDefinitionResponseDto(
            timepoint = tp.name,
            dayNumber = if (tp == BehavioralTaskTimepoint.BASELINE) 1 else 7,
            scenarioCode = existing?.scenarioCode ?: definition.scenarioCode,
            title = definition.title,
            prompt = definition.prompt,
            turn1FixedNpcReply = if (revealed) definition.turn1FixedNpcReply else null,
            secondPrompt = if (revealed) definition.secondPrompt else null,
            turn2ClosingNpcReply = if (submitted) definition.turn2ClosingNpcReply else null,
            rubric = null,
            turn1Submitted = turn1Submitted,
            submitted = submitted,
            submission = existing?.toSubmissionDto()
        )
    }

    @Transactional
    fun submitStudentTask(
        studentId: Long,
        timepoint: String,
        turn1UserText: String,
        turn2UserText: String
    ): BehavioralTaskSubmissionDto {
        if (!studentRepository.existsById(studentId)) {
            throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
        }
        val tp = parseTimepoint(timepoint)
        val cleanTurn2 = turn2UserText.trim()
        if (cleanTurn2.isEmpty()) {
            throw ValidationException(ERROR_RESPONSE_REQUIRED)
        }
        if (cleanTurn2.length > MAX_TURN_TEXT_LENGTH) {
            throw ValidationException(ERROR_RESPONSE_TOO_LONG)
        }

        val existing = behavioralTaskRepository.findByStudentIdAndTimepoint(studentId, tp)
        val timestamp = now()
        val candidate = ensureCandidate(studentId)

        val saved = if (existing != null) {
            if (existing.status == BehavioralTaskStatus.SUBMITTED) {
                throw ConflictException(ERROR_ALREADY_SUBMITTED)
            }
            val definition = scriptCatalog.getBehavioralTaskByScenarioCode(existing.scenarioCode)
                ?: resolveActiveDefinition(candidate, tp)
            existing.turn2UserText = cleanTurn2
            existing.turn2NpcReply = definition.turn2ClosingNpcReply
            existing.status = BehavioralTaskStatus.SUBMITTED
            existing.submittedAt = timestamp
            behavioralTaskRepository.saveAndFlush(existing)
        } else {
            val cleanTurn1 = turn1UserText.trim()
            if (cleanTurn1.isEmpty()) {
                throw ValidationException(ERROR_RESPONSE_REQUIRED)
            }
            if (cleanTurn1.length > MAX_TURN_TEXT_LENGTH) {
                throw ValidationException(ERROR_RESPONSE_TOO_LONG)
            }
            val definition = resolveActiveDefinition(candidate, tp)
            val enrollment = trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)
                ?: trialEnrollmentRepository.findByStudentId(studentId).maxByOrNull { it.startDate }

            val blindToken = generateUniqueBlindToken()
            try {
                behavioralTaskRepository.saveAndFlush(
                    BehavioralTaskEntity(
                        blindToken = blindToken,
                        studentId = studentId,
                        studyCode = enrollment?.studyCode ?: candidate.studyCode,
                        trialArm = enrollment?.trialArm ?: candidate.trialArm,
                        timepoint = tp,
                        scenarioCode = definition.scenarioCode,
                        turn1UserText = cleanTurn1,
                        turn1NpcReply = definition.turn1FixedNpcReply,
                        turn2UserText = cleanTurn2,
                        turn2NpcReply = definition.turn2ClosingNpcReply,
                        status = BehavioralTaskStatus.SUBMITTED,
                        submittedAt = timestamp
                    )
                )
            } catch (_: DataIntegrityViolationException) {
                throw ConflictException(ERROR_ALREADY_SUBMITTED)
            }
        }

        if (tp == BehavioralTaskTimepoint.BASELINE) {
            candidate.day1BehavioralTaskCompleted = true
            candidate.updatedAt = timestamp
            candidateRepository.save(candidate)
        }

        return saved.toSubmissionDto()
    }

    @Transactional(readOnly = true)
    fun getBlindQueue(raterUserId: Long): List<BlindQueueItemDto> {
        val tasks = behavioralTaskRepository.findAllByOrderBySubmittedAtAsc()
            .filter { it.status == BehavioralTaskStatus.SUBMITTED }
            .sortedBy { it.blindToken }
        if (tasks.isEmpty()) return emptyList()

        val taskIds = tasks.mapNotNull { it.id }
        val ratingsByTaskId = if (taskIds.isNotEmpty()) {
            blindRatingRepository.findByTaskIdIn(taskIds).groupBy { it.taskId }
        } else {
            emptyMap()
        }
        val defsByScenario = scriptCatalog.getAllBehavioralTasks().associateBy { it.scenarioCode.uppercase() }
        val defsByTimepoint = scriptCatalog.getAllBehavioralTasks()
            .filter { !it.legacy }
            .associateBy { it.timepoint.uppercase() }

        return tasks.map { task ->
            val taskId = task.id!!
            val ratings = ratingsByTaskId[taskId].orEmpty()
            val myRating = ratings.firstOrNull { it.raterUserId == raterUserId }
            val def = scriptCatalog.getBehavioralTaskByScenarioCode(task.scenarioCode)
                ?: defsByScenario[task.scenarioCode.uppercase()]
                ?: defsByTimepoint[task.timepoint.name]
            BlindQueueItemDto(
                blindToken = task.blindToken,
                scenarioTitle = def?.title ?: task.scenarioCode,
                scenarioPrompt = def?.prompt ?: "",
                secondPrompt = def?.secondPrompt,
                rubric = def?.rubric,
                turn1UserText = task.turn1UserText,
                turn1NpcReply = task.turn1NpcReply,
                turn2UserText = task.turn2UserText.orEmpty(),
                ratingsCount = ratings.size,
                myRating = myRating?.let {
                    BlindRatingSummaryDto(
                        ratingId = it.id!!,
                        raterSlot = it.raterSlot,
                        criterion1Score = it.criterion1Score,
                        criterion2Score = it.criterion2Score,
                        totalScore = it.totalScore,
                        note = it.note,
                        ratedAt = it.ratedAt
                    )
                }
            )
        }
    }

    @Transactional
    fun submitBlindRating(
        raterUserId: Long,
        blindToken: String,
        criterion1Score: Int?,
        criterion2Score: Int?,
        note: String?
    ): BlindRatingResultDto {
        if ((criterion1Score != null && criterion1Score !in 0..2) ||
            (criterion2Score != null && criterion2Score !in 0..2)
        ) {
            throw ValidationException(ERROR_INVALID_RUBRIC_SCORE)
        }
        val normalizedToken = blindToken.trim().uppercase()
        val task = behavioralTaskRepository.findByBlindToken(normalizedToken)
            ?: throw NotFoundException(ERROR_TASK_NOT_FOUND)
        if (task.status != BehavioralTaskStatus.SUBMITTED) {
            throw NotFoundException(ERROR_TASK_NOT_FOUND)
        }
        val taskId = task.id!!

        val existingRatings = blindRatingRepository.findByTaskIdOrderByRaterSlotAsc(taskId)
        if (existingRatings.any { it.raterUserId == raterUserId }) {
            throw ConflictException(ERROR_DUPLICATE_RATER_SUBMISSION)
        }
        if (existingRatings.size >= 2) {
            throw ConflictException(ERROR_MAX_RATERS_REACHED)
        }

        val raterSlot = if (existingRatings.none { it.raterSlot == 1 }) 1 else 2
        val totalScore = if (criterion1Score != null && criterion2Score != null) {
            criterion1Score + criterion2Score
        } else {
            null
        }
        val cleanNote = note?.trim()?.takeIf { it.isNotEmpty() }?.take(1024)
        val timestamp = now()

        val saved = try {
            blindRatingRepository.saveAndFlush(
                BehavioralBlindRatingEntity(
                    taskId = taskId,
                    blindToken = task.blindToken,
                    raterUserId = raterUserId,
                    raterSlot = raterSlot,
                    criterion1Score = criterion1Score,
                    criterion2Score = criterion2Score,
                    totalScore = totalScore,
                    note = cleanNote,
                    ratedAt = timestamp
                )
            )
        } catch (_: DataIntegrityViolationException) {
            val latest = blindRatingRepository.findByTaskIdOrderByRaterSlotAsc(taskId)
            if (latest.any { it.raterUserId == raterUserId }) {
                throw ConflictException(ERROR_DUPLICATE_RATER_SUBMISSION)
            }
            throw ConflictException(ERROR_MAX_RATERS_REACHED)
        }

        val allRatings = (existingRatings + saved).sortedBy { it.raterSlot }
        val exactMatch: Boolean?
        val withinOnePoint: Boolean?
        val meanScore: Double?
        if (allRatings.size == 2 && allRatings[0].totalScore != null && allRatings[1].totalScore != null) {
            val s1 = allRatings[0].totalScore!!
            val s2 = allRatings[1].totalScore!!
            exactMatch = (s1 == s2)
            withinOnePoint = (abs(s1 - s2) <= 1)
            meanScore = (s1 + s2) / 2.0
        } else {
            exactMatch = null
            withinOnePoint = null
            meanScore = null
        }

        return BlindRatingResultDto(
            ratingId = saved.id!!,
            blindToken = saved.blindToken,
            raterSlot = saved.raterSlot,
            criterion1Score = saved.criterion1Score,
            criterion2Score = saved.criterion2Score,
            totalScore = saved.totalScore,
            note = saved.note,
            ratedAt = saved.ratedAt,
            ratingsCount = allRatings.size,
            exactMatch = exactMatch,
            withinOnePoint = withinOnePoint,
            meanScore = meanScore
        )
    }

    private fun parseTimepoint(raw: String): BehavioralTaskTimepoint {
        val normalized = raw.trim().uppercase()
        return BehavioralTaskTimepoint.entries.firstOrNull { it.name == normalized }
            ?: throw ValidationException(ERROR_INVALID_TIMEPOINT)
    }

    private fun generateUniqueBlindToken(): String {
        repeat(MAX_TOKEN_ATTEMPTS) {
            val suffix = buildString(BLIND_TOKEN_LENGTH) {
                repeat(BLIND_TOKEN_LENGTH) {
                    append(BLIND_TOKEN_CHARS[secureRandom.nextInt(BLIND_TOKEN_CHARS.length)])
                }
            }
            val candidate = "$BLIND_TOKEN_PREFIX$suffix"
            if (!behavioralTaskRepository.existsByBlindToken(candidate)) {
                return candidate
            }
        }
        throw ConflictException("BLIND_TOKEN_ALLOCATION_FAILED")
    }

    private fun BehavioralTaskEntity.toSubmissionDto() = BehavioralTaskSubmissionDto(
        taskId = id!!,
        blindToken = blindToken,
        timepoint = timepoint,
        scenarioCode = scenarioCode,
        turn1UserText = turn1UserText,
        turn1NpcReply = turn1NpcReply,
        turn2UserText = turn2UserText,
        turn2NpcReply = turn2NpcReply,
        status = status,
        submittedAt = submittedAt
    )
}
