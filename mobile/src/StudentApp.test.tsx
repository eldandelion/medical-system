import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { AppContent } from './StudentApp';
import { intakeApi } from './api/intakeApi';
import { AuthContext } from './contexts/AuthContext';
import { AssessmentContext } from './contexts/AssessmentContext';
import { ReferralContext, ReferralContextValue } from './contexts/ReferralContext';
import { NotificationContext, NotificationContextValue } from './contexts/NotificationContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SnackbarProvider } from './contexts/SnackbarContext';

describe('StudentApp', () => {
  const mockStudent = {
    studentNumber: '8209220532',
    fullName: '张三',
    phone: '13800138000',
    registeredAt: '2026-09-01T00:00:00',
  };

  const mockScales = [
    {
      code: 'comprehensive_student_intake_survey',
      title: '中南大学学生心身健康综合调查问卷',
      description: '综合普查',
      questionCount: 336,
      estimatedMinutes: 45,
      status: 'NOT_STARTED' as const,
      answeredCount: 0,
      completionPercentage: 0,
    },
  ];

  const mockReferrals = [
    {
      id: 'ref-1',
      studentId: 1,
      studentName: '张三',
      studentNumber: '8209220532',
      type: 'INITIAL' as const,
      date: '2026-10-31T09:00:00',
      title: '转诊待排诊',
      description: '持续失眠',
      riskLevel: 'HIGH' as const,
      status: 'WAITING_FOR_SCHEDULING' as const,
      referredBy: { name: '辅导员' },
      availableActions: [],
    },
  ];

  const buildTree = (
    authState: any,
    assessmentState?: any,
    referralState?: any,
    notificationState?: Partial<NotificationContextValue>
  ) => {
    const defaultAuth: any = {
      student: mockStudent,
      token: 'valid-token',
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      setStudent: vi.fn(),
      ...authState,
    };

    const defaultAssessment: any = {
      scales: mockScales,
      loading: false,
      error: null,
      totalCount: 1,
      completedCount: 0,
      remainingCount: 1,
      isAllCompleted: false,
      refreshScales: vi.fn(),
      filter: 'all',
      setFilter: vi.fn(),
      isScrolled: false,
      setIsScrolled: vi.fn(),
      ...assessmentState,
    };

    const defaultReferral: ReferralContextValue = {
      referrals: mockReferrals,
      filteredReferrals: mockReferrals,
      filter: 'all',
      setFilter: vi.fn(),
      totalCount: 1,
      inProgressCount: 1,
      closedCount: 0,
      loading: false,
      error: null,
      isScrolled: false,
      setIsScrolled: vi.fn(),
      selectedReferralId: null,
      setSelectedReferralId: vi.fn(),
      activeDetailsTab: 'overview',
      setActiveDetailsTab: vi.fn(),
      refreshReferrals: vi.fn().mockResolvedValue(undefined),
      ...referralState,
    };

    const defaultNotification: NotificationContextValue = {
      notifications: [],
      unreadCount: 0,
      loading: false,
      error: null,
      markAsRead: vi.fn().mockResolvedValue(undefined),
      markAllAsRead: vi.fn().mockResolvedValue(undefined),
      refreshNotifications: vi.fn().mockResolvedValue(undefined),
      ...notificationState,
    };

    return (
      <AuthContext.Provider value={defaultAuth}>
        <AssessmentContext.Provider value={defaultAssessment}>
          <ReferralContext.Provider value={defaultReferral}>
            <NotificationContext.Provider value={defaultNotification}>
              <ThemeProvider>
                <SnackbarProvider>
                  <AppContent />
                </SnackbarProvider>
              </ThemeProvider>
            </NotificationContext.Provider>
          </ReferralContext.Provider>
        </AssessmentContext.Provider>
      </AuthContext.Provider>
    );
  };

  const renderWithProviders = (
    authState: any,
    assessmentState?: any,
    referralState?: any,
    notificationState?: Partial<NotificationContextValue>
  ) => render(buildTree(authState, assessmentState, referralState, notificationState));

  it('renders loading splash when auth is loading', () => {
    renderWithProviders({ loading: true, student: null });
    expect(screen.getByText('正在初始化普查系统...')).toBeDefined();
  });

  it('renders AuthPage when not authenticated', async () => {
    renderWithProviders({ loading: false, student: null });
    expect(await screen.findByText('登录')).toBeDefined();
    expect(screen.getByText('使用您的学号以继续心理测评与训练')).toBeDefined();
  });

  it('renders student top bar and assessments page when authenticated', async () => {
    renderWithProviders({});

    expect(screen.getByText('MIST 沟通训练研究 · 心理普查')).toBeDefined();
    expect(screen.getByText('心身健康普查问卷待填报')).toBeDefined();
    expect(screen.getByText('张三 (8209220532)')).toBeDefined();

    // Verify unified questionnaire is rendered
    expect(await screen.findByText('中南大学学生心身健康综合调查问卷')).toBeDefined();
  });

  it('updates header when all tasks are completed', () => {
    renderWithProviders(
      {},
      {
        totalCount: 1,
        completedCount: 1,
        remainingCount: 0,
        isAllCompleted: true,
        scales: [{ ...mockScales[0], status: 'COMPLETED' as const }],
      }
    );

    expect(screen.getByText('全部测评任务已完成')).toBeDefined();
  });

  it('renders 4-destination bottom navigation bar with 问卷测评, 自主训练, 就医转诊, and 消息通知', () => {
    renderWithProviders({});

    const tabs = document.querySelectorAll('md-navigation-tab');
    expect(tabs.length).toBe(4);
    expect((tabs[0] as any).label ?? tabs[0].getAttribute('label')).toBe('问卷测评');
    expect((tabs[1] as any).label ?? tabs[1].getAttribute('label')).toBe('自主训练');
    expect((tabs[2] as any).label ?? tabs[2].getAttribute('label')).toBe('就医转诊');
    expect((tabs[3] as any).label ?? tabs[3].getAttribute('label')).toBe('消息通知');
  });

  it('displays unread badge on 消息通知 tab and caps display at 99+', () => {
    const { unmount } = renderWithProviders({}, {}, {}, { unreadCount: 3 });
    let tabs = document.querySelectorAll('md-navigation-tab');
    expect(tabs[3].hasAttribute('show-badge')).toBe(true);
    expect(tabs[3].getAttribute('badge-value')).toBe('3');
    unmount();

    const { unmount: unmountMax } = renderWithProviders({}, {}, {}, { unreadCount: 120 });
    tabs = document.querySelectorAll('md-navigation-tab');
    expect(tabs[3].hasAttribute('show-badge')).toBe(true);
    expect(tabs[3].getAttribute('badge-value')).toBe('99+');
    unmountMax();

    renderWithProviders({}, {}, {}, { unreadCount: 0 });
    tabs = document.querySelectorAll('md-navigation-tab');
    expect(tabs[3].hasAttribute('show-badge')).toBe(false);
  });

  it('switches between 问卷测评, 自主训练, 就医转诊, and 消息通知 tabs', async () => {
    const timelineSpy = vi.spyOn(intakeApi, 'getTrialTimeline').mockResolvedValue({
      enrolled: true,
      studyCode: 'STUDY-001',
      candidateStatus: 'ACTIVE',
      trialArm: 'MIST',
      currentTrialDay: 2,
      strictDayLock: false,
      endpointUnlocked: false,
      onboardingCompleted: true,
      dailyMeasuresCompleted: 0,
      dailyMeasuresAssigned: 0,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });
    const onboardingSpy = vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue(null as any);
    const todayMeasureSpy = vi.spyOn(intakeApi, 'getTodayDailyMeasure').mockResolvedValue(null);

    try {
      renderWithProviders({});

      const tabs = document.querySelectorAll('md-navigation-tab');

      // Click on 自主训练 tab
      fireEvent.click(tabs[1]);
      await screen.findByText('MIST 沟通训练研究 · 自主训练');
      const header = document.querySelector('header')!;
      expect(within(header).getByRole('heading', { level: 1 }).textContent).toBe(
        'MIST 7天社交沟通训练'
      );
      const main = document.querySelector('main')!;
      expect(within(main).queryByText('MIST 7天社交沟通训练')).toBeNull();
      const dailyMeasureSection = await screen.findByLabelText('今日每日短测');
      expect(dailyMeasureSection.className).toContain('rounded-2xl');
      expect(dailyMeasureSection.className).not.toContain('border');

      // Click on 就医转诊 tab
      fireEvent.click(tabs[2]);
      await screen.findByText('MIST 沟通训练研究 · 医疗转诊');
      expect(await screen.findByText('转诊待排诊')).toBeDefined();

      // Click on 消息通知 tab
      fireEvent.click(tabs[3]);
      await screen.findByText('MIST 沟通训练研究 · 消息通知');
      expect(await screen.findByText('暂无消息通知')).toBeDefined();

      // Click back to 问卷测评 tab
      fireEvent.click(tabs[0]);
      await screen.findByText('MIST 沟通训练研究 · 心理普查');
      expect(screen.getByText('中南大学学生心身健康综合调查问卷')).toBeDefined();
    } finally {
      timelineSpy.mockRestore();
      onboardingSpy.mockRestore();
      todayMeasureSpy.mockRestore();
    }
  });

  it('shows circular 人工求助 top-bar icon button next to theme toggle on 自主训练 tab and opens fullscreen help page', async () => {
    renderWithProviders({});

    const tabs = document.querySelectorAll('md-navigation-tab');
    const header = document.querySelector('header')!;

    // Hidden outside the 自主训练 tab
    expect(within(header).queryByLabelText('人工求助')).toBeNull();

    fireEvent.click(tabs[1]);
    await screen.findByText('MIST 沟通训练研究 · 自主训练');

    const helpBtn = within(header).getByLabelText('人工求助');
    expect(helpBtn.tagName.toLowerCase()).toBe('md-outlined-icon-button');
    expect(helpBtn.getAttribute('title')).toBe('人工求助');
    const themeBtn = within(header).getByLabelText(/切换为(浅色|深色)模式/);
    expect(themeBtn.tagName.toLowerCase()).toBe('md-outlined-icon-button');
    expect(helpBtn.parentElement).toBe(themeBtn.parentElement);

    fireEvent.click(helpBtn);
    const page = await screen.findByRole('dialog', { name: '人工求助' });
    expect(page.tagName.toLowerCase()).toBe('div');
    expect(page.className).toContain('fixed');
    expect(page.className).toContain('inset-0');
    expect(page.className).toContain('z-50');
    expect(page.querySelector('md-dialog')).toBeNull();

    const backButton = within(page).getByLabelText('返回');
    expect(backButton.querySelector('md-icon')?.textContent).toBe('arrow_back');
    fireEvent.click(backButton);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '人工求助' })).toBeNull();
    });

    // Leaving 自主训练 hides the button
    fireEvent.click(tabs[0]);
    await screen.findByText('MIST 沟通训练研究 · 心理普查');
    expect(within(header).queryByLabelText('人工求助')).toBeNull();
  });

  it('shows top-bar avatar button as the last header action and opens fullscreen 个人信息 returning to the origin tab', async () => {
    const profileSpy = vi.spyOn(intakeApi, 'getMyProfile').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '张三',
      phone: '13800138000',
      registeredAt: '2026-09-01T00:00:00',
      isDemographicsSubmitted: false,
      demographics: { isSubmitted: false },
    });

    renderWithProviders({});
    const tabs = document.querySelectorAll('md-navigation-tab');
    const labels = Array.from(tabs).map((t) => (t as any).label ?? t.getAttribute('label'));
    expect(labels).not.toContain('个人中心');

    fireEvent.click(tabs[1]);
    await screen.findByText('MIST 沟通训练研究 · 自主训练');

    const header = document.querySelector('header')!;
    const avatarButton = within(header).getByLabelText('个人中心');
    expect(avatarButton.tagName.toLowerCase()).toBe('button');
    expect(avatarButton.getAttribute('title')).toBe('个人中心');

    const rightCluster = avatarButton.parentElement!;
    expect(rightCluster.lastElementChild).toBe(avatarButton);
    const themeButton = within(header).getByLabelText(/切换为(浅色|深色)模式/);
    expect(
      Array.from(rightCluster.children).indexOf(avatarButton)
    ).toBeGreaterThan(Array.from(rightCluster.children).indexOf(themeButton));

    const avatarCircle = avatarButton.querySelector('div')!;
    for (const className of [
      'w-10',
      'h-10',
      'rounded-full',
      'bg-[var(--md-sys-color-tertiary-container)]',
      'text-[var(--md-sys-color-on-tertiary-container)]',
      'flex',
      'items-center',
      'justify-center',
      'font-bold',
      'text-base',
      'shrink-0',
      'shadow-xs',
    ]) {
      expect(avatarCircle.className).toContain(className);
    }
    expect(avatarCircle.textContent).toBe('张');

    fireEvent.click(avatarButton);
    const profilePage = await screen.findByRole('dialog', { name: '个人信息' });
    expect(profilePage.tagName.toLowerCase()).toBe('div');
    expect(profilePage.className).toContain('fixed');
    expect(profilePage.className).toContain('inset-0');
    expect(profilePage.className).toContain('z-50');
    await screen.findByText('医疗与数据安全须知');

    const backButton = within(profilePage).getByLabelText('返回');
    expect(backButton.querySelector('md-icon')?.textContent).toBe('arrow_back');
    fireEvent.click(backButton);

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '个人信息' })).toBeNull();
    });
    expect(screen.getByText('MIST 沟通训练研究 · 自主训练')).toBeDefined();
    expect(screen.getByText('MIST 7天社交沟通训练')).toBeDefined();

    profileSpy.mockRestore();
  });

  it('closes the fullscreen 个人信息 state on logout so it does not reopen for the next login', async () => {
    vi.spyOn(intakeApi, 'getMyProfile').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '张三',
      phone: '13800138000',
      registeredAt: '2026-09-01T00:00:00',
      isDemographicsSubmitted: false,
      demographics: { isSubmitted: false },
    });

    const view = renderWithProviders({});
    fireEvent.click(screen.getByLabelText('个人中心'));
    await screen.findByRole('dialog', { name: '个人信息' });

    view.rerender(buildTree({ student: null }));
    expect(await screen.findByText('登录')).toBeDefined();

    view.rerender(buildTree({}));
    expect(screen.queryByRole('dialog', { name: '个人信息' })).toBeNull();
    expect(screen.getByText('MIST 沟通训练研究 · 心理普查')).toBeDefined();
  });

  it('routes OPEN_DAILY_MEASURE notification CTA to Tab 1 and triggers fullscreen daily measure state', async () => {
    const markAsRead = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(
      {},
      {},
      {},
      {
        unreadCount: 1,
        markAsRead,
        notifications: [
          {
            id: 42,
            userId: 1,
            messageCode: 'DAILY_LOG_REMINDER',
            payload: { dayNumber: 2 },
            isRead: false,
            createdAt: new Date().toISOString(),
            actionType: 'OPEN_DAILY_MEASURE',
            actionTargetId: 100,
            isActionAvailable: true,
          },
        ],
      }
    );

    const timelineSpy = vi.spyOn(intakeApi, 'getTrialTimeline').mockResolvedValue({
      enrolled: true,
      studyCode: 'STUDY-001',
      candidateStatus: 'ACTIVE',
      trialArm: 'MIST',
      currentTrialDay: 2,
      strictDayLock: false,
      endpointUnlocked: false,
      onboardingCompleted: true,
      dailyMeasuresCompleted: 0,
      dailyMeasuresAssigned: 0,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });
    const onboardingSpy = vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue(null as any);
    const todayMeasureSpy = vi.spyOn(intakeApi, 'getTodayDailyMeasure').mockResolvedValue(null);

    try {
      const tabs = document.querySelectorAll('md-navigation-tab');
      fireEvent.click(tabs[3]);
      await screen.findByText('MIST 沟通训练研究 · 消息通知');

      fireEvent.click(screen.getByText('去填写'));
      await screen.findByText('MIST 沟通训练研究 · 自主训练');
      expect(await screen.findByText('每日短测（共5道题，约1分钟）')).toBeDefined();
      const dailyMeasurePage = await screen.findByRole('dialog', { name: '每日短测记录' });
      expect(dailyMeasurePage.className).toContain('fixed');
      expect(dailyMeasurePage.className).toContain('inset-0');
      expect(dailyMeasurePage.className).toContain('z-50');
    } finally {
      timelineSpy.mockRestore();
      onboardingSpy.mockRestore();
      todayMeasureSpy.mockRestore();
    }
  });

  it('synchronizes top bar headline dynamically based on active tab', async () => {
    renderWithProviders({}, {}, { inProgressCount: 2 });

    const tabs = document.querySelectorAll('md-navigation-tab');
    fireEvent.click(tabs[2]);

    await screen.findByText('MIST 沟通训练研究 · 医疗转诊');
    expect(screen.getByText('还有 2 项转诊进行中')).toBeDefined();
  });

  it('scroll-triggered header filter displays REFERRAL_FILTER_ITEMS when scrolled on Tab 2', async () => {
    renderWithProviders({}, {}, { isScrolled: true, totalCount: 2 });

    const tabs = document.querySelectorAll('md-navigation-tab');
    fireEvent.click(tabs[2]);

    // Segmented filter is in header
    const header = document.querySelector('header')!;
    await within(header).findByRole('radio', { name: /全部/ });
    expect(within(header).getByRole('radio', { name: /进行中/ })).toBeDefined();
    expect(within(header).getByRole('radio', { name: /已结案/ })).toBeDefined();
  });

  it('opens the onboarding wizard directly when clicking onboarding task buttons on TrialHubPage', async () => {
    const timelineSpy = vi.spyOn(intakeApi, 'getTrialTimeline').mockResolvedValue({
      enrolled: false,
      candidateStatus: 'CONSENTED',
      currentTrialDay: 0,
      strictDayLock: false,
      endpointUnlocked: false,
      onboardingCompleted: false,
      dailyMeasuresCompleted: 0,
      dailyMeasuresAssigned: 0,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });
    const onboardingSpy = vi.spyOn(intakeApi, 'getOnboardingStatus').mockResolvedValue({
      status: 'CONSENTED',
      consentAccepted: false,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    });

    try {
      renderWithProviders({});
      const tabs = document.querySelectorAll('md-navigation-tab');
      fireEvent.click(tabs[1]);

      await screen.findByText('知情同意与筛查');
      const actionButtons = screen.getAllByRole('button', { name: '去完成' });
      expect(actionButtons.length).toBeGreaterThanOrEqual(2);
      expect(actionButtons[0].hasAttribute('disabled')).toBe(false);
      expect(actionButtons[1].hasAttribute('disabled')).toBe(false);

      fireEvent.click(actionButtons[0]);
      await screen.findByRole('dialog', { name: '7天社交沟通自主训练研究入组向导' });
      expect(screen.queryByText('MIST 沟通训练研究 · 心理普查')).toBeNull();
    } finally {
      timelineSpy.mockRestore();
      onboardingSpy.mockRestore();
    }
  });

  it('keeps visited tabs mounted when switching tabs so TrialHubPage does not reload', async () => {
    const timelineSpy = vi.spyOn(intakeApi, 'getTrialTimeline').mockResolvedValue({
      enrolled: true,
      studyCode: 'STUDY-001',
      candidateStatus: 'ACTIVE',
      trialArm: 'MIST',
      currentTrialDay: 2,
      strictDayLock: false,
      endpointUnlocked: false,
      onboardingCompleted: true,
      dailyMeasuresCompleted: 0,
      dailyMeasuresAssigned: 0,
      practiceSlots: [],
      behavioralTasks: [],
      baselineAssessments: [],
      endpointAssessments: [],
    });

    try {
      renderWithProviders({});
      const tabs = document.querySelectorAll('md-navigation-tab');

      // First visit to Tab 1 mounts TrialHubPage and loads timeline once
      fireEvent.click(tabs[1]);
      await screen.findByText('MIST 沟通训练研究 · 自主训练');
      await waitFor(() => expect(timelineSpy).toHaveBeenCalledTimes(1));

      // Switch to Tab 2 and back to Tab 1: TrialHubPage stays mounted and does not refetch
      fireEvent.click(tabs[2]);
      await screen.findByText('MIST 沟通训练研究 · 医疗转诊');
      fireEvent.click(tabs[1]);
      await screen.findByText('MIST 沟通训练研究 · 自主训练');
      expect(timelineSpy).toHaveBeenCalledTimes(1);
    } finally {
      timelineSpy.mockRestore();
    }
  });
});
