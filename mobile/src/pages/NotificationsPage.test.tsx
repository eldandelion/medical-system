import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { NotificationsPage } from './NotificationsPage';
import {
  NotificationContext,
  NotificationContextValue,
  NotificationProvider,
  NOTIFICATION_POLL_INTERVAL_MS,
} from '../contexts/NotificationContext';
import { AuthContext } from '../contexts/AuthContext';
import { SnackbarProvider } from '../contexts/SnackbarContext';
import { intakeApi, NotificationDto } from '../api/intakeApi';

describe('NotificationsPage', () => {
  const sampleNotifications: NotificationDto[] = [
    {
      id: 101,
      userId: 1,
      messageCode: 'DAILY_LOG_REMINDER',
      payload: { dayNumber: 3 },
      isRead: false,
      createdAt: '2026-12-15T09:30:00',
      actionType: 'OPEN_DAILY_MEASURE',
      actionTargetId: 88,
      isActionAvailable: true,
    },
    {
      id: 102,
      userId: 1,
      messageCode: 'ASSESSMENT_ASSIGNED_STUDENT',
      payload: {},
      isRead: true,
      createdAt: '2026-12-14T14:00:00',
      actionType: 'START_ASSESSMENT',
      actionTargetId: 12,
      isActionAvailable: true,
    },
  ];

  const renderPage = (
    overrideCtx?: Partial<NotificationContextValue>,
    props?: { onOpenDailyMeasure?: () => void; onNavigateTab?: (tab: number) => void }
  ) => {
    const ctx: NotificationContextValue = {
      notifications: sampleNotifications,
      unreadCount: 1,
      loading: false,
      error: null,
      markAsRead: vi.fn().mockResolvedValue(undefined),
      markAllAsRead: vi.fn().mockResolvedValue(undefined),
      refreshNotifications: vi.fn().mockResolvedValue(undefined),
      ...overrideCtx,
    };

    return {
      ctx,
      ...render(
        <SnackbarProvider>
          <NotificationContext.Provider value={ctx}>
            <NotificationsPage
              onOpenDailyMeasure={props?.onOpenDailyMeasure}
              onNavigateTab={props?.onNavigateTab}
            />
          </NotificationContext.Provider>
        </SnackbarProvider>
      ),
    };
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders shortened DAILY_LOG_REMINDER copy, unread indicator pill, and borderless card', () => {
    renderPage();

    expect(screen.getByText('共 1 条未读消息')).toBeDefined();
    expect(
      screen.getByText('【试验第3天】请完成今日每日心情记录（共5道题，约1分钟）')
    ).toBeDefined();

    // Unread pill shown for id 101, not shown for read id 102
    expect(screen.getByTestId('unread-pill-101')).toBeDefined();
    expect(screen.queryByTestId('unread-pill-102')).toBeNull();
  });

  it('renders shimmer skeleton when loading is true and keeps summary bar visible', () => {
    const { container } = renderPage({ loading: true });
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('加载消息通知中...');
    expect(container.querySelectorAll('[data-testid="notification-skeleton-card"]')).toHaveLength(4);
    expect(container.querySelector('md-circular-progress')).toBeNull();
    expect(screen.getByText('全部已读')).toBeDefined();
  });

  it('renders empty state when notifications list is empty', () => {
    renderPage({ notifications: [], unreadCount: 0 });
    expect(screen.getByText('暂无消息通知')).toBeDefined();
    expect(screen.getByText('全部消息已读')).toBeDefined();
  });

  it('calls markAllAsRead when 全部已读 button is clicked', async () => {
    const markAllAsRead = vi.fn().mockResolvedValue(undefined);
    renderPage({ markAllAsRead });

    fireEvent.click(screen.getByText('全部已读'));
    await waitFor(() => {
      expect(markAllAsRead).toHaveBeenCalledTimes(1);
    });
  });

  it('marks unread notification as read when card is clicked', async () => {
    const markAsRead = vi.fn().mockResolvedValue(undefined);
    renderPage({ markAsRead });

    fireEvent.click(
      screen.getByText('【试验第3天】请完成今日每日心情记录（共5道题，约1分钟）')
    );
    await waitFor(() => {
      expect(markAsRead).toHaveBeenCalledWith(101);
    });
  });

  it('invokes onOpenDailyMeasure and marks read when OPEN_DAILY_MEASURE CTA is clicked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-15T12:00:00+08:00'));
    const markAsRead = vi.fn().mockResolvedValue(undefined);
    const onOpenDailyMeasure = vi.fn();
    renderPage({ markAsRead }, { onOpenDailyMeasure });

    fireEvent.click(screen.getByText('去填写'));

    await waitFor(() => {
      expect(markAsRead).toHaveBeenCalledWith(101);
      expect(onOpenDailyMeasure).toHaveBeenCalledTimes(1);
    });
  });

  it('routes 查看转诊进度 CTA to the referral tab index 2', async () => {
    const markAsRead = vi.fn().mockResolvedValue(undefined);
    const onNavigateTab = vi.fn();
    renderPage(
      {
        notifications: [
          {
            id: 103,
            userId: 1,
            messageCode: 'REFERRAL_SCHEDULED_STUDENT',
            payload: {},
            isRead: false,
            createdAt: '2026-12-15T08:00:00',
            actionType: 'VIEW_REFERRAL',
            actionTargetId: 9,
            isActionAvailable: true,
          },
        ],
        unreadCount: 1,
        markAsRead,
      },
      { onNavigateTab }
    );

    fireEvent.click(screen.getByText('查看转诊进度'));

    await waitFor(() => {
      expect(markAsRead).toHaveBeenCalledWith(103);
      expect(onNavigateTab).toHaveBeenCalledWith(2);
    });
  });

  it('shows completed pill instead of CTA when OPEN_DAILY_MEASURE isActionAvailable is false', () => {
    renderPage({
      notifications: [
        {
          ...sampleNotifications[0],
          isRead: true,
          isActionAvailable: false,
        },
      ],
      unreadCount: 0,
    });

    expect(screen.queryByText('去填写')).toBeNull();
    expect(screen.getByText('已完成今日记录')).toBeDefined();
  });

  it('renders error state and retries via 重新加载', async () => {
    const refreshNotifications = vi.fn().mockResolvedValue(undefined);
    renderPage({ error: '网络超时', refreshNotifications });

    expect(screen.getByText('网络超时')).toBeDefined();
    fireEvent.click(screen.getByText('重新加载'));
    expect(refreshNotifications).toHaveBeenCalledTimes(1);
  });

  it('renders 已过期 instead of 去填写 for past-day DAILY_LOG_REMINDER notifications (QA-06)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T10:00:00+08:00'));

    renderPage({
      notifications: [
        {
          id: 201,
          userId: 1,
          messageCode: 'DAILY_LOG_REMINDER',
          payload: { dayNumber: 1 },
          isRead: false,
          createdAt: '2026-12-25T20:00:00+08:00',
          actionType: 'OPEN_DAILY_MEASURE',
          actionTargetId: 501,
          isActionAvailable: true,
        },
        {
          id: 202,
          userId: 1,
          messageCode: 'DAILY_LOG_REMINDER',
          payload: { dayNumber: 2 },
          isRead: false,
          createdAt: '2026-12-26T08:00:00+08:00',
          actionType: 'OPEN_DAILY_MEASURE',
          actionTargetId: 502,
          isActionAvailable: true,
        },
        {
          id: 203,
          userId: 1,
          messageCode: 'DAILY_LOG_REMINDER',
          payload: { dayNumber: 2 },
          isRead: true,
          createdAt: '2026-12-26T07:00:00+08:00',
          actionType: 'OPEN_DAILY_MEASURE',
          actionTargetId: 503,
          isActionAvailable: false,
        },
      ],
      unreadCount: 2,
    });

    expect(screen.getByText('已过期')).toBeDefined();
    expect(screen.getAllByText('去填写')).toHaveLength(1);
    expect(screen.getByText('已完成今日记录')).toBeDefined();
  });
});

describe('NotificationProvider polling & read sync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('polls notifications every 30s when student and token exist and updates unreadCount', async () => {
    const getNotificationsSpy = vi
      .spyOn(intakeApi, 'getNotifications')
      .mockResolvedValueOnce([
        {
          id: 1,
          userId: 1,
          messageCode: 'DAILY_LOG_REMINDER',
          payload: { dayNumber: 1 },
          isRead: false,
          createdAt: '2026-12-15T08:00:00',
          actionType: 'OPEN_DAILY_MEASURE',
          actionTargetId: 1,
          isActionAvailable: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 1,
          userId: 1,
          messageCode: 'DAILY_LOG_REMINDER',
          payload: { dayNumber: 1 },
          isRead: false,
          createdAt: '2026-12-15T08:00:00',
          actionType: 'OPEN_DAILY_MEASURE',
          actionTargetId: 1,
          isActionAvailable: true,
        },
        {
          id: 2,
          userId: 1,
          messageCode: 'ASSESSMENT_ASSIGNED_STUDENT',
          payload: {},
          isRead: false,
          createdAt: '2026-12-15T08:01:00',
          actionType: 'START_ASSESSMENT',
          actionTargetId: 2,
          isActionAvailable: true,
        },
      ]);

    render(
      <SnackbarProvider>
        <AuthContext.Provider
          value={{
            student: {
              studentNumber: '8209220532',
              fullName: '张三',
              phone: '13800138000',
              registeredAt: '2026-09-01T00:00:00',
            },
            token: 'valid-token',
            role: 'STUDENT',
            loading: false,
            login: vi.fn(),
            loginWithSms: vi.fn(),
            register: vi.fn(),
            logout: vi.fn(),
            refreshStudent: vi.fn(),
          }}
        >
          <NotificationProvider>
            <NotificationsPage />
          </NotificationProvider>
        </AuthContext.Provider>
      </SnackbarProvider>
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(getNotificationsSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('共 1 条未读消息')).toBeDefined();

    await act(async () => {
      vi.advanceTimersByTime(NOTIFICATION_POLL_INTERVAL_MS);
      await Promise.resolve();
    });

    expect(getNotificationsSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText('共 2 条未读消息')).toBeDefined();
  });
});
