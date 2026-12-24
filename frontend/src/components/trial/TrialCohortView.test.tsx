import * as React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrialCohortView } from './TrialCohortView';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import * as trialApi from '../../api/trial';
import type {
  TrialCandidateDto,
  TrialFunnelDto,
  ResearchResolveResponse,
} from '../../api/trial';

const mockUseAuth = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../api/trial', async () => {
  const actual = await vi.importActual<typeof import('../../api/trial')>('../../api/trial');
  return {
    ...actual,
    getTrialFunnel: vi.fn(),
    getTrialCandidates: vi.fn(),
    randomizeTrialCandidate: vi.fn(),
    deferTrialCandidate: vi.fn(),
    dropoutTrialCandidate: vi.fn(),
    resolveStudyCode: vi.fn(),
  };
});

function setMdValue(el: HTMLElement, value: string, eventType: 'input' | 'change' = 'input') {
  (el as HTMLInputElement).value = value;
  fireEvent(el, new Event(eventType, { bubbles: true, cancelable: true }));
}

describe('TrialCohortView', () => {
  let queryClient: QueryClient;

  const mockFunnel: TrialFunnelDto = {
    totalCandidates: 5,
    countsByStatus: {
      BASELINE_PENDING: 1,
      ACTIVE: 1,
      DEFERRED: 1,
      DROPPED_OUT: 1,
      SCREENED_INELIGIBLE: 1,
    },
    mistCount: 1,
    controlCount: 1,
  };

  const mockCandidates: TrialCandidateDto[] = [
    {
      studyCode: 'TRIAL-001',
      aliasDisplay: '晨曦代号',
      status: 'BASELINE_PENDING',
      trialArm: null,
      lsasTotalScore: 54,
      meetsLsasThreshold: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      deferralReason: null,
      dropoutReason: null,
      dropoutStage: null,
      consentedAt: '2026-12-01T09:00:00Z',
      randomizedAt: null,
      deferredAt: null,
      droppedAt: null,
      createdAt: '2026-12-01T08:00:00Z',
      updatedAt: '2026-12-02T08:00:00Z',
    },
    {
      studyCode: 'TRIAL-002',
      aliasDisplay: '松风代号',
      status: 'ACTIVE',
      trialArm: 'MIST',
      lsasTotalScore: 62,
      meetsLsasThreshold: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      deferralReason: null,
      dropoutReason: null,
      dropoutStage: null,
      consentedAt: '2026-12-01T10:00:00Z',
      randomizedAt: '2026-12-02T10:00:00Z',
      deferredAt: null,
      droppedAt: null,
      createdAt: '2026-12-01T09:30:00Z',
      updatedAt: '2026-12-03T10:00:00Z',
    },
    {
      studyCode: 'TRIAL-003',
      aliasDisplay: '星河代号',
      status: 'DEFERRED',
      trialArm: null,
      lsasTotalScore: 44,
      meetsLsasThreshold: true,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      deferralReason: '期末考试暂缓入组',
      dropoutReason: null,
      dropoutStage: null,
      consentedAt: '2026-12-01T11:00:00Z',
      randomizedAt: null,
      deferredAt: '2026-12-02T11:00:00Z',
      droppedAt: null,
      createdAt: '2026-12-01T10:30:00Z',
      updatedAt: '2026-12-02T11:00:00Z',
    },
    {
      studyCode: 'TRIAL-004',
      aliasDisplay: '微光代号',
      status: 'DROPPED_OUT',
      trialArm: 'CONTROL',
      lsasTotalScore: 48,
      meetsLsasThreshold: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      deferralReason: null,
      dropoutReason: '日程冲突退出',
      dropoutStage: 'DAY_2_6',
      consentedAt: '2026-12-01T12:00:00Z',
      randomizedAt: '2026-12-02T12:00:00Z',
      deferredAt: null,
      droppedAt: '2026-12-04T12:00:00Z',
      createdAt: '2026-12-01T11:30:00Z',
      updatedAt: '2026-12-04T12:00:00Z',
    },
    {
      studyCode: null,
      aliasDisplay: null,
      status: 'SCREENED_INELIGIBLE',
      trialArm: null,
      lsasTotalScore: 22,
      meetsLsasThreshold: false,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      deferralReason: null,
      dropoutReason: null,
      dropoutStage: null,
      consentedAt: null,
      randomizedAt: null,
      deferredAt: null,
      droppedAt: null,
      createdAt: '2026-12-01T13:00:00Z',
      updatedAt: '2026-12-01T13:00:00Z',
    },
  ];

  const renderView = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <TrialCohortView />
        </SnackbarProvider>
      </QueryClientProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      session: { role: 'trial-admin', token: 'mock_trial_admin_token' },
    });
    vi.mocked(trialApi.getTrialFunnel).mockResolvedValue(mockFunnel);
    vi.mocked(trialApi.getTrialCandidates).mockResolvedValue(mockCandidates);
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders CONSORT funnel cards, anonymized candidate table without PII, and uses zero native form controls', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('TRIAL-001')).toBeDefined();
    });

    // Verify CONSORT cards
    expect(screen.getByText('筛选总人数')).toBeDefined();
    expect(screen.getByText('知情同意')).toBeDefined();
    expect(screen.getByText('LSAS >= 38 入组资格')).toBeDefined();
    expect(screen.getAllByText('不符合条件').length).toBeGreaterThan(0);
    expect(screen.getAllByText('暂缓入组').length).toBeGreaterThan(0);
    expect(screen.getByText('已随机分组 (MIST vs CONTROL)')).toBeDefined();
    expect(screen.getByText('脱落人数')).toBeDefined();
    expect(screen.getByText('完成试验')).toBeDefined();
    expect(screen.getByText('MIST 1 vs CONTROL 1')).toBeDefined();

    // Verify studyCode & aliasDisplay are displayed, and no PII fields appear
    expect(screen.getByText('晨曦代号')).toBeDefined();
    expect(screen.getByText('TRIAL-002')).toBeDefined();
    expect(screen.getByText('松风代号')).toBeDefined();
    expect(screen.getByText('MIST 干预组')).toBeDefined();
    expect(screen.getByText('CONTROL 对照组')).toBeDefined();

    // Verify token was passed to API
    expect(trialApi.getTrialFunnel).toHaveBeenCalledWith('mock_trial_admin_token');
    expect(trialApi.getTrialCandidates).toHaveBeenCalledWith('mock_trial_admin_token');

    // Verify zero native <input>, <textarea>, <select>
    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);
  });

  it('masks trialArm when blind-mode filter chip is toggled', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('MIST 干预组')).toBeDefined();
    });

    const blindChip = document.querySelector(
      'md-filter-chip[label="盲态遮蔽分组 (Trial Arm)"]'
    ) as HTMLElement;
    expect(blindChip).toBeTruthy();
    fireEvent.click(blindChip);

    expect(screen.queryByText('MIST 干预组')).toBeNull();
    expect(screen.queryByText('CONTROL 对照组')).toBeNull();
    expect(screen.getAllByText('盲态已遮蔽').length).toBe(2);
  });

  it('opens candidate detail modal hydrated via placeholderData', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('TRIAL-003')).toBeDefined();
    });

    const detailButtons = screen.getAllByText('详情');
    // Click detail on TRIAL-003 (3rd row)
    fireEvent.click(detailButtons[2]);

    await waitFor(() => {
      expect(screen.getByText('受试者队列详情 · TRIAL-003')).toBeDefined();
    });
    expect(screen.getByText('期末考试暂缓入组')).toBeDefined();
    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);
  });

  it('executes manual randomization mutation when candidate is eligible', async () => {
    vi.mocked(trialApi.randomizeTrialCandidate).mockResolvedValue({
      ...mockCandidates[0],
      status: 'ACTIVE',
      trialArm: 'MIST',
      randomizedAt: '2026-12-05T08:00:00Z',
    });

    renderView();

    await waitFor(() => {
      expect(screen.getByText('手动随机分组')).toBeDefined();
    });

    fireEvent.click(screen.getByText('手动随机分组'));
    expect(screen.getByText('确认执行随机分组')).toBeDefined();

    fireEvent.click(screen.getByText('确认随机分组'));

    await waitFor(() => {
      expect(trialApi.randomizeTrialCandidate).toHaveBeenCalledWith(
        'mock_trial_admin_token',
        'TRIAL-001'
      );
    });
  });

  it('submits deferral and dropout dialogs using MD3 controls only', async () => {
    vi.mocked(trialApi.deferTrialCandidate).mockResolvedValue({
      ...mockCandidates[0],
      status: 'DEFERRED',
      deferralReason: '临床评估暂缓',
    });
    vi.mocked(trialApi.dropoutTrialCandidate).mockResolvedValue({
      ...mockCandidates[1],
      status: 'DROPPED_OUT',
      dropoutStage: 'DAY_7_14',
      dropoutReason: '主动退出试验',
    });

    renderView();

    await waitFor(() => {
      expect(screen.getByText('TRIAL-001')).toBeDefined();
    });

    // Defer TRIAL-001
    const deferButtons = screen.getAllByText('暂缓入组').filter(
      (el) => el.tagName.toLowerCase() === 'md-outlined-button'
    );
    fireEvent.click(deferButtons[0]);

    const deferReasonField = document.querySelector(
      'md-outlined-text-field[label="暂缓入组原因"]'
    ) as HTMLElement;
    expect(deferReasonField).toBeTruthy();
    setMdValue(deferReasonField, '临床评估暂缓', 'input');

    // Verify zero native elements even with dialog open
    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);

    fireEvent.click(screen.getByText('确认暂缓入组'));
    await waitFor(() => {
      expect(trialApi.deferTrialCandidate).toHaveBeenCalledWith(
        'mock_trial_admin_token',
        'TRIAL-001',
        '临床评估暂缓'
      );
    });

    // Dropout TRIAL-002
    const dropoutButtons = screen.getAllByText('记录脱落').filter(
      (el) => el.tagName.toLowerCase() === 'md-filled-tonal-button'
    );
    fireEvent.click(dropoutButtons[1]);

    const stageSelect = document.querySelector(
      'md-outlined-select[label="脱落阶段"]'
    ) as HTMLElement;
    const dropoutReasonField = document.querySelector(
      'md-outlined-text-field[label="脱落原因"]'
    ) as HTMLElement;
    expect(stageSelect).toBeTruthy();
    expect(dropoutReasonField).toBeTruthy();

    setMdValue(stageSelect, 'DAY_7_14', 'change');
    setMdValue(dropoutReasonField, '主动退出试验', 'input');

    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);

    fireEvent.click(screen.getByText('确认记录脱落'));
    await waitFor(() => {
      expect(trialApi.dropoutTrialCandidate).toHaveBeenCalledWith(
        'mock_trial_admin_token',
        'TRIAL-002',
        '主动退出试验',
        'DAY_7_14'
      );
    });
  });

  it('gates audited identity resolve to TRIAL_ADMIN / HEAD_COUNSELLOR and warns about ResearchAccessAuditEntity', async () => {
    const resolved: ResearchResolveResponse = {
      studyCode: 'TRIAL-001',
      studentId: 8042,
    };
    vi.mocked(trialApi.resolveStudyCode).mockResolvedValue(resolved);

    renderView();

    await waitFor(() => {
      expect(screen.getAllByText('解析真实身份').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('解析真实身份')[0]);

    expect(screen.getByText('高敏身份解析审计警告')).toBeDefined();
    expect(screen.getByText(/ResearchAccessAuditEntity/)).toBeDefined();

    fireEvent.click(screen.getByText('确认解析并写入审计日志'));

    await waitFor(() => {
      expect(trialApi.resolveStudyCode).toHaveBeenCalledWith(
        'mock_trial_admin_token',
        'TRIAL-001'
      );
      expect(screen.getByText('8042')).toBeDefined();
    });

    // Unauthorized role (teacher) must not see 解析真实身份 button
    cleanup();
    mockUseAuth.mockReturnValue({
      session: { role: 'teacher', token: 'mock_teacher_token' },
    });
    renderView();

    await waitFor(() => {
      expect(screen.getByText('TRIAL-001')).toBeDefined();
    });
    expect(screen.queryByText('解析真实身份')).toBeNull();
  });

  it('renders subtle 心理治疗待核实 badge only when base7NeedsTherapyReview is true', async () => {
    const candidatesWithReview: TrialCandidateDto[] = [
      {
        ...mockCandidates[0],
        base7NeedsTherapyReview: true,
      },
      {
        ...mockCandidates[1],
        base7NeedsTherapyReview: false,
      },
      {
        ...mockCandidates[2],
      },
    ];
    vi.mocked(trialApi.getTrialCandidates).mockResolvedValue(candidatesWithReview);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('TRIAL-001')).toBeDefined();
    });

    const badges = screen.getAllByTestId('therapy-review-badge');
    expect(badges.length).toBe(1);
    expect(badges[0].textContent).toContain('心理治疗待核实');
  });
});
