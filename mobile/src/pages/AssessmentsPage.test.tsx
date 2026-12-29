import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { AssessmentsPage } from './AssessmentsPage';
import { AuthProvider } from '../contexts/AuthContext';
import { intakeApi } from '../api/intakeApi';

describe('AssessmentsPage', () => {
  const mockScales = [
    {
      code: 'demographics_survey',
      title: '个人基本信息核对',
      subtitle: '入学档案',
      description: '身份证号、民族、专业与紧急联系人',
      questionCount: 8,
      estimatedMinutes: 3,
      status: 'NOT_STARTED' as const,
    },
    {
      code: 'gad_7',
      title: 'GAD-7 广泛性焦虑量表',
      subtitle: '情绪评估',
      description: '评估日常焦虑与紧张程度',
      questionCount: 7,
      estimatedMinutes: 2,
      status: 'IN_PROGRESS' as const,
    },
    {
      code: 'phq_9',
      title: 'PHQ-9 抑郁健康问卷',
      subtitle: '情绪评估',
      description: '评估过去两周内的日常情绪体验',
      questionCount: 9,
      estimatedMinutes: 2,
      status: 'COMPLETED' as const,
    },
  ];

  beforeEach(() => {
    vi.spyOn(intakeApi, 'getScales').mockResolvedValue(mockScales);
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue({
      code: 'demographics_survey',
      title: '个人基本信息核对',
      description: '信息填报',
      estimatedMinutes: 3,
      questions: [
        {
          id: 'q1',
          text: '性别',
          orderNum: 1,
          type: 'single_choice',
          options: [{ value: 1, label: '男' }, { value: 2, label: '女' }],
        },
      ],
    });
  });

  it('renders shimmer skeleton while scales are loading and keeps filter and hero visible', async () => {
    vi.spyOn(intakeApi, 'getScales').mockImplementation(() => new Promise(() => {}));
    const { container } = render(
      <AuthProvider>
        <AssessmentsPage />
      </AuthProvider>
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('加载问卷列表中...');
    expect(container.querySelectorAll('[data-testid="assessment-skeleton-card"]')).toHaveLength(3);
    expect(container.querySelector('md-circular-progress')).toBeNull();
    expect(screen.getByRole('region', { name: '7天社交沟通自主训练研究' })).toBeDefined();
    expect(screen.getByText('全部')).toBeDefined();
  });

  it('renders scale list and does not render the removed counter container', async () => {
    render(
      <AuthProvider>
        <AssessmentsPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('个人基本信息核对')).toBeDefined();
    });

    expect(screen.getByText('GAD-7 广泛性焦虑量表')).toBeDefined();
    expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
    // Counter container has been removed from AssessmentsPage (now handled in App Top Bar)
    expect(screen.queryByText(/入学心理普查任务/)).toBeNull();
  });

  it('shows the enrolled group without the study number or psychology icon and opens training', async () => {
    const onboarding = vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue({
      consentAccepted: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      eligibleForRandomization: false,
      trialArm: 'MIST',
      studyCode: 'MIST-042',
    });
    const onNavigateToTrialHub = vi.fn();
    try {
      render(
        <AuthProvider>
          <AssessmentsPage onNavigateToTrialHub={onNavigateToTrialHub} />
        </AuthProvider>
      );
      const card = within(screen.getByRole('region', { name: '7天社交沟通自主训练研究' }));
      expect(await card.findByText('已入组 · MIST AI 沟通训练组')).toBeDefined();
      expect(card.queryByText('psychology')).toBeNull();
      const action = card.getByRole('button', { name: /进入自主训练/ });
      expect(action.localName).toBe('md-filled-button');
      fireEvent.click(action);
      expect(onNavigateToTrialHub).toHaveBeenCalledOnce();
    } finally {
      onboarding.mockRestore();
    }
  });

  it('renders segmented filter with 全部, 未完成, 已完成', async () => {
    render(
      <AuthProvider>
        <AssessmentsPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('全部')).toBeDefined();
    });
    expect(screen.getByText('未完成')).toBeDefined();
    expect(screen.getByText('已完成')).toBeDefined();
  });

  it('filters list correctly between 全部, 未完成 (NOT_STARTED + IN_PROGRESS), and 已完成 (COMPLETED)', async () => {
    render(
      <AuthProvider>
        <AssessmentsPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('个人基本信息核对')).toBeDefined();
    });

    // Default 'all': all 3 scales visible
    expect(screen.getByText('个人基本信息核对')).toBeDefined();
    expect(screen.getByText('GAD-7 广泛性焦虑量表')).toBeDefined();
    expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();

    // Click '未完成': should show NOT_STARTED and IN_PROGRESS, but hide COMPLETED
    fireEvent.click(screen.getByText('未完成'));
    expect(screen.getByText('个人基本信息核对')).toBeDefined();
    expect(screen.getByText('GAD-7 广泛性焦虑量表')).toBeDefined();
    expect(screen.queryByText('PHQ-9 抑郁健康问卷')).toBeNull();

    // Click '已完成': should show only COMPLETED
    fireEvent.click(screen.getByText('已完成'));
    expect(screen.queryByText('个人基本信息核对')).toBeNull();
    expect(screen.queryByText('GAD-7 广泛性焦虑量表')).toBeNull();
    expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();

    // Click '全部': restores all
    fireEvent.click(screen.getByText('全部'));
    expect(screen.getByText('个人基本信息核对')).toBeDefined();
    expect(screen.getByText('GAD-7 广泛性焦虑量表')).toBeDefined();
    expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
  });

  it('displays empty state when filtered result is empty', async () => {
    // Return only completed scales
    vi.spyOn(intakeApi, 'getScales').mockResolvedValue([
      {
        code: 'phq_9',
        title: 'PHQ-9 抑郁健康问卷',
        subtitle: '情绪评估',
        description: '评估过去两周内的日常情绪体验',
        questionCount: 9,
        estimatedMinutes: 2,
        status: 'COMPLETED' as const,
      },
    ]);

    render(
      <AuthProvider>
        <AssessmentsPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
    });

    // Filter to '未完成' when no unfinished scales exist
    fireEvent.click(screen.getByText('未完成'));
    expect(screen.getByText('暂无未完成测评')).toBeDefined();
    expect(screen.queryByText('PHQ-9 抑郁健康问卷')).toBeNull();
  });

  it('shows 静态阅读对照组 for the control arm banner instead of the stale label', async () => {
    const onboarding = vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue({
      consentAccepted: true,
      baselineCovariatesCompleted: true,
      day1BehavioralTaskCompleted: true,
      eligibleForRandomization: false,
      trialArm: 'CONTROL',
      studyCode: 'CTRL-001',
    });
    try {
      render(
        <AuthProvider>
          <AssessmentsPage />
        </AuthProvider>
      );
      const card = within(screen.getByRole('region', { name: '7天社交沟通自主训练研究' }));
      expect(await card.findByText('已入组 · 静态阅读对照组')).toBeDefined();
      expect(card.queryByText(/标准化书面练习对照组/)).toBeNull();
    } finally {
      onboarding.mockRestore();
    }
  });

  it('formats UTC submission timestamp in Asia/Shanghai with 北京时间 label', async () => {
    const submissionSpy = vi.spyOn(intakeApi, 'getSubmission').mockResolvedValue({
      scaleCode: 'phq_9',
      status: 'COMPLETED',
      completedAt: '2026-12-24T09:15:30Z',
      answers: {},
    });
    try {
      render(
        <AuthProvider>
          <AssessmentsPage />
        </AuthProvider>
      );
      await waitFor(() => {
        expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
      });

      const viewButton = screen.getByRole('button', { name: /查看/ });
      fireEvent.click(viewButton);

      await waitFor(() => {
        expect(screen.getByText(/17:15:30/)).toBeDefined();
      });
      expect(screen.getByText(/北京时间/)).toBeDefined();
    } finally {
      submissionSpy.mockRestore();
    }
  });

  it('treats naive ISO submission timestamp without offset as UTC and formats in 北京时间', async () => {
    const submissionSpy = vi.spyOn(intakeApi, 'getSubmission').mockResolvedValue({
      scaleCode: 'phq_9',
      status: 'COMPLETED',
      completedAt: '2026-12-24T09:15:30',
      answers: {},
    });
    try {
      render(
        <AuthProvider>
          <AssessmentsPage />
        </AuthProvider>
      );
      await waitFor(() => {
        expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
      });

      const viewButton = screen.getByRole('button', { name: /查看/ });
      fireEvent.click(viewButton);

      await waitFor(() => {
        expect(screen.getByText(/17:15:30/)).toBeDefined();
      });
      expect(screen.getByText(/北京时间/)).toBeDefined();
    } finally {
      submissionSpy.mockRestore();
    }
  });
});
