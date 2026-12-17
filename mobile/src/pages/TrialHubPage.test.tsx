import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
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

describe('TrialHubPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (intakeApi.getTodayDailyMeasure as ReturnType<typeof vi.fn>).mockResolvedValue(null);
  });

  it('renders randomized 自主训练 outer containers borderless with assessment-matched rounded-2xl corners', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue(randomizedTimeline);
    (intakeApi.getOnboardingStatus as ReturnType<typeof vi.fn>).mockResolvedValue(pendingOnboarding);

    render(<TrialHubPage />);

    const heroTitle = await screen.findByText('MIST 7天社交沟通训练');
    expectAssessmentCardStyle(heroTitle.closest('section'));
    expectAssessmentCardStyle(screen.getByLabelText('今日每日短测'));

    await screen.findByText('基线评估与迁移任务');
    expectAssessmentCardStyle(
      screen.getByText('基线评估与迁移任务').closest('div[class*="rounded-"]')
    );

    const currentDayCard = screen
      .getByText('课堂讨论主动加入陌生小组')
      .closest('div[class*="rounded-"]');
    expectAssessmentCardStyle(currentDayCard);
    expect(currentDayCard?.className).toContain(
      'bg-[var(--md-sys-color-secondary-container)]/35'
    );

    expectAssessmentCardStyle(
      screen.getByText('向合租室友明确表达具体需要').closest('div[class*="rounded-"]')
    );

    expectAssessmentCardStyle(
      screen.getByText('终点行为迁移任务与结项评估').closest('div[class*="rounded-"]')
    );
  });

  it('renders onboarding gate container borderless with assessment-matched rounded-2xl corners', async () => {
    (intakeApi.getTrialTimeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...randomizedTimeline,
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
  });
});
