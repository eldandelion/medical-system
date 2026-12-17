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

  it('renders 4-item DAILY_LOG_REMINDER copy, unread indicator pill, and read state', () => {
    renderPage();

    expect(screen.getByText('共 1 条未读消息')).toBeDefined();
    expect(
      screen.getByText(
        '【试验第3天】请完成今日每日心情记录（共4道题，约30秒）：此刻总体心情（0–10）、今日是否有真人交往机会、尝试沟通或回避，以及紧张程度。'
      )
    ).toBeDefined();

    // Unread pill shown for id 101, not shown for read id 102
    expect(screen.getByTestId('unread-pill-101')).toBeDefined();
    expect(screen.queryByTestId('unread-pill-102')).toBeNull();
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
      screen.getByText(
        '【试验第3天】请完成今日每日心情记录（共4道题，约30秒）：此刻总体心情（0–10）、今日是否有真人交往机会、尝试沟通或回避，以及紧张程度。'
      )
    );
    await waitFor(() => {
      expect(markAsRead).toHaveBeenCalledWith(101);
    });
  });

  it('invokes onOpenDailyMeasure and marks read when OPEN_DAILY_MEASURE CTA is clicked', async () => {
    const markAsRead = vi.fn().mockResolvedValue(undefined);
    const onOpenDailyMeasure = vi.fn();
    renderPage({ markAsRead }, { onOpenDailyMeasure });

    fireEvent.click(screen.getByText('去填写今日记录'));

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

    expect(screen.queryByText('去填写今日记录')).toBeNull();
    expect(screen.getByText('已完成今日记录')).toBeDefined();
  });

  it('renders error state and retries via 重新加载', async () => {
    const refreshNotifications = vi.fn().mockResolvedValue(undefined);
    renderPage({ error: '网络超时', refreshNotifications });

    expect(screen.getByText('网络超时')).toBeDefined();
    fireEvent.click(screen.getByText('重新加载'));
    expect(refreshNotifications).toHaveBeenCalledTimes(1);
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
