import { ApiError, apiFetch, apiUrl } from './client';

export type TrialCandidateStatus =
  | 'SCREENED_INELIGIBLE'
  | 'CONSENTED'
  | 'DEFERRED'
  | 'BASELINE_PENDING'
  | 'RANDOMIZED'
  | 'ACTIVE'
  | 'DROPPED_OUT'
  | 'COMPLETED';

export type TrialArm = 'MIST' | 'CONTROL';

export type DailyMeasureStatus = 'ASSIGNED' | 'COMPLETED';

export type DailyAvoidanceReason = 'COMPUTED' | 'NO_OPPORTUNITY' | 'MISSING';

export type SupportCategory = 'TECHNICAL' | 'PROFESSIONAL' | 'OTHER';

export type TrialHelpRequestStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export type TrialSessionState = 'ACTIVE' | 'PAUSED' | 'SKIPPED' | 'ABANDONED' | 'COMPLETED';

export type PracticeLogSource = 'MIST' | 'MANUAL';

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface TrialFunnelDto {
  totalCandidates: number;
  countsByStatus: Partial<Record<TrialCandidateStatus, number>>;
  mistCount: number;
  controlCount: number;
}

export interface TrialCandidateDto {
  studyCode: string | null;
  aliasDisplay: string | null;
  status: TrialCandidateStatus;
  trialArm: TrialArm | null;
  lsasTotalScore: number | null;
  meetsLsasThreshold: boolean | null;
  baselineCovariatesCompleted: boolean;
  day1BehavioralTaskCompleted: boolean;
  base7NeedsTherapyReview?: boolean;
  deferralReason: string | null;
  dropoutReason: string | null;
  dropoutStage: string | null;
  consentedAt: string | null;
  randomizedAt: string | null;
  deferredAt: string | null;
  droppedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchSubjectDto {
  studyCode: string;
  aliasDisplay: string;
  active: boolean;
  enrolledAt: string;
  note: string | null;
}

export interface ResearchResolveResponse {
  studyCode: string;
  studentId: number;
}

export interface TrialProgressRow {
  studyCode: string;
  aliasDisplay: string;
  practicesCompleted: number;
  totalActiveMinutes: number;
  totalSupportMinutes: number;
  flags: Record<string, boolean>;
  totalIssueSeconds: number;
  totalEffectiveTurns: number | null;
  totalRepracticeCount: number | null;
}

export interface TrialHelpRequestDto {
  id: number;
  studyCode: string | null;
  aliasDisplay: string | null;
  trialDay: number | null;
  sessionId: number | null;
  category: SupportCategory;
  description: string;
  status: TrialHelpRequestStatus;
  handlingOutcome: string | null;
  responseMinutes: number | null;
  handledByStaffId: number | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ResolveHelpPayload {
  handlingOutcome: string;
  responseMinutes: number;
  supportMinutes?: number | null;
  note?: string | null;
}

export interface ManualPracticeLogPayload {
  studyCode: string;
  sessionDate: string;
  practiceNumber: number;
  activeSeconds: number;
  effectiveTurns: number;
  repracticeCount?: number;
  hadTechnicalIssue?: boolean;
  issueSeconds?: number;
  source?: PracticeLogSource;
}

export interface PracticeLogIngestResult {
  accepted: number;
  upserted: number;
}

export interface SupportLogPayload {
  studyCode: string;
  contactDate: string;
  minutes: number;
  category: SupportCategory;
  note?: string | null;
}

export interface SupportContactLogResponse {
  id: number;
  studyCode: string;
  contactDate: string;
  minutes: number;
  category: SupportCategory;
  note: string | null;
  staffId: number;
}

export interface BlindRubricLevelDto {
  score: number;
  label: string;
}

export interface BlindRubricCriterionDto {
  id: string;
  name: string;
  description?: string;
  maxScore: number;
  levels: BlindRubricLevelDto[];
}

export interface BlindRubricDto {
  totalMax: number;
  criteria: BlindRubricCriterionDto[];
}

export interface BlindRatingSummaryDto {
  ratingId: number;
  raterSlot: number;
  criterion1Score: number | null;
  criterion2Score: number | null;
  totalScore: number | null;
  note: string | null;
  ratedAt: string;
}

export interface BlindQueueItemDto {
  blindToken: string;
  scenarioTitle: string;
  scenarioPrompt: string;
  turn1UserText: string;
  turn1NpcReply: string;
  secondPrompt: string | null;
  turn2UserText: string;
  rubric: BlindRubricDto | null;
  ratingsCount: number;
  myRating: BlindRatingSummaryDto | null;
}

export interface BlindRatingSubmitDto {
  criterion1Score: number | null;
  criterion2Score: number | null;
  note?: string | null;
}

export interface BlindRatingResultDto {
  ratingId: number;
  blindToken: string;
  raterSlot: number;
  criterion1Score: number | null;
  criterion2Score: number | null;
  totalScore: number | null;
  note: string | null;
  ratedAt: string;
  ratingsCount: number;
  exactMatch: boolean | null;
  withinOnePoint: boolean | null;
  meanScore: number | null;
}

export interface TrialSessionTranscriptTurnDto {
  turnNumber: number;
  userText: string;
  npcText: string;
  userStrategy: string | null;
  strategySort: string | null;
  botEmotion: string | null;
  promptVersion: string | null;
  presetOptionId: string | null;
  timestamp: string;
}

export interface TrialSessionCoachingEntryDto {
  turnNumber: number;
  currentStage: number | null;
  score: number | null;
  goalContent: string | null;
  strategyName: string | null;
  strategyDescription: string | null;
  exampleSentence: string | null;
  checklist: string[];
  fixedPrompt: string | null;
  requestedAt: string;
}

export interface MistFeedbackAuditDto {
  id: number;
  practiceSessionId: number;
  studyCode: string;
  auditorStaffId: number;
  turnNumber: number | null;
  coachingAccurate: boolean | null;
  toneAppropriate: boolean | null;
  reportAccurate: boolean | null;
  issueCategory: string | null;
  note: string | null;
  auditedAt: string;
}

export interface MistAuditAgreementMetricsDto {
  totalAudits: number;
  coachingAccurateRate: number | null;
  toneAppropriateRate: number | null;
  reportAccurateRate: number | null;
  coachingAgreementRate: number | null;
  toneAgreementRate: number | null;
  reportAgreementRate: number | null;
}

export interface MistFeedbackAuditResponseDto {
  audit: MistFeedbackAuditDto;
  metrics: MistAuditAgreementMetricsDto;
}

export interface MistFeedbackAuditSessionDto {
  sessionId: number;
  studyCode: string;
  aliasDisplay: string;
  trialDay: number;
  practiceNumber: number;
  sessionDate: string;
  scenarioTitle: string;
  state: TrialSessionState;
  transcript: TrialSessionTranscriptTurnDto[];
  coachingHistory: TrialSessionCoachingEntryDto[];
  report: JsonValue | null;
  audits: MistFeedbackAuditDto[];
}

export interface FeedbackAuditPayload {
  practiceSessionId: number;
  turnNumber?: number | null;
  coachingAccurate?: boolean | null;
  toneAppropriate?: boolean | null;
  reportAccurate?: boolean | null;
  issueCategory?: string | null;
  note?: string | null;
}

export interface TrialDailyLogDto {
  id: number;
  studentId: number;
  trialDay: number;
  logDate: string;
  trialArm: TrialArm;
  status: DailyMeasureStatus;
  measureVersion: string;
  q1MoodScore: number | null;
  q2HadOpportunity: boolean | null;
  q3Avoided: boolean | null;
  q4TensionScore: number | null;
  answeredAt: string | null;
  moodNow?: number | null;
  interestLow?: number | null;
  moodLow?: number | null;
  participated?: number | null;
  avoided?: number | null;
  symptomScore?: number | null;
  avoidancePercent?: number | null;
  avoidanceReason?: DailyAvoidanceReason;
}

export interface TrialStudentResultsDto {
  studentId: number;
  studyCode: string;
  trialArm: TrialArm;
  startDate: string;
  active: boolean;
  assignedCount: number;
  completedCount: number;
  logs: TrialDailyLogDto[];
  avoidanceRate: number | null;
  avoidedOpportunityDays: number;
  opportunityAnsweredDays: number;
  noOpportunityDays: number;
  missedDays: number;
}

export interface TrialResultsDto {
  studyCode: string;
  students: TrialStudentResultsDto[];
}

export interface TrialExportDailyMeasureDto {
  trialDay: number;
  status: DailyMeasureStatus;
  measureVersion?: string;
  q1MoodScore: number | null;
  q2HadOpportunity: boolean | null;
  q3Avoided: boolean | null;
  q4TensionScore: number | null;
  moodNow?: number | null;
  interestLow?: number | null;
  moodLow?: number | null;
  participated?: number | null;
  avoided?: number | null;
  symptomScore?: number | null;
  avoidancePercent?: number | null;
  avoidanceReason?: DailyAvoidanceReason;
}

export interface TrialExportPostSessionDto {
  timepoint: string | null;
  recordedAt: string | null;
  moodNow: number | null;
  burden: number | null;
  difficulty: string | null;
  difficultyOther: string | null;
}

export interface TrialExportRowDto {
  studyCode: string | null;
  aliasDisplay: string | null;
  status: TrialCandidateStatus | null;
  trialArm: TrialArm | null;
  consentAccepted: boolean;
  lsasScreenScore: number | null;
  lsasFearScore: number | null;
  lsasAvoidanceScore: number | null;
  commSelfEfficacyBaseline: number | null;
  commSelfEfficacyEndpoint: number | null;
  bfne12Baseline: number | null;
  bfne12Endpoint: number | null;
  bfne12BaselineRawAnswers: string | null;
  bfne12EndpointRawAnswers: string | null;
  lsasEndpointScore: number | null;
  covariatesSummary: string | null;
  endpointFeedbackSummary: string | null;
  base7Distress?: number | null;
  base7Impact?: number | null;
  base7Willingness?: number | null;
  base7Expectancy?: number | null;
  base7Preference?: string | null;
  base7PriorTool?: string | null;
  base7CurrentHelp?: string | null;
  base7NeedsTherapyReview?: boolean;
  exitAcceptability?: number | null;
  exitOtherTool?: string | null;
  exitSupportChangeCounsel?: string | null;
  exitSupportChangeTherapy?: string | null;
  exitSupportChangeMedicine?: string | null;
  exitComment?: string | null;
  transferOrder?: 'AB' | 'BA' | string | null;
  baselineScenarioCode?: string | null;
  endpointScenarioCode?: string | null;
  postSessionRecords?: TrialExportPostSessionDto[];
  postSessionCount?: number;
  deferralReason: string | null;
  dropoutReason: string | null;
  dropoutStage: string | null;
  baselineRater1: number | null;
  baselineRater2: number | null;
  baselineMean: number | null;
  endpointRater1: number | null;
  endpointRater2: number | null;
  endpointMean: number | null;
  raterAgreementRate: number | null;
  dailyMeasures: Record<string, TrialExportDailyMeasureDto>;
  dailyAssignedCount: number;
  dailyCompletedCount: number;
  avoidanceRate: number | null;
  avoidedOpportunityDays: number;
  opportunityAnsweredDays: number;
  noOpportunityDays: number;
  missedDays: number;
  practicesCompleted: number;
  totalActiveSeconds: number;
  totalEffectiveTurns: number | null;
  totalReportCount: number | null;
  totalRepracticeCount: number | null;
  readingSessionsCompleted: number | null;
  readingSessionsPartial: number | null;
  readingTotalVisibleSeconds: number | null;
  readingTotalPauseSeconds: number | null;
  readingTotalWaitSeconds: number | null;
  readingDistinctPagesTotal: number | null;
  readingMaterialVersion: string | null;
  hadTechnicalIssue: boolean;
  totalIssueSeconds: number;
  supportContactCount: number;
  totalSupportMinutes: number;
  helpRequestCount: number;
  mistAuditCount: number;
  externalRiskEventCount: number;
}

export interface TrialExportBundleDto {
  generatedAt: string;
  totalRows: number;
  cohortRaterAgreementRate: number | null;
  rows: TrialExportRowDto[];
}

export function getTrialFunnel(token: string): Promise<TrialFunnelDto> {
  return apiFetch<TrialFunnelDto>('/api/research/trial/funnel', { token });
}

export function getTrialCandidates(token: string): Promise<TrialCandidateDto[]> {
  return apiFetch<TrialCandidateDto[]>('/api/research/trial/candidates', { token });
}

export function randomizeTrialCandidate(
  token: string,
  studyCode: string,
  startDate?: string
): Promise<TrialCandidateDto> {
  return apiFetch<TrialCandidateDto>(
    `/api/research/trial/candidates/${encodeURIComponent(studyCode)}/randomize`,
    {
      method: 'POST',
      token,
      body: startDate ? { startDate } : {},
    }
  );
}

export function deferTrialCandidate(
  token: string,
  studyCode: string,
  reason?: string
): Promise<TrialCandidateDto> {
  return apiFetch<TrialCandidateDto>(
    `/api/research/trial/candidates/${encodeURIComponent(studyCode)}/defer`,
    {
      method: 'POST',
      token,
      body: reason !== undefined ? { reason } : {},
    }
  );
}

export function dropoutTrialCandidate(
  token: string,
  studyCode: string,
  reason?: string,
  stage?: string
): Promise<TrialCandidateDto> {
  return apiFetch<TrialCandidateDto>(
    `/api/research/trial/candidates/${encodeURIComponent(studyCode)}/dropout`,
    {
      method: 'POST',
      token,
      body: {
        ...(reason !== undefined ? { reason } : {}),
        ...(stage !== undefined ? { stage } : {}),
      },
    }
  );
}

export function getResearchSubjects(token: string): Promise<ResearchSubjectDto[]> {
  return apiFetch<ResearchSubjectDto[]>('/api/research/subjects', { token });
}

export function resolveStudyCode(token: string, studyCode: string): Promise<ResearchResolveResponse> {
  return apiFetch<ResearchResolveResponse>(
    `/api/research/resolve/${encodeURIComponent(studyCode)}`,
    { token }
  );
}

export function getTrialProgress(token: string): Promise<TrialProgressRow[]> {
  return apiFetch<TrialProgressRow[]>('/api/research/trial/progress', { token });
}

export function getTrialHelpRequests(token: string): Promise<TrialHelpRequestDto[]> {
  return apiFetch<TrialHelpRequestDto[]>('/api/research/trial/help-requests', { token });
}

export function resolveTrialHelpRequest(
  token: string,
  id: number,
  payload: ResolveHelpPayload
): Promise<TrialHelpRequestDto> {
  return apiFetch<TrialHelpRequestDto>(`/api/research/trial/help-requests/${id}/resolve`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function createManualPracticeLog(
  token: string,
  payload: ManualPracticeLogPayload
): Promise<PracticeLogIngestResult> {
  return apiFetch<PracticeLogIngestResult>('/api/research/practice-logs', {
    method: 'POST',
    token,
    body: {
      logs: [
        {
          ...payload,
          source: payload.source ?? 'MANUAL',
        },
      ],
    },
  });
}

export function createSupportLog(
  token: string,
  payload: SupportLogPayload
): Promise<SupportContactLogResponse> {
  return apiFetch<SupportContactLogResponse>('/api/research/support-logs', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function getBlindRatingQueue(token: string): Promise<BlindQueueItemDto[]> {
  return apiFetch<BlindQueueItemDto[]>('/api/research/trial/ratings/queue', { token });
}

export function submitBlindRating(
  token: string,
  blindToken: string,
  payload: BlindRatingSubmitDto
): Promise<BlindRatingResultDto> {
  return apiFetch<BlindRatingResultDto>(
    `/api/research/trial/ratings/${encodeURIComponent(blindToken)}`,
    {
      method: 'POST',
      token,
      body: payload,
    }
  );
}

export function getMistAuditSessions(token: string): Promise<MistFeedbackAuditSessionDto[]> {
  return apiFetch<MistFeedbackAuditSessionDto[]>(
    '/api/research/trial/feedback-audits/sessions',
    { token }
  );
}

export function submitMistFeedbackAudit(
  token: string,
  payload: FeedbackAuditPayload
): Promise<MistFeedbackAuditResponseDto> {
  return apiFetch<MistFeedbackAuditResponseDto>('/api/research/trial/feedback-audits', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function getTrialStudentResults(token: string, studyCode: string): Promise<TrialResultsDto> {
  return apiFetch<TrialResultsDto>('/api/research/trial/results', {
    token,
    params: { studyCode },
  });
}

export function exportTrialJson(token: string): Promise<TrialExportBundleDto> {
  return apiFetch<TrialExportBundleDto>('/api/research/trial/export', {
    token,
    params: { format: 'json' },
  });
}

async function fetchCsvBlob(path: string, token: string, cache?: RequestCache): Promise<Blob> {
  const url = apiUrl(path, { format: 'csv' });
  const response = await fetch(url, {
    cache,
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status || 500} ${response.statusText || 'Error'}`;
    try {
      const errorBody = await response.json();
      if (errorBody && typeof errorBody === 'object') {
        const record = errorBody as { error?: string; message?: string };
        errorMessage = record.error || record.message || errorMessage;
      }
    } catch {
      // Fallback if response body is not JSON
    }
    throw new ApiError(errorMessage, response.status || 500);
  }

  return response.blob();
}

export function exportTrialCsvBlob(token: string): Promise<Blob> {
  return fetchCsvBlob('/api/research/trial/export', token);
}

export function exportTrialIdentityMapCsvBlob(token: string): Promise<Blob> {
  return fetchCsvBlob('/api/research/trial/export/identity-map', token, 'no-store');
}
