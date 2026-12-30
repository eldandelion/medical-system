/**
 * Mobile Intake API Client
 * Interacts with Spring Boot Intake Backend (/api)
 */

export interface StudentDto {
  studentNumber: string;
  fullName: string;
  phone: string;
  registeredAt: string;
}

export interface AuthResponse {
  token: string;
  studentNumber?: string;
  fullName?: string;
  phone?: string;
  student?: StudentDto;
  role?: 'STUDENT' | 'TEACHER' | 'DOCTOR' | 'HEAD_COUNSELLOR' | 'ADMIN' | string;
  name?: string;
  userId?: number;
}

export interface AssessmentCatalogItem {
  batteryCode: string;
  title: string;
  subtitle?: string | null;
  duration: string;
  questionCount: number;
  isEnabled: boolean;
}

export interface StaffStudentDto {
  id: string;
  studentNumber?: string;
  name: string;
  major: string;
  riskLevel?: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface RegisterRequest {
  studentNumber: string;
  fullName: string;
  phone: string;
  password?: string;
  verificationCode?: string;
}

export interface CheckAvailabilityResponse {
  studentNumberAvailable: boolean;
  phoneAvailable: boolean;
  message?: string;
}

export interface LoginRequest {
  identifier?: string;
  studentNumber?: string;
  password?: string;
}

export interface ScaleSummaryDto {
  code: string;
  title: string;
  subtitle?: string;
  description: string;
  questionCount: number;
  estimatedMinutes: number;
  status: AssessmentStatus;
  answeredCount?: number;
  completionPercentage?: number;
  trialTimepoint?: string | null;
}

export interface ScaleDraftDto {
  scaleCode: string;
  answers: Record<string, any>;
  updatedAt: number;
}

export interface ScaleOption {
  value: any;
  label: string;
  hasTextInput?: boolean;
  textInputPlaceholder?: string;
  textInputLabel?: string;
}

// ---------------------------------------------------------------------------
// Referral Domain DTOs
// ---------------------------------------------------------------------------

export type ReferralType = 'INITIAL' | 'FOLLOW_UP' | 'EMERGENCY';

export type ReferralStatus =
  | 'DRAFT'
  | 'AWAITING_APPROVAL'
  | 'AWAITING_REVIEW'
  | 'AWAITING_TRIAGE'
  | 'WAITING_FOR_SCHEDULING'
  | 'WAITING_FOR_APPOINTMENT'
  | 'AWAITING_FEEDBACK_APPROVAL'
  | 'NEEDS_REASSIGNMENT'
  | 'REJECTED'
  | 'RECALLED'
  | 'CLOSED'
  | 'ERROR'
  | 'PENDING';

export type RiskStatus = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ReferredByDto {
  name: string;
}

export interface ReferralDto {
  id: string;
  studentId: number;
  studentName: string;
  studentNumber: string;
  type: ReferralType;
  date: string; // ISO-8601 LocalDateTime
  title: string;
  description: string;
  riskLevel: RiskStatus;
  status: ReferralStatus;
  referredBy: ReferredByDto;
  availableActions: string[];
}

export interface ReferralStudentDemographicsDto {
  studentId: string;
  school: string;
  grade: string;
  phone: string;
  age?: number | null;
  gender?: string | null;
}

export interface TriageInfoDto {
  isFirstVisit: boolean;
  isMedicated: boolean;
  priorTherapy: string;
  scidDiagnosis?: string | null;
  fullDescription: string;
}

export interface RiskAssessmentDto {
  ideation: boolean;
  attempt: boolean;
  selfHarm: boolean;
  notes?: string | null;
}

export interface AttachmentDto {
  name: string;
  size: string;
  fileId?: number | null;
}

export interface FeedbackDto {
  summary: string;
  followUp: string;
  attachments: AttachmentDto[];
}

export interface ReferralDetailsDto {
  baseInfo: ReferralDto;
  studentDemographics: ReferralStudentDemographicsDto;
  triageInfo: TriageInfoDto;
  riskAssessment: RiskAssessmentDto;
  feedback?: FeedbackDto | null;
  attachments: AttachmentDto[];
}

export interface DestinationDto {
  hospital: string;
  department: string;
  doctor: string;
  admin: string;
  transferDate?: string | null;
  appointmentTime?: string | null;
}

export interface ReferralStepDto {
  id: string;
  type: string; // INITIATION, REVIEW, TRIAGE, SCHEDULING, EVALUATION, FEEDBACK
  time: string;
  status: string; // COMPLETED, ACTIVE, PENDING, ISSUE
  reason?: string | null;
}

export interface ReferralTrackingDto {
  destination?: DestinationDto | null;
  steps?: ReferralStepDto[] | null;
}

export interface AssessmentMatrixRow {
  key: string;
  label: string;
}

export interface ScaleQuestion {
  id: string;
  text: string;
  orderNum: number;
  type: string; // 'single_choice' | 'multiple_choice' | 'number' | 'slider' | 'text' | 'select' | 'date' | 'matrix_single'
  field?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  minLabel?: string;
  maxLabel?: string;
  options: ScaleOption[];
  sectionCode?: string;
  sectionTitle?: string;
  icon?: string;
  zeroOptionLabel?: string;
  required?: boolean;
  exclusiveOptions?: string[];
  matrixRows?: AssessmentMatrixRow[];
  multiline?: boolean;
}

export interface BatterySection {
  code: string;
  title: string;
  questionCount: number;
  orderNum: number;
}

export interface ScaleIntroItem {
  icon?: string;
  title: string;
  description: string;
}

export interface ScaleDetail {
  code: string;
  title: string;
  subtitle?: string;
  description: string;
  estimatedMinutes: number;
  instructions?: string;
  introItems?: ScaleIntroItem[];
  questions: ScaleQuestion[];
  sections?: BatterySection[];
  noPrefill?: boolean;
}

export interface StudentDemographicsDto {
  isSubmitted: boolean;
  gender?: string | null;
  ethnicity?: string | null;
  major?: string | null;
  birthday?: string | null;
  idCardNumber?: string | null;
  email?: string | null;
  homeAddress?: string | null;
  emergencyContact?: string | null;
  emergencyPhone?: string | null;
  completedAt?: string | null;
}

export interface StaffContactDto {
  name: string;
  phone?: string | null;
  email?: string | null;
}

export interface StudentProfileDto {
  studentNumber: string;
  fullName: string;
  phone: string;
  registeredAt: string;
  isDemographicsSubmitted: boolean;
  demographics: StudentDemographicsDto;
  headCounsellor?: StaffContactDto | null;
  assignedTeacher?: StaffContactDto | null;
}

export interface StaffProfileDetailsDto {
  employeeNumber: string;
  organization?: string | null;
  department?: string | null;
  title?: string | null;
  contactNumber?: string | null;
}

export interface UserProfileDto {
  id: number;
  name: string;
  role: string;
  email: string;
  avatarInitial?: string | null;
  avatarBg?: string | null;
  passwordLastChanged?: string | null;
  staffProfile?: StaffProfileDetailsDto | null;
}

export interface SubmitScaleResponse {
  scaleCode: string;
  status: string;
  completedAt: string;
}

// ---------------------------------------------------------------------------
// Notification DTOs
// ---------------------------------------------------------------------------

export type NotificationPayloadValue = string | number | boolean | string[] | null | undefined;

export interface NotificationDto {
  id: number;
  userId: number;
  messageCode: string;
  payload: Record<string, NotificationPayloadValue>;
  isRead: boolean;
  createdAt: string;
  actionType: string;
  actionTargetId: number | null;
  isActionAvailable: boolean;
  canCreateReferral?: boolean | null;
}

// ---------------------------------------------------------------------------
// MIST Trial Domain DTOs
// ---------------------------------------------------------------------------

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

export type DailyMeasureStatus = 'ASSIGNED' | 'COMPLETED' | 'SKIPPED';

export type DailyAvoidanceReason = 'COMPUTED' | 'NO_OPPORTUNITY' | 'MISSING';

export type AssessmentStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';

export type TrialSessionAction = 'PAUSE' | 'RESUME' | 'SKIP' | 'ABANDON' | 'COMPLETE';

export type TrialSessionState = 'ACTIVE' | 'PAUSED' | 'SKIPPED' | 'ABANDONED' | 'COMPLETED';

export type BehavioralTaskTimepoint = 'BASELINE' | 'ENDPOINT';

export type BehavioralTaskStatus = 'TURN1_SUBMITTED' | 'SUBMITTED';

export type SupportCategory = 'TECHNICAL' | 'PROFESSIONAL' | 'OTHER';

export type TrialHelpRequestStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';

export type TrialAnswerValue = string | number | boolean | string[] | Record<string, string | null> | null;

export interface TrialOnboardingStatusDto {
  status?: TrialCandidateStatus | null;
  consentAccepted: boolean;
  consentedAt?: string | null;
  consentVersion?: string | null;
  lsasTotalScore?: number | null;
  lsasFearScore?: number | null;
  lsasAvoidanceScore?: number | null;
  meetsLsasThreshold?: boolean | null;
  lsasAssignmentId?: number | null;
  commSelfEfficacyCompleted?: boolean;
  bfne12Completed?: boolean;
  baselineCovariatesCompleted: boolean;
  day1BehavioralTaskCompleted: boolean;
  eligibleForRandomization: boolean;
  studyCode?: string | null;
  aliasDisplay?: string | null;
  trialArm?: TrialArm | null;
  enrollmentId?: number | null;
  randomizedAt?: string | null;
  deferralReason?: string | null;
  deferredAt?: string | null;
  dropoutReason?: string | null;
  dropoutStage?: string | null;
  droppedAt?: string | null;
}

export interface TrialAssessmentOptionDto {
  value: string | number | boolean;
  label: string;
  hasTextInput?: boolean;
  textInputPlaceholder?: string | null;
  textInputLabel?: string | null;
}

export interface TrialAssessmentQuestionDto {
  id: string;
  text: string;
  orderNum?: number | null;
  type: string;
  field?: string | null;
  placeholder?: string | null;
  min?: number | null;
  max?: number | null;
  step?: number | null;
  unit?: string | null;
  minLabel?: string | null;
  maxLabel?: string | null;
  icon?: string | null;
  zeroOptionLabel?: string | null;
  sectionCode?: string | null;
  sectionTitle?: string | null;
  options?: TrialAssessmentOptionDto[] | null;
  required?: boolean;
  exclusiveOptions?: string[];
  matrixRows?: AssessmentMatrixRow[];
  multiline?: boolean;
}

export interface TrialAssessmentSectionDto {
  id: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  questionCount: number;
  orderNum: number;
  questions: TrialAssessmentQuestionDto[];
}

export interface AssignedByDto {
  name: string;
  initial: string;
}

export interface AssessmentDetailsDto {
  id: number;
  title: string;
  subtitle?: string | null;
  batteryCode: string;
  assignedBy: AssignedByDto;
  duration: string;
  status: AssessmentStatus;
  sections: TrialAssessmentSectionDto[];
  requiredQuestionIds: string[];
  savedAnswers?: Record<string, TrialAnswerValue> | null;
  questions?: TrialAssessmentQuestionDto[] | null;
  noPrefill?: boolean;
}

export interface TrialAssessmentPrepareResponseDto {
  assignmentId: number;
  timepoint: string;
  scaleCode: string;
  status: AssessmentStatus;
  assessment: AssessmentDetailsDto;
}

export interface TrialAssessmentSubmitResponseDto {
  success: boolean;
  assignmentId: number;
  timepoint: string;
  scaleCode: string;
  status: string;
  totalQuestionsAnswered: number;
  completedAt: string;
  onboarding?: TrialOnboardingStatusDto | null;
}

export interface ControlNpcTurnDto {
  turnNumber: number;
  npcName: string;
  npcText: string;
}

export interface ControlPresetOptionDto {
  id: string;
  turnNumber: number;
  label: string;
  text: string;
}

export interface ControlRepracticeStepDto {
  step: number;
  instruction: string;
}

export interface ControlScriptScenarioDto {
  dayNumber: number;
  practiceNumber: number;
  theme: string;
  title: string;
  scenarioContext: string;
  fixedPrompt: string;
  npcTurns: ControlNpcTurnDto[];
  presetReplyOptions: ControlPresetOptionDto[];
  fixedChecklist: string[];
  repracticeSteps: ControlRepracticeStepDto[];
}

export interface TrialSessionTranscriptTurnDto {
  turnNumber: number;
  userText: string;
  npcText: string;
  userStrategy?: string | null;
  strategySort?: string | null;
  botEmotion?: string | null;
  promptVersion?: string | null;
  presetOptionId?: string | null;
  timestamp: string;
}

export interface TrialSessionCoachingEntryDto {
  turnNumber: number;
  currentStage?: number | null;
  score?: number | null;
  goalContent?: string | null;
  strategyName?: string | null;
  strategyDescription?: string | null;
  exampleSentence?: string | null;
  checklist: string[];
  fixedPrompt?: string | null;
  requestedAt: string;
}

export interface TrialSessionReportDto {
  id: number;
  sessionId: number;
  rootSessionId: number;
  attemptNumber: number;
  mistConversationId?: string | null;
  report: Record<string, unknown>;
  createdAt: string;
}

export type TrialReadingEventType =
  | 'PAGE_VIEW'
  | 'HEARTBEAT'
  | 'PAUSE'
  | 'RESUME'
  | 'COMPLETE'
  | 'EARLY_END'
  | 'SKIP';

export interface TrialReadingEventRequestDto {
  eventId: string;
  eventType: TrialReadingEventType;
  pageNumber?: number;
  visibleSec?: number;
  pauseSec?: number;
  waitSec?: number;
  confirmed?: boolean;
  deviceSessionToken?: string;
  clientEventAt?: string;
}

export interface StaticReadingBlockDto {
  type: 'heading' | 'text' | string;
  text: string;
}

export interface StaticReadingPageDto {
  pageNumber: number;
  blocks: StaticReadingBlockDto[];
}

export interface TrialReadingSlotDto {
  taskCode: string;
  title: string;
  pageNumbers: number[];
  instructions: string;
  plannedMinutes: number;
  materialVersion: string;
  displayNotice?: string | null;
  activeDialogue: boolean;
  postForm: string;
  pages: StaticReadingPageDto[];
}

export interface TrialReadingSessionDto {
  taskCode: string;
  materialVersion: string;
  pageNumbers: number[];
  viewedPages: number[];
  currentPage?: number | null;
  visibleSeconds: number;
  pauseSeconds: number;
  waitSeconds: number;
  readingConfirmed: boolean;
  completedAt?: string | null;
  activeDeviceToken?: string | null;
  displayNotice?: string | null;
  instructions?: string | null;
  pages: StaticReadingPageDto[];
}

export interface TrialPracticeSessionDto {
  id: number;
  rootSessionId?: number;
  attemptNumber?: number;
  studyCode: string;
  trialArm: TrialArm;
  trialDay: number;
  practiceNumber: number;
  sessionDate: string;
  scenarioTitle: string;
  state: TrialSessionState;
  mistConversationId?: string | null;
  transcript: TrialSessionTranscriptTurnDto[];
  coachingHistory: TrialSessionCoachingEntryDto[];
  report?: Record<string, unknown> | null;
  reports?: TrialSessionReportDto[];
  firstResponse?: string | null;
  promptAdopted?: boolean | null;
  repracticeCount: number | null;
  repracticeOutcome?: string | null;
  activeSeconds: number;
  technicalIssueSeconds: number;
  hadTechnicalIssue: boolean;
  postMood?: number | null;
  postBurden?: number | null;
  lastClientEventAt?: string | null;
  controlScript?: ControlScriptScenarioDto | null;
  readingSession?: TrialReadingSessionDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrialSessionTurnRequestDto {
  userText?: string;
  presetOptionId?: string;
  firstResponse?: string;
  promptAdopted?: boolean;
  activeSeconds?: number;
  activeSecondsDelta?: number;
  technicalIssueSeconds?: number;
  technicalIssueSecondsDelta?: number;
  clientEventAt?: string;
  idempotencyKey?: string;
}

export interface TrialSessionCoachingRequestDto {
  activeSeconds?: number;
  activeSecondsDelta?: number;
  technicalIssueSeconds?: number;
  technicalIssueSecondsDelta?: number;
  clientEventAt?: string;
  idempotencyKey?: string;
}

export interface TrialSessionReportRequestDto {
  postMood?: number;
  postBurden?: number;
  activeSeconds?: number;
  activeSecondsDelta?: number;
  technicalIssueSeconds?: number;
  technicalIssueSecondsDelta?: number;
  clientEventAt?: string;
  idempotencyKey?: string;
}

export interface TrialSessionRepracticeRequestDto {
  repracticeOutcome?: string;
  note?: string;
  activeSeconds?: number;
  activeSecondsDelta?: number;
  technicalIssueSeconds?: number;
  technicalIssueSecondsDelta?: number;
  clientEventAt?: string;
}

export interface TrialSessionStateRequestDto {
  action: TrialSessionAction;
  postMood?: number;
  postBurden?: number;
  firstResponse?: string;
  promptAdopted?: boolean;
  repracticeOutcome?: string;
  activeSeconds?: number;
  activeSecondsDelta?: number;
  technicalIssueSeconds?: number;
  technicalIssueSecondsDelta?: number;
  clientEventAt?: string;
}

export interface TrialTimelineAssessmentStatusDto {
  timepoint: string;
  scaleCode: string;
  assignmentId?: number | null;
  status?: AssessmentStatus | null;
}

export interface TrialTimelinePracticeSlotDto {
  dayNumber: number;
  practiceNumber: number;
  theme: string;
  scenarioTitle: string;
  scenarioContext?: string | null;
  fixedChecklist?: string[];
  unlocked: boolean;
  session?: TrialPracticeSessionDto | null;
  postSessionAssessment?: TrialTimelineAssessmentStatusDto | null;
  readingSlot?: TrialReadingSlotDto | null;
}

export interface TrialTimelineBehavioralTaskSlotDto {
  timepoint: string;
  dayNumber: number;
  scenarioCode: string;
  title: string;
  unlocked: boolean;
  status?: BehavioralTaskStatus | null;
  blindToken?: string | null;
}

export interface TrialDailyLogDto {
  id: number;
  studentId: number;
  trialDay: number;
  logDate: string;
  trialArm: TrialArm;
  status: DailyMeasureStatus;
  measureVersion: string;
  q1MoodScore?: number | null;
  moodNow?: number | null;
  interestLow?: number | null;
  moodLow?: number | null;
  participated?: number | null;
  avoided?: number | null;
  symptomScore?: number | null;
  avoidancePercent?: number | null;
  avoidanceReason?: DailyAvoidanceReason | null;
  q2HadOpportunity?: boolean | null;
  q3Avoided?: boolean | null;
  q4TensionScore?: number | null;
  answeredAt?: string | null;
}

export interface TrialTimelineDto {
  enrolled: boolean;
  candidateStatus?: TrialCandidateStatus | null;
  studyCode?: string | null;
  aliasDisplay?: string | null;
  trialArm?: TrialArm | null;
  startDate?: string | null;
  currentTrialDay: number;
  strictDayLock: boolean;
  onboardingCompleted: boolean;
  endpointUnlocked: boolean;
  practiceSlots: TrialTimelinePracticeSlotDto[];
  behavioralTasks: TrialTimelineBehavioralTaskSlotDto[];
  todayDailyMeasure?: TrialDailyLogDto | null;
  dailyMeasureAvailable?: boolean;
  dailyMeasuresCompleted: number;
  dailyMeasuresAssigned: number;
  baselineAssessments: TrialTimelineAssessmentStatusDto[];
  endpointAssessments: TrialTimelineAssessmentStatusDto[];
}

export interface TrialDailyMeasureItemDto {
  id: string;
  scope: string;
  prompt: string;
  type: string;
  min: number;
  max?: number;
  step?: number;
  anchors: string[];
  options?: string[];
  values?: number[];
  conditionalOn?: string | null;
}

export interface TrialDailyMeasureDefinitionDto {
  measureVersion: string;
  items: TrialDailyMeasureItemDto[];
  countingGuidance: string;
  guidance: string;
}

export interface TrialDailyLogSubmitDto {
  q1MoodScore: number | null;
  moodNow?: number | null;
  interestLow: number | null;
  moodLow: number | null;
  participated: number | null;
  avoided: number | null;
}

export interface BehavioralRubricLevelDto {
  score: number;
  label: string;
}

export interface BehavioralRubricCriterionDto {
  id: string;
  name: string;
  description: string;
  maxScore: number;
  levels: BehavioralRubricLevelDto[];
}

export interface BehavioralRubricDto {
  totalMax: number;
  criteria: BehavioralRubricCriterionDto[];
}

export interface BehavioralTaskTurn1SubmitRequestDto {
  turn1UserText: string;
}

export interface BehavioralTaskSubmissionDto {
  taskId: number;
  blindToken: string;
  timepoint: BehavioralTaskTimepoint;
  scenarioCode: string;
  turn1UserText: string;
  turn1NpcReply: string;
  secondPrompt?: string | null;
  turn2UserText: string;
  turn2NpcReply: string;
  status: BehavioralTaskStatus;
  submittedAt: string;
}

export interface BehavioralTaskDefinitionResponseDto {
  timepoint: string;
  dayNumber: number;
  scenarioCode: string;
  title: string;
  prompt: string;
  turn1FixedNpcReply?: string | null;
  secondPrompt?: string | null;
  turn2ClosingNpcReply?: string | null;
  rubric?: BehavioralRubricDto | null;
  turn1Submitted?: boolean;
  submitted: boolean;
  submission?: BehavioralTaskSubmissionDto | null;
}

export interface TrialHelpRequestCreateDto {
  category: SupportCategory;
  description: string;
  trialDay?: number;
  sessionId?: number;
}

export interface TrialHelpRequestDto {
  id: number;
  studyCode?: string | null;
  aliasDisplay?: string | null;
  trialDay?: number | null;
  sessionId?: number | null;
  category: SupportCategory;
  description: string;
  status: TrialHelpRequestStatus;
  handlingOutcome?: string | null;
  responseMinutes?: number | null;
  handledByStaffId?: number | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface TrialDevResetDeletedCountsDto {
  readingEvents: number;
  sessionReports: number;
  practiceSessions: number;
  practiceSessionLogs: number;
  dailyShortMeasures: number;
  behavioralTasks: number;
  behavioralBlindRatings: number;
  trialAssignments: number;
  scaleDrafts: number;
  dailyMeasureNotifications: number;
  randomizationSlotsReleased: number;
  enrollments: number;
  candidates: number;
  identityMappings: number;
  researchSubjects: number;
}

export interface TrialDevResetProgressResponseDto {
  reset: boolean;
  studentId: number;
  studyCode: string | null;
  trialArm: 'MIST' | 'CONTROL' | null;
  deletedCounts: TrialDevResetDeletedCountsDto;
}

const TOKEN_KEY = 'mobile_intake_token';

export const TRIAL_SESSION_REQUEST_TIMEOUT_MS = 60_000;
export const TRIAL_TURN_REQUEST_TIMEOUT_MS = 150_000;

export type TrialTurnErrorCategory = 'delivery' | 'timeout' | 'conflict' | 'upstream' | 'unknown';

export interface ClassifiedTrialTurnError {
  category: TrialTurnErrorCategory;
  message: string;
}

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

type RequestOptions = RequestInit & { timeoutMs?: number; skipAuth?: boolean };

let inMemoryToken: string | null = null;
let useMemoryFallback = false;

export const tokenStorage = {
  get: (): string | null => {
    if (useMemoryFallback) {
      return inMemoryToken;
    }
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return inMemoryToken;
    }
  },
  set: (token: string) => {
    inMemoryToken = token;
    try {
      localStorage.setItem(TOKEN_KEY, token);
      useMemoryFallback = false;
    } catch {
      // Restricted storage / quota exceeded — keep token in memory for current session
      useMemoryFallback = true;
    }
  },
  clear: () => {
    inMemoryToken = null;
    useMemoryFallback = false;
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Ignore storage access failures on clear
    }
  },
};

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs, skipAuth, ...init } = options;
  const token = skipAuth ? null : tokenStorage.get();
  const mergedHeaders = new Headers(init.headers);
  if (!mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  const headers: Record<string, string> = {};
  mergedHeaders.forEach((value, key) => {
    const normalizedKey =
      key === 'authorization' ? 'Authorization' : key === 'content-type' ? 'Content-Type' : key;
    headers[normalizedKey] = value;
  });

  const controller = timeoutMs ? new AbortController() : null;
  let timedOut = false;
  let onCallerAbort: (() => void) | null = null;
  if (controller && init.signal) {
    if (init.signal.aborted) {
      controller.abort();
    } else {
      onCallerAbort = () => controller.abort();
      init.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }
  const timeoutId =
    timeoutMs && controller
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers,
      keepalive: init.keepalive,
      ...(controller ? { signal: controller.signal } : init.signal ? { signal: init.signal } : {}),
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('请求超时，请稍后重试');
    }
    throw err;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (onCallerAbort && init.signal) {
      init.signal.removeEventListener('abort', onCallerAbort);
    }
  }

  if (!res.ok) {
    let errorMsg = `请求失败 (${res.status})`;
    try {
      const errData: unknown = await res.json();
      if (typeof errData === 'object' && errData !== null) {
        const record = errData as { error?: unknown; message?: unknown };
        if (typeof record.error === 'string' && record.error.trim()) {
          errorMsg = record.error;
        } else if (typeof record.message === 'string' && record.message.trim()) {
          errorMsg = record.message;
        }
      }
    } catch {
      errorMsg = `请求失败 (${res.status})`;
    }
    if (res.status === 401 && token && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(errorMsg, res.status);
  }

  if (res.status === 204) {
    return null as unknown as T;
  }

  const text = await res.text();
  if (!text) {
    return null as unknown as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError('服务器响应格式异常', res.status);
  }
}

export const intakeApi = {
  // Auth
  register: (data: RegisterRequest) =>
    request<AuthResponse>('/api/auth/student-register', {
      method: 'POST',
      body: JSON.stringify(data),
      skipAuth: true,
    }),

  login: (data: LoginRequest) => {
    const id = data.identifier || data.studentNumber || '';
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: id,
        studentNumber: id,
        password: data.password || '',
      }),
      skipAuth: true,
    });
  },

  loginWithSms: (phone: string, code: string) =>
    request<AuthResponse>('/api/auth/login-sms', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
      skipAuth: true,
    }),

  sendCode: (phone: string, purpose: 'REGISTRATION' | 'LOGIN' = 'REGISTRATION', studentNumber?: string) =>
    request<{ phone: string; devCode?: string; expiresInSeconds: number }>('/api/auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ phone, purpose, studentNumber: studentNumber || undefined }),
      skipAuth: true,
    }),

  checkAvailability: (studentNumber?: string, phone?: string) =>
    request<CheckAvailabilityResponse>(
      `/api/auth/check-availability?${new URLSearchParams({
        ...(studentNumber ? { studentNumber } : {}),
        ...(phone ? { phone } : {}),
      }).toString()}`,
      { skipAuth: true }
    ),

  verifyCode: (phone: string, code: string, purpose: 'REGISTRATION' | 'LOGIN' = 'REGISTRATION') =>
    request<{ valid: boolean }>('/api/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ phone, code, purpose }),
      skipAuth: true,
    }),

  getMe: () => request<StudentDto>('/api/auth/me'),

  getMyProfile: () => request<StudentProfileDto>('/api/students/me/profile'),

  getUserProfile: () => request<UserProfileDto>('/api/user/profile'),

  // Scales
  getScales: () => request<ScaleSummaryDto[]>('/api/scales'),

  getScaleDetail: (code: string) => request<ScaleDetail>(`/api/scales/${encodeURIComponent(code)}`),

  submitScale: (code: string, answers: Record<string, any>) =>
    request<SubmitScaleResponse>(`/api/scales/${encodeURIComponent(code)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  getSubmission: (code: string, timepoint?: string | null) =>
    request<{
      scaleCode: string;
      status: string;
      completedAt: string;
      answers: Record<string, any>;
      trialTimepoint?: string | null;
    }>(
      timepoint
        ? `/api/scales/${encodeURIComponent(code)}/submission?timepoint=${encodeURIComponent(timepoint)}`
        : `/api/scales/${encodeURIComponent(code)}/submission`
    ),

  // In-session drafts
  getDraft: (code: string) =>
    request<ScaleDraftDto | null>(`/api/scales/${encodeURIComponent(code)}/draft`),

  saveDraft: (code: string, data: { answers: Record<string, any>; updatedAt: number }, keepalive?: boolean) =>
    request<void>(`/api/scales/${encodeURIComponent(code)}/draft`, {
      method: 'PUT',
      body: JSON.stringify(data),
      keepalive,
    }),

  deleteDraft: (code: string) =>
    request<void>(`/api/scales/${encodeURIComponent(code)}/draft`, {
      method: 'DELETE',
    }),

  // Referrals
  getReferrals: () => request<ReferralDto[]>('/api/referrals'),

  getReferralDetails: (id: string | number) =>
    request<ReferralDetailsDto>(`/api/referrals/${encodeURIComponent(String(id))}`),

  getReferralTracking: (id: string | number) =>
    request<ReferralTrackingDto>(`/api/referrals/${encodeURIComponent(String(id))}/tracking`),

  // Teacher assessment dispatch
  getAssessmentCatalog: () => request<AssessmentCatalogItem[]>('/api/assessments/catalog'),

  getStaffStudents: () => request<StaffStudentDto[]>('/api/students'),

  assignAssessment: (studentId: number, batteryCode: string, dueDate?: string) =>
    request<{ assignedCount: number }>('/api/assessments/assign', {
      method: 'POST',
      body: JSON.stringify({
        studentId,
        batteryCodes: [batteryCode],
        dueDate: dueDate || undefined,
      }),
    }),

  // Notifications
  getNotifications: () => request<NotificationDto[]>('/api/notifications'),

  markNotificationRead: (id: number) =>
    request<void>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    }),

  markAllNotificationsRead: () =>
    request<void>('/api/notifications/read-all', {
      method: 'PATCH',
    }),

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
      `/api/trial/assessments/${encodeURIComponent(timepoint)}/${encodeURIComponent(code)}/prepare`,
      { method: 'POST' }
    ),

  submitTrialAssessment: (
    timepoint: string,
    code: string,
    answers: Record<string, TrialAnswerValue>
  ) =>
    request<TrialAssessmentSubmitResponseDto>(
      `/api/trial/assessments/${encodeURIComponent(timepoint)}/${encodeURIComponent(code)}/submit`,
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
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${sessionId}/turn`, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: TRIAL_TURN_REQUEST_TIMEOUT_MS,
    }),

  requestTrialCoaching: (sessionId: number, payload?: TrialSessionCoachingRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${sessionId}/coaching`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  requestTrialReport: (sessionId: number, payload?: TrialSessionReportRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${sessionId}/report`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  recordTrialRepractice: (
    sessionId: number,
    outcome?: string,
    payload?: Omit<TrialSessionRepracticeRequestDto, 'repracticeOutcome'>
  ) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${sessionId}/repractice`, {
      method: 'POST',
      body: JSON.stringify({
        ...(outcome !== undefined ? { repracticeOutcome: outcome } : {}),
        ...(payload ?? {}),
      }),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  updateTrialSessionState: (sessionId: number, payload: TrialSessionStateRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${sessionId}/state`, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: TRIAL_SESSION_REQUEST_TIMEOUT_MS,
    }),

  recordReadingEvent: (sessionId: number, payload: TrialReadingEventRequestDto) =>
    request<TrialPracticeSessionDto>(`/api/trial/sessions/${sessionId}/reading-events`, {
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
      date ? `/api/trial/daily-measure/log?date=${encodeURIComponent(date)}` : '/api/trial/daily-measure/log',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Behavioral Tasks
  getBehavioralTaskDefinition: (timepoint: string) =>
    request<BehavioralTaskDefinitionResponseDto>(
      `/api/trial/behavioral-tasks/${encodeURIComponent(timepoint)}`
    ),

  submitBehavioralTaskTurn1: (
    timepoint: string,
    payload: BehavioralTaskTurn1SubmitRequestDto
  ) =>
    request<BehavioralTaskDefinitionResponseDto>(
      `/api/trial/behavioral-tasks/${encodeURIComponent(timepoint)}/turn1`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  submitBehavioralTask: (timepoint: string, turn1UserText: string, turn2UserText: string) =>
    request<BehavioralTaskSubmissionDto>(
      `/api/trial/behavioral-tasks/${encodeURIComponent(timepoint)}`,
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
