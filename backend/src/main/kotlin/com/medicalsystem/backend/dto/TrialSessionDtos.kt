package com.medicalsystem.backend.dto

import com.medicalsystem.backend.config.ControlScriptScenario
import com.medicalsystem.backend.config.StaticReadingPage
import com.medicalsystem.backend.entity.BehavioralTaskStatus
import com.medicalsystem.backend.entity.TrialCandidateStatus
import com.medicalsystem.backend.entity.TrialSessionState
import com.medicalsystem.backend.model.AssessmentStatus
import com.medicalsystem.backend.model.TrialArm
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime

enum class TrialSessionAction {
    PAUSE,
    RESUME,
    SKIP,
    ABANDON,
    COMPLETE
}

enum class TrialReadingEventType {
    PAGE_VIEW,
    HEARTBEAT,
    PAUSE,
    RESUME,
    COMPLETE,
    EARLY_END,
    SKIP
}

data class TrialReadingEventRequestDto(
    val eventId: String,
    val eventType: TrialReadingEventType,
    val pageNumber: Int? = null,
    val visibleSec: Int? = null,
    val pauseSec: Int? = null,
    val waitSec: Int? = null,
    val confirmed: Boolean? = null,
    val deviceSessionToken: String? = null,
    val clientEventAt: LocalDateTime? = null
)

data class TrialReadingSlotDto(
    val taskCode: String,
    val title: String,
    val pageNumbers: List<Int> = emptyList(),
    val instructions: String = "",
    val plannedMinutes: Int = 30,
    val materialVersion: String = "",
    val displayNotice: String? = null,
    val activeDialogue: Boolean = false,
    val postForm: String = "POST_SESSION",
    val pages: List<StaticReadingPage> = emptyList()
)

data class TrialReadingSessionDto(
    val taskCode: String,
    val materialVersion: String,
    val pageNumbers: List<Int> = emptyList(),
    val viewedPages: List<Int> = emptyList(),
    val currentPage: Int? = null,
    val visibleSeconds: Int = 0,
    val pauseSeconds: Int = 0,
    val waitSeconds: Int = 0,
    val readingConfirmed: Boolean = false,
    val completedAt: LocalDateTime? = null,
    val activeDeviceToken: String? = null,
    val displayNotice: String? = null,
    val instructions: String? = null,
    val pages: List<StaticReadingPage> = emptyList()
)

data class TrialSessionStartRequestDto(
    val practiceNumber: Int? = null,
    val trialDay: Int? = null,
    val forceNew: Boolean? = false,
    val rootSessionId: Long? = null
)

data class TrialSessionTurnRequestDto(
    val userText: String? = null,
    val presetOptionId: String? = null,
    val firstResponse: String? = null,
    val promptAdopted: Boolean? = null,
    val activeSeconds: Int? = null,
    val activeSecondsDelta: Int? = 0,
    val technicalIssueSeconds: Int? = null,
    val technicalIssueSecondsDelta: Int? = 0,
    val clientEventAt: LocalDateTime? = null,
    val idempotencyKey: String? = null
)

data class TrialSessionCoachingRequestDto(
    val activeSeconds: Int? = null,
    val activeSecondsDelta: Int? = 0,
    val technicalIssueSeconds: Int? = null,
    val technicalIssueSecondsDelta: Int? = 0,
    val clientEventAt: LocalDateTime? = null,
    val idempotencyKey: String? = null
)

data class TrialSessionReportRequestDto(
    val postMood: Int? = null,
    val postBurden: Int? = null,
    val activeSeconds: Int? = null,
    val activeSecondsDelta: Int? = 0,
    val technicalIssueSeconds: Int? = null,
    val technicalIssueSecondsDelta: Int? = 0,
    val clientEventAt: LocalDateTime? = null,
    val idempotencyKey: String? = null
)

data class TrialSessionRepracticeRequestDto(
    val repracticeOutcome: String? = null,
    val note: String? = null,
    val activeSeconds: Int? = null,
    val activeSecondsDelta: Int? = 0,
    val technicalIssueSeconds: Int? = null,
    val technicalIssueSecondsDelta: Int? = 0,
    val clientEventAt: LocalDateTime? = null
)

data class TrialSessionStateRequestDto(
    val action: TrialSessionAction,
    val postMood: Int? = null,
    val postBurden: Int? = null,
    val firstResponse: String? = null,
    val promptAdopted: Boolean? = null,
    val repracticeOutcome: String? = null,
    val activeSeconds: Int? = null,
    val activeSecondsDelta: Int? = 0,
    val technicalIssueSeconds: Int? = null,
    val technicalIssueSecondsDelta: Int? = 0,
    val clientEventAt: LocalDateTime? = null
)

data class TrialSessionTranscriptTurnDto(
    val turnNumber: Int,
    val userText: String,
    val npcText: String,
    val userStrategy: String? = null,
    val strategySort: String? = null,
    val botEmotion: String? = null,
    val promptVersion: String? = null,
    val presetOptionId: String? = null,
    val timestamp: String,
    val idempotencyKey: String? = null
)

data class TrialSessionCoachingEntryDto(
    val turnNumber: Int,
    val currentStage: Int? = null,
    val score: Int? = null,
    val goalContent: String? = null,
    val strategyName: String? = null,
    val strategyDescription: String? = null,
    val exampleSentence: String? = null,
    val checklist: List<String> = emptyList(),
    val fixedPrompt: String? = null,
    val requestedAt: String
)

data class TrialSessionReportDto(
    val id: Long,
    val sessionId: Long,
    val rootSessionId: Long,
    val attemptNumber: Int,
    val mistConversationId: String? = null,
    val report: Map<String, Any?>,
    val createdAt: Instant
)

data class TrialPracticeSessionDto(
    val id: Long,
    val studyCode: String,
    val trialArm: TrialArm,
    val trialDay: Int,
    val practiceNumber: Int,
    val sessionDate: LocalDate,
    val scenarioTitle: String,
    val state: TrialSessionState,
    val rootSessionId: Long? = null,
    val attemptNumber: Int = 1,
    val mistConversationId: String? = null,
    val transcript: List<TrialSessionTranscriptTurnDto> = emptyList(),
    val coachingHistory: List<TrialSessionCoachingEntryDto> = emptyList(),
    val report: Map<String, Any?>? = null,
    val reports: List<TrialSessionReportDto> = emptyList(),
    val firstResponse: String? = null,
    val promptAdopted: Boolean? = null,
    val repracticeCount: Int? = 0,
    val repracticeOutcome: String? = null,
    val activeSeconds: Int = 0,
    val technicalIssueSeconds: Int = 0,
    val hadTechnicalIssue: Boolean = false,
    val postMood: Int? = null,
    val postBurden: Int? = null,
    val lastClientEventAt: LocalDateTime? = null,
    val controlScript: ControlScriptScenario? = null,
    val readingSession: TrialReadingSessionDto? = null,
    val createdAt: LocalDateTime,
    val updatedAt: LocalDateTime
)

data class TrialTimelineAssessmentStatusDto(
    val timepoint: String,
    val scaleCode: String,
    val assignmentId: Long? = null,
    val status: AssessmentStatus? = null
)

data class TrialTimelinePracticeSlotDto(
    val dayNumber: Int,
    val practiceNumber: Int,
    val theme: String,
    val scenarioTitle: String,
    val scenarioContext: String? = null,
    val fixedChecklist: List<String> = emptyList(),
    val unlocked: Boolean,
    val session: TrialPracticeSessionDto? = null,
    val postSessionAssessment: TrialTimelineAssessmentStatusDto? = null,
    val readingSlot: TrialReadingSlotDto? = null
)

data class TrialTimelineBehavioralTaskSlotDto(
    val timepoint: String,
    val dayNumber: Int,
    val scenarioCode: String,
    val title: String,
    val unlocked: Boolean,
    val status: BehavioralTaskStatus? = null,
    val blindToken: String? = null
)

data class TrialTimelineDto(
    val enrolled: Boolean,
    val candidateStatus: TrialCandidateStatus? = null,
    val studyCode: String? = null,
    val aliasDisplay: String? = null,
    val trialArm: TrialArm? = null,
    val startDate: LocalDate? = null,
    val currentTrialDay: Int,
    val strictDayLock: Boolean,
    val onboardingCompleted: Boolean,
    val endpointUnlocked: Boolean,
    val practiceSlots: List<TrialTimelinePracticeSlotDto>,
    val behavioralTasks: List<TrialTimelineBehavioralTaskSlotDto>,
    val todayDailyMeasure: TrialDailyLogDto? = null,
    val dailyMeasureAvailable: Boolean = false,
    val dailyMeasuresCompleted: Int = 0,
    val dailyMeasuresAssigned: Int = 0,
    val baselineAssessments: List<TrialTimelineAssessmentStatusDto> = emptyList(),
    val endpointAssessments: List<TrialTimelineAssessmentStatusDto> = emptyList()
)
