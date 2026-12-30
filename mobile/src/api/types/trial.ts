import type { AssessmentMatrixRow, AssessmentStatus } from './scales';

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

export type TrialTurnErrorCategory = 'delivery' | 'timeout' | 'conflict' | 'upstream' | 'unknown';

export interface ClassifiedTrialTurnError {
  category: TrialTurnErrorCategory;
  message: string;
}
