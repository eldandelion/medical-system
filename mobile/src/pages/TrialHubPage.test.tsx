import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { TrialHubPage } from './TrialHubPage';
import { SnackbarProvider } from '../contexts/SnackbarContext';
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
    updateTrialSessionState: vi.fn(),
    recordReadingEvent: vi.fn(),
    submitTrialAssessment: vi.fn(),
    getBehavioralTaskDefinition: vi.fn(),
  },
}));

const questionnairePlayerPropsSpy = vi.fn();
vi.mock('./QuestionnairePlayerPage', () => ({
  QuestionnairePlayerPage: (props: {
    scaleCode: string;
    studentNumber: string;
    trialTimepoint?: string;
    disableExit?: boolean;
    onClose: (completed: boolean) => void;
  }) => {
    questionnairePlayerPropsSpy(props);
    return (
      <div
        data-testid="mock-questionnaire-player"
        data-scale-code={props.scaleCode}
        data-trial-timepoint={props.trialTimepoint ?? ''}
        data-disable-exit={String(Boolean(props.disableExit))}
      >
        <button type="button" onClick={() => props.onClose(true)}>
          mock-complete-questionnaire
        </button>
        <button type="button" onClick={() => props.onClose(false)}>
          mock-exit-questionnaire
        </button>
      </div>
    );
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
  expect(el.className).toContain('bg-[var(--md-sys-color-surface-container-low)]');
  expect(el.className).toContain('px-4');
  expect(el.className).toContain('py-3.5');
  expect(el.className).toContain('min-h-[56px]');
  expect(el.className).toContain(radiusClass);
  expect(el.className).not.toContain('border');
};

const expectRowButtonDisabled = (
  container: Element | null,
  label: string,
  buttonTag: string,
  disabled: boolean
): void => {
  expect(container).not.toBeNull();
  const buttonEl = within(container as HTMLElement).getByText(label, { selector: buttonTag });
  expect(buttonEl).not.toBeNull();
  expect(buttonEl.hasAttribute('disabled')).toBe(disabled);
};

const expectTaskIconInheritsOnColor = (
  container: Element | null,
  label: string,
  buttonTag: string
): void => {
  expect(container).not.toBeNull();
  const buttonEl = within(container as HTMLElement).getByText(label).closest(buttonTag);
  expect(buttonEl).not.toBeNull();
  const iconEl = buttonEl?.querySelector('md-icon[slot="icon"]');
  expect(iconEl).not.toBeNull();
  expect(iconEl?.getAttribute('style')).toContain('color: inherit');
};

describe('TrialHubPage', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);
  let originalClipboardDesc: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (intakeApi.getBehavioralTaskDefinition as ReturnType<typeof vi.fn>).mockResolvedValue({
      timepoint: 'BASELINE',
      dayNumber: 1,
      scenarioCode: 'baseline_transfer',
      title: '第 1 天基线行为迁移任务',
      prompt: '请向对方发起一次自然沟通。',
      submitted: false,
      submission: null,
    });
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

  it('renders TrialHubTabSkeleton while timeline is loading', () => {
    vi.mocked(intakeApi.getTrialTimeline).mockImplementation(() => new Promise(() => {}));
    vi.mocked(intakeApi.getTodayDailyMeasure).mockImplementation(() => new Promise(() => {}));
    vi.mocked(intakeApi.getOnboardingStatus).mockImplementation(() => new Promise(() => {}));

    const { container } = render(
      <SnackbarProvider>
        <TrialHubPage />
      </SnackbarProvider>
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('正在同步 7 天训练日程...');
    expect(container.querySelector('[data-testid="trial-skeleton-study-card"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="trial-skeleton-day-group"]')).toHaveLength(2);
    expect(container.querySelector('md-circular-progress')).toBeNull();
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

    expectAssessmentCardStyle(dailySection);
    expect(dailySection.querySelector('md-elevation')).not.toBeNull();
    expect(within(dailySection).queryByText('calendar_month')).toBeNull();
    const dailyTitle = within(dailySection).getByRole('heading', { name: '今日心情与沟通记录' });
    expect(dailyTitle.classList.contains('text-2xl')).toBe(true);
    expect(dailyTitle.classList.contains('leading-8')).toBe(true);
    expect(within(dailySection).getByText('每日短测（共5道题，约1分钟）')).toBeDefined();
    expect(within(dailySection).getByText('开始填写').closest('md-filled-button')).not.toBeNull();
    expect(dailySection.querySelector('md-outlined-button')).toBeNull();
    expect(within(dailySection).queryByText('今日待完成')).toBeNull();
    expect(within(dailySection).queryByText('今日已完成')).toBeNull();

    // No corner lock/complete icons remain anywhere on the roadmap
    expect(screen.queryByRole('img', { name: '已完成' })).toBeNull();
    expect(screen.queryByRole('img', { name: '尚未解锁' })).toBeNull();

    // Roadmap display heading uses brand typeface and text-3xl with subtle current day label
    const roadmapHeading = screen.getByRole('heading', { name: '7 天训练日程' });
    expect(roadmapHeading.className).toContain('text-3xl');
    expect(roadmapHeading.className).toContain('font-normal');
    expect(roadmapHeading.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    const currentDayLabel = screen.getByText('当前第 2 天');
    expect(currentDayLabel.className).toContain('text-xs');
    expect(currentDayLabel.className).toContain('text-[var(--md-sys-color-on-surface-variant)]');

    // Day 1 baseline tasks render like the Day 7 layout: one list row per task with its own button
    const day1HeaderText = await screen.findByText('第 1 天 · 基线评估与迁移任务');
    expect(day1HeaderText.className).not.toContain('bg-[var(--md-sys-color-primary)]');
    expect(day1HeaderText.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
    expect(day1HeaderText.className).not.toContain('bg-[var(--md-sys-color-tertiary-container)]');
    const day1Card = day1HeaderText.closest('[data-trial-day]') as HTMLElement;
    expect(day1Card.className).toContain('space-y-1.5');
    const day1Header = day1Card.firstElementChild as HTMLElement;
    expect(day1Header.querySelector('[role="img"]')).toBeNull();
    expect(day1Header.querySelector('[data-current-day-dot]')).toBeNull();
    expect(within(day1Header).queryByText('待完成')).toBeNull();
    expect(screen.queryByText('完成第 1 天行为任务')).toBeNull();

    const baselineTaskRow = screen
      .getByText('第 1 天基线行为迁移任务')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(baselineTaskRow, 'rounded-t-[20px] rounded-b-[4px]');
    expect(baselineTaskRow?.textContent).toContain('已完成提交');
    expectRowButtonDisabled(baselineTaskRow, '已完成', 'md-outlined-button', true);
    expect(baselineTaskRow?.querySelector('md-outlined-button md-icon')).toBeNull();

    const baselineRow = screen.getByText('LSAS-SR 社交焦虑量表').closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(baselineRow, 'rounded-t-[4px] rounded-b-[20px]');
    expect(baselineRow?.textContent).toContain('已完成');
    expectRowButtonDisabled(baselineRow, '已完成', 'md-outlined-button', true);
    expect(baselineRow?.parentElement?.parentElement?.className).not.toContain('pt-1');

    // Current-day practice section renders 3 grouped list rows directly without an outer card
    const currentDayHeaderText = screen.getByText('第 2 天 · 课堂讨论主动加入陌生小组');
    expect(currentDayHeaderText.className).not.toContain('bg-[var(--md-sys-color-primary)]');
    expect(currentDayHeaderText.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
    expect(currentDayHeaderText.className).not.toContain('bg-[var(--md-sys-color-tertiary-container)]');
    expect(currentDayHeaderText.className).toContain('text-[var(--md-sys-color-on-surface)]');
    const currentDayCard = currentDayHeaderText.closest('[data-trial-day]') as HTMLElement;
    expect(currentDayCard.className).not.toContain('rounded-');
    expect(currentDayCard.className).toContain('space-y-1.5');
    expect(within(currentDayCard).queryByText('主动沟通')).toBeNull();
    const currentDayDot = currentDayCard.querySelector('[data-current-day-dot]') as HTMLElement;
    expect(currentDayDot).not.toBeNull();
    expect(currentDayDot.className).toContain('bg-[var(--md-sys-color-tertiary)]');
    expect(currentDayCard.firstElementChild?.querySelector('[role="img"]')).toBeNull();
    expect(within(currentDayCard).queryByText('未开始')).toBeNull();

    // Only one current-day dot across the entire roadmap
    expect(document.querySelectorAll('[data-current-day-dot]').length).toBe(1);

    const currentPracticeRow = within(currentDayCard)
      .getByText('情景对话练习')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(currentPracticeRow, 'rounded-t-[20px] rounded-b-[4px]');
    expect(currentPracticeRow?.textContent).toContain('待开始');
    expectRowButtonDisabled(currentPracticeRow, '开始任务', 'md-filled-tonal-button', false);
    expectTaskIconInheritsOnColor(currentPracticeRow, '开始任务', 'md-filled-tonal-button');

    const currentPostSessionRow = within(currentDayCard)
      .getByText('活动后感受记录')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(currentPostSessionRow, 'rounded-t-[4px] rounded-b-[20px]');
    expect(currentPostSessionRow?.textContent).toContain('完成练习后开放');
    expectRowButtonDisabled(currentPostSessionRow, '开始填写', 'md-outlined-button', true);
    expect(within(currentDayCard).queryByText('练习后感受记录')).toBeNull();
    expect(within(currentDayCard).queryByText('干预后即时体验评估')).toBeNull();
    expect(currentPracticeRow?.parentElement?.parentElement?.className).not.toContain('pt-1');

    // Locked practice section renders 3 grouped rows with all buttons disabled
    const lockedDayHeaderText = screen.getByText('第 4 天 · 向合租室友明确表达具体需要');
    expect(lockedDayHeaderText.className).not.toContain('bg-[var(--md-sys-color-primary)]');
    expect(lockedDayHeaderText.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
    expect(lockedDayHeaderText.className).not.toContain('bg-[var(--md-sys-color-tertiary-container)]');
    const lockedPracticeCard = lockedDayHeaderText.closest('[data-trial-day]') as HTMLElement;
    expect(lockedPracticeCard.className).not.toContain('rounded-');
    expect(lockedPracticeCard.className).toContain('space-y-1.5');
    expect(within(lockedPracticeCard).queryByText('表达需要')).toBeNull();
    expect(lockedPracticeCard.querySelector('[data-current-day-dot]')).toBeNull();
    expect(lockedPracticeCard.firstElementChild?.querySelector('[role="img"]')).toBeNull();
    expect(screen.queryByText('尚未解锁')).toBeNull();
    expect(screen.queryByText(/第 4 天开放/)).toBeNull();

    const lockedPracticeRow = within(lockedPracticeCard)
      .getByText('情景对话练习')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(lockedPracticeRow, 'rounded-t-[20px] rounded-b-[4px]');
    expectRowButtonDisabled(lockedPracticeRow, '开始任务', 'md-filled-tonal-button', true);
    expectTaskIconInheritsOnColor(lockedPracticeRow, '开始任务', 'md-filled-tonal-button');

    const lockedPostSessionRow = within(lockedPracticeCard)
      .getByText('活动后感受记录')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(lockedPostSessionRow, 'rounded-t-[4px] rounded-b-[20px]');
    expectRowButtonDisabled(lockedPostSessionRow, '开始填写', 'md-outlined-button', true);
    expect(within(lockedPracticeCard).queryByText('练习后感受记录')).toBeNull();
    expect(within(lockedPracticeCard).queryByText('干预后即时体验评估')).toBeNull();

    // Locked Day 7 header shows no corner status icon; rows render disabled per-task buttons
    const day7HeaderText = screen.getByText('第 7 天 · 终点行为迁移任务与结项评估');
    expect(day7HeaderText.className).not.toContain('bg-[var(--md-sys-color-primary)]');
    expect(day7HeaderText.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
    expect(day7HeaderText.className).not.toContain('bg-[var(--md-sys-color-tertiary-container)]');
    const day7Card = day7HeaderText.closest('[data-trial-day]') as HTMLElement;
    expect(day7Card.className).not.toContain('rounded-');
    expect(day7Card.className).toContain('space-y-1.5');
    const day7Header = day7Card.firstElementChild as HTMLElement;
    expect(day7Header.querySelector('[role="img"]')).toBeNull();
    expect(day7Header.querySelector('[data-current-day-dot]')).toBeNull();
    expect(within(day7Header).queryByText('第 7 天解锁')).toBeNull();
    expect(within(day7Header).queryByText('尚未解锁')).toBeNull();

    // Day 7 inner containers rendered as grouped personal-details list rows
    const endpointTaskRow = screen
      .getByText('第 7 天终点行为迁移任务')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(endpointTaskRow, 'rounded-t-[20px] rounded-b-[4px]');
    expect(endpointTaskRow?.textContent).toContain('2 轮情境迁移任务');
    expectRowButtonDisabled(endpointTaskRow, '开始任务', 'md-filled-tonal-button', true);
    expectTaskIconInheritsOnColor(endpointTaskRow, '开始任务', 'md-filled-tonal-button');

    const endpointSurveyRow = screen
      .getByText('7 天训练体验与反馈问卷')
      .closest('.grouped-info-row');
    expectPersonalDetailsRowStyle(endpointSurveyRow, 'rounded-t-[4px] rounded-b-[20px]');
    expect(endpointSurveyRow?.textContent).toContain('终点评估问卷');
    expectRowButtonDisabled(endpointSurveyRow, '开始填写', 'md-outlined-button', true);
    expect(endpointTaskRow?.parentElement?.parentElement?.className).not.toContain('pt-1');
  });

  it('shows 查看记录 without a completed chip on the daily measure card and never the red pending chip', async () => {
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
    expect(within(dailySection).queryByText('今日已完成')).toBeNull();
    expect(within(dailySection).queryByText('今日待完成')).toBeNull();
    expect(within(dailySection).queryByText('开始填写')).toBeNull();

    // Completed daily measure uses M3 outlined button without manual opacity dimming or icon
    const recordButton = within(dailySection).getByText('查看记录').closest('md-outlined-button');
    expect(recordButton).not.toBeNull();
    expect(recordButton?.className).not.toContain('opacity-80');
    expect(recordButton?.querySelector('md-icon')).toBeNull();
    expect(dailySection.querySelector('md-filled-button')).toBeNull();
  });

  it('enables repractice and post-session recovery rows when session is COMPLETED with missing ratings and assessment', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          dayNumber: 2,
          practiceNumber: 1,
          theme: '主动沟通',
          scenarioTitle: '课堂讨论主动加入陌生小组',
          unlocked: true,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'trial_post_session_check',
            status: 'NOT_STARTED',
          },
          session: {
            id: 11,
            studyCode: 'STUDY-001',
            trialArm: 'MIST',
            trialDay: 2,
            practiceNumber: 1,
            sessionDate: '2026-12-16',
            scenarioTitle: '课堂讨论主动加入陌生小组',
            state: 'COMPLETED',
            transcript: [{ role: 'student', content: '你好，我可以加入吗？', createdAt: '2026-12-16T09:01:00' }],
            coachingHistory: [],
            repracticeCount: 2,
            activeSeconds: 120,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            postMood: null,
            postBurden: null,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:05:00',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const scenario = await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组');
    const card = scenario.closest('[data-trial-day]') as HTMLElement;
    expect(card.firstElementChild?.querySelector('[role="img"]')).toBeNull();
    expect(within(card).queryByText('查看复盘')).toBeNull();
    expect(within(card).queryByText(/对话.*轮/)).toBeNull();
    expect(within(card).queryByText(/再练.*次/)).toBeNull();

    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('已完成');
    expectRowButtonDisabled(practiceRow, '重新练习', 'md-filled-tonal-button', false);
    expectTaskIconInheritsOnColor(practiceRow, '重新练习', 'md-filled-tonal-button');

    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('待填写');
    expectRowButtonDisabled(postSessionRow, '开始填写', 'md-outlined-button', false);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();
  });

  it('shows enabled outlined 查看记录 button for submitted Day 7 behavioral task and keeps completed survey disabled (QA-10)', async () => {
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
    (intakeApi.getBehavioralTaskDefinition as ReturnType<typeof vi.fn>).mockResolvedValue({
      timepoint: 'ENDPOINT',
      dayNumber: 7,
      scenarioCode: 'endpoint_transfer',
      title: '第 7 天终点行为迁移任务',
      prompt: '请完成终点迁移任务。',
      submitted: true,
      submission: null,
    });

    render(<TrialHubPage />);

    const day7Card = (await screen.findByText('第 7 天 · 终点行为迁移任务与结项评估')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    expect(within(day7Card).queryByText('已解锁')).toBeNull();
    expect(day7Card.firstElementChild?.querySelector('[role="img"]')).toBeNull();

    const endpointTaskRow = screen
      .getByText('第 7 天终点行为迁移任务')
      .closest('.grouped-info-row') as HTMLElement;
    expect(within(endpointTaskRow).queryByRole('img', { name: '已完成' })).toBeNull();
    expect(within(endpointTaskRow).getByText('已完成提交')).toBeDefined();
    expectRowButtonDisabled(endpointTaskRow, '查看记录', 'md-outlined-button', false);

    const endpointSurveyRow = screen
      .getByText('7 天训练体验与反馈问卷')
      .closest('.grouped-info-row') as HTMLElement;
    expect(within(endpointSurveyRow).queryByRole('img', { name: '已完成' })).toBeNull();
    expect(within(endpointSurveyRow).getByText('已完成', { selector: 'div' })).toBeDefined();
    expectRowButtonDisabled(endpointSurveyRow, '已完成', 'md-outlined-button', true);

    fireEvent.click(within(endpointTaskRow).getByText('查看记录'));
    await waitFor(() => {
      expect(intakeApi.getBehavioralTaskDefinition).toHaveBeenCalledWith('ENDPOINT');
    });
  });

  it('enables pending Day 1 and unlocked Day 7 task buttons and shows no corner status texts', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      endpointUnlocked: true,
      behavioralTasks: [
        { ...randomizedTimeline.behavioralTasks[0], status: null },
        randomizedTimeline.behavioralTasks[1],
      ],
      baselineAssessments: [
        randomizedTimeline.baselineAssessments[0],
        { timepoint: 'BASELINE', scaleCode: 'comm_self_efficacy', status: 'NOT_STARTED' },
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const day1Card = (await screen.findByText('第 1 天 · 基线评估与迁移任务')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const day1Header = day1Card.firstElementChild as HTMLElement;
    expect(within(day1Header).queryByText('待完成')).toBeNull();
    expect(day1Header.querySelector('[role="img"]')).toBeNull();

    const baselineTaskRow = screen
      .getByText('第 1 天基线行为迁移任务')
      .closest('.grouped-info-row');
    expect(baselineTaskRow?.textContent).toContain('2 轮情境迁移任务');
    expectRowButtonDisabled(baselineTaskRow, '开始任务', 'md-filled-tonal-button', false);
    expectTaskIconInheritsOnColor(baselineTaskRow, '开始任务', 'md-filled-tonal-button');

    const baselinePendingRow = screen
      .getByText('社交沟通自我效能感量表')
      .closest('.grouped-info-row');
    expect(baselinePendingRow?.textContent).toContain('待填写');
    expectRowButtonDisabled(baselinePendingRow, '开始填写', 'md-outlined-button', false);

    const day7Card = screen
      .getByText('第 7 天 · 终点行为迁移任务与结项评估')
      .closest('[data-trial-day]') as HTMLElement;
    const day7Header = day7Card.firstElementChild as HTMLElement;
    expect(within(day7Header).queryByText('已解锁')).toBeNull();
    expect(day7Header.querySelector('[role="img"]')).toBeNull();

    const endpointTaskRow = screen
      .getByText('第 7 天终点行为迁移任务')
      .closest('.grouped-info-row');
    expect(endpointTaskRow?.textContent).toContain('请先完成 LSAS-SR 量表');
    expectRowButtonDisabled(endpointTaskRow, '开始任务', 'md-filled-tonal-button', true);
  });

  it('enables unlocked Day 7 behavioral task once endpoint LSAS-SR is COMPLETED or SKIPPED (QA-07)', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      endpointUnlocked: true,
      endpointAssessments: [
        { timepoint: 'ENDPOINT', scaleCode: 'lsas_sr', status: 'COMPLETED' },
        { timepoint: 'ENDPOINT', scaleCode: 'comm_self_efficacy', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'bfne_12', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'trial_endpoint_feedback', status: 'NOT_STARTED' },
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    await screen.findByText('第 7 天 · 终点行为迁移任务与结项评估');
    const endpointTaskRow = screen
      .getByText('第 7 天终点行为迁移任务')
      .closest('.grouped-info-row');
    expect(endpointTaskRow?.textContent).toContain('2 轮情境迁移任务');
    expectRowButtonDisabled(endpointTaskRow, '开始任务', 'md-filled-tonal-button', false);
    expectTaskIconInheritsOnColor(endpointTaskRow, '开始任务', 'md-filled-tonal-button');
  });

  it('renders flattened onboarding gate with GroupedInfoList rows, hides daily check and study info when not randomized', async () => {
    const onNavigateToAssessments = vi.fn();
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
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...pendingOnboarding,
      consentAccepted: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
    });

    render(<TrialHubPage onNavigateToAssessments={onNavigateToAssessments} />);

    const onboardingSection = await screen.findByLabelText('尚未完成入组引导');
    expect(onboardingSection.className).toContain('space-y-3');
    expect(onboardingSection.className).not.toContain('bg-[var(--md-sys-color-surface-container-low)]');
    expect(onboardingSection.className).not.toContain('rounded-2xl');

    const heading = within(onboardingSection).getByRole('heading', {
      name: '尚未完成入组与随机分组',
    });
    expect(heading.className).toContain('text-3xl');
    expect(heading.className).toContain('font-normal');
    expect(heading.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');

    expect(
      within(onboardingSection).getByText(
        '请先完成知情同意、LSAS-SR 筛查、基线问卷及第 1 天行为任务，即可随机进入 7 天自主沟通训练日程。'
      )
    ).toBeDefined();

    // Daily check & study info are hidden before randomization
    expect(screen.queryByLabelText('今日每日短测')).toBeNull();
    expect(screen.queryByText('尚未分组')).toBeNull();
    expect(screen.queryByText(/研究编号/)).toBeNull();

    // Row 1: consent (completed -> disabled OutlinedButton)
    const consentRow = within(onboardingSection)
      .getByText('知情同意与筛查')
      .closest('.grouped-info-row') as HTMLElement;
    expectPersonalDetailsRowStyle(consentRow, 'rounded-t-[20px] rounded-b-[4px]');
    expect(consentRow.textContent).toContain('已完成');
    const consentBtn = consentRow.querySelector('md-outlined-button');
    expect(consentBtn?.textContent).toContain('已完成');
    expect(consentBtn?.hasAttribute('disabled')).toBe(true);

    // Row 2: baseline (pending -> enabled PrimaryButton opening onboarding wizard)
    const baselineRow = within(onboardingSection)
      .getByText('基线问卷')
      .closest('.grouped-info-row') as HTMLElement;
    expectPersonalDetailsRowStyle(baselineRow, 'rounded-[4px]');
    expect(baselineRow.textContent).toContain('待完成');
    expectRowButtonDisabled(baselineRow, '去完成', 'md-filled-button', false);
    fireEvent.click(
      within(baselineRow).getByText('去完成').closest('md-filled-button') as HTMLElement
    );
    expect(
      await screen.findByRole('dialog', { name: '7天社交沟通自主训练研究入组向导' })
    ).toBeDefined();
    expect(onNavigateToAssessments).not.toHaveBeenCalled();

    // Row 3: day 1 behavioral task (pending -> enabled PrimaryButton opening behavioral task modal)
    const day1Row = within(onboardingSection)
      .getByText('第 1 天行为任务')
      .closest('.grouped-info-row') as HTMLElement;
    expectPersonalDetailsRowStyle(day1Row, 'rounded-t-[4px] rounded-b-[20px]');
    expect(day1Row.textContent).toContain('待完成');
    expectRowButtonDisabled(day1Row, '去完成', 'md-filled-button', false);
    fireEvent.click(
      within(day1Row).getByText('去完成').closest('md-filled-button') as HTMLElement
    );
    expect(await screen.findByText('第 1 天基线行为迁移任务')).toBeDefined();
  });

  it('hides 尚未分组, 研究编号, and 今日每日短测 before randomization even when studyCode is assigned', async () => {
    const onNavigateToAssessments = vi.fn();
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

    render(<TrialHubPage onNavigateToAssessments={onNavigateToAssessments} />);

    const onboardingSection = await screen.findByLabelText('尚未完成入组引导');
    expect(screen.queryByText('尚未分组')).toBeNull();
    expect(screen.queryByText(/研究编号/)).toBeNull();
    expect(screen.queryByLabelText('今日每日短测')).toBeNull();

    // Consent pending -> clicking opens onboarding wizard directly
    const consentRow = within(onboardingSection)
      .getByText('知情同意与筛查')
      .closest('.grouped-info-row') as HTMLElement;
    expect(consentRow.textContent).toContain('待完成');
    expectRowButtonDisabled(consentRow, '去完成', 'md-filled-button', false);
    fireEvent.click(
      within(consentRow).getByText('去完成').closest('md-filled-button') as HTMLElement
    );
    expect(
      await screen.findByRole('dialog', { name: '7天社交沟通自主训练研究入组向导' })
    ).toBeDefined();
    expect(onNavigateToAssessments).not.toHaveBeenCalled();
  });

  it('uses flattened display heading for SCREENED_INELIGIBLE onboarding state', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      enrolled: false,
      candidateStatus: 'SCREENED_INELIGIBLE',
      trialArm: null,
      onboardingCompleted: false,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...pendingOnboarding,
      status: 'SCREENED_INELIGIBLE',
    });

    render(<TrialHubPage />);

    const onboardingSection = await screen.findByLabelText('尚未完成入组引导');
    expect(onboardingSection.className).not.toContain('bg-[var(--md-sys-color-surface-container-low)]');
    const heading = within(onboardingSection).getByRole('heading', {
      name: '感谢您完成社交焦虑筛查',
    });
    expect(heading.className).toContain('text-3xl');
    expect(heading.className).toContain('font-normal');
    expect(heading.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    expect(screen.queryByLabelText('今日每日短测')).toBeNull();
  });

  it('shows retry fallback instead of a blank screen when both timeline and onboarding fail to load', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('network down')
    );
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('network down')
    );

    render(<TrialHubPage />);

    expect(await screen.findByText('network down')).toBeDefined();
    expect(screen.getByText('重新加载')).toBeDefined();
    expect(screen.queryByLabelText('今日每日短测')).toBeNull();
  });

  it('keeps consent/baseline buttons enabled and hides fallback hint even when onNavigateToAssessments is not provided', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      studyCode: null,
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

    const onboardingSection = await screen.findByLabelText('尚未完成入组引导');
    const consentRow = within(onboardingSection)
      .getByText('知情同意与筛查')
      .closest('.grouped-info-row') as HTMLElement;
    expectRowButtonDisabled(consentRow, '去完成', 'md-filled-button', false);

    const baselineRow = within(onboardingSection)
      .getByText('基线问卷')
      .closest('.grouped-info-row') as HTMLElement;
    expectRowButtonDisabled(baselineRow, '去完成', 'md-filled-button', false);

    expect(
      within(onboardingSection).queryByText('请切换至底部“问卷测评”标签页继续完成入组流程。')
    ).toBeNull();
  });

  it('opens TrialIntroScreen on fresh 开始任务 without calling startTrialSession until confirmed, and supports backing out', async () => {
    const freshSlot = {
      dayNumber: 2,
      practiceNumber: 1,
      theme: '主动沟通',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      scenarioContext: '下课前的分组讨论刚刚开始，你希望自然加入小组。',
      fixedChecklist: ['点头微笑示意', '简短开场表达参与意愿'],
      unlocked: true,
      session: null,
    };
    const startedSession = {
      id: 99,
      studyCode: 'STUDY-001',
      trialArm: 'MIST' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      state: 'ACTIVE' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
      hadTechnicalIssue: false,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:00:00',
    };

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [freshSlot, randomizedTimeline.practiceSlots[1]],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);
    (intakeApi.startTrialSession as ReturnType<typeof vi.fn>).mockResolvedValue(startedSession);

    const { container } = render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const launchBtn = within(card).getByText('开始任务').closest('md-filled-tonal-button') as HTMLElement;
    fireEvent.click(launchBtn);

    // Intro screen opens, no startTrialSession call yet
    const topicSection = await screen.findByLabelText('本次练习主题');
    expect(within(topicSection).getByText('下课前的分组讨论刚刚开始，你希望自然加入小组。')).toBeDefined();
    const checklistSection = screen.getByLabelText('固定自我核对清单');
    expect(within(checklistSection).getByText('点头微笑示意')).toBeDefined();
    expect(within(checklistSection).getByText('简短开场表达参与意愿')).toBeDefined();
    expect(container.querySelectorAll('md-checkbox').length).toBe(0);
    expect(intakeApi.startTrialSession).not.toHaveBeenCalled();

    // Backing out closes intro without calling startTrialSession
    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(screen.queryByLabelText('本次练习主题')).toBeNull();
    expect(intakeApi.startTrialSession).not.toHaveBeenCalled();

    // Re-open intro and confirm 进入练习
    fireEvent.click(launchBtn);
    await screen.findByLabelText('本次练习主题');
    const confirmBtn = screen.getByText('进入练习').closest('md-filled-button') as HTMLElement;
    fireEvent.click(confirmBtn);

    await vi.waitFor(() => {
      expect(intakeApi.startTrialSession).toHaveBeenCalledWith(2, 1);
    });
    // Intro screen closes after starting workspace
    await vi.waitFor(() => {
      expect(screen.queryByLabelText('本次练习主题')).toBeNull();
    });
  });

  it('opens TrialIntroScreen for PAUSED slot and delays RESUME until confirmed', async () => {
    const pausedSession = {
      id: 42,
      studyCode: 'STUDY-001',
      trialArm: 'MIST' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      state: 'PAUSED' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 75,
      technicalIssueSeconds: 5,
      hadTechnicalIssue: false,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:05:00',
    };
    const resumedSession = { ...pausedSession, state: 'ACTIVE' as const };

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          scenarioContext: '暂停后继续本次对话练习。',
          fixedChecklist: ['深呼吸放松节奏'],
          session: pausedSession,
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);
    (intakeApi.updateTrialSessionState as ReturnType<typeof vi.fn>).mockResolvedValue(resumedSession);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('已暂停');
    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('完成练习后开放');
    expectRowButtonDisabled(postSessionRow, '开始填写', 'md-outlined-button', true);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();

    const resumeCardBtn = within(card).getByText('继续练习').closest('md-filled-tonal-button') as HTMLElement;
    fireEvent.click(resumeCardBtn);

    // Intro opens with 继续练习 CTA, no RESUME API call yet
    const topicSection = await screen.findByLabelText('本次练习主题');
    expect(within(topicSection).getByText('暂停后继续本次对话练习。')).toBeDefined();
    expect(intakeApi.updateTrialSessionState).not.toHaveBeenCalled();

    // Backing out leaves it PAUSED
    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(screen.queryByLabelText('本次练习主题')).toBeNull();
    expect(intakeApi.updateTrialSessionState).not.toHaveBeenCalled();
    expect(within(card).getByText('继续练习')).toBeDefined();

    // Re-open intro and confirm 继续练习
    fireEvent.click(resumeCardBtn);
    const introSection = await screen.findByText('练习前说明');
    expect(introSection).toBeDefined();
    const introFooterBtn = screen
      .getAllByText('继续练习')
      .map((el) => el.closest('md-filled-button'))
      .find((btn) => btn && !card.contains(btn)) as HTMLElement;
    fireEvent.click(introFooterBtn);

    await vi.waitFor(() => {
      expect(intakeApi.updateTrialSessionState).toHaveBeenCalledWith(
        42,
        expect.objectContaining({
          action: 'RESUME',
          activeSeconds: 75,
          technicalIssueSeconds: 5,
        })
      );
    });
    await vi.waitFor(() => {
      expect(screen.queryByLabelText('本次练习主题')).toBeNull();
    });
  });

  it('uses recordReadingEvent RESUME instead of updateTrialSessionState for a PAUSED CONTROL session', async () => {
    const pausedReadingSession = {
      id: 77,
      studyCode: 'STUDY-001',
      trialArm: 'CONTROL' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '静态阅读材料 1',
      state: 'PAUSED' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 90,
      technicalIssueSeconds: 0,
      hadTechnicalIssue: false,
      readingSession: {
        taskCode: 'reading_1',
        materialVersion: 'v1',
        pageNumbers: [1, 2],
        viewedPages: [1],
        visibleSeconds: 90,
        pauseSeconds: 12,
        waitSeconds: 0,
        readingConfirmed: false,
        pages: [],
      },
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:05:00',
    };
    const resumedReadingSession = { ...pausedReadingSession, state: 'ACTIVE' as const };

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      trialArm: 'CONTROL',
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          scenarioTitle: '静态阅读材料 1',
          session: pausedReadingSession,
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...pendingOnboarding,
      trialArm: 'CONTROL',
    });
    (intakeApi.recordReadingEvent as ReturnType<typeof vi.fn>).mockResolvedValue(
      resumedReadingSession
    );

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 静态阅读材料 1')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const resumeCardBtn = within(card)
      .getByText('继续阅读')
      .closest('md-filled-tonal-button') as HTMLElement;
    fireEvent.click(resumeCardBtn);

    await screen.findByText('练习前说明');
    const introFooterBtn = screen
      .getAllByText('继续练习')
      .map((el) => el.closest('md-filled-button'))
      .find((btn) => btn && !card.contains(btn)) as HTMLElement;
    fireEvent.click(introFooterBtn);

    await vi.waitFor(() => {
      expect(intakeApi.recordReadingEvent).toHaveBeenCalledWith(
        77,
        expect.objectContaining({
          eventType: 'RESUME',
          visibleSec: 90,
          pauseSec: 12,
          waitSec: 0,
        })
      );
    });
    expect(intakeApi.updateTrialSessionState).not.toHaveBeenCalled();
  });

  it('always opens TrialIntroScreen first for an ACTIVE CONTROL reading session', async () => {
    const activeReadingSession = {
      id: 88,
      studyCode: 'STUDY-001',
      trialArm: 'CONTROL' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '静态阅读材料 1',
      state: 'ACTIVE' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 30,
      technicalIssueSeconds: 0,
      hadTechnicalIssue: false,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:05:00',
    };

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      trialArm: 'CONTROL',
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          scenarioTitle: '静态阅读材料 1',
          session: activeReadingSession,
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...pendingOnboarding,
      trialArm: 'CONTROL',
    });

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 静态阅读材料 1')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const continueBtn = within(card)
      .getByText('继续阅读')
      .closest('md-filled-tonal-button') as HTMLElement;
    fireEvent.click(continueBtn);

    expect(await screen.findByText('练习前说明')).toBeDefined();
    expect(screen.queryByTestId('training-workspace')).toBeNull();
  });

  it('bypasses TrialIntroScreen when launching an ACTIVE slot', async () => {
    const activeSession = {
      id: 77,
      studyCode: 'STUDY-001',
      trialArm: 'MIST' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      state: 'ACTIVE' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 30,
      technicalIssueSeconds: 0,
      hadTechnicalIssue: false,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:02:00',
    };

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          scenarioContext: '这段说明不应出现在直接进入的场景中。',
          session: activeSession,
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('进行中');
    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('完成练习后开放');
    expectRowButtonDisabled(postSessionRow, '开始填写', 'md-outlined-button', true);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();

    const enterBtn = within(card).getByText('继续练习').closest('md-filled-tonal-button') as HTMLElement;
    fireEvent.click(enterBtn);

    expect(screen.queryByLabelText('本次练习主题')).toBeNull();
    expect(screen.queryByText('练习前说明')).toBeNull();
    expect(intakeApi.startTrialSession).not.toHaveBeenCalled();
    expect(intakeApi.updateTrialSessionState).not.toHaveBeenCalled();
  });

  it('uses 阅读材料 and single 活动后感受记录 row for CONTROL arm reading slots', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      trialArm: 'CONTROL',
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...pendingOnboarding,
      trialArm: 'CONTROL',
    });

    render(<TrialHubPage />);

    expect(await screen.findByText('静态阅读对照组')).toBeDefined();
    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    expect(within(card).getByText('阅读材料')).toBeDefined();
    expect(within(card).getByText('待阅读')).toBeDefined();
    expect(within(card).getByText('开始阅读')).toBeDefined();
    expect(within(card).getByText('活动后感受记录')).toBeDefined();
    expect(within(card).queryByText('情景对话练习')).toBeNull();
    expect(within(card).queryByText('标准化书面练习')).toBeNull();
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();
  });

  it('keeps 重新练习 enabled and disables follow-up buttons when practice, ratings, and post-session assessment are all completed', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          dayNumber: 2,
          practiceNumber: 1,
          theme: '主动沟通',
          scenarioTitle: '课堂讨论主动加入陌生小组',
          unlocked: true,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'trial_post_session_check',
            status: 'COMPLETED',
          },
          session: {
            id: 21,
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
            activeSeconds: 180,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            postMood: 7,
            postBurden: 2,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:10:00',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;

    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('已完成');
    expectRowButtonDisabled(practiceRow, '重新练习', 'md-filled-tonal-button', false);

    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('已完成');
    const postSessionBtn = postSessionRow?.querySelector('md-outlined-button');
    expect(postSessionBtn?.textContent).toContain('已完成');
    expect(postSessionBtn?.hasAttribute('disabled')).toBe(true);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();
  });

  it('shows 已结束 / 重新练习 and unlocks unfilled follow-up rows for an ABANDONED session', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          dayNumber: 2,
          practiceNumber: 1,
          theme: '主动沟通',
          scenarioTitle: '课堂讨论主动加入陌生小组',
          unlocked: true,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'post_session',
            status: 'NOT_STARTED',
          },
          session: {
            id: 51,
            studyCode: 'STUDY-001',
            trialArm: 'MIST',
            trialDay: 2,
            practiceNumber: 1,
            sessionDate: '2026-12-16',
            scenarioTitle: '课堂讨论主动加入陌生小组',
            state: 'ABANDONED',
            transcript: [],
            coachingHistory: [],
            repracticeCount: 0,
            activeSeconds: 45,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            postMood: null,
            postBurden: null,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:03:00',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;

    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('已结束');
    expectRowButtonDisabled(practiceRow, '重新练习', 'md-filled-tonal-button', false);

    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('待填写');
    expectRowButtonDisabled(postSessionRow, '开始填写', 'md-outlined-button', false);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();
  });

  it('shows 已完成 and disables follow-up rows when an ABANDONED session already has filled post-session items', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          dayNumber: 2,
          practiceNumber: 1,
          theme: '主动沟通',
          scenarioTitle: '课堂讨论主动加入陌生小组',
          unlocked: true,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'post_session',
            status: 'COMPLETED',
          },
          session: {
            id: 52,
            studyCode: 'STUDY-001',
            trialArm: 'MIST',
            trialDay: 2,
            practiceNumber: 1,
            sessionDate: '2026-12-16',
            scenarioTitle: '课堂讨论主动加入陌生小组',
            state: 'ABANDONED',
            transcript: [],
            coachingHistory: [],
            repracticeCount: 0,
            activeSeconds: 45,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            postMood: 5,
            postBurden: 3,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:03:00',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;

    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('已结束');
    expectRowButtonDisabled(practiceRow, '重新练习', 'md-filled-tonal-button', false);

    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('已完成');
    const postSessionBtn = postSessionRow?.querySelector('md-outlined-button');
    expect(postSessionBtn?.textContent).toContain('已完成');
    expect(postSessionBtn?.hasAttribute('disabled')).toBe(true);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();
  });

  it('opens intro and calls startTrialSession with forceNew: true when clicking 重新练习 on a COMPLETED or ABANDONED slot', async () => {
    for (const endedState of ['COMPLETED', 'ABANDONED'] as const) {
      vi.clearAllMocks();
      const endedSession = {
        id: 61,
        studyCode: 'STUDY-001',
        trialArm: 'MIST' as const,
        trialDay: 2,
        practiceNumber: 1,
        sessionDate: '2026-12-16',
        scenarioTitle: '课堂讨论主动加入陌生小组',
        state: endedState,
        transcript: [],
        coachingHistory: [],
        repracticeCount: 0,
        activeSeconds: 90,
        technicalIssueSeconds: 0,
        hadTechnicalIssue: false,
        postMood: 6,
        postBurden: 2,
        createdAt: '2026-12-16T09:00:00',
        updatedAt: '2026-12-16T09:05:00',
      };
      const newSession = { ...endedSession, id: 62, state: 'ACTIVE' as const };
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...randomizedTimeline,
        practiceSlots: [
          {
            ...randomizedTimeline.practiceSlots[0],
            scenarioContext: '重新练习本次情景。',
            session: endedSession,
          },
          randomizedTimeline.practiceSlots[1],
        ],
      });
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);
      (intakeApi.startTrialSession as ReturnType<typeof vi.fn>).mockResolvedValue(newSession);

      const { unmount } = render(<TrialHubPage />);

      const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
        '[data-trial-day]'
      ) as HTMLElement;
      const repracticeBtn = within(card).getByText('重新练习').closest('md-filled-tonal-button') as HTMLElement;
      fireEvent.click(repracticeBtn);

      const topicSection = await screen.findByLabelText('本次练习主题');
      expect(within(topicSection).getByText('重新练习本次情景。')).toBeDefined();
      expect(intakeApi.startTrialSession).not.toHaveBeenCalled();

      const confirmBtn = screen.getByText('进入练习').closest('md-filled-button') as HTMLElement;
      fireEvent.click(confirmBtn);

      await vi.waitFor(() => {
        expect(intakeApi.startTrialSession).toHaveBeenCalledWith(2, 1, { forceNew: true });
      });
      await vi.waitFor(() => {
        expect(screen.queryByLabelText('本次练习主题')).toBeNull();
      });

      unmount();
    }
  });

  it('keeps 重新练习 and unfilled follow-up buttons disabled when an ended slot is locked', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          dayNumber: 2,
          practiceNumber: 1,
          theme: '主动沟通',
          scenarioTitle: '课堂讨论主动加入陌生小组',
          unlocked: false,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'trial_post_session_check',
            status: 'NOT_STARTED',
          },
          session: {
            id: 71,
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
            activeSeconds: 90,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            postMood: null,
            postBurden: null,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:05:00',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;

    const practiceRow = within(card).getByText('情景对话练习').closest('.grouped-info-row');
    expect(practiceRow?.textContent).toContain('已完成');
    expectRowButtonDisabled(practiceRow, '重新练习', 'md-filled-tonal-button', true);

    const postSessionRow = within(card).getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('待填写');
    expectRowButtonDisabled(postSessionRow, '开始填写', 'md-outlined-button', true);
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();
  });

  it('opens unified TrialPostSessionSurveyScreen for MIST slot 活动后感受记录 row, submits mood/burden/difficulty, and refreshes timeline', async () => {
    const incompleteSession = {
      id: 31,
      studyCode: 'STUDY-001',
      trialArm: 'MIST' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      state: 'COMPLETED' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 150,
      technicalIssueSeconds: 10,
      hadTechnicalIssue: false,
      postMood: null,
      postBurden: null,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:05:00',
    };
    const timelineMock = intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>;
    timelineMock.mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          session: incompleteSession,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'post_session',
            status: 'NOT_STARTED',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);
    (intakeApi.submitTrialAssessment as ReturnType<typeof vi.fn>).mockResolvedValue({});

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    expect(within(card).queryByText('练习后感受记录')).toBeNull();
    expect(within(card).queryByText('干预后即时体验评估')).toBeNull();

    const postSessionRow = within(card)
      .getByText('活动后感受记录')
      .closest('.grouped-info-row') as HTMLElement;
    fireEvent.click(within(postSessionRow).getByText('开始填写').closest('md-outlined-button') as HTMLElement);

    // Unified TrialPostSessionSurveyScreen opens (no recovery modal / no QuestionnairePlayerPage)
    expect(await screen.findByText('您此刻的心情怎么样？')).toBeDefined();
    expect(screen.getByText('未选择')).toBeDefined();
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
    expect(screen.queryByText('练习后心情评分（0–10）')).toBeNull();

    // Select mood -> burden -> difficulty -> submit
    const moodSlider = document.querySelector('md-slider[aria-label="此刻心情评分"]')!;
    (moodSlider as unknown as { value: string }).value = '7';
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('下一步'));

    expect(await screen.findByText('这次活动给您带来的负担有多重？')).toBeDefined();
    const burdenSlider = document.querySelector('md-slider[aria-label="活动负担评分"]')!;
    (burdenSlider as unknown as { value: string }).value = '2';
    fireEvent(burdenSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('下一步'));

    expect(await screen.findByLabelText('遇到的困难')).toBeDefined();
    fireEvent.click(screen.getByLabelText('没有'));
    fireEvent.click(screen.getByText('提交并完成'));

    await waitFor(() => {
      expect(intakeApi.submitTrialAssessment).toHaveBeenCalledWith('DAY_2', 'post_session', {
        mood_now: 7,
        burden: 2,
        difficulty: ['没有'],
      });
    });

    await waitFor(() => {
      expect(screen.queryByLabelText('遇到的困难')).toBeNull();
    });
    expect(timelineMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(intakeApi.updateTrialSessionState).not.toHaveBeenCalled();
  });

  it('supports cancelling unified TrialPostSessionSurveyScreen from MIST slot without calling updateTrialSessionState', async () => {
    const completedSession = {
      id: 32,
      studyCode: 'STUDY-001',
      trialArm: 'MIST' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      state: 'COMPLETED' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 100,
      technicalIssueSeconds: 0,
      hadTechnicalIssue: false,
      postMood: 8,
      postBurden: null,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:05:00',
    };
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          session: completedSession,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'post_session',
            status: 'NOT_STARTED',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const postSessionRow = within(card)
      .getByText('活动后感受记录')
      .closest('.grouped-info-row') as HTMLElement;
    fireEvent.click(within(postSessionRow).getByText('开始填写').closest('md-outlined-button') as HTMLElement);

    expect(await screen.findByText('您此刻的心情怎么样？')).toBeDefined();
    expect(screen.getByText('未选择')).toBeDefined();
    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(screen.queryByText('您此刻的心情怎么样？')).toBeNull();
    expect(intakeApi.updateTrialSessionState).not.toHaveBeenCalled();
    expect(intakeApi.submitTrialAssessment).not.toHaveBeenCalled();
  });

  it('stays on unified TrialPostSessionSurveyScreen and shows error snackbar when submission fails', async () => {
    const completedSession = {
      id: 33,
      studyCode: 'STUDY-001',
      trialArm: 'MIST' as const,
      trialDay: 2,
      practiceNumber: 1,
      sessionDate: '2026-12-16',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      state: 'COMPLETED' as const,
      transcript: [],
      coachingHistory: [],
      repracticeCount: 0,
      activeSeconds: 90,
      technicalIssueSeconds: 0,
      hadTechnicalIssue: false,
      postMood: null,
      postBurden: null,
      createdAt: '2026-12-16T09:00:00',
      updatedAt: '2026-12-16T09:05:00',
    };
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          session: completedSession,
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'post_session',
            status: 'NOT_STARTED',
          },
        },
        randomizedTimeline.practiceSlots[1],
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);
    (intakeApi.submitTrialAssessment as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('网络保存失败')
    );

    render(
      <SnackbarProvider>
        <TrialHubPage />
      </SnackbarProvider>
    );

    const card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const postSessionRow = within(card)
      .getByText('活动后感受记录')
      .closest('.grouped-info-row') as HTMLElement;
    fireEvent.click(within(postSessionRow).getByText('开始填写').closest('md-outlined-button') as HTMLElement);

    await screen.findByText('您此刻的心情怎么样？');
    const moodSlider = document.querySelector('md-slider[aria-label="此刻心情评分"]')!;
    (moodSlider as unknown as { value: string }).value = '5';
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('下一步'));
    await screen.findByText('这次活动给您带来的负担有多重？');
    fireEvent.click(screen.getByText('下一步'));
    await screen.findByLabelText('遇到的困难');
    fireEvent.click(screen.getByLabelText('没有'));
    fireEvent.click(screen.getByText('提交并完成'));

    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    fireEvent.click(within(partialDialog).getByText('仍然提交'));

    await screen.findByText('网络保存失败');
    expect(screen.getByLabelText('遇到的困难')).toBeDefined();
  });

  describe('observation day cards (Day 3 & Day 5)', () => {
    const timelineWithDay6: TrialTimelineDto = {
      ...randomizedTimeline,
      practiceSlots: [
        randomizedTimeline.practiceSlots[0],
        randomizedTimeline.practiceSlots[1],
        {
          dayNumber: 6,
          practiceNumber: 3,
          theme: '巩固迁移',
          scenarioTitle: '主动向老师确认课程问题',
          unlocked: false,
          session: null,
        },
      ],
    };

    it('renders Day 3 and Day 5 observation cards in chronological order (1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7) without 届时开放 when upcoming', async () => {
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...timelineWithDay6,
        currentTrialDay: 2,
      });
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
        pendingOnboarding
      );

      render(<TrialHubPage />);

      const roadmap = await screen.findByLabelText('7天训练日程路线图');
      const day1 = within(roadmap).getByText('第 1 天 · 基线评估与迁移任务');
      const day2 = within(roadmap).getByText('第 2 天 · 课堂讨论主动加入陌生小组');
      const day3 = within(roadmap).getByText('第 3 天 · 日常生活观察');
      const day4 = within(roadmap).getByText('第 4 天 · 向合租室友明确表达具体需要');
      const day5 = within(roadmap).getByText('第 5 天 · 日常生活观察与支持');
      const day6 = within(roadmap).getByText('第 6 天 · 主动向老师确认课程问题');
      const day7 = within(roadmap).getByText('第 7 天 · 终点行为迁移任务与结项评估');

      const ordered = [day1, day2, day3, day4, day5, day6, day7];
      for (let i = 0; i < ordered.length - 1; i++) {
        expect(
          ordered[i].compareDocumentPosition(ordered[i + 1]) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
      }

      const day3Card = day3.closest('[data-trial-day]') as HTMLElement;
      expect(day3Card.className).not.toContain('rounded-');
      expect(day3Card.className).toContain('space-y-1.5');
      expect(within(day3Card).queryByText('日常观察')).toBeNull();
      expect(day3.className).not.toContain('bg-[var(--md-sys-color-primary)]');
      expect(day3.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
      expect(day3.className).not.toContain('bg-[var(--md-sys-color-tertiary-container)]');
      expect(within(day3Card).queryByText(/无需训练/)).toBeNull();
      expect(within(day3Card).queryByText('届时开放')).toBeNull();
      const day3RecordRow = within(day3Card)
        .getByText('今日心情与沟通记录')
        .closest('.grouped-info-row') as HTMLElement;
      expect(day3RecordRow).not.toBeNull();
      expect(day3RecordRow.className).toContain('bg-[var(--md-sys-color-surface-container-low)]');
      expectRowButtonDisabled(day3RecordRow, '开始填写', 'md-outlined-button', true);

      const day5Card = day5.closest('[data-trial-day]') as HTMLElement;
      expect(day5Card.className).not.toContain('rounded-');
      expect(day5Card.className).toContain('space-y-1.5');
      expect(within(day5Card).queryByText('日常观察')).toBeNull();
      expect(day5.className).not.toContain('bg-[var(--md-sys-color-primary)]');
      expect(day5.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
      expect(day5.className).not.toContain('bg-[var(--md-sys-color-tertiary-container)]');
      expect(within(day5Card).queryByText(/无需训练/)).toBeNull();
      expect(within(day5Card).queryByText('届时开放')).toBeNull();
      const day5RecordRow = within(day5Card)
        .getByText('今日心情与沟通记录')
        .closest('.grouped-info-row') as HTMLElement;
      expect(day5RecordRow).not.toBeNull();
      expect(day5RecordRow.className).toContain('bg-[var(--md-sys-color-surface-container-low)]');
      expectRowButtonDisabled(day5RecordRow, '开始填写', 'md-outlined-button', true);
      expect(within(day5Card).queryByText('联系支持')).toBeNull();
    });

    it('highlights Day 3 when currentTrialDay is 3 and opens DailyShortMeasureSheet from the pending record row', async () => {
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...timelineWithDay6,
        currentTrialDay: 3,
      });
      (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
        pendingOnboarding
      );

      render(<TrialHubPage />);

      const roadmap = await screen.findByLabelText('7天训练日程路线图');
      const day3Header = within(roadmap).getByText('第 3 天 · 日常生活观察');
      expect(day3Header.className).toContain('text-[var(--md-sys-color-on-surface)]');
      const day3Card = day3Header.closest('[data-trial-day]') as HTMLElement;
      const day3Dot = day3Card.querySelector('[data-current-day-dot]') as HTMLElement;
      expect(day3Dot).not.toBeNull();
      expect(day3Dot.className).toContain('bg-[var(--md-sys-color-tertiary)]');
      expect(roadmap.querySelectorAll('[data-current-day-dot]').length).toBe(1);

      const recordRow = within(day3Card)
        .getByText('今日心情与沟通记录')
        .closest('.grouped-info-row') as HTMLElement;
      expect(recordRow).not.toBeNull();
      expect(recordRow.className).toContain('bg-[var(--md-sys-color-surface-container-low)]');
      expect(within(recordRow).getByText('待填写')).toBeDefined();
      expectRowButtonDisabled(recordRow, '开始填写', 'md-outlined-button', false);

      fireEvent.click(
        within(recordRow).getByText('开始填写').closest('md-outlined-button') as HTMLElement
      );
      expect(await screen.findByRole('dialog')).toBeDefined();

      const day5Card = within(roadmap)
        .getByText('第 5 天 · 日常生活观察与支持')
        .closest('[data-trial-day]') as HTMLElement;
      expect(within(day5Card).queryByText('届时开放')).toBeNull();
    });

    it('highlights Day 5 with completed disabled row when currentTrialDay is 5 and todayDailyMeasure is COMPLETED, and omits 已过观察日 on Day 3', async () => {
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...timelineWithDay6,
        currentTrialDay: 5,
      });
      (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: 5,
        studentId: 1,
        trialDay: 5,
        logDate: '2026-12-19',
        trialArm: 'MIST',
        status: 'COMPLETED',
        measureVersion: 'v1',
      });
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
        pendingOnboarding
      );

      render(<TrialHubPage />);

      const roadmap = await screen.findByLabelText('7天训练日程路线图');
      const day3Card = within(roadmap)
        .getByText('第 3 天 · 日常生活观察')
        .closest('[data-trial-day]') as HTMLElement;
      expect(within(day3Card).queryByText('已过观察日')).toBeNull();
      expect(within(day3Card).queryByText('已完成')).toBeNull();
      expect(within(day3Card).queryByText('未填报')).toBeNull();
      expect(day3Card.querySelector('[data-current-day-dot]')).toBeNull();
      const day3PastRow = within(day3Card)
        .getByText('今日心情与沟通记录')
        .closest('.grouped-info-row') as HTMLElement;
      expect(day3PastRow).not.toBeNull();
      expectRowButtonDisabled(day3PastRow, '开始填写', 'md-outlined-button', true);

      const day5Header = within(roadmap).getByText('第 5 天 · 日常生活观察与支持');
      expect(day5Header.className).toContain('text-[var(--md-sys-color-on-surface)]');
      const day5Card = day5Header.closest('[data-trial-day]') as HTMLElement;
      const day5Dot = day5Card.querySelector('[data-current-day-dot]') as HTMLElement;
      expect(day5Dot).not.toBeNull();
      expect(day5Dot.className).toContain('bg-[var(--md-sys-color-tertiary)]');
      expect(roadmap.querySelectorAll('[data-current-day-dot]').length).toBe(1);
      expect(within(day5Card).queryByText('联系支持')).toBeNull();

      const recordRow = within(day5Card)
        .getByText('今日心情与沟通记录')
        .closest('.grouped-info-row') as HTMLElement;
      expect(recordRow).not.toBeNull();
      expect(recordRow.className).toContain('bg-[var(--md-sys-color-surface-container-low)]');
      expect(within(recordRow).getAllByText('已完成').length).toBeGreaterThanOrEqual(1);
      const actionBtn = recordRow.querySelector('md-outlined-button');
      expect(actionBtn).not.toBeNull();
      expect(actionBtn?.hasAttribute('disabled')).toBe(true);
    });

    it('omits 已过观察日 on both Day 3 and Day 5 when currentTrialDay is past Day 5 and highlights Day 7 dot', async () => {
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...timelineWithDay6,
        currentTrialDay: 7,
      });
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
        pendingOnboarding
      );

      render(<TrialHubPage />);

      const roadmap = await screen.findByLabelText('7天训练日程路线图');
      const day3Card = within(roadmap)
        .getByText('第 3 天 · 日常生活观察')
        .closest('[data-trial-day]') as HTMLElement;
      const day5Card = within(roadmap)
        .getByText('第 5 天 · 日常生活观察与支持')
        .closest('[data-trial-day]') as HTMLElement;
      const day7Header = within(roadmap).getByText('第 7 天 · 终点行为迁移任务与结项评估');
      const day7Card = day7Header.closest('[data-trial-day]') as HTMLElement;

      expect(within(day3Card).queryByText('已过观察日')).toBeNull();
      expect(within(day3Card).queryByText('已完成')).toBeNull();
      expect(within(day3Card).queryByText('未填报')).toBeNull();
      expect(within(day5Card).queryByText('已过观察日')).toBeNull();
      expect(within(day5Card).queryByText('已完成')).toBeNull();
      expect(within(day5Card).queryByText('未填报')).toBeNull();
      expect(day7Header.className).toContain('text-[var(--md-sys-color-on-surface)]');
      const day7Dot = day7Card.querySelector('[data-current-day-dot]') as HTMLElement;
      expect(day7Dot).not.toBeNull();
      expect(day7Dot.className).toContain('bg-[var(--md-sys-color-tertiary)]');
      expect(roadmap.querySelectorAll('[data-current-day-dot]').length).toBe(1);
    });

    it('shares todayMeasure across top card, Day 3 schedule row, and notification deep-link without gating behind missed prior activities', async () => {
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...timelineWithDay6,
        currentTrialDay: 3,
        practiceSlots: timelineWithDay6.practiceSlots.map((slot) => ({
          ...slot,
          session: null,
        })),
        todayDailyMeasure: {
          id: 99,
          studentId: 1,
          trialDay: 3,
          logDate: '2026-12-17',
          trialArm: 'MIST',
          status: 'ASSIGNED',
          measureVersion: 'DAILY5_1.6.3-review',
          q1MoodScore: null,
          moodNow: null,
          interestLow: null,
          moodLow: null,
          participated: null,
          avoided: null,
          symptomScore: null,
          avoidancePercent: null,
          avoidanceReason: 'MISSING',
        },
      });
      (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
        pendingOnboarding
      );

      render(<TrialHubPage openDailyMeasureOnMount={true} />);

      const dailySection = await screen.findByLabelText('今日每日短测');
      expect(within(dailySection).getByText('每日短测（共5道题，约1分钟）')).toBeDefined();
      expect(within(dailySection).getByText('开始填写').closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);

      const roadmap = screen.getByLabelText('7天训练日程路线图');
      const day3Card = within(roadmap)
        .getByText('第 3 天 · 日常生活观察')
        .closest('[data-trial-day]') as HTMLElement;
      const day3Btn = within(day3Card).getByText('开始填写').closest('md-outlined-button');
      expect(day3Btn).not.toBeNull();
      expect(day3Btn?.hasAttribute('disabled')).toBe(false);

      // Notification deep-link opens the same DailyShortMeasureSheet with 5 steps
      const sheet = await screen.findByRole('dialog', { name: '每日短测记录' });
      expect(within(sheet).getByText('步骤 1 / 5')).toBeDefined();
    });

    it('shows blocking overlay while starting session, undims on reject, and retries with the same slot', async () => {
      let rejectFirst!: (reason?: unknown) => void;
      const firstAttempt = new Promise<any>((_resolve, reject) => {
        rejectFirst = reject;
      });
      const startedSession = {
        id: 201,
        studyCode: 'STUDY-001',
        trialArm: 'MIST' as const,
        trialDay: 2,
        practiceNumber: 1,
        sessionDate: '2026-12-16',
        scenarioTitle: '课堂讨论主动加入陌生小组',
        state: 'ACTIVE' as const,
        transcript: [],
        coachingHistory: [],
        repracticeCount: 0,
        activeSeconds: 0,
        technicalIssueSeconds: 0,
        hadTechnicalIssue: false,
        postMood: null,
        postBurden: null,
        createdAt: '2026-12-16T09:00:00',
        updatedAt: '2026-12-16T09:00:00',
      };
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(
        randomizedTimeline
      );
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(
        pendingOnboarding
      );
      (intakeApi.startTrialSession as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(firstAttempt)
        .mockResolvedValueOnce(startedSession);

      render(
        <SnackbarProvider>
          <TrialHubPage />
        </SnackbarProvider>
      );

      const day2Header = await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组');
      const day2Card = day2Header.closest('[data-trial-day]') as HTMLElement;
      fireEvent.click(within(day2Card).getByText('开始任务'));

      const introStartBtn = await screen.findByRole('button', { name: /进入练习/ });
      fireEvent.click(introStartBtn);

      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

      rejectFirst(new Error('开启练习失败'));

      await waitFor(() => {
        expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
        expect(screen.getByText('开启练习失败')).toBeDefined();
      });

      fireEvent.click(screen.getByRole('button', { name: '重试' }));

      await waitFor(() => {
        expect(intakeApi.startTrialSession).toHaveBeenCalledTimes(2);
        expect(intakeApi.startTrialSession).toHaveBeenNthCalledWith(1, 2, 1);
        expect(intakeApi.startTrialSession).toHaveBeenNthCalledWith(2, 2, 1);
        expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      });
    });
  });

  it('displays 已跳过 for SKIPPED assessments and keeps DAILY5 查看记录 enabled', async () => {
    const skippedTimeline: TrialTimelineDto = {
      ...randomizedTimeline,
      endpointUnlocked: true,
      todayDailyMeasure: {
        id: 99,
        studentId: 10,
        trialDay: 2,
        logDate: '2026-12-16',
        trialArm: 'MIST',
        status: 'SKIPPED',
        measureVersion: 'DAILY5_1.6.3-review',
      },
      baselineAssessments: [
        { timepoint: 'BASELINE', scaleCode: 'trial_baseline_covariates', status: 'SKIPPED' },
      ],
      practiceSlots: [
        {
          ...randomizedTimeline.practiceSlots[0],
          postSessionAssessment: {
            timepoint: 'DAY_2',
            scaleCode: 'post_session',
            status: 'SKIPPED',
          },
          session: {
            id: 50,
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
            activeSeconds: 60,
            technicalIssueSeconds: 0,
            hadTechnicalIssue: false,
            postMood: 5,
            postBurden: 2,
            createdAt: '2026-12-16T09:00:00',
            updatedAt: '2026-12-16T09:01:00',
          },
        },
      ],
      endpointAssessments: [
        { timepoint: 'ENDPOINT', scaleCode: 'trial_endpoint_feedback', status: 'SKIPPED' },
      ],
    };

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(skippedTimeline);
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(
      skippedTimeline.todayDailyMeasure
    );
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    // DAILY5 card shows 已跳过 and keeps 查看记录 enabled
    const dailySection = await screen.findByLabelText('今日每日短测');
    expect(within(dailySection).getByText('已跳过')).toBeDefined();
    expectRowButtonDisabled(dailySection, '查看记录', 'md-outlined-button', false);

    // BASE7 row shows 已跳过 and is disabled
    const base7Row = screen.getByText('基线背景与既往情况问卷').closest('.grouped-info-row');
    expect(base7Row?.textContent).toContain('已跳过');
    expectRowButtonDisabled(base7Row, '已跳过', 'md-outlined-button', true);

    // POST_SESSION row shows 已跳过 and is disabled
    const postSessionRow = screen.getByText('活动后感受记录').closest('.grouped-info-row');
    expect(postSessionRow?.textContent).toContain('已跳过');
    const postSessionBtn = postSessionRow?.querySelector('md-outlined-button');
    expect(postSessionBtn?.textContent?.trim()).toBe('已跳过');
    expect(postSessionBtn?.hasAttribute('disabled')).toBe(true);

    // EXIT row shows 已跳过 and is disabled
    const exitRow = screen.getByText('7 天训练体验与反馈问卷').closest('.grouped-info-row');
    expect(exitRow?.textContent).toContain('已跳过');
    expectRowButtonDisabled(exitRow, '已跳过', 'md-outlined-button', true);
  });

  it('waits until loading finishes before opening DailyShortMeasureSheet on mount and hydrates saved answers', async () => {
    let resolveTodayMeasure!: (val: unknown) => void;
    const todayMeasurePromise = new Promise((resolve) => {
      resolveTodayMeasure = resolve;
    });
    const onDailyMeasureHandled = vi.fn();

    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(randomizedTimeline);
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockReturnValue(todayMeasurePromise);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(
      <SnackbarProvider>
        <TrialHubPage
          openDailyMeasureOnMount
          onDailyMeasureHandled={onDailyMeasureHandled}
        />
      </SnackbarProvider>
    );

    // Sheet must NOT open while getTodayDailyMeasure() is still pending
    expect(screen.queryByRole('dialog', { name: '每日短测记录' })).toBeNull();
    expect(onDailyMeasureHandled).not.toHaveBeenCalled();

    // Resolve saved daily measure
    resolveTodayMeasure({
      id: 99,
      studentId: 1,
      trialDay: 2,
      logDate: '2026-12-16',
      trialArm: 'MIST',
      status: 'COMPLETED',
      measureVersion: 'v1',
      moodNow: 7,
      interestLow: 1,
      moodLow: 2,
      participated: 3,
      avoided: 1,
    });

    const dialog = await screen.findByRole('dialog', { name: '每日短测记录' });
    expect(onDailyMeasureHandled).toHaveBeenCalledTimes(1);
    expect(await within(dialog).findByText('7')).toBeDefined();
    expect(within(dialog).queryByText('未选择')).toBeNull();
  });

  it('disables the daily measure card with out-of-window hint when dailyMeasureAvailable is false and todayDailyMeasure is null', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      currentTrialDay: 7,
      dailyMeasureAvailable: false,
      todayDailyMeasure: null,
    });
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const dailySection = await screen.findByLabelText('今日每日短测');
    expect(within(dailySection).getByText('当前不在第 1–7 天每日记录窗口内')).toBeDefined();
    expect(within(dailySection).queryByText('开始填写')).toBeNull();

    const disabledBtn = within(dailySection).getByText('暂不可用').closest('md-outlined-button');
    expect(disabledBtn).not.toBeNull();
    expect(disabledBtn?.hasAttribute('disabled')).toBe(true);

    fireEvent.click(disabledBtn as HTMLElement);
    expect(screen.queryByRole('dialog', { name: '每日短测记录' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: '今日心情与沟通记录' })).toBeNull();
  });

  it('keeps daily measure action enabled and opens the dialog when dailyMeasureAvailable is true or omitted', async () => {
    for (const availability of [true, undefined]) {
      vi.clearAllMocks();
      const timelinePayload: TrialTimelineDto = {
        ...randomizedTimeline,
        todayDailyMeasure: null,
        ...(availability === undefined ? {} : { dailyMeasureAvailable: availability }),
      };
      (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(timelinePayload);
      (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

      const { unmount } = render(
        <SnackbarProvider>
          <TrialHubPage />
        </SnackbarProvider>
      );

      const dailySection = await screen.findByLabelText('今日每日短测');
      const startBtn = within(dailySection).getByText('开始填写').closest('md-filled-button');
      expect(startBtn).not.toBeNull();
      expect(startBtn?.hasAttribute('disabled')).toBe(false);

      fireEvent.click(startBtn as HTMLElement);
      expect(await screen.findByRole('dialog')).toBeDefined();
      unmount();
    }
  });

  it('does not auto-open DailyShortMeasureSheet on mount when dailyMeasureAvailable is false and todayDailyMeasure is null', async () => {
    const onDailyMeasureHandled = vi.fn();
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      currentTrialDay: 7,
      dailyMeasureAvailable: false,
      todayDailyMeasure: null,
    });
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(
      <SnackbarProvider>
        <TrialHubPage
          openDailyMeasureOnMount
          onDailyMeasureHandled={onDailyMeasureHandled}
        />
      </SnackbarProvider>
    );

    await screen.findByLabelText('今日每日短测');
    await waitFor(() => {
      expect(onDailyMeasureHandled).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('orders Day 7 endpoint items as lsas_sr, comm_self_efficacy, bfne_12, endpointBehavioral, trial_endpoint_feedback (QA-07)', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      currentTrialDay: 7,
      endpointUnlocked: true,
      behavioralTasks: [
        randomizedTimeline.behavioralTasks[0],
        { ...randomizedTimeline.behavioralTasks[1], unlocked: true, status: null },
      ],
      endpointAssessments: [
        { timepoint: 'ENDPOINT', scaleCode: 'lsas_sr', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'comm_self_efficacy', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'bfne_12', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'trial_endpoint_feedback', status: 'NOT_STARTED' },
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const day7Card = (await screen.findByText('第 7 天 · 终点行为迁移任务与结项评估')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const rows = Array.from(day7Card.querySelectorAll('.grouped-info-row'));
    const labels = rows.map((row) => row.querySelector('.flex-1 > div')?.textContent?.trim());

    expect(labels).toEqual([
      'LSAS-SR 社交焦虑量表',
      '社交沟通自我效能感量表',
      'BFNE-12 简版负面评价恐惧量表',
      '第 7 天终点行为迁移任务',
      '7 天训练体验与反馈问卷',
    ]);
  });

  it('appends endpointBehavioral after remaining endpoint assessments when trial_endpoint_feedback is absent (QA-07)', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      currentTrialDay: 7,
      endpointUnlocked: true,
      behavioralTasks: [
        randomizedTimeline.behavioralTasks[0],
        { ...randomizedTimeline.behavioralTasks[1], unlocked: true, status: null },
      ],
      endpointAssessments: [
        { timepoint: 'ENDPOINT', scaleCode: 'lsas_sr', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'comm_self_efficacy', status: 'NOT_STARTED' },
        { timepoint: 'ENDPOINT', scaleCode: 'bfne_12', status: 'NOT_STARTED' },
      ],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const day7Card = (await screen.findByText('第 7 天 · 终点行为迁移任务与结项评估')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const rows = Array.from(day7Card.querySelectorAll('.grouped-info-row'));
    const labels = rows.map((row) => row.querySelector('.flex-1 > div')?.textContent?.trim());

    expect(labels).toEqual([
      'LSAS-SR 社交焦虑量表',
      '社交沟通自我效能感量表',
      'BFNE-12 简版负面评价恐惧量表',
      '第 7 天终点行为迁移任务',
    ]);
  });

  it('passes fixedChecklist from activeSlot into MistTrainingWorkspace Help sheet when coachingHistory is empty (QA-10)', async () => {
    const slotWithChecklist = {
      dayNumber: 2,
      practiceNumber: 1,
      theme: '主动沟通',
      scenarioTitle: '课堂讨论主动加入陌生小组',
      fixedChecklist: ['保持自然眼神交流', '清晰表达想参与的部分'],
      unlocked: true,
      session: {
        id: 201,
        studyCode: 'STUDY-001',
        trialArm: 'MIST' as const,
        trialDay: 2,
        practiceNumber: 1,
        sessionDate: '2026-12-16',
        scenarioTitle: '课堂讨论主动加入陌生小组',
        state: 'ACTIVE' as const,
        transcript: [],
        coachingHistory: [],
        repracticeCount: 0,
        activeSeconds: 0,
        technicalIssueSeconds: 0,
        hadTechnicalIssue: false,
        createdAt: '2026-12-16T09:00:00',
        updatedAt: '2026-12-16T09:00:00',
      },
    };
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
      practiceSlots: [slotWithChecklist, randomizedTimeline.practiceSlots[1]],
    });
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(
      <SnackbarProvider>
        <TrialHubPage />
      </SnackbarProvider>
    );

    const day2Card = (await screen.findByText('第 2 天 · 课堂讨论主动加入陌生小组')).closest(
      '[data-trial-day]'
    ) as HTMLElement;
    const practiceRow = within(day2Card)
      .getByText('情景对话练习')
      .closest('.grouped-info-row') as HTMLElement;
    fireEvent.click(within(practiceRow).getByText('继续练习'));

    const helpButton = await screen.findByLabelText('帮助');
    fireEvent.click(helpButton);

    const dialog = await screen.findByRole('dialog', { name: '帮助' });
    expect(within(dialog).getByText('保持自然眼神交流')).toBeDefined();
    expect(within(dialog).getByText('清晰表达想参与的部分')).toBeDefined();
  });

  it('surfaces ErrorState instead of swallowing non-404 timeline errors', async () => {
    const serverError = Object.assign(new Error('服务暂时不可用'), { status: 503 });
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockRejectedValue(serverError);
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(
      <SnackbarProvider>
        <TrialHubPage />
      </SnackbarProvider>
    );

    expect(await screen.findByText('服务暂时不可用')).toBeDefined();
  });
});
