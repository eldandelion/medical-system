import { ApiError, encodePathSegment, request } from './httpClient';
import type {
  BehavioralTaskDefinitionResponseDto,
  BehavioralTaskSubmissionDto,
  BehavioralTaskTurn1SubmitRequestDto,
  ClassifiedTrialTurnError,
  TrialAnswerValue,
  TrialAssessmentPrepareResponseDto,
  TrialAssessmentSubmitResponseDto,
  TrialDailyLogDto,
  TrialDailyLogSubmitDto,
  TrialDailyMeasureDefinitionDto,
  TrialDevResetProgressResponseDto,
  TrialHelpRequestCreateDto,
  TrialHelpRequestDto,
  TrialOnboardingStatusDto,
  TrialPracticeSessionDto,
  TrialReadingEventRequestDto,
  TrialSessionCoachingRequestDto,
  TrialSessionReportRequestDto,
  TrialSessionRepracticeRequestDto,
  TrialSessionStateRequestDto,
  TrialSessionTurnRequestDto,
  TrialTimelineDto,
} from './types/trial';

export const TRIAL_SESSION_REQUEST_TIMEOUT_MS = 60_000;
export const TRIAL_TURN_REQUEST_TIMEOUT_MS = 150_000;

const TRIAL_TURN_TIMEOUT_MESSAGE =
  '发送状态暂时无法确认。你的消息已保留，可以重试，也可以暂停后再回来。';
const TRIAL_TURN_DELIVERY_MESSAGE =
  '网络连接异常，消息可能未能送达。你的消息已保留，请检查网络后重试。';
const TRIAL_TURN_CONFLICT_MESSAGE =
  '上一条请求可能仍在处理中，请稍候片刻再重试。你的消息已保留。';
const TRIAL_TURN_UPSTREAM_MESSAGE =
  'AI 服务暂时不可用，请稍后重试。你的消息已保留。';
const TRIAL_TURN_UNKNOWN_MESSAGE =
  '发送暂时失败，请稍后重试。你的消息已保留。';

export function classifyTrialTurnError(err: unknown): ClassifiedTrialTurnError {
  const status = err instanceof ApiError ? err.status : undefined;
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';
  const lowerMessage = rawMessage.toLowerCase();
  const errorName =
    err instanceof Error
      ? err.name
      : typeof err === 'object' && err !== null && 'name' in err && typeof (err as { name: unknown }).name === 'string'
        ? (err as { name: string }).name
        : '';

  if (
    errorName === 'AbortError' ||
    lowerMessage.includes('model_timeout') ||
    lowerMessage.includes('mist_timeout') ||
    lowerMessage.includes('mist timeout') ||
    lowerMessage.includes('请求超时') ||
    lowerMessage.includes('aborted')
  ) {
    return { category: 'timeout', message: TRIAL_TURN_TIMEOUT_MESSAGE };
  }

  if (
    status === 409 ||
    lowerMessage.includes('conversation_conflict') ||
    lowerMessage.includes('idempotency_conflict')
  ) {
    return { category: 'conflict', message: TRIAL_TURN_CONFLICT_MESSAGE };
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lowerMessage.includes('model_unavailable') ||
    lowerMessage.includes('mist_unavailable') ||
    lowerMessage.includes('invalid_model_output') ||
    lowerMessage.includes('invalid_upstream_response') ||
    lowerMessage.includes('llm_unconfigured')
  ) {
    return { category: 'upstream', message: TRIAL_TURN_UPSTREAM_MESSAGE };
  }

  if (
    status === undefined &&
    (err instanceof TypeError ||
      lowerMessage.includes('failed to fetch') ||
      lowerMessage.includes('networkerror') ||
      lowerMessage.includes('load failed') ||
      lowerMessage.includes('network request failed'))
  ) {
    return { category: 'delivery', message: TRIAL_TURN_DELIVERY_MESSAGE };
  }

  return { category: 'unknown', message: TRIAL_TURN_UNKNOWN_MESSAGE };
}

export const trialApi = {
  // Trial Onboarding
  getOnboardingStatus: () => request<TrialOnboardingStatusDto>('/api/trial/onboarding/status'),

  recordTrialConsent: (accepted: boolean, consentVersion?: string) =>
    request<TrialOnboardingStatusDto>('/api/trial/onboarding/consent', {
      method: 'POST',
      body: JSON.stringify({
        accepted,
        ...(consentVersion ? { consentVersion } : {}),
      }),
    }),

  withdrawTrialConsent: (reason?: string) =>
    request<TrialOnboardingStatusDto>('/api/trial/onboarding/withdraw', {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    }),

  syncTrialScreening: (lsasAssignmentId?: number) =>
    request<TrialOnboardingStatusDto>('/api/trial/onboarding/screening-sync', {
      method: 'POST',
      body: JSON.stringify(lsasAssignmentId !== undefined ? { lsasAssignmentId } : {}),
    }),

  randomizeTrial: (startDate?: string) =>
    request<TrialOnboardingStatusDto>('/api/trial/onboarding/randomize', {
      method: 'POST',
      body: JSON.stringify(startDate ? { startDate } : {}),
    }),

  // Repeat Trial Assessments
  prepareTrialAssessment: (timepoint: string, code: string) =>
    request<TrialAssessmentPrepareResponseDto>(
      `/api/trial/assessments/${encodePathSegment(timepoint)}/${encodePathSegment(code)}/prepare`,
      { method: 'POST' }
    ),

  submitTrialAssessment: (
    timepoint: string,
    code: string,
    answers: Record<string, TrialAnswerValue>
  ) =>
    request<TrialAssessmentSubmitResponseDto>(
      `/api/trial/assessments/${encodePathSegment(timepoint)}/${encodePathSegment(code)}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
      }
    ),

  // Trial Sessions & Timeline
  getTrialTimeline: () => request<TrialTimelineDto>('/api/trial/sessions/timeline'),

  startTrialSession: (
    dayNumber: number,
    practiceNumber?: number,
    options?: { forceNew?: boolean; rootSessionId?: number }
  ) =>
    request<TrialPracticeSessionDto>('/api/trial/sessions/start', {
      method: 'POST',
      body: JSON.stringify({
        trialDay: dayNumber,
        ...(practiceNumber !== undefined ? { practiceNumber } : {}),
        ...(options?.forceNew ? { forceNew: true } : {}),
        ...(options?.rootSessionId !== undefined ? { rootSessionId: options.rootSessionId } : {}),
      }),
    }),

  submitTrialTurn: (sessionId: number, payload: TrialSessionTurnRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${encodePathSegment(sessionId)}/turn`, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: TRIAL_TURN_REQUEST_TIMEOUT_MS,
    }),

  requestTrialCoaching: (sessionId: number, payload?: TrialSessionCoachingRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${encodePathSegment(sessionId)}/coaching`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  requestTrialReport: (sessionId: number, payload?: TrialSessionReportRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${encodePathSegment(sessionId)}/report`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  recordTrialRepractice: (
    sessionId: number,
    outcome?: string,
    payload?: Omit<TrialSessionRepracticeRequestDto, 'repracticeOutcome'>
  ) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${encodePathSegment(sessionId)}/repractice`, {
      method: 'POST',
      body: JSON.stringify({
        ...(outcome !== undefined ? { repracticeOutcome: outcome } : {}),
        ...(payload ?? {}),
      }),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  updateTrialSessionState: (sessionId: number, payload: TrialSessionStateRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${encodePathSegment(sessionId)}/state`, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  recordReadingEvent: (sessionId: number, payload: TrialReadingEventRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${encodePathSegment(sessionId)}/reading-events`, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  // Daily Short Measure
  getDailyMeasureDefinition: () =>
    request<TrialDailyMeasureDefinitionDto>('/api/trial/daily-measure/definition'),

  getTodayDailyMeasure: () =>
    request<TrialDailyLogDto | null>('/api/trial/daily-measure/today'),

  getDailyMeasureHistory: () =>
    request<TrialDailyLogDto[]>('/api/trial/daily-measure/history'),

  submitDailyMeasureLog: (payload: TrialDailyLogSubmitDto, date?: string) =>
    request<TrialDailyLogDto>(
      date ? `/api/trial/daily-measure/log?date=${encodePathSegment(date)}` : '/api/trial/daily-measure/log',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Behavioral Tasks
  getBehavioralTaskDefinition: (timepoint: string) =>
    request<BehavioralTaskDefinitionResponseDto>(
      `/api/trial/behavioral-tasks/${encodePathSegment(timepoint)}`
    ),

  submitBehavioralTaskTurn1: (
    timepoint: string,
    payload: BehavioralTaskTurn1SubmitRequestDto
  ) =>
    request<BehavioralTaskDefinitionResponseDto>(
      `/api/trial/behavioral-tasks/${encodePathSegment(timepoint)}/turn1`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  submitBehavioralTask: (timepoint: string, turn1UserText: string, turn2UserText: string) =>
    request<BehavioralTaskSubmissionDto>(
      `/api/trial/behavioral-tasks/${encodePathSegment(timepoint)}`,
      {
        method: 'POST',
        body: JSON.stringify({ turn1UserText, turn2UserText }),
      }
    ),

  // Help Requests
  submitTrialHelpRequest: (payload: TrialHelpRequestCreateDto) =>
    request<TrialHelpRequestDto>('/api/trial/help-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyTrialHelpRequests: () =>
    request<TrialHelpRequestDto[]>('/api/trial/help-requests/mine'),

  // Dev-only trial reset (Option B)
  resetTrialProgressDev: () => {
    if (!import.meta.env.DEV && import.meta.env.VITE_ENABLE_TRIAL_DEV_TOOLS !== 'true') {
      return Promise.reject(new ApiError('Not available in production', 404));
    }
    return request<TrialDevResetProgressResponseDto>('/api/trial/dev/reset-progress', {
      method: 'POST',
    });
  },
};
