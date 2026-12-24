import {
  BlindQueueItemDto,
  MistFeedbackAuditDto,
  MistFeedbackAuditSessionDto,
  ResearchSubjectDto,
  TrialCandidateDto,
  TrialDailyLogDto,
  TrialExportBundleDto,
  TrialFunnelDto,
  TrialHelpRequestDto,
  TrialProgressRow,
  TrialResultsDto,
} from '../../api/trial';

export const mockResearchSubjectsDb: ResearchSubjectDto[] = [
  {
    studyCode: 'SUB-MIST-001',
    aliasDisplay: '受试者 M01',
    active: true,
    enrolledAt: '2026-12-01T08:30:00Z',
    note: 'Baseline completed',
  },
  {
    studyCode: 'SUB-MIST-002',
    aliasDisplay: '受试者 M02',
    active: true,
    enrolledAt: '2026-12-02T09:15:00Z',
    note: 'Awaiting randomization',
  },
  {
    studyCode: 'SUB-CTRL-001',
    aliasDisplay: '受试者 C01',
    active: true,
    enrolledAt: '2026-12-01T10:00:00Z',
    note: null,
  },
];

export const mockStudyCodeStudentIdMap: Record<string, number> = {
  'SUB-MIST-001': 1,
  'SUB-MIST-002': 2,
  'SUB-CTRL-001': 3,
};

export const mockTrialCandidatesDb: TrialCandidateDto[] = [
  {
    studyCode: 'SUB-MIST-001',
    aliasDisplay: '受试者 M01',
    status: 'ACTIVE',
    trialArm: 'MIST',
    lsasTotalScore: 68,
    meetsLsasThreshold: true,
    baselineCovariatesCompleted: true,
    day1BehavioralTaskCompleted: true,
    deferralReason: null,
    dropoutReason: null,
    dropoutStage: null,
    consentedAt: '2026-12-01T08:00:00',
    randomizedAt: '2026-12-02T09:00:00',
    deferredAt: null,
    droppedAt: null,
    createdAt: '2026-12-01T08:00:00',
    updatedAt: '2026-12-08T10:00:00',
  },
  {
    studyCode: 'SUB-MIST-002',
    aliasDisplay: '受试者 M02',
    status: 'BASELINE_PENDING',
    trialArm: null,
    lsasTotalScore: 62,
    meetsLsasThreshold: true,
    baselineCovariatesCompleted: true,
    day1BehavioralTaskCompleted: true,
    deferralReason: null,
    dropoutReason: null,
    dropoutStage: null,
    consentedAt: '2026-12-02T09:00:00',
    randomizedAt: null,
    deferredAt: null,
    droppedAt: null,
    createdAt: '2026-12-02T09:00:00',
    updatedAt: '2026-12-03T11:00:00',
  },
  {
    studyCode: 'SUB-CTRL-001',
    aliasDisplay: '受试者 C01',
    status: 'ACTIVE',
    trialArm: 'CONTROL',
    lsasTotalScore: 54,
    meetsLsasThreshold: true,
    baselineCovariatesCompleted: true,
    day1BehavioralTaskCompleted: true,
    deferralReason: null,
    dropoutReason: null,
    dropoutStage: null,
    consentedAt: '2026-12-01T09:45:00',
    randomizedAt: '2026-12-02T10:00:00',
    deferredAt: null,
    droppedAt: null,
    createdAt: '2026-12-01T09:45:00',
    updatedAt: '2026-12-08T10:00:00',
  },
];

export function buildMockTrialFunnel(): TrialFunnelDto {
  const countsByStatus: TrialFunnelDto['countsByStatus'] = {};
  let mistCount = 0;
  let controlCount = 0;

  for (const candidate of mockTrialCandidatesDb) {
    countsByStatus[candidate.status] = (countsByStatus[candidate.status] ?? 0) + 1;
    if (candidate.trialArm === 'MIST') mistCount += 1;
    if (candidate.trialArm === 'CONTROL') controlCount += 1;
  }

  return {
    totalCandidates: mockTrialCandidatesDb.length,
    countsByStatus,
    mistCount,
    controlCount,
  };
}

export const mockTrialProgressDb: TrialProgressRow[] = [
  {
    studyCode: 'SUB-MIST-001',
    aliasDisplay: '受试者 M01',
    practicesCompleted: 6,
    totalActiveMinutes: 48,
    totalSupportMinutes: 15,
    flags: {
      hadTechnicalIssue: true,
      extraSupportLogged: true,
    },
    totalIssueSeconds: 95,
    totalEffectiveTurns: 42,
    totalRepracticeCount: 2,
  },
  {
    studyCode: 'SUB-CTRL-001',
    aliasDisplay: '受试者 C01',
    practicesCompleted: 5,
    totalActiveMinutes: 35,
    totalSupportMinutes: 0,
    flags: {
      hadTechnicalIssue: false,
      extraSupportLogged: false,
    },
    totalIssueSeconds: 0,
    totalEffectiveTurns: null,
    totalRepracticeCount: null,
  },
];

export const mockTrialHelpRequestsDb: TrialHelpRequestDto[] = [
  {
    id: 1,
    studyCode: 'SUB-MIST-001',
    aliasDisplay: '受试者 M01',
    trialDay: 3,
    sessionId: 101,
    category: 'TECHNICAL',
    description: '练习第2轮提交后页面短暂卡顿，需要确认是否已保存。',
    status: 'OPEN',
    handlingOutcome: null,
    responseMinutes: null,
    handledByStaffId: null,
    createdAt: '2026-12-08T09:20:00',
    resolvedAt: null,
  },
];

export const mockBlindQueueDb: BlindQueueItemDto[] = [
  {
    blindToken: 'BLIND-TK-001',
    scenarioTitle: '借展示架沟通',
    scenarioPrompt: '你希望向另一个社团借展示架，用于周五下午的活动。请给对方负责人发一条消息。',
    turn1UserText: '请问周五下午能借一下展示架吗？',
    turn1NpcReply: '我们周五也要用，下午三点前肯定借不了。',
    secondPrompt: '看到这条回复后，你会怎么接着说？',
    turn2UserText: '明白你们周五也要用，那下午三点后方便借吗？',
    rubric: {
      totalMax: 4,
      criteria: [
        {
          id: 'criterion1',
          name: '第 1 轮请求表达',
          description: '评估第 1 轮请求是否具体且给对方留出空间',
          maxScore: 2,
          levels: [
            { score: 0, label: '未提出明确请求或仅下命令' },
            { score: 1, label: '提出具体需要但未留选择空间' },
            { score: 2, label: '请求具体并询问可行性或提出可调条件' },
          ],
        },
        {
          id: 'criterion2',
          name: '第 2 轮限制回应与协商',
          description: '评估第 2 轮是否回应限制并提出可行替代方案',
          maxScore: 2,
          levels: [
            { score: 0, label: '忽略限制、重复要求或指责' },
            { score: 1, label: '承认限制但未提出下一步' },
            { score: 2, label: '回应限制并协商可行的替代时间或办法' },
          ],
        },
      ],
    },
    ratingsCount: 0,
    myRating: null,
  },
];

export const mockMistAuditsDb: MistFeedbackAuditDto[] = [];

export const mockMistAuditSessionsDb: MistFeedbackAuditSessionDto[] = [
  {
    sessionId: 101,
    studyCode: 'SUB-MIST-001',
    aliasDisplay: '受试者 M01',
    trialDay: 3,
    practiceNumber: 1,
    sessionDate: '2026-12-08',
    scenarioTitle: '向任课老师请教课后问题',
    state: 'COMPLETED',
    transcript: [
      {
        turnNumber: 1,
        userText: '老师您好，刚才课堂上的例题推导我有一处不太理解，方便请教一下吗？',
        npcText: '当然可以，你说说具体是哪一步卡住了？',
        userStrategy: '礼貌开场并说明来意',
        strategySort: 'OPENING',
        botEmotion: 'FRIENDLY',
        promptVersion: 'v1',
        presetOptionId: null,
        timestamp: '2026-12-08T09:10:00',
      },
    ],
    coachingHistory: [
      {
        turnNumber: 1,
        currentStage: 1,
        score: 4,
        goalContent: '清晰表达请教意愿并限定具体问题',
        strategyName: '礼貌开场 + 具体提问',
        strategyDescription: '先致意再提出具体问题能显著降低沟通阻力。',
        exampleSentence: '老师您好，请问第3页推导中的假设条件是怎么来的？',
        checklist: ['礼貌问候', '说明具体章节或问题'],
        fixedPrompt: null,
        requestedAt: '2026-12-08T09:09:30',
      },
    ],
    report: {
      overallScore: 86,
      summary: '沟通主动且表达清晰，能够根据对方反馈继续推进对话。',
    },
    audits: mockMistAuditsDb,
  },
];

const mockDailyLogs: TrialDailyLogDto[] = [
  {
    id: 1,
    studentId: 1,
    trialDay: 1,
    logDate: '2026-12-06',
    trialArm: 'MIST',
    status: 'COMPLETED',
    measureVersion: 'PROTOCOL_20261207_v1',
    q1MoodScore: 6,
    q2HadOpportunity: true,
    q3Avoided: false,
    q4TensionScore: 4,
    answeredAt: '2026-12-06T21:10:00',
  },
  {
    id: 2,
    studentId: 1,
    trialDay: 2,
    logDate: '2026-12-07',
    trialArm: 'MIST',
    status: 'COMPLETED',
    measureVersion: 'PROTOCOL_20261207_v1',
    q1MoodScore: 7,
    q2HadOpportunity: true,
    q3Avoided: true,
    q4TensionScore: 6,
    answeredAt: '2026-12-07T20:45:00',
  },
];

export const mockTrialResultsByStudyCode: Record<string, TrialResultsDto> = {
  'SUB-MIST-001': {
    studyCode: 'SUB-MIST-001',
    students: [
      {
        studentId: 1,
        studyCode: 'SUB-MIST-001',
        trialArm: 'MIST',
        startDate: '2026-12-06',
        active: true,
        assignedCount: 2,
        completedCount: 2,
        logs: mockDailyLogs,
        avoidanceRate: 0.5,
        avoidedOpportunityDays: 1,
        opportunityAnsweredDays: 2,
        noOpportunityDays: 0,
        missedDays: 0,
      },
    ],
  },
};

export function buildMockTrialExportBundle(): TrialExportBundleDto {
  return {
    generatedAt: new Date().toISOString(),
    totalRows: mockTrialCandidatesDb.length,
    cohortRaterAgreementRate: 1.0,
    rows: mockTrialCandidatesDb.map((candidate) => {
      const isControl = candidate.trialArm === 'CONTROL';
      return {
        studyCode: candidate.studyCode,
        aliasDisplay: candidate.aliasDisplay,
        status: candidate.status,
        trialArm: candidate.trialArm,
        consentAccepted: Boolean(candidate.consentedAt),
        lsasScreenScore: candidate.lsasTotalScore,
        lsasFearScore: candidate.lsasTotalScore != null ? Math.round(candidate.lsasTotalScore / 2) : null,
        lsasAvoidanceScore: candidate.lsasTotalScore != null ? Math.floor(candidate.lsasTotalScore / 2) : null,
        commSelfEfficacyBaseline: 24,
        commSelfEfficacyEndpoint: candidate.status === 'COMPLETED' ? 32 : null,
        bfne12Baseline: 38,
        bfne12Endpoint: candidate.status === 'COMPLETED' ? 30 : null,
        bfne12BaselineRawAnswers: null,
        bfne12EndpointRawAnswers: null,
        lsasEndpointScore: candidate.status === 'COMPLETED' ? 44 : null,
        covariatesSummary: 'grade=大三; prior_counseling=false',
        endpointFeedbackSummary: null,
        deferralReason: candidate.deferralReason,
        dropoutReason: candidate.dropoutReason,
        dropoutStage: candidate.dropoutStage,
        baselineRater1: 4,
        baselineRater2: 4,
        baselineMean: 4.0,
        endpointRater1: null,
        endpointRater2: null,
        endpointMean: null,
        raterAgreementRate: 1.0,
        dailyMeasures: {
          day1: {
            trialDay: 1,
            status: 'COMPLETED',
            q1MoodScore: 6,
            q2HadOpportunity: true,
            q3Avoided: false,
            q4TensionScore: 4,
          },
        },
        dailyAssignedCount: 2,
        dailyCompletedCount: 2,
        avoidanceRate: 0.5,
        avoidedOpportunityDays: 1,
        opportunityAnsweredDays: 2,
        noOpportunityDays: 0,
        missedDays: 0,
        practicesCompleted: 6,
        totalActiveSeconds: 2880,
        totalEffectiveTurns: isControl ? null : 42,
        totalReportCount: isControl ? null : 3,
        totalRepracticeCount: isControl ? null : 2,
        readingSessionsCompleted: isControl ? 3 : null,
        readingSessionsPartial: isControl ? 0 : null,
        readingTotalVisibleSeconds: isControl ? 1800 : null,
        readingTotalPauseSeconds: isControl ? 60 : null,
        readingTotalWaitSeconds: isControl ? 0 : null,
        readingDistinctPagesTotal: isControl ? 7 : null,
        readingMaterialVersion: isControl ? 'manual-7p-r1' : null,
        hadTechnicalIssue: true,
        totalIssueSeconds: 95,
        supportContactCount: 1,
        totalSupportMinutes: 15,
        helpRequestCount: 1,
        mistAuditCount: mockMistAuditsDb.length,
        externalRiskEventCount: 0,
      };
    }),
  };
}
