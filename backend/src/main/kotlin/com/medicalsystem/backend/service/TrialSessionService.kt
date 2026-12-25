package com.medicalsystem.backend.service

import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.medicalsystem.backend.client.MistClientPort
import com.medicalsystem.backend.client.MistRiskSignal
import com.medicalsystem.backend.client.MistUpstreamException
import com.medicalsystem.backend.config.TrialScriptCatalog
import com.medicalsystem.backend.dto.TrialDailyLogDto
import com.medicalsystem.backend.dto.TrialPracticeSessionDto
import com.medicalsystem.backend.dto.TrialReadingEventRequestDto
import com.medicalsystem.backend.dto.TrialReadingEventType
import com.medicalsystem.backend.dto.TrialReadingSessionDto
import com.medicalsystem.backend.dto.TrialReadingSlotDto
import com.medicalsystem.backend.dto.TrialSessionAction
import com.medicalsystem.backend.dto.TrialSessionCoachingEntryDto
import com.medicalsystem.backend.dto.TrialSessionCoachingRequestDto
import com.medicalsystem.backend.dto.TrialSessionReportDto
import com.medicalsystem.backend.dto.TrialSessionReportRequestDto
import com.medicalsystem.backend.dto.TrialSessionRepracticeRequestDto
import com.medicalsystem.backend.dto.TrialSessionStartRequestDto
import com.medicalsystem.backend.dto.TrialSessionStateRequestDto
import com.medicalsystem.backend.dto.TrialSessionTranscriptTurnDto
import com.medicalsystem.backend.dto.TrialSessionTurnRequestDto
import com.medicalsystem.backend.dto.TrialTimelineAssessmentStatusDto
import com.medicalsystem.backend.dto.TrialTimelineBehavioralTaskSlotDto
import com.medicalsystem.backend.dto.TrialTimelineDto
import com.medicalsystem.backend.dto.TrialTimelinePracticeSlotDto
import com.medicalsystem.backend.entity.AssessmentAssignmentEntity
import com.medicalsystem.backend.entity.BehavioralTaskTimepoint
import com.medicalsystem.backend.entity.DailyShortMeasureEntity
import com.medicalsystem.backend.entity.PracticeLogSource
import com.medicalsystem.backend.entity.PracticeSessionLogEntity
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialEnrollmentEntity
import com.medicalsystem.backend.entity.TrialPracticeSessionEntity
import com.medicalsystem.backend.entity.TrialReadingEventEntity
import com.medicalsystem.backend.entity.TrialSessionReportEntity
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.exception.ConflictException
import com.medicalsystem.backend.exception.ForbiddenException
import com.medicalsystem.backend.exception.NotFoundException
import com.medicalsystem.backend.exception.ValidationException
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.DailyMeasureStatus
import com.medicalsystem.backend.model.TrialArm
import com.medicalsystem.backend.repository.AssessmentAssignmentJpaRepository
import com.medicalsystem.backend.repository.BehavioralTaskJpaRepository
import com.medicalsystem.backend.repository.DailyShortMeasureJpaRepository
import com.medicalsystem.backend.repository.PracticeSessionLogJpaRepository
import com.medicalsystem.backend.repository.StudentJpaRepository
import com.medicalsystem.backend.repository.TrialCandidateJpaRepository
import com.medicalsystem.backend.repository.TrialEnrollmentJpaRepository
import com.medicalsystem.backend.repository.TrialPracticeSessionJpaRepository
import com.medicalsystem.backend.repository.TrialReadingEventJpaRepository
import com.medicalsystem.backend.repository.TrialSessionReportJpaRepository
import com.medicalsystem.backend.repository.UserJpaRepository
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.net.http.HttpTimeoutException
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.Clock
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID
import java.util.concurrent.TimeoutException

/**
 * Orchestrates the 7-day trial timeline and MIST / Control practice sessions.
 *
 * CRITICAL CONCURRENCY RULE:
 * Never holds a DB transaction across upstream MistClientPort HTTP calls.
 * Always executes: short TransactionTemplate read -> MistClientPort HTTP call ->
 * short TransactionTemplate write -> post-commit runCatching { externalRiskEventService.submit(...) }.
 */
@Service
@ConditionalOnProperty(name = ["research.enabled"], havingValue = "true", matchIfMissing = true)
class TrialSessionService(
    private val sessionRepository: TrialPracticeSessionJpaRepository,
    private val reportRepository: TrialSessionReportJpaRepository,
    private val practiceLogRepository: PracticeSessionLogJpaRepository,
    private val trialEnrollmentRepository: TrialEnrollmentJpaRepository,
    private val candidateRepository: TrialCandidateJpaRepository,
    private val studentRepository: StudentJpaRepository,
    private val userRepository: UserJpaRepository,
    private val assignmentJpaRepository: AssessmentAssignmentJpaRepository,
    private val dailyShortMeasureRepository: DailyShortMeasureJpaRepository,
    private val behavioralTaskRepository: BehavioralTaskJpaRepository,
    private val mistClient: MistClientPort,
    private val externalRiskEventService: ExternalRiskEventService,
    private val scriptCatalog: TrialScriptCatalog,
    transactionManager: PlatformTransactionManager,
    @Value("\${trial.timeline.strict-day-lock:true}") private val strictDayLock: Boolean = true,
    @Value("\${mist.daily-push.zone:Asia/Shanghai}") private val pushZone: String = "Asia/Shanghai",
    private val clock: Clock = Clock.systemDefaultZone(),
    private val readingEventRepository: TrialReadingEventJpaRepository? = null
) {
    private val logger = LoggerFactory.getLogger(TrialSessionService::class.java)
    private val txTemplate = TransactionTemplate(transactionManager)
    private val readOnlyTxTemplate = TransactionTemplate(transactionManager).apply { isReadOnly = true }
    private val objectMapper: ObjectMapper = jacksonObjectMapper()
    private val transcriptListType = object : TypeReference<List<TrialSessionTranscriptTurnDto>>() {}
    private val coachingListType = object : TypeReference<List<TrialSessionCoachingEntryDto>>() {}
    private val reportMapType = object : TypeReference<Map<String, Any?>>() {}
    private val anyListType = object : TypeReference<List<Any?>>() {}
    private val intListType = object : TypeReference<List<Int>>() {}
    private val pushZoneId: ZoneId = ZoneId.of(pushZone)

    companion object {
        const val ERROR_STUDENT_NOT_FOUND = "STUDENT_NOT_FOUND"
        const val ERROR_USER_NOT_FOUND = "USER_NOT_FOUND"
        const val ERROR_NOT_ENROLLED = "TRIAL_NOT_ENROLLED"
        const val ERROR_SESSION_NOT_FOUND = "TRIAL_SESSION_NOT_FOUND"
        const val ERROR_ACCESS_DENIED = "TRIAL_ACCESS_DENIED"
        const val ERROR_INVALID_PRACTICE_DAY = "INVALID_PRACTICE_DAY"
        const val ERROR_DAY_LOCKED = "TRIAL_DAY_LOCKED"
        const val ERROR_SESSION_NOT_ACTIVE = "TRIAL_SESSION_NOT_ACTIVE"
        const val ERROR_NO_DIALOGUE_YET = "TRIAL_NO_DIALOGUE_YET"
        const val ERROR_INVALID_TURN_INPUT = "INVALID_TURN_INPUT"
        const val ERROR_INVALID_IDEMPOTENCY_KEY = "INVALID_IDEMPOTENCY_KEY"
        const val ERROR_IDEMPOTENCY_KEY_CONFLICT = "IDEMPOTENCY_KEY_CONFLICT"
        const val ERROR_INVALID_STATE_TRANSITION = "INVALID_SESSION_STATE_TRANSITION"
        const val ERROR_INVALID_POST_RATING = "INVALID_POST_RATING"
        const val ERROR_ROOT_SESSION_MISMATCH = "TRIAL_ROOT_SESSION_MISMATCH"
        const val ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM = "TRIAL_ACTION_NOT_APPLICABLE_FOR_READING_ARM"
        const val ERROR_READING_ONLY_FOR_CONTROL_ARM = "TRIAL_READING_ONLY_FOR_CONTROL_ARM"
        const val ERROR_READING_PAGE_NOT_ASSIGNED = "TRIAL_READING_PAGE_NOT_ASSIGNED"
        const val ERROR_READING_CONFIRMATION_REQUIRED = "TRIAL_READING_CONFIRMATION_REQUIRED"
        const val ERROR_READING_PAGES_INCOMPLETE = "TRIAL_READING_PAGES_INCOMPLETE"
        const val ERROR_READING_SESSION_ALREADY_ENDED = "TRIAL_READING_SESSION_ALREADY_ENDED"
        const val ERROR_INVALID_READING_EVENT = "INVALID_READING_EVENT"

        val PRACTICE_DAY_TO_NUMBER = mapOf(2 to 1, 4 to 2, 6 to 3)
        val PRACTICE_NUMBER_TO_DAY = mapOf(1 to 2, 2 to 4, 3 to 6)
        val PRACTICE_DAY_TO_TIMEPOINT = mapOf(
            2 to TrialCandidateService.TIMEPOINT_DAY_2,
            4 to TrialCandidateService.TIMEPOINT_DAY_4,
            6 to TrialCandidateService.TIMEPOINT_DAY_6
        )
        const val SCALE_POST_SESSION_CHECK = "post_session"
        const val LEGACY_SCALE_POST_SESSION_CHECK = "trial_post_session_check"

        val BASELINE_SCALE_CODES = listOf("lsas_sr", "comm_self_efficacy", "bfne_12", "trial_baseline_covariates")
        val ENDPOINT_SCALE_CODES = listOf("lsas_sr", "comm_self_efficacy", "bfne_12", "trial_endpoint_feedback")

        // Deterministic Chinese risk keyword fallback aligned with mist/mist_risk.py
        private val SELF_HARM_KEYWORDS = listOf(
            "想死", "自杀", "自残", "割腕", "活不下去了", "不如死了", "结束生命", "轻生"
        )
        private val DISTRESS_KEYWORDS = listOf(
            "撑不住了", "崩溃", "绝望", "受不了了想要离开"
        )

        private const val SIGNAL_SELF_HARM = "MIST_SELF_HARM_MENTION"
        private const val SIGNAL_DISTRESS = "MIST_DISTRESS"
        private val IDEMPOTENCY_KEY_PATTERN = Regex("^[A-Za-z0-9._:-]{1,128}$")
    }

    private fun now(): LocalDateTime = LocalDateTime.now(clock.withZone(pushZoneId))
    private fun today(): LocalDate = LocalDate.now(clock.withZone(pushZoneId))

    fun getTimeline(studentId: Long): TrialTimelineDto {
        return txTemplate.execute {
            if (!studentRepository.existsById(studentId)) {
                throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
            }

            val candidate = candidateRepository.findByStudentId(studentId)
            val enrollment = resolveEnrollment(studentId)
            val currentDate = today()
            val rawDaysSinceStart = enrollment?.let {
                ChronoUnit.DAYS.between(it.startDate, currentDate).toInt()
            } ?: 1
            val currentTrialDay = rawDaysSinceStart.coerceIn(1, 7)

            val enrolled = enrollment != null
            val endpointUnlocked = enrolled && (!strictDayLock || rawDaysSinceStart >= 7)

            if (endpointUnlocked) {
                ensureEndpointAssignments(studentId)
            }

            val allSessions = sessionRepository.findByStudentIdOrderByPracticeNumberAscCreatedAtAscIdAsc(studentId)
            val sessionsByPractice = allSessions.associateBy { it.practiceNumber }

            val rootIds = sessionsByPractice.values.map { it.rootSessionId ?: it.id!! }.distinct()
            val reportsByRootId = if (rootIds.isNotEmpty()) {
                reportRepository.findByRootSessionIdInOrderByAttemptNumberAscCreatedAtAscIdAsc(rootIds)
                    .groupBy { it.rootSessionId }
            } else {
                emptyMap()
            }

            val allAssignments = assignmentJpaRepository.findByStudentId(studentId)

            val scriptsByPractice = scriptCatalog.getAllControlScripts().associateBy { it.practiceNumber }
            val effectiveArm = enrollment?.trialArm ?: candidate?.trialArm
            val readingCatalog = if (effectiveArm == TrialArm.CONTROL) scriptCatalog.getStaticReadingCatalog() else null

            val practiceSlots = listOf(1, 2, 3).map { practiceNumber ->
                val dayNumber = PRACTICE_NUMBER_TO_DAY.getValue(practiceNumber)
                val script = scriptsByPractice[practiceNumber]
                val readingSpec = if (effectiveArm == TrialArm.CONTROL) {
                    scriptCatalog.getStaticReadingSessionByPractice(practiceNumber)
                } else {
                    null
                }
                val unlocked = enrolled && (!strictDayLock || currentTrialDay >= dayNumber)
                val session = sessionsByPractice[practiceNumber]
                val sessionDto = session?.let { entity ->
                    val rootId = entity.rootSessionId ?: entity.id!!
                    val groupSessions = allSessions.filter { (it.rootSessionId ?: it.id) == rootId }
                    val preloadedReports = reportsByRootId[rootId].orEmpty().map { it.toDto() }
                    val (effectivePostMood, effectivePostBurden) = resolveEffectivePostRatings(entity, groupSessions)
                    val effectiveRepracticeCount = resolveEffectiveRepracticeCount(entity, groupSessions)
                    entity.toDto(
                        includeControlScript = true,
                        preloadedReports = preloadedReports,
                        postMoodOverride = effectivePostMood,
                        postBurdenOverride = effectivePostBurden,
                        repracticeCountOverride = effectiveRepracticeCount
                    )
                }
                val timepoint = PRACTICE_DAY_TO_TIMEPOINT[dayNumber]
                val postSessionAssessment = timepoint?.let { tp ->
                    val match = allAssignments.firstOrNull {
                        it.batteryCode.equals(SCALE_POST_SESSION_CHECK, ignoreCase = true) &&
                            it.trialTimepoint == tp
                    } ?: allAssignments.firstOrNull {
                        it.batteryCode.equals(LEGACY_SCALE_POST_SESSION_CHECK, ignoreCase = true) &&
                            it.trialTimepoint == tp
                    }
                    match?.let {
                        TrialTimelineAssessmentStatusDto(
                            timepoint = tp,
                            scaleCode = it.batteryCode.lowercase(),
                            assignmentId = it.id,
                            status = it.status
                        )
                    }
                }
                val readingSlot = readingSpec?.let { spec ->
                    TrialReadingSlotDto(
                        taskCode = spec.taskCode,
                        title = spec.title,
                        pageNumbers = spec.pageNumbers,
                        instructions = spec.instructions,
                        plannedMinutes = spec.plannedMinutes,
                        materialVersion = readingCatalog?.materialVersion.orEmpty(),
                        displayNotice = readingCatalog?.displayNotice,
                        activeDialogue = spec.activeDialogue,
                        postForm = spec.postForm,
                        pages = if (unlocked) scriptCatalog.getStaticReadingPages(spec.pageNumbers) else emptyList()
                    )
                }
                TrialTimelinePracticeSlotDto(
                    dayNumber = dayNumber,
                    practiceNumber = practiceNumber,
                    theme = readingSpec?.title ?: script?.theme ?: "Practice $practiceNumber",
                    scenarioTitle = readingSpec?.title ?: script?.title ?: session?.scenarioTitle ?: "Practice $practiceNumber",
                    scenarioContext = if (readingSpec != null) readingSpec.instructions else script?.scenarioContext,
                    fixedChecklist = if (readingSpec != null) emptyList() else (script?.fixedChecklist ?: emptyList()),
                    unlocked = unlocked,
                    session = sessionDto,
                    postSessionAssessment = postSessionAssessment,
                    readingSlot = readingSlot
                )
            }

            val tasksByTimepoint = behavioralTaskRepository.findByStudentIdOrderBySubmittedAtAsc(studentId)
                .associateBy { it.timepoint }

            val transferOrder = candidate?.transferOrder?.trim()?.uppercase()
            val baselineTask = tasksByTimepoint[BehavioralTaskTimepoint.BASELINE]
            val endpointTask = tasksByTimepoint[BehavioralTaskTimepoint.ENDPOINT]

            val baselineKey = if (transferOrder == "BA") "B" else "A"
            val endpointKey = if (transferOrder == "BA") "A" else "B"

            val baselineDef = baselineTask?.let { scriptCatalog.getBehavioralTaskByScenarioCode(it.scenarioCode) }
                ?: scriptCatalog.getBehavioralTaskByKey(baselineKey)
                ?: scriptCatalog.getBehavioralTask("BASELINE")
            val endpointDef = endpointTask?.let { scriptCatalog.getBehavioralTaskByScenarioCode(it.scenarioCode) }
                ?: scriptCatalog.getBehavioralTaskByKey(endpointKey)
                ?: scriptCatalog.getBehavioralTask("ENDPOINT")

            val behavioralTasks = listOf(
                TrialTimelineBehavioralTaskSlotDto(
                    timepoint = BehavioralTaskTimepoint.BASELINE.name,
                    dayNumber = 1,
                    scenarioCode = baselineTask?.scenarioCode ?: baselineDef?.scenarioCode ?: "TRANSFER_A_BORROW_STAND",
                    title = baselineDef?.title ?: "第 1 天基线行为迁移任务",
                    unlocked = true,
                    status = baselineTask?.status,
                    blindToken = baselineTask?.blindToken
                ),
                TrialTimelineBehavioralTaskSlotDto(
                    timepoint = BehavioralTaskTimepoint.ENDPOINT.name,
                    dayNumber = 7,
                    scenarioCode = endpointTask?.scenarioCode ?: endpointDef?.scenarioCode ?: "TRANSFER_B_VOLUNTEER_SWAP",
                    title = endpointDef?.title ?: "第 7 天终点行为迁移任务",
                    unlocked = endpointUnlocked,
                    status = endpointTask?.status,
                    blindToken = endpointTask?.blindToken
                )
            )

            val allMeasures = dailyShortMeasureRepository.findByStudentIdOrderByLogDateDesc(studentId)
            val todayMeasure = allMeasures.firstOrNull { it.logDate == currentDate }?.toDailyDto()
            val dailyMeasureAvailable = todayMeasure != null || (enrollment != null && rawDaysSinceStart in 1..7)

            val baselineAssessments = BASELINE_SCALE_CODES.map { code ->
                val match = allAssignments.firstOrNull {
                    it.batteryCode.equals(code, ignoreCase = true) &&
                        it.trialTimepoint == TrialCandidateService.TIMEPOINT_BASELINE
                } ?: allAssignments.firstOrNull { it.batteryCode.equals(code, ignoreCase = true) }
                TrialTimelineAssessmentStatusDto(
                    timepoint = TrialCandidateService.TIMEPOINT_BASELINE,
                    scaleCode = code,
                    assignmentId = match?.id,
                    status = match?.status
                )
            }
            val endpointAssessments = ENDPOINT_SCALE_CODES.map { code ->
                val match = allAssignments.firstOrNull {
                    it.batteryCode.equals(code, ignoreCase = true) &&
                        it.trialTimepoint == TrialCandidateService.TIMEPOINT_ENDPOINT
                }
                TrialTimelineAssessmentStatusDto(
                    timepoint = TrialCandidateService.TIMEPOINT_ENDPOINT,
                    scaleCode = code,
                    assignmentId = match?.id,
                    status = match?.status
                )
            }

            val onboardingCompleted = candidate != null && candidate.status in setOf(
                TrialCandidateStatus.RANDOMIZED,
                TrialCandidateStatus.ACTIVE,
                TrialCandidateStatus.COMPLETED
            )

            TrialTimelineDto(
                enrolled = enrolled,
                candidateStatus = candidate?.status,
                studyCode = enrollment?.studyCode ?: candidate?.studyCode,
                aliasDisplay = candidate?.aliasDisplay,
                trialArm = enrollment?.trialArm ?: candidate?.trialArm,
                startDate = enrollment?.startDate,
                currentTrialDay = currentTrialDay,
                strictDayLock = strictDayLock,
                onboardingCompleted = onboardingCompleted,
                endpointUnlocked = endpointUnlocked,
                practiceSlots = practiceSlots,
                behavioralTasks = behavioralTasks,
                todayDailyMeasure = todayMeasure,
                dailyMeasureAvailable = dailyMeasureAvailable,
                dailyMeasuresCompleted = allMeasures.count { it.status == DailyMeasureStatus.COMPLETED },
                dailyMeasuresAssigned = allMeasures.size,
                baselineAssessments = baselineAssessments,
                endpointAssessments = endpointAssessments
            )
        }
    }

    fun startSession(studentId: Long, request: TrialSessionStartRequestDto): TrialPracticeSessionDto {
        return txTemplate.execute {
            if (!studentRepository.existsById(studentId)) {
                throw NotFoundException(ERROR_STUDENT_NOT_FOUND)
            }
            val enrollment = trialEnrollmentRepository.findByStudentIdAndActiveTrueForUpdate(studentId)
                ?: throw ConflictException(ERROR_NOT_ENROLLED)

            val practiceNumber = resolvePracticeNumber(request.practiceNumber, request.trialDay)
            val targetDay = PRACTICE_NUMBER_TO_DAY.getValue(practiceNumber)

            val currentDate = today()
            val currentTrialDay = ChronoUnit.DAYS.between(enrollment.startDate, currentDate).toInt().coerceIn(1, 7)
            if (strictDayLock && currentTrialDay < targetDay) {
                throw ForbiddenException(ERROR_DAY_LOCKED)
            }

            val forceNew = request.forceNew == true
            if (enrollment.trialArm == TrialArm.CONTROL) {
                val existingControl = sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(
                    studentId,
                    practiceNumber
                ).firstOrNull { it.studyCode == enrollment.studyCode && it.trialArm == TrialArm.CONTROL }
                if (existingControl != null) {
                    val (effectivePostMood, effectivePostBurden) = resolveEffectivePostRatings(existingControl)
                    return@execute existingControl.toDto(
                        includeControlScript = true,
                        postMoodOverride = effectivePostMood,
                        postBurdenOverride = effectivePostBurden
                    )
                }

                val spec = scriptCatalog.getStaticReadingSessionByPractice(practiceNumber)
                    ?: throw NotFoundException("TRIAL_SCENARIO_NOT_FOUND")
                val readingCatalog = scriptCatalog.getStaticReadingCatalog()
                val timestamp = now()

                autoPauseOtherActiveReadingSessions(studentId, excludeSessionId = null, timestamp = timestamp)

                val created = sessionRepository.saveAndFlush(
                    TrialPracticeSessionEntity(
                        studentId = studentId,
                        studyCode = enrollment.studyCode,
                        trialArm = TrialArm.CONTROL,
                        trialDay = targetDay,
                        practiceNumber = practiceNumber,
                        sessionDate = currentDate,
                        scenarioTitle = spec.title,
                        rootSessionId = null,
                        attemptNumber = 1,
                        state = TrialSessionState.ACTIVE,
                        repracticeCount = 0,
                        taskCode = spec.taskCode,
                        materialVersion = readingCatalog?.materialVersion ?: "manual-7p-r1",
                        viewedPagesJson = spec.pageNumbers.firstOrNull()?.let {
                            objectMapper.writeValueAsString(listOf(it))
                        } ?: "[]",
                        currentPage = spec.pageNumbers.firstOrNull(),
                        pauseSeconds = 0,
                        readingConfirmed = false,
                        activeDeviceToken = UUID.randomUUID().toString(),
                        createdAt = timestamp,
                        updatedAt = timestamp
                    )
                )
                return@execute created.toDto(includeControlScript = true)
            }

            val existing = sessionRepository.findFirstByStudentIdAndPracticeNumberAndStateNotOrderByCreatedAtDescIdDesc(
                studentId,
                practiceNumber,
                TrialSessionState.ABANDONED
            )
            if (existing != null &&
                (!forceNew || existing.state == TrialSessionState.ACTIVE || existing.state == TrialSessionState.PAUSED)
            ) {
                val (effectivePostMood, effectivePostBurden) = resolveEffectivePostRatings(existing)
                return@execute existing.toDto(
                    includeControlScript = true,
                    postMoodOverride = effectivePostMood,
                    postBurdenOverride = effectivePostBurden
                )
            }

            val (linkedRootSessionId, nextAttemptNumber) = if (forceNew) {
                resolveRepracticeLinkage(
                    studentId = studentId,
                    enrollment = enrollment,
                    practiceNumber = practiceNumber,
                    targetDay = targetDay,
                    requestedRootSessionId = request.rootSessionId
                )
            } else {
                null to 1
            }

            val script = scriptCatalog.getControlScriptByPractice(practiceNumber)
                ?: throw NotFoundException("TRIAL_SCENARIO_NOT_FOUND")
            val timestamp = now()

            val created = sessionRepository.saveAndFlush(
                TrialPracticeSessionEntity(
                    studentId = studentId,
                    studyCode = enrollment.studyCode,
                    trialArm = enrollment.trialArm,
                    trialDay = targetDay,
                    practiceNumber = practiceNumber,
                    sessionDate = currentDate,
                    scenarioTitle = script.title,
                    rootSessionId = linkedRootSessionId,
                    attemptNumber = nextAttemptNumber,
                    state = TrialSessionState.ACTIVE,
                    repracticeCount = 0,
                    createdAt = timestamp,
                    updatedAt = timestamp
                )
            )
            val (effectivePostMood, effectivePostBurden) = resolveEffectivePostRatings(created)
            created.toDto(
                includeControlScript = true,
                postMoodOverride = effectivePostMood,
                postBurdenOverride = effectivePostBurden
            )
        }
    }

    fun submitTurn(
        studentId: Long,
        sessionId: Long,
        request: TrialSessionTurnRequestDto
    ): TrialPracticeSessionDto {
        data class TurnReadContext(
            val studyCode: String,
            val trialArm: TrialArm,
            val scenarioTitle: String,
            val mistConversationId: String?,
            val effectiveUserText: String,
            val presetOptionId: String?,
            val nextTurnNumber: Int,
            val trialDay: Int,
            val replayedSession: TrialPracticeSessionDto? = null
        )

        data class TurnWriteResult(
            val dto: TrialPracticeSessionDto,
            val replayed: Boolean,
            val turnNumber: Int
        )

        val startNanos = System.nanoTime()
        val normalizedIdempotencyKey = normalizeAndValidateIdempotencyKey(request.idempotencyKey)
        var logTrialDay: Int? = null
        var logTurnNumber: Int? = null

        try {
            val ctx = readOnlyTxTemplate.execute {
                val session = loadOwnedSession(studentId, sessionId)
                if (session.trialArm == TrialArm.CONTROL) {
                    throw ConflictException(ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM)
                }
                requireActiveSession(session)

                logTrialDay = session.trialDay
                val currentTurns = parseTranscript(session.transcriptJson)
                val script = scriptCatalog.getControlScriptByPractice(session.practiceNumber)
                val resolvedPreset = request.presetOptionId?.trim()?.takeIf { it.isNotEmpty() }?.let { optId ->
                    script?.presetReplyOptions?.firstOrNull { it.id == optId }
                        ?: throw ValidationException(ERROR_INVALID_TURN_INPUT)
                }
                val effectiveText = request.userText?.trim()?.takeIf { it.isNotEmpty() }
                    ?: resolvedPreset?.text
                    ?: throw ValidationException(ERROR_INVALID_TURN_INPUT)

                val matchingTurn = normalizedIdempotencyKey?.let { key ->
                    currentTurns.firstOrNull { it.idempotencyKey == key }
                }
                if (matchingTurn != null) {
                    if (matchingTurn.userText != effectiveText) {
                        throw ConflictException(ERROR_IDEMPOTENCY_KEY_CONFLICT)
                    }
                    logTurnNumber = currentTurns.size
                    return@execute TurnReadContext(
                        studyCode = session.studyCode,
                        trialArm = session.trialArm,
                        scenarioTitle = session.scenarioTitle,
                        mistConversationId = session.mistConversationId,
                        effectiveUserText = effectiveText,
                        presetOptionId = resolvedPreset?.id,
                        nextTurnNumber = currentTurns.size,
                        trialDay = session.trialDay,
                        replayedSession = session.toDto(includeControlScript = true)
                    )
                }

                logTurnNumber = currentTurns.size + 1
                TurnReadContext(
                    studyCode = session.studyCode,
                    trialArm = session.trialArm,
                    scenarioTitle = session.scenarioTitle,
                    mistConversationId = session.mistConversationId,
                    effectiveUserText = effectiveText,
                    presetOptionId = resolvedPreset?.id,
                    nextTurnNumber = currentTurns.size + 1,
                    trialDay = session.trialDay
                )
            }

            ctx.replayedSession?.let { replayed ->
                logger.info(
                    "submitTurn completed trialDay={} sessionId={} turnNumber={} errorCategory={} latencyMs={} outcome={}",
                    ctx.trialDay,
                    sessionId,
                    replayed.transcript.size,
                    "none",
                    elapsedMs(startNanos),
                    "replayed"
                )
                return replayed
            }

            var newConversationId: String? = ctx.mistConversationId
            val newTurn: TrialSessionTranscriptTurnDto
            val detectedSignals = linkedMapOf<String, MistRiskSignal>()

            if (ctx.trialArm == TrialArm.MIST) {
                val upstreamIdempotencyKey = scopeUpstreamIdempotencyKey(sessionId, normalizedIdempotencyKey)
                val mistResult = mistClient.sendChatMessage(
                    custom = 1,
                    title = if (ctx.mistConversationId.isNullOrBlank()) ctx.scenarioTitle else null,
                    query = ctx.effectiveUserText,
                    conversationId = ctx.mistConversationId,
                    userAlias = ctx.studyCode,
                    idempotencyKey = upstreamIdempotencyKey
                )
                newConversationId = mistResult.conversationId
                val data = mistResult.data
                val npcReply = data.get("bot")?.takeIf { !it.isNull }?.asText().orEmpty()
                val mistTurnNumber = data.get("轮次")?.takeIf { it.isInt }?.asInt() ?: ctx.nextTurnNumber
                logTurnNumber = mistTurnNumber
                newTurn = TrialSessionTranscriptTurnDto(
                    turnNumber = mistTurnNumber,
                    userText = ctx.effectiveUserText,
                    npcText = npcReply,
                    userStrategy = data.get("user_strategy")?.takeIf { !it.isNull }?.asText(),
                    strategySort = data.get("strategy_sort")?.takeIf { !it.isNull }?.asText(),
                    botEmotion = data.get("bot_emotion")?.takeIf { !it.isNull }?.asText(),
                    promptVersion = mistResult.metadata.promptVersion,
                    presetOptionId = ctx.presetOptionId,
                    timestamp = now().toString(),
                    idempotencyKey = normalizedIdempotencyKey
                )
                mistResult.metadata.riskSignals.forEach { sig ->
                    detectedSignals.putIfAbsent(sig.signalType.trim().uppercase(), sig)
                }
                if (detectedSignals.isEmpty()) {
                    screenChineseRiskKeywords(ctx.effectiveUserText).forEach { sig ->
                        detectedSignals.putIfAbsent(sig.signalType, sig)
                    }
                }
            } else {
                val script = scriptCatalog.getControlScriptByDay(ctx.trialDay)
                val npcTurn = script?.npcTurns?.firstOrNull { it.turnNumber == ctx.nextTurnNumber }
                    ?: script?.npcTurns?.lastOrNull()
                newTurn = TrialSessionTranscriptTurnDto(
                    turnNumber = ctx.nextTurnNumber,
                    userText = ctx.effectiveUserText,
                    npcText = npcTurn?.npcText ?: "谢谢你的分享，我们可以按这个方向继续推进。",
                    presetOptionId = ctx.presetOptionId,
                    timestamp = now().toString(),
                    idempotencyKey = normalizedIdempotencyKey
                )
                screenChineseRiskKeywords(ctx.effectiveUserText).forEach { sig ->
                    detectedSignals.putIfAbsent(sig.signalType, sig)
                }
                request.firstResponse?.let { text ->
                    screenChineseRiskKeywords(text).forEach { sig ->
                        detectedSignals.putIfAbsent(sig.signalType, sig)
                    }
                }
            }

            val writeResult = txTemplate.execute {
                val session = loadOwnedSession(studentId, sessionId, forUpdate = true)
                requireActiveSession(session)

                val turns = parseTranscript(session.transcriptJson).toMutableList()
                val matchingTurn = normalizedIdempotencyKey?.let { key ->
                    turns.firstOrNull { it.idempotencyKey == key }
                }
                if (matchingTurn != null) {
                    if (matchingTurn.userText != ctx.effectiveUserText) {
                        throw ConflictException(ERROR_IDEMPOTENCY_KEY_CONFLICT)
                    }
                    return@execute TurnWriteResult(
                        dto = session.toDto(includeControlScript = true),
                        replayed = true,
                        turnNumber = turns.size
                    )
                }

                turns.add(newTurn)
                session.transcriptJson = objectMapper.writeValueAsString(turns)
                if (!newConversationId.isNullOrBlank()) {
                    session.mistConversationId = newConversationId
                }
                if (!request.firstResponse.isNullOrBlank()) {
                    session.firstResponse = request.firstResponse.trim()
                } else if (session.firstResponse == null && turns.size == 1) {
                    session.firstResponse = ctx.effectiveUserText
                }
                request.promptAdopted?.let { session.promptAdopted = it }

                applyTimingUpdates(
                    session = session,
                    activeSeconds = request.activeSeconds,
                    activeSecondsDelta = request.activeSecondsDelta,
                    technicalIssueSeconds = request.technicalIssueSeconds,
                    technicalIssueSecondsDelta = request.technicalIssueSecondsDelta,
                    clientEventAt = request.clientEventAt
                )
                session.updatedAt = now()

                val persisted = sessionRepository.saveAndFlush(session)
                syncPracticeSessionLog(persisted, effectiveTurns = turns.size)
                TurnWriteResult(
                    dto = persisted.toDto(includeControlScript = true),
                    replayed = false,
                    turnNumber = newTurn.turnNumber
                )
            }

            if (!writeResult.replayed) {
                dispatchRiskSignalsPostCommit(
                    sessionId = writeResult.dto.id,
                    studyCode = writeResult.dto.studyCode,
                    turnNumber = writeResult.turnNumber,
                    signals = detectedSignals.values.toList()
                )
            }

            logger.info(
                "submitTurn completed trialDay={} sessionId={} turnNumber={} errorCategory={} latencyMs={} outcome={}",
                ctx.trialDay,
                sessionId,
                writeResult.turnNumber,
                "none",
                elapsedMs(startNanos),
                if (writeResult.replayed) "replayed" else "success"
            )

            return writeResult.dto
        } catch (ex: Exception) {
            logger.warn(
                "submitTurn failed trialDay={} sessionId={} turnNumber={} errorCategory={} latencyMs={} outcome={}",
                logTrialDay,
                sessionId,
                logTurnNumber,
                classifySubmitTurnError(ex),
                elapsedMs(startNanos),
                "failed"
            )
            throw ex
        }
    }

    private fun elapsedMs(startNanos: Long): Long = (System.nanoTime() - startNanos) / 1_000_000L

    private fun normalizeAndValidateIdempotencyKey(raw: String?): String? {
        val trimmed = raw?.trim() ?: return null
        if (trimmed.isEmpty()) return null
        if (!IDEMPOTENCY_KEY_PATTERN.matches(trimmed)) {
            throw ValidationException(ERROR_INVALID_IDEMPOTENCY_KEY)
        }
        return trimmed
    }

    private fun scopeUpstreamIdempotencyKey(sessionId: Long, normalizedKey: String?): String {
        if (normalizedKey == null) return UUID.randomUUID().toString()
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("s$sessionId:$normalizedKey".toByteArray(StandardCharsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    internal fun classifySubmitTurnError(ex: Throwable): String {
        return when {
            ex is HttpTimeoutException || ex is TimeoutException -> "timeout"
            ex is MistUpstreamException && (
                ex.code == "mist_timeout" || ex.code == "model_timeout" || ex.statusCode == 504
                ) -> "timeout"
            ex is ConflictException -> "conflict"
            ex is MistUpstreamException -> "upstream"
            else -> "unknown"
        }
    }

    fun requestCoaching(
        studentId: Long,
        sessionId: Long,
        request: TrialSessionCoachingRequestDto = TrialSessionCoachingRequestDto()
    ): TrialPracticeSessionDto {
        data class CoachingReadContext(
            val trialArm: TrialArm,
            val studyCode: String,
            val mistConversationId: String?,
            val currentTurnCount: Int,
            val trialDay: Int
        )

        val ctx = readOnlyTxTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId)
            if (session.trialArm == TrialArm.CONTROL) {
                throw ConflictException(ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM)
            }
            requireActiveSession(session)
            val turns = parseTranscript(session.transcriptJson)
            if (turns.isEmpty()) {
                throw ConflictException(ERROR_NO_DIALOGUE_YET)
            }
            CoachingReadContext(
                trialArm = session.trialArm,
                studyCode = session.studyCode,
                mistConversationId = session.mistConversationId,
                currentTurnCount = turns.size,
                trialDay = session.trialDay
            )
        }

        val entry = if (ctx.trialArm == TrialArm.MIST) {
            val convId = ctx.mistConversationId?.takeIf { it.isNotBlank() }
                ?: throw ConflictException(ERROR_NO_DIALOGUE_YET)
            val idempotencyKey = normalizeAndValidateIdempotencyKey(request.idempotencyKey)
                ?: UUID.randomUUID().toString()
            val mistResult = mistClient.sendChatMessage(
                custom = 2,
                title = null,
                query = null,
                conversationId = convId,
                userAlias = ctx.studyCode,
                idempotencyKey = idempotencyKey
            )
            val data = mistResult.data
            TrialSessionCoachingEntryDto(
                turnNumber = ctx.currentTurnCount,
                currentStage = data.get("current_stage")?.takeIf { it.isInt }?.asInt(),
                score = data.get("score")?.takeIf { it.isInt }?.asInt(),
                goalContent = data.get("goal_content")?.takeIf { !it.isNull }?.asText(),
                strategyName = data.get("strategy_name")?.takeIf { !it.isNull }?.asText(),
                strategyDescription = data.get("strategy_description")?.takeIf { !it.isNull }?.asText(),
                exampleSentence = data.get("example_sentence")?.takeIf { !it.isNull }?.asText(),
                requestedAt = now().toString()
            )
        } else {
            val script = scriptCatalog.getControlScriptByDay(ctx.trialDay)
            TrialSessionCoachingEntryDto(
                turnNumber = ctx.currentTurnCount,
                strategyName = "结构化脚本检查清单",
                strategyDescription = script?.fixedPrompt,
                checklist = script?.fixedChecklist ?: emptyList(),
                fixedPrompt = script?.fixedPrompt,
                requestedAt = now().toString()
            )
        }

        return txTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId)
            requireActiveSession(session)

            val history = parseCoachingHistory(session.coachingHistoryJson).toMutableList()
            history.add(entry)
            session.coachingHistoryJson = objectMapper.writeValueAsString(history)

            applyTimingUpdates(
                session = session,
                activeSeconds = request.activeSeconds,
                activeSecondsDelta = request.activeSecondsDelta,
                technicalIssueSeconds = request.technicalIssueSeconds,
                technicalIssueSecondsDelta = request.technicalIssueSecondsDelta,
                clientEventAt = request.clientEventAt
            )
            session.updatedAt = now()

            val persisted = sessionRepository.saveAndFlush(session)
            val turns = parseTranscript(persisted.transcriptJson)
            syncPracticeSessionLog(persisted, effectiveTurns = turns.size)
            persisted.toDto(includeControlScript = true)
        }
    }

    fun requestReport(
        studentId: Long,
        sessionId: Long,
        request: TrialSessionReportRequestDto = TrialSessionReportRequestDto()
    ): TrialPracticeSessionDto {
        validatePostRatings(request.postMood, request.postBurden)

        data class ReportReadContext(
            val alreadyHasReport: Boolean,
            val trialArm: TrialArm,
            val studyCode: String,
            val mistConversationId: String?,
            val turnCount: Int,
            val trialDay: Int
        )

        val ctx = readOnlyTxTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId)
            if (session.trialArm == TrialArm.CONTROL) {
                throw ConflictException(ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM)
            }
            val existingReports = reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(session.id!!)
            if (existingReports.isNotEmpty() || !session.reportJson.isNullOrBlank()) {
                return@execute ReportReadContext(
                    alreadyHasReport = true,
                    trialArm = session.trialArm,
                    studyCode = session.studyCode,
                    mistConversationId = session.mistConversationId,
                    turnCount = parseTranscript(session.transcriptJson).size,
                    trialDay = session.trialDay
                )
            }
            if (session.state == TrialSessionState.ABANDONED || session.state == TrialSessionState.SKIPPED) {
                throw ConflictException(ERROR_SESSION_NOT_ACTIVE)
            }
            val turns = parseTranscript(session.transcriptJson)
            if (turns.isEmpty()) {
                throw ConflictException(ERROR_NO_DIALOGUE_YET)
            }
            ReportReadContext(
                alreadyHasReport = false,
                trialArm = session.trialArm,
                studyCode = session.studyCode,
                mistConversationId = session.mistConversationId,
                turnCount = turns.size,
                trialDay = session.trialDay
            )
        }

        val generatedReportJson: String? = if (ctx.alreadyHasReport) {
            null
        } else if (ctx.trialArm == TrialArm.MIST) {
            val convId = ctx.mistConversationId?.takeIf { it.isNotBlank() }
                ?: throw ConflictException(ERROR_NO_DIALOGUE_YET)
            val idempotencyKey = normalizeAndValidateIdempotencyKey(request.idempotencyKey)
                ?: UUID.randomUUID().toString()
            val mistResult = mistClient.sendChatMessage(
                custom = 3,
                title = null,
                query = null,
                conversationId = convId,
                userAlias = ctx.studyCode,
                idempotencyKey = idempotencyKey
            )
            objectMapper.writeValueAsString(mistResult.data)
        } else {
            val script = scriptCatalog.getControlScriptByDay(ctx.trialDay)
            val summary = mapOf(
                "mode" to "CONTROL_SCRIPT_SUMMARY",
                "title" to (script?.title ?: ""),
                "theme" to (script?.theme ?: ""),
                "completedTurns" to ctx.turnCount,
                "fixedChecklist" to (script?.fixedChecklist ?: emptyList<String>()),
                "repracticeSteps" to (script?.repracticeSteps ?: emptyList<Any>())
            )
            objectMapper.writeValueAsString(summary)
        }

        return txTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId, forUpdate = true)
            val existingSessionReports = reportRepository.findBySessionIdOrderByCreatedAtAscIdAsc(session.id!!)
            if (generatedReportJson != null && existingSessionReports.isEmpty()) {
                val rootId = session.rootSessionId ?: session.id!!
                reportRepository.saveAndFlush(
                    TrialSessionReportEntity(
                        sessionId = session.id!!,
                        rootSessionId = rootId,
                        studentId = session.studentId,
                        studyCode = session.studyCode,
                        trialArm = session.trialArm,
                        trialDay = session.trialDay,
                        practiceNumber = session.practiceNumber,
                        attemptNumber = session.attemptNumber,
                        mistConversationId = session.mistConversationId,
                        reportJson = generatedReportJson,
                        createdAt = clock.instant()
                    )
                )
                if (session.reportJson.isNullOrBlank()) {
                    session.reportJson = generatedReportJson
                }
            }
            if (session.state == TrialSessionState.ACTIVE || session.state == TrialSessionState.PAUSED) {
                session.state = TrialSessionState.COMPLETED
            }
            request.postMood?.let { session.postMood = it }
            request.postBurden?.let { session.postBurden = it }
            applyTimingUpdates(
                session = session,
                activeSeconds = request.activeSeconds,
                activeSecondsDelta = request.activeSecondsDelta,
                technicalIssueSeconds = request.technicalIssueSeconds,
                technicalIssueSecondsDelta = request.technicalIssueSecondsDelta,
                clientEventAt = request.clientEventAt
            )
            session.updatedAt = now()

            val persisted = sessionRepository.saveAndFlush(session)
            val turns = parseTranscript(persisted.transcriptJson)
            syncPracticeSessionLog(persisted, effectiveTurns = turns.size)
            val (effectivePostMood, effectivePostBurden) = resolveEffectivePostRatings(persisted)
            persisted.toDto(
                includeControlScript = true,
                postMoodOverride = effectivePostMood,
                postBurdenOverride = effectivePostBurden
            )
        }
    }

    fun recordRepractice(
        studentId: Long,
        sessionId: Long,
        request: TrialSessionRepracticeRequestDto
    ): TrialPracticeSessionDto {
        val savedDto = txTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId)
            if (session.trialArm == TrialArm.CONTROL) {
                throw ConflictException(ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM)
            }
            if (session.state == TrialSessionState.SKIPPED) {
                throw ConflictException(ERROR_SESSION_NOT_ACTIVE)
            }
            session.repracticeCount += 1
            request.repracticeOutcome?.trim()?.takeIf { it.isNotEmpty() }?.let {
                session.repracticeOutcome = it.take(64)
            }
            applyTimingUpdates(
                session = session,
                activeSeconds = request.activeSeconds,
                activeSecondsDelta = request.activeSecondsDelta,
                technicalIssueSeconds = request.technicalIssueSeconds,
                technicalIssueSecondsDelta = request.technicalIssueSecondsDelta,
                clientEventAt = request.clientEventAt
            )
            session.updatedAt = now()

            val persisted = sessionRepository.saveAndFlush(session)
            val turns = parseTranscript(persisted.transcriptJson)
            syncPracticeSessionLog(persisted, effectiveTurns = turns.size)
            persisted.toDto(includeControlScript = true)
        }

        screenAndDispatchFreeTextRiskSignals(
            sessionId = savedDto.id,
            studyCode = savedDto.studyCode,
            turnNumber = savedDto.transcript.size,
            request.note,
            request.repracticeOutcome
        )

        return savedDto
    }

    fun recordReadingEvent(
        studentId: Long,
        sessionId: Long,
        request: TrialReadingEventRequestDto
    ): TrialPracticeSessionDto {
        val trimmedEventId = request.eventId.trim()
        if (trimmedEventId.isEmpty()) {
            throw ValidationException(ERROR_INVALID_READING_EVENT)
        }

        return txTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId, forUpdate = true)
            if (session.trialArm != TrialArm.CONTROL) {
                throw ConflictException(ERROR_READING_ONLY_FOR_CONTROL_ARM)
            }

            if (readingEventRepository?.existsBySessionIdAndEventId(session.id!!, trimmedEventId) == true) {
                return@execute session.toDto(includeControlScript = true)
            }

            if (session.state in setOf(TrialSessionState.COMPLETED, TrialSessionState.SKIPPED, TrialSessionState.ABANDONED)) {
                throw ConflictException(ERROR_READING_SESSION_ALREADY_ENDED)
            }

            val spec = scriptCatalog.getStaticReadingSessionByPractice(session.practiceNumber)
                ?: throw NotFoundException("TRIAL_SCENARIO_NOT_FOUND")
            val assignedPages = spec.pageNumbers.toSet()

            if (request.pageNumber != null && request.pageNumber !in assignedPages) {
                throw ForbiddenException(ERROR_READING_PAGE_NOT_ASSIGNED)
            }

            val timestamp = now()
            val tokenMatches = session.activeDeviceToken.isNullOrBlank() ||
                request.deviceSessionToken == null ||
                request.deviceSessionToken == session.activeDeviceToken

            if (!tokenMatches && request.eventType != TrialReadingEventType.RESUME) {
                return@execute session.toDto(includeControlScript = true)
            }

            if (request.visibleSec != null) {
                if (request.visibleSec < 0) throw ValidationException("NEGATIVE_ACTIVE_SECONDS")
                session.activeSeconds = maxOf(session.activeSeconds, request.visibleSec)
            }
            if (request.pauseSec != null) {
                if (request.pauseSec < 0) throw ValidationException("NEGATIVE_PAUSE_SECONDS")
                session.pauseSeconds = maxOf(session.pauseSeconds, request.pauseSec)
            }
            if (request.waitSec != null) {
                if (request.waitSec < 0) throw ValidationException("NEGATIVE_ISSUE_SECONDS")
                session.technicalIssueSeconds = maxOf(session.technicalIssueSeconds, request.waitSec)
            }
            session.hadTechnicalIssue = session.technicalIssueSeconds > 0
            request.clientEventAt?.let { session.lastClientEventAt = it }

            val viewedPages = parseViewedPages(session.viewedPagesJson).toMutableSet()
            if (request.pageNumber != null && request.pageNumber in assignedPages) {
                viewedPages.add(request.pageNumber)
                session.currentPage = request.pageNumber
                session.viewedPagesJson = objectMapper.writeValueAsString(viewedPages.sorted())
            }

            when (request.eventType) {
                TrialReadingEventType.PAGE_VIEW,
                TrialReadingEventType.HEARTBEAT -> {
                    // Never auto-complete at 30 min; state remains unchanged
                }
                TrialReadingEventType.PAUSE -> {
                    session.state = TrialSessionState.PAUSED
                }
                TrialReadingEventType.RESUME -> {
                    autoPauseOtherActiveReadingSessions(studentId, excludeSessionId = session.id, timestamp = timestamp)
                    session.activeDeviceToken = UUID.randomUUID().toString()
                    session.state = TrialSessionState.ACTIVE
                }
                TrialReadingEventType.SKIP -> {
                    session.state = TrialSessionState.SKIPPED
                }
                TrialReadingEventType.EARLY_END -> {
                    session.state = TrialSessionState.ABANDONED
                    if (session.completedAt == null) {
                        session.completedAt = timestamp
                    }
                }
                TrialReadingEventType.COMPLETE -> {
                    if (request.confirmed != true) {
                        throw ValidationException(ERROR_READING_CONFIRMATION_REQUIRED)
                    }
                    if (!viewedPages.containsAll(assignedPages)) {
                        throw ConflictException(ERROR_READING_PAGES_INCOMPLETE)
                    }
                    session.readingConfirmed = true
                    session.state = TrialSessionState.COMPLETED
                    session.completedAt = timestamp
                }
            }

            session.updatedAt = timestamp
            val persisted = sessionRepository.saveAndFlush(session)

            readingEventRepository?.save(
                TrialReadingEventEntity(
                    sessionId = persisted.id!!,
                    eventId = trimmedEventId,
                    eventType = request.eventType.name,
                    pageNumber = request.pageNumber,
                    visibleSec = request.visibleSec,
                    pauseSec = request.pauseSec,
                    waitSec = request.waitSec,
                    confirmed = request.confirmed,
                    deviceSessionToken = request.deviceSessionToken,
                    createdAt = timestamp
                )
            )

            if (persisted.state == TrialSessionState.COMPLETED) {
                syncReadingPracticeSessionLog(persisted)
            }
            persisted.toDto(includeControlScript = true)
        }
    }

    private fun autoPauseOtherActiveReadingSessions(
        studentId: Long,
        excludeSessionId: Long?,
        timestamp: LocalDateTime
    ) {
        sessionRepository.findByStudentIdAndTrialArmAndState(
            studentId,
            TrialArm.CONTROL,
            TrialSessionState.ACTIVE
        ).filter { it.id != excludeSessionId }
            .forEach { other ->
                other.state = TrialSessionState.PAUSED
                other.updatedAt = timestamp
                sessionRepository.save(other)
            }
    }

    private fun syncReadingPracticeSessionLog(session: TrialPracticeSessionEntity) {
        if (session.practiceNumber !in 1..3) return

        val totalActiveSeconds = session.activeSeconds.coerceAtLeast(0)
        val totalIssueSeconds = session.technicalIssueSeconds.coerceAtLeast(0)
        val hadTechnicalIssue = totalIssueSeconds > 0

        PracticeSessionLogEntity.validateInvariants(
            studyCode = session.studyCode,
            practiceNumber = session.practiceNumber,
            activeSeconds = totalActiveSeconds,
            effectiveTurns = null,
            repracticeCount = null,
            hadTechnicalIssue = hadTechnicalIssue,
            issueSeconds = totalIssueSeconds
        )

        val existing = practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
            studyCode = session.studyCode,
            sessionDate = session.sessionDate,
            practiceNumber = session.practiceNumber
        )

        if (existing != null) {
            existing.updateFrom(
                activeSeconds = totalActiveSeconds,
                effectiveTurns = null,
                repracticeCount = null,
                hadTechnicalIssue = hadTechnicalIssue,
                issueSeconds = totalIssueSeconds,
                source = PracticeLogSource.READING,
                firstResponse = null,
                promptAdopted = null,
                repracticeOutcome = null,
                postMood = session.postMood,
                postBurden = session.postBurden
            )
            practiceLogRepository.saveAndFlush(existing)
        } else {
            practiceLogRepository.saveAndFlush(
                PracticeSessionLogEntity(
                    studyCode = session.studyCode,
                    sessionDate = session.sessionDate,
                    practiceNumber = session.practiceNumber,
                    activeSeconds = totalActiveSeconds,
                    effectiveTurns = null,
                    repracticeCount = null,
                    hadTechnicalIssue = hadTechnicalIssue,
                    issueSeconds = totalIssueSeconds,
                    source = PracticeLogSource.READING,
                    firstResponse = null,
                    promptAdopted = null,
                    repracticeOutcome = null,
                    postMood = session.postMood,
                    postBurden = session.postBurden
                )
            )
        }
    }

    private fun parseViewedPages(json: String?): List<Int> {
        if (json.isNullOrBlank()) return emptyList()
        return runCatching { objectMapper.readValue(json, intListType) }.getOrDefault(emptyList())
    }

    fun updateState(
        studentId: Long,
        sessionId: Long,
        request: TrialSessionStateRequestDto
    ): TrialPracticeSessionDto {
        validatePostRatings(request.postMood, request.postBurden)

        val savedDto = txTemplate.execute {
            val session = loadOwnedSession(studentId, sessionId)
            if (session.trialArm == TrialArm.CONTROL) {
                throw ConflictException(ERROR_ACTION_NOT_APPLICABLE_FOR_READING_ARM)
            }
            session.state = resolveNextState(session.state, request.action)

            request.postMood?.let { session.postMood = it }
            request.postBurden?.let { session.postBurden = it }
            request.firstResponse?.trim()?.takeIf { it.isNotEmpty() }?.let {
                session.firstResponse = it
            }
            request.promptAdopted?.let { session.promptAdopted = it }
            request.repracticeOutcome?.trim()?.takeIf { it.isNotEmpty() }?.let {
                session.repracticeOutcome = it.take(64)
            }

            applyTimingUpdates(
                session = session,
                activeSeconds = request.activeSeconds,
                activeSecondsDelta = request.activeSecondsDelta,
                technicalIssueSeconds = request.technicalIssueSeconds,
                technicalIssueSecondsDelta = request.technicalIssueSecondsDelta,
                clientEventAt = request.clientEventAt
            )
            session.updatedAt = now()

            val persisted = sessionRepository.saveAndFlush(session)
            val turns = parseTranscript(persisted.transcriptJson)
            syncPracticeSessionLog(persisted, effectiveTurns = turns.size)
            persisted.toDto(includeControlScript = true)
        }

        screenAndDispatchFreeTextRiskSignals(
            sessionId = savedDto.id,
            studyCode = savedDto.studyCode,
            turnNumber = savedDto.transcript.size,
            request.firstResponse,
            request.repracticeOutcome
        )

        return savedDto
    }

    private fun resolveNextState(current: TrialSessionState, action: TrialSessionAction): TrialSessionState {
        return when (action) {
            TrialSessionAction.PAUSE -> when (current) {
                TrialSessionState.ACTIVE, TrialSessionState.PAUSED -> TrialSessionState.PAUSED
                else -> throw ConflictException(ERROR_INVALID_STATE_TRANSITION)
            }
            TrialSessionAction.RESUME -> when (current) {
                TrialSessionState.ACTIVE, TrialSessionState.PAUSED -> TrialSessionState.ACTIVE
                else -> throw ConflictException(ERROR_INVALID_STATE_TRANSITION)
            }
            TrialSessionAction.SKIP -> when (current) {
                TrialSessionState.ACTIVE, TrialSessionState.PAUSED, TrialSessionState.SKIPPED -> TrialSessionState.SKIPPED
                else -> throw ConflictException(ERROR_INVALID_STATE_TRANSITION)
            }
            TrialSessionAction.ABANDON -> when (current) {
                TrialSessionState.ACTIVE, TrialSessionState.PAUSED, TrialSessionState.ABANDONED -> TrialSessionState.ABANDONED
                else -> throw ConflictException(ERROR_INVALID_STATE_TRANSITION)
            }
            TrialSessionAction.COMPLETE -> when (current) {
                TrialSessionState.ACTIVE, TrialSessionState.PAUSED, TrialSessionState.COMPLETED -> TrialSessionState.COMPLETED
                else -> throw ConflictException(ERROR_INVALID_STATE_TRANSITION)
            }
        }
    }

    private fun ensureEndpointAssignments(studentId: Long) {
        val student = studentRepository.findById(studentId).orElse(null) ?: return
        val user = userRepository.findById(studentId).orElse(null) ?: return
        val timestamp = now()

        for (code in ENDPOINT_SCALE_CODES) {
            val existing = assignmentJpaRepository.findAllByStudentIdAndBatteryCodeAndTrialTimepointOrderByIdAsc(
                studentId,
                code,
                TrialCandidateService.TIMEPOINT_ENDPOINT
            )
            if (existing.isEmpty()) {
                assignmentJpaRepository.save(
                    AssessmentAssignmentEntity(
                        student = student,
                        assignedByUser = user,
                        batteryCode = code,
                        status = AssessmentStatus.PENDING,
                        assignedAt = timestamp,
                        trialTimepoint = TrialCandidateService.TIMEPOINT_ENDPOINT
                    )
                )
            }
        }
    }

    private fun resolveRepracticeLinkage(
        studentId: Long,
        enrollment: TrialEnrollmentEntity,
        practiceNumber: Int,
        targetDay: Int,
        requestedRootSessionId: Long?
    ): Pair<Long?, Int> {
        if (requestedRootSessionId != null) {
            val ref = sessionRepository.findById(requestedRootSessionId)
                .orElseThrow { NotFoundException(ERROR_SESSION_NOT_FOUND) }
            if (ref.studentId != studentId) {
                throw ForbiddenException(ERROR_ACCESS_DENIED)
            }
            if (
                ref.practiceNumber != practiceNumber ||
                ref.studyCode != enrollment.studyCode ||
                ref.trialArm != enrollment.trialArm ||
                ref.trialDay != targetDay ||
                ref.state == TrialSessionState.SKIPPED
            ) {
                throw ValidationException(ERROR_ROOT_SESSION_MISMATCH)
            }
            val canonicalRootId = ref.rootSessionId ?: ref.id!!
            val groupSessions = sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(
                studentId,
                practiceNumber
            ).filter { (it.rootSessionId ?: it.id) == canonicalRootId }
            val nextAttempt = (groupSessions.maxOfOrNull { it.attemptNumber } ?: ref.attemptNumber) + 1
            return canonicalRootId to nextAttempt
        }

        val allForPractice = sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(
            studentId,
            practiceNumber
        )
        val sameDay = allForPractice.filter {
            it.studyCode == enrollment.studyCode &&
                it.trialArm == enrollment.trialArm &&
                it.trialDay == targetDay &&
                it.state != TrialSessionState.SKIPPED
        }
        val prev = sameDay.firstOrNull { it.state != TrialSessionState.ABANDONED }
            ?: sameDay.firstOrNull {
                it.state != TrialSessionState.ACTIVE && it.state != TrialSessionState.PAUSED
            }
            ?: return null to 1

        val canonicalRootId = prev.rootSessionId ?: prev.id!!
        val groupSessions = sameDay.filter { (it.rootSessionId ?: it.id) == canonicalRootId }
        val nextAttempt = (groupSessions.maxOfOrNull { it.attemptNumber } ?: prev.attemptNumber) + 1
        return canonicalRootId to nextAttempt
    }

    private fun resolveEffectiveRepracticeCount(
        session: TrialPracticeSessionEntity,
        groupSessions: List<TrialPracticeSessionEntity>
    ): Int {
        if (groupSessions.isEmpty()) {
            return session.repracticeCount.coerceAtLeast(0)
        }
        val effectiveGroup = if (session.id != null && groupSessions.none { it.id == session.id }) {
            groupSessions + session
        } else {
            groupSessions
        }
        return effectiveGroup.sumOf { it.repracticeCount.coerceAtLeast(0) }
    }

    private fun resolveEffectivePostRatings(
        session: TrialPracticeSessionEntity,
        groupSessions: List<TrialPracticeSessionEntity>
    ): Pair<Int?, Int?> {
        val effectivePostMood = session.postMood ?: groupSessions.lastOrNull { it.postMood != null }?.postMood
        val effectivePostBurden = session.postBurden ?: groupSessions.lastOrNull { it.postBurden != null }?.postBurden
        return effectivePostMood to effectivePostBurden
    }

    private fun resolveEffectivePostRatings(session: TrialPracticeSessionEntity): Pair<Int?, Int?> {
        if (session.postMood != null && session.postBurden != null) {
            return session.postMood to session.postBurden
        }
        val rootId = session.rootSessionId ?: session.id!!
        val groupSessions = sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(
            session.studentId,
            session.practiceNumber
        ).filter { (it.rootSessionId ?: it.id) == rootId }
            .sortedWith(compareBy({ it.createdAt }, { it.id }))
        return resolveEffectivePostRatings(session, groupSessions)
    }

    private fun resolveEnrollment(studentId: Long): TrialEnrollmentEntity? {
        return trialEnrollmentRepository.findByStudentIdAndActiveTrue(studentId)
            ?: trialEnrollmentRepository.findByStudentId(studentId).maxByOrNull { it.startDate }
    }

    private fun resolvePracticeNumber(practiceNumber: Int?, trialDay: Int?): Int {
        if (practiceNumber != null) {
            if (practiceNumber !in 1..3) throw ValidationException(ERROR_INVALID_PRACTICE_DAY)
            if (trialDay != null && PRACTICE_NUMBER_TO_DAY[practiceNumber] != trialDay) {
                throw ValidationException(ERROR_INVALID_PRACTICE_DAY)
            }
            return practiceNumber
        }
        if (trialDay != null) {
            return PRACTICE_DAY_TO_NUMBER[trialDay] ?: throw ValidationException(ERROR_INVALID_PRACTICE_DAY)
        }
        throw ValidationException(ERROR_INVALID_PRACTICE_DAY)
    }

    private fun loadOwnedSession(
        studentId: Long,
        sessionId: Long,
        forUpdate: Boolean = false
    ): TrialPracticeSessionEntity {
        val optionalSession = if (forUpdate) {
            sessionRepository.findByIdForUpdate(sessionId)
        } else {
            sessionRepository.findById(sessionId)
        }
        val session = optionalSession.orElseThrow { NotFoundException(ERROR_SESSION_NOT_FOUND) }
        if (session.studentId != studentId) {
            throw ForbiddenException(ERROR_ACCESS_DENIED)
        }
        return session
    }

    private fun requireActiveSession(session: TrialPracticeSessionEntity) {
        if (session.state != TrialSessionState.ACTIVE) {
            throw ConflictException(ERROR_SESSION_NOT_ACTIVE)
        }
    }

    private fun validatePostRatings(postMood: Int?, postBurden: Int?) {
        if (postMood != null && postMood !in 0..10) {
            throw ValidationException(ERROR_INVALID_POST_RATING)
        }
        if (postBurden != null && postBurden !in 0..10) {
            throw ValidationException(ERROR_INVALID_POST_RATING)
        }
    }

    private fun applyTimingUpdates(
        session: TrialPracticeSessionEntity,
        activeSeconds: Int?,
        activeSecondsDelta: Int?,
        technicalIssueSeconds: Int?,
        technicalIssueSecondsDelta: Int?,
        clientEventAt: LocalDateTime?
    ) {
        val resolvedActiveDelta = activeSecondsDelta ?: 0
        val resolvedIssueDelta = technicalIssueSecondsDelta ?: 0

        if (activeSeconds != null) {
            if (activeSeconds < 0) throw ValidationException("NEGATIVE_ACTIVE_SECONDS")
            session.activeSeconds = maxOf(session.activeSeconds, activeSeconds)
        } else if (resolvedActiveDelta > 0) {
            session.activeSeconds += resolvedActiveDelta
        } else if (resolvedActiveDelta < 0) {
            throw ValidationException("NEGATIVE_ACTIVE_SECONDS")
        }

        if (technicalIssueSeconds != null) {
            if (technicalIssueSeconds < 0) throw ValidationException("NEGATIVE_ISSUE_SECONDS")
            session.technicalIssueSeconds = maxOf(session.technicalIssueSeconds, technicalIssueSeconds)
        } else if (resolvedIssueDelta > 0) {
            session.technicalIssueSeconds += resolvedIssueDelta
        } else if (resolvedIssueDelta < 0) {
            throw ValidationException("NEGATIVE_ISSUE_SECONDS")
        }

        // Normalize hadTechnicalIssue strictly from technicalIssueSeconds > 0
        session.hadTechnicalIssue = session.technicalIssueSeconds > 0
        if (clientEventAt != null) {
            session.lastClientEventAt = clientEventAt
        }
    }

    private fun syncPracticeSessionLog(session: TrialPracticeSessionEntity, effectiveTurns: Int) {
        if (session.practiceNumber !in 1..3) return

        val sameDaySessions = sessionRepository
            .findByStudentIdAndSessionDateAndPracticeNumberAndStateNotOrderByCreatedAtAscIdAsc(
                studentId = session.studentId,
                sessionDate = session.sessionDate,
                practiceNumber = session.practiceNumber,
                state = TrialSessionState.ABANDONED
            )
            .ifEmpty { listOf(session) }

        val totalActiveSeconds = sameDaySessions.sumOf { it.activeSeconds.coerceAtLeast(0) }
        val totalIssueSeconds = sameDaySessions.sumOf { it.technicalIssueSeconds.coerceAtLeast(0) }
        val hadTechnicalIssue = totalIssueSeconds > 0
        val totalEffectiveTurns = sameDaySessions.sumOf {
            if (it.id == session.id) effectiveTurns.coerceAtLeast(0) else parseTranscript(it.transcriptJson).size
        }
        val totalRepracticeCount = sameDaySessions.sumOf { it.repracticeCount.coerceAtLeast(0) }
        val firstResponse = sameDaySessions.firstOrNull { !it.firstResponse.isNullOrBlank() }?.firstResponse
        val promptAdopted = sameDaySessions.firstOrNull { it.promptAdopted != null }?.promptAdopted
        val repracticeOutcome = sameDaySessions.lastOrNull { !it.repracticeOutcome.isNullOrBlank() }?.repracticeOutcome
        val postMood = sameDaySessions.lastOrNull { it.postMood != null }?.postMood
        val postBurden = sameDaySessions.lastOrNull { it.postBurden != null }?.postBurden

        PracticeSessionLogEntity.validateInvariants(
            studyCode = session.studyCode,
            practiceNumber = session.practiceNumber,
            activeSeconds = totalActiveSeconds,
            effectiveTurns = totalEffectiveTurns,
            repracticeCount = totalRepracticeCount,
            hadTechnicalIssue = hadTechnicalIssue,
            issueSeconds = totalIssueSeconds
        )

        val existing = practiceLogRepository.findByStudyCodeAndSessionDateAndPracticeNumber(
            studyCode = session.studyCode,
            sessionDate = session.sessionDate,
            practiceNumber = session.practiceNumber
        )

        if (existing != null) {
            existing.updateFrom(
                activeSeconds = totalActiveSeconds,
                effectiveTurns = totalEffectiveTurns,
                repracticeCount = totalRepracticeCount,
                hadTechnicalIssue = hadTechnicalIssue,
                issueSeconds = totalIssueSeconds,
                source = PracticeLogSource.MIST,
                firstResponse = firstResponse,
                promptAdopted = promptAdopted,
                repracticeOutcome = repracticeOutcome,
                postMood = postMood,
                postBurden = postBurden
            )
            practiceLogRepository.saveAndFlush(existing)
        } else {
            practiceLogRepository.saveAndFlush(
                PracticeSessionLogEntity(
                    studyCode = session.studyCode,
                    sessionDate = session.sessionDate,
                    practiceNumber = session.practiceNumber,
                    activeSeconds = totalActiveSeconds,
                    effectiveTurns = totalEffectiveTurns,
                    repracticeCount = totalRepracticeCount,
                    hadTechnicalIssue = hadTechnicalIssue,
                    issueSeconds = totalIssueSeconds,
                    source = PracticeLogSource.MIST,
                    firstResponse = firstResponse,
                    promptAdopted = promptAdopted,
                    repracticeOutcome = repracticeOutcome,
                    postMood = postMood,
                    postBurden = postBurden
                )
            )
        }
    }

    private fun screenAndDispatchFreeTextRiskSignals(
        sessionId: Long,
        studyCode: String,
        turnNumber: Int,
        vararg texts: String?
    ) {
        val signals = linkedMapOf<String, MistRiskSignal>()
        texts.filterNotNull().forEach { freeText ->
            screenChineseRiskKeywords(freeText).forEach { sig ->
                signals.putIfAbsent(sig.signalType, sig)
            }
        }
        dispatchRiskSignalsPostCommit(
            sessionId = sessionId,
            studyCode = studyCode,
            turnNumber = turnNumber,
            signals = signals.values.toList()
        )
    }

    private fun screenChineseRiskKeywords(text: String): List<MistRiskSignal> {
        if (text.isBlank()) return emptyList()
        val signals = mutableListOf<MistRiskSignal>()
        val selfHarmHit = SELF_HARM_KEYWORDS.firstOrNull { text.contains(it) }
        if (selfHarmHit != null) {
            signals.add(
                MistRiskSignal(
                    signalType = SIGNAL_SELF_HARM,
                    severity = "HIGH",
                    matchedRule = selfHarmHit
                )
            )
        }
        val distressHit = DISTRESS_KEYWORDS.firstOrNull { text.contains(it) }
        if (distressHit != null) {
            signals.add(
                MistRiskSignal(
                    signalType = SIGNAL_DISTRESS,
                    severity = "MEDIUM",
                    matchedRule = distressHit
                )
            )
        }
        return signals
    }

    private fun dispatchRiskSignalsPostCommit(
        sessionId: Long,
        studyCode: String,
        turnNumber: Int,
        signals: List<MistRiskSignal>
    ) {
        if (signals.isEmpty()) return
        for (signal in signals) {
            val normalizedType = signal.signalType.trim().uppercase()
            val eventId = "MIST-SESSION-$sessionId-TURN-$turnNumber-$normalizedType"
            val note = "Session $sessionId Turn $turnNumber"
            runCatching {
                externalRiskEventService.submit(
                    studyCode = studyCode,
                    eventId = eventId,
                    signalType = normalizedType,
                    severity = signal.severity,
                    note = note
                )
            }
        }
    }

    private fun parseTranscript(json: String): List<TrialSessionTranscriptTurnDto> {
        if (json.isBlank()) return emptyList()
        return runCatching { objectMapper.readValue(json, transcriptListType) }.getOrDefault(emptyList())
    }

    private fun parseCoachingHistory(json: String): List<TrialSessionCoachingEntryDto> {
        if (json.isBlank()) return emptyList()
        return runCatching { objectMapper.readValue(json, coachingListType) }.getOrDefault(emptyList())
    }

    private fun parseReportNode(json: String?): Map<String, Any?>? {
        if (json.isNullOrBlank()) return null
        return try {
            val node = objectMapper.readTree(json)
            when {
                node == null || node.isNull -> {
                    logger.warn("Failed to parse report_json (type={})", node?.nodeType ?: "null")
                    null
                }
                node.isObject -> objectMapper.convertValue(node, reportMapType)
                node.isArray -> mapOf("items" to objectMapper.convertValue(node, anyListType))
                else -> {
                    logger.warn("Failed to parse report_json (type={})", node.nodeType)
                    null
                }
            }
        } catch (ex: Exception) {
            logger.warn("Failed to parse report_json (type={})", ex::class.simpleName)
            null
        }
    }

    private fun TrialSessionReportEntity.toDto(): TrialSessionReportDto {
        return TrialSessionReportDto(
            id = id,
            sessionId = sessionId,
            rootSessionId = rootSessionId,
            attemptNumber = attemptNumber,
            mistConversationId = mistConversationId,
            report = parseReportNode(reportJson).orEmpty(),
            createdAt = createdAt
        )
    }

    private fun TrialPracticeSessionEntity.toDto(
        includeControlScript: Boolean,
        preloadedReports: List<TrialSessionReportDto>? = null,
        postMoodOverride: Int? = postMood,
        postBurdenOverride: Int? = postBurden,
        repracticeCountOverride: Int? = null
    ): TrialPracticeSessionDto {
        val isControl = trialArm == TrialArm.CONTROL
        val script = if (includeControlScript && isControl) {
            scriptCatalog.getControlScriptByPractice(practiceNumber)
        } else {
            null
        }
        val readingDto = if (isControl) {
            val spec = scriptCatalog.getStaticReadingSessionByPractice(practiceNumber)
            val readingCatalog = scriptCatalog.getStaticReadingCatalog()
            val pageNumbers = spec?.pageNumbers ?: emptyList()
            TrialReadingSessionDto(
                taskCode = taskCode ?: spec?.taskCode.orEmpty(),
                materialVersion = materialVersion ?: readingCatalog?.materialVersion.orEmpty(),
                pageNumbers = pageNumbers,
                viewedPages = parseViewedPages(viewedPagesJson),
                currentPage = currentPage ?: pageNumbers.firstOrNull(),
                visibleSeconds = activeSeconds,
                pauseSeconds = pauseSeconds,
                waitSeconds = technicalIssueSeconds,
                readingConfirmed = readingConfirmed,
                completedAt = completedAt,
                activeDeviceToken = activeDeviceToken,
                displayNotice = readingCatalog?.displayNotice,
                instructions = spec?.instructions,
                pages = scriptCatalog.getStaticReadingPages(pageNumbers)
            )
        } else {
            null
        }
        val resolvedRootId = rootSessionId ?: id!!
        val resolvedReports = preloadedReports ?: reportRepository
            .findByRootSessionIdOrderByAttemptNumberAscCreatedAtAscIdAsc(resolvedRootId)
            .map { it.toDto() }
        val effectiveRepracticeCount = if (isControl) {
            null
        } else {
            repracticeCountOverride ?: run {
                val groupSessions = sessionRepository.findByStudentIdAndPracticeNumberOrderByCreatedAtDesc(
                    studentId,
                    practiceNumber
                ).filter { (it.rootSessionId ?: it.id) == resolvedRootId }
                resolveEffectiveRepracticeCount(this, groupSessions)
            }
        }
        return TrialPracticeSessionDto(
            id = id!!,
            studyCode = studyCode,
            trialArm = trialArm,
            trialDay = trialDay,
            practiceNumber = practiceNumber,
            sessionDate = sessionDate,
            scenarioTitle = scenarioTitle,
            state = state,
            rootSessionId = resolvedRootId,
            attemptNumber = attemptNumber,
            mistConversationId = mistConversationId,
            transcript = parseTranscript(transcriptJson),
            coachingHistory = parseCoachingHistory(coachingHistoryJson),
            report = parseReportNode(reportJson),
            reports = resolvedReports,
            firstResponse = firstResponse,
            promptAdopted = promptAdopted,
            repracticeCount = effectiveRepracticeCount,
            repracticeOutcome = repracticeOutcome,
            activeSeconds = activeSeconds,
            technicalIssueSeconds = technicalIssueSeconds,
            hadTechnicalIssue = hadTechnicalIssue,
            postMood = postMoodOverride,
            postBurden = postBurdenOverride,
            lastClientEventAt = lastClientEventAt,
            controlScript = script,
            readingSession = readingDto,
            createdAt = createdAt,
            updatedAt = updatedAt
        )
    }

    private fun DailyShortMeasureEntity.toDailyDto() = TrialDailyPushService.toDailyLogDto(this)
}
