import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useNotifications } from './useNotifications';
import * as notificationApi from '../api/notifications';

describe('useNotifications', () => {
  let queryClient: QueryClient;

  const createWrapper = () => {
    return ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };

  const sampleNotifications: notificationApi.NotificationDto[] = [
    {
      id: 1,
      userId: 2,
      messageCode: 'ASSESSMENT_ASSIGNED_STUDENT',
      payload: {},
      actionType: 'NONE',
      isRead: false,
      createdAt: '2026-11-23T10:00:00Z',
      isActionAvailable: false,
    },
    {
      id: 2,
      userId: 2,
      messageCode: 'REFERRAL_SUBMITTED_INITIATOR',
      payload: { referralId: 9 },
      actionType: 'VIEW_REFERRAL',
      actionTargetId: 9,
      isRead: true,
      createdAt: '2026-11-23T09:00:00Z',
      isActionAvailable: true,
    },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('computes unreadCount strictly from isRead === false', async () => {
    vi.spyOn(notificationApi, 'fetchNotifications').mockResolvedValue(sampleNotifications);

    const { result } = renderHook(() => useNotifications('tok-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.notifications).toHaveLength(2);
    expect(result.current.unreadCount).toBe(1);
  });

  it('optimistically marks all notifications read, resets dashboard metrics, prunes unread activities, and invalidates dashboard queries', async () => {
    vi.spyOn(notificationApi, 'fetchNotifications').mockResolvedValue(sampleNotifications);
    let resolveMarkAll!: () => void;
    const markAllSpy = vi
      .spyOn(notificationApi, 'markAllNotificationsRead')
      .mockImplementation(() => new Promise<void>((resolve) => { resolveMarkAll = resolve; }));

    queryClient.setQueryData(['/api/dashboard/student', 'tok-1'], {
      metrics: { assessmentsCount: 2, notificationsCount: 3 },
      activities: [],
    });
    queryClient.setQueryData(['/api/dashboard/teacher'], {
      metrics: { studentsCount: 5, notificationsCount: 1 },
      activities: [],
    });
    queryClient.setQueryData(['/api/dashboard/head-councillor'], {
      metrics: { studentsCount: 12, referralsCount: 4 },
      activities: [],
    });
    queryClient.setQueryData(['/api/dashboard/activity', 'tok-1'], {
      activities: [
        { id: 'a1', type: 'UNREAD_NOTIFICATION', timestamp: '2026-11-23T10:00:00Z' },
        { id: 'a2', type: 'SYSTEM_NOTIFICATION', timestamp: '2026-11-23T10:00:00Z' },
        { id: 'a3', type: 'REFERRAL_STATUS_UPDATED', timestamp: '2026-11-23T09:00:00Z' },
      ],
    });
    queryClient.setQueryData(['dashboard', 'admin', 'tok-1'], { totalUsersCount: 50 });

    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useNotifications('tok-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.unreadCount).toBe(1);
    });

    act(() => {
      result.current.markAllAsRead();
    });

    await waitFor(() => {
      expect(result.current.isMarkingAllAsRead).toBe(true);
      expect(result.current.unreadCount).toBe(0);
    });

    expect(markAllSpy).toHaveBeenCalledWith('tok-1');
    expect(
      (queryClient.getQueryData(['/api/dashboard/student', 'tok-1']) as any).metrics
    ).toEqual({ assessmentsCount: 2, notificationsCount: 0 });
    expect(
      (queryClient.getQueryData(['/api/dashboard/teacher']) as any).metrics
    ).toEqual({ studentsCount: 5, notificationsCount: 0 });
    expect(
      (queryClient.getQueryData(['/api/dashboard/head-councillor']) as any).metrics
    ).toEqual({ studentsCount: 12, referralsCount: 4 });
    expect(
      (queryClient.getQueryData(['/api/dashboard/activity', 'tok-1']) as any).activities
    ).toEqual([{ id: 'a3', type: 'REFERRAL_STATUS_UPDATED', timestamp: '2026-11-23T09:00:00Z' }]);

    await act(async () => {
      resolveMarkAll();
    });

    await waitFor(() => {
      expect(result.current.isMarkingAllAsRead).toBe(false);
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['notifications'] });
    const predicateCalls = invalidateSpy.mock.calls.filter(
      ([arg]) => arg && typeof (arg as any).predicate === 'function'
    );
    expect(predicateCalls.length).toBeGreaterThanOrEqual(1);
    const pred = (predicateCalls[0][0] as { predicate: (q: { queryKey: readonly unknown[] }) => boolean }).predicate;
    expect(pred({ queryKey: ['/api/dashboard/student', 'tok-1'] })).toBe(true);
    expect(pred({ queryKey: ['/api/dashboard/activity', 'tok-1'] })).toBe(true);
    expect(pred({ queryKey: ['dashboard', 'admin', 'tok-1'] })).toBe(true);
    expect(pred({ queryKey: ['/api/students'] })).toBe(false);
  });

  it('rolls back optimistic updates when markAllAsRead fails', async () => {
    vi.spyOn(notificationApi, 'fetchNotifications').mockResolvedValue(sampleNotifications);
    vi.spyOn(notificationApi, 'markAllNotificationsRead').mockRejectedValue(new Error('Network error'));

    queryClient.setQueryData(['/api/dashboard/doctor'], {
      metrics: { referralsCount: 2, notificationsCount: 1 },
      activities: [],
    });

    const { result } = renderHook(() => useNotifications('tok-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.unreadCount).toBe(1);
    });

    act(() => {
      result.current.markAllAsRead();
    });

    await waitFor(() => {
      expect(result.current.isMarkingAllAsRead).toBe(false);
      expect(result.current.unreadCount).toBe(1);
    });

    expect(
      (queryClient.getQueryData(['/api/dashboard/doctor']) as any).metrics.notificationsCount
    ).toBe(1);
  });

  it('markAsRead invalidates notifications and dashboard queries on success', async () => {
    vi.spyOn(notificationApi, 'fetchNotifications').mockResolvedValue(sampleNotifications);
    vi.spyOn(notificationApi, 'markNotificationRead').mockResolvedValue(undefined);
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useNotifications('tok-1'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.markAsRead(1);
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['notifications'] });
      expect(
        invalidateSpy.mock.calls.some(([arg]) => arg && typeof (arg as any).predicate === 'function')
      ).toBe(true);
    });
  });
});
