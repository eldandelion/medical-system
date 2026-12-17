import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { TrialHubPage } from './TrialHubPage';
import { intakeApi } from '../api/intakeApi';
import type {
  TrialOnboardingStatusDto,
  TrialTimelineDto,
} from '../api/intakeApi';

vi.mock('../api/intakeApi', () => ({
  intakeApi: {
    getTrialTimeline: vi.fn(),
    getTodayDailyMeasure: vi.fn(),
    getOnboardingStatus: vi.fn(),
    startTrialSession: vi.fn(),
  },
}));

const randomizedTimeline: TrialTimelineDto = {
  enrolled: true,
  candidateStatus: 'ACTIVE',
  studyCode: 'STUDY-001',
  aliasDisplay: '同学A',
  trialArm: 'MIST',
  startDate: '2026-12-15',
  currentTrialDay: 2,
  strictDayLock: false,
  onboardingCompleted: true,
  endpointUnlocked: false,
  practiceSlots: [
    {
      dayNumber: 2,
      practiceNumber: 1,
      theme: '主动沟通',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      unlocked: true,
      session: null,
    },
    {
      dayNumber: 4,
      practiceNumber: 2,
      theme: '表达需要',
      scenarioTitle: '向合租室友明确表达具体需要',
      unlocked: false,
      session: null,
    },
  ],
  behavioralTasks: [
    {
      timepoint: 'BASELINE',
      dayNumber: 1,
      scenarioCode: 'baseline_transfer',
      title: '第 1 天基线行为迁移任务',
      unlocked: true,
      status: 'SUBMITTED',
    },
    {
      timepoint: 'ENDPOINT',
      dayNumber: 7,
      scenarioCode: 'endpoint_transfer',
      title: '第 7 天终点行为迁移任务',
      unlocked: false,
      status: null,
    },
  ],
  todayDailyMeasure: null,
  dailyMeasuresCompleted: 1,
  dailyMeasuresAssigned: 7,
  baselineAssessments: [
    { timepoint: 'BASELINE', scaleCode: 'lsas_sr', status: 'COMPLETED' },
  ],
  endpointAssessments: [
    { timepoint: 'ENDPOINT', scaleCode: 'trial_endpoint_feedback', status: 'NOT_STARTED' },
  ],
};

const pendingOnboarding: TrialOnboardingStatusDto = {
  status: 'CONSENTED',
  consentAccepted: false,
  baselineCovariatesCompleted: false,
  day1BehavioralTaskCompleted: false,
  eligibleForRandomization: false,
};

const expectAssessmentCardStyle = (el: Element | null): void => {
  expect(el).not.toBeNull();
  const card = el as HTMLElement;
  expect(card.className).toContain('rounded-2xl');
  expect(card.className).not.toContain('border');
  expect(card.className).not.toMatch(/rounded-\[/);
};

const expectPersonalDetailsRowStyle = (row: Element | null, radiusClass: string): void => {
  expect(row).not.toBeNull();
  const el = row as HTMLElement;
  expect(el.className).toContain('grouped-info-row');
  expect(el.className).toContain('bg-[var(--md-sys-color-surface)]');
  expect(el.className).toContain('px-4');
  expect(el.className).toContain('py-3.5');
  expect(el.className).toContain('min-h-[56px]');
  expect(el.className).toContain(radiusClass);
  expect(el.className).not.toContain('border');
};

describe('TrialHubPage', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);
  let originalClipboardDesc: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    originalClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    writeTextMock.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
  });

  afterEach(() => {
    if (originalClipboardDesc) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDesc);
    } else {
      delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  it('replaces the hero card with a study info row and renders roadmap containers in personal-details list style', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(randomizedTimeline);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    await screen.findByText('MIST AI 沟通训练组');

    // Hero card removed from the page body (title lives in top bar, help button moved to top bar)
    expect(screen.queryByText('MIST 7天社交沟通训练')).toBeNull();
    expect(screen.queryByText('人工求助')).toBeNull();

    // Study info row uses the personal-details list container design:
    // title is the actual group name, subtitle is the research number
    const studyRow = screen.getByText('MIST AI 沟通训练组').closest('.grouped-info-row') as HTMLElement;
    expect(studyRow).not.toBeNull();
    expect(studyRow.className).toContain('rounded-[20px]');
    expect(studyRow.className).toContain('bg-[var(--md-sys-color-surface-container-low)]');
    expect(studyRow.className).toContain('px-4');
    expect(studyRow.className).toContain('py-3.5');
    expect(studyRow.className).toContain('min-h-[56px]');
    expect(studyRow.className).not.toContain('border');
    expect(screen.getByText('研究编号：STUDY-001')).toBeDefined();
    expect(studyRow.textContent).not.toContain('研究分组信息');

    // Daily self-evaluation card now sits above the study info row
    const dailySection = screen.getByLabelText('今日每日短测');
    expect(
      dailySection.compareDocumentPosition(studyRow) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // Copy icon button copies the research number
    fireEvent.click(screen.getByLabelText('复制研究编号'));
    expect(writeTextMock).toHaveBeenCalledWith('STUDY-001');
    await screen.findByText('已复制到剪贴板');

    // Daily short measure card remains borderless rounded-2xl with a short button and no red pending chip
    expectAssessmentCardStyle(dailySection);
    expect(within(dailySection).getByText('开始填写')).toBeDefined();
    expect(within(dailySection).queryByText('今日待完成')).toBeNull();
    expect(within(dailySection).queryByText('今日已完成')).toBeNull();

    // Day 1 baseline assessments rendered as personal-details list rows (not chips)
    await screen.findByText('基线评估与迁移任务');
    const baselineRow = screen.getByText('LSAS-SR 社交焦虑量表').closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(baselineRow, 'rounded-[20px]');
    expect(baselineRow?.textContent).toContain('已完成');
    expect(baselineRow?.parentElement?.parentElement?.className).toContain('pt-1');

    // Day 1 header uses a complete icon in the upper-right corner instead of text
    const day1Card = screen
      .getByText('基线评估与迁移任务')
      .closest('div[class*="rounded-"]') as HTMLElement;
    const day1Header = day1Card.firstElementChild as HTMLElement;
    const day1CompleteIcon = within(day1Header).getByRole('img', { name: '已完成' });
    expect(day1CompleteIcon).toBeDefined();
    expect(day1CompleteIcon.firstElementChild?.className).toContain('text-[16px]');
    expect(within(day1Header).queryByText('已完成')).toBeNull();

    // Current-day practice card keeps its highlighted background
    const currentDayCard = screen
      .getByText('课堂讨论主动加入陌生小组')
      .closest('div[class*="rounded-"]') as HTMLElement;
    expectAssessmentCardStyle(currentDayCard);
    expect(currentDayCard.className).toContain(
      'bg-[var(--md-sys-color-secondary-container)]/35'
    );
    expect(
      within(currentDayCard.firstElementChild as HTMLElement).getByText('未开始')
    ).toBeDefined();

    // Locked practice card shows only a lock icon in the upper-right corner
    const lockedPracticeCard = screen
      .getByText('向合租室友明确表达具体需要')
      .closest('div[class*="rounded-"]') as HTMLElement;
    expectAssessmentCardStyle(lockedPracticeCard);
    const lockedPracticeHeader = lockedPracticeCard.firstElementChild as HTMLElement;
    expect(within(lockedPracticeHeader).getByRole('img', { name: '尚未解锁' })).toBeDefined();
    expect(screen.queryByText('尚未解锁')).toBeNull();
    expect(screen.queryByText(/第 4 天开放/)).toBeNull();
    expect(within(lockedPracticeCard).queryByRole('button')).toBeNull();

    // Locked Day 7 header shows a lock icon in the upper-right corner instead of text
    const day7Card = screen
      .getByText('终点行为迁移任务与结项评估')
      .closest('div[class*="rounded-"]') as HTMLElement;
    expectAssessmentCardStyle(day7Card);
    const day7Header = day7Card.firstElementChild as HTMLElement;
    expect(within(day7Header).getByRole('img', { name: '尚未解锁' })).toBeDefined();
    expect(within(day7Header).queryByText('第 7 天解锁')).toBeNull();

    // Day 7 inner containers rendered as grouped personal-details list rows
    const endpointTaskRow = screen
      .getByText('第 7 天终点行为迁移任务')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(endpointTaskRow, 'rounded-t-[20px] rounded-b-[4px]');
    expect(endpointTaskRow?.textContent).toContain('2 轮情境迁移任务');
    expect(endpointTaskRow?.textContent).toContain('开始任务');

    const endpointSurveyRow = screen
      .getByText('7 天训练体验与反馈问卷')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(endpointSurveyRow, 'rounded-t-[4px] rounded-b-[20px]');
    expect(endpointSurveyRow?.textContent).toContain('终点评估问卷');
    expect(endpointSurveyRow?.textContent).toContain('开始填写');
    expect(endpointTaskRow?.parentElement?.parentElement?.className).toContain('pt-1');
  });

  it('shows 查看记录 with the completed chip on the daily measure card and never the red pending chip', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(randomizedTimeline);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 1,
      studentId: 1,
      trialDay: 2,
      logDate: '2026-12-16',
      trialArm: 'MIST',
      status: 'COMPLETED',
      measureVersion: 'v1',
    });

    render(<TrialHubPage />);

    await screen.findByText('MIST AI 沟通训练组');
    const dailySection = screen.getByLabelText('今日每日短测');
    expect(within(dailySection).getByText('今日已完成')).toBeDefined();
    expect(within(dailySection).queryByText('今日待完成')).toBeNull();
    expect(within(dailySection).getByText('查看记录')).toBeDefined();
    expect(within(dailySection).queryByText('开始填写')).toBeNull();
  });

  it('shows a complete icon on the upper right of a completed practice card instead of text', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          dayNumber: 2,
          practiceNumber: 1,
          theme: '主动沟通',
          scenarioTitle: '课堂讨论主动加入陌生小组',
          unlocked: true,
          session: {
            id: 11,
            studyCode: 'STUDY-001',
            trialArm: 'MIST',
            trialDay: 2,
            practiceNumber: 1,
            sessionDate: '2026-12-16',
            scenarioTitle: '课堂讨论主动加入陌生小组',
            state: 'COMPLETED',
            transcript: [],
            coachingHistory: [],
            repracticeCount: 0,
            activeSeconds: 120,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:05:00',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const scenario = await screen.findByText('课堂讨论主动加入陌生小组');
    const card = scenario.closest('div[class*="rounded-"]') as HTMLElement;
    const header = card.firstElementChild as HTMLElement;
    expect(within(header).getByRole('img', { name: '已完成' })).toBeDefined();
    expect(within(header).queryByText('已完成')).toBeNull();
    expect(within(card).getByText('查看复盘')).toBeDefined();
  });

  it('shows complete icons in the Day 7 endpoint rows instead of trailing status text', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      currentTrialDay: 7,
      endpointUnlocked: true,
      behavioralTasks: [
        randomizedTimeline.behavioralTasks[0],
        { ...randomizedTimeline.behavioralTasks[1], unlocked: true, status: 'SUBMITTED' },
      ],
      endpointAssessments: [
        { timepoint: 'ENDPOINT', scaleCode: 'trial_endpoint_feedback', status: 'COMPLETED' },
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const endpointTaskRow = (await screen.findByText('第 7 天终点行为迁移任务')).closest(
      '.grouped-info-row'
    ) as HTMLElement;
    const endpointTaskTrailing = endpointTaskRow.lastElementChild as HTMLElement;
    expect(within(endpointTaskTrailing).getByRole('img', { name: '已完成' })).toBeDefined();
    expect(within(endpointTaskTrailing).queryByText('已完成')).toBeNull();

    const endpointSurveyRow = screen
      .getByText('7 天训练体验与反馈问卷')
      .closest('.grouped-info-row') as HTMLElement;
    const endpointSurveyTrailing = endpointSurveyRow.lastElementChild as HTMLElement;
    expect(within(endpointSurveyTrailing).getByRole('img', { name: '已完成' })).toBeDefined();
    expect(within(endpointSurveyTrailing).queryByText('已完成')).toBeNull();
  });

  it('keeps text statuses for pending Day 1, unlocked Day 7, and not-started practice cards', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      endpointUnlocked: true,
      behavioralTasks: [
        { ...randomizedTimeline.behavioralTasks[0], status: null },
        randomizedTimeline.behavioralTasks[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const day1Card = (await screen.findByText('基线评估与迁移任务')).closest(
      'div[class*="rounded-"]'
    ) as HTMLElement;
    const day1Header = day1Card.firstElementChild as HTMLElement;
    expect(within(day1Header).getByText('待完成')).toBeDefined();
    expect(within(day1Header).queryByRole('img', { name: '已完成' })).toBeNull();

    const day7Card = screen
      .getByText('终点行为迁移任务与结项评估')
      .closest('div[class*="rounded-"]') as HTMLElement;
    const day7Header = day7Card.firstElementChild as HTMLElement;
    expect(within(day7Header).getByText('已解锁')).toBeDefined();
    expect(within(day7Header).queryByRole('img', { name: '尚未解锁' })).toBeNull();
  });

  it('renders onboarding gate container borderless with assessment-matched rounded-2xl corners and hides study info row without assignment', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      studyCode: null,
      enrolled: false,
      candidateStatus: 'CONSENTED',
      trialArm: null,
      currentTrialDay: 0,
      onboardingCompleted: false,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const onboardingSection = await screen.findByLabelText('尚未完成入组引导');
    expectAssessmentCardStyle(onboardingSection);
    expect(screen.queryByText('尚未分组')).toBeNull();
  });

  it('shows 尚未分组 fallback in the study info row before randomization when studyCode is assigned', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      enrolled: false,
      candidateStatus: 'CONSENTED',
      trialArm: null,
      onboardingCompleted: false,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const studyRow = (await screen.findByText('尚未分组')).closest('.grouped-info-row');
    expect(studyRow?.textContent).toContain('尚未分组');
    expect(screen.getByText('研究编号：STUDY-001')).toBeDefined();
  });
});
