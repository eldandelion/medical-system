import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import {
  NotificationProvider,
  NOTIFICATION_POLL_INTERVAL_MS,
  useNotifications,
} from './NotificationContext';
import { AuthContext, AuthContextType } from './AuthContext';
import { ApiError, intakeApi, NotificationDto } from '../api/intakeApi';

const mockStudent = {
  studentNumber: '20230001',
  fullName: '王同学',
  phone: '13800138000',
  registeredAt: '2026-09-01T00:00:00',
};

const mockNotifications: NotificationDto[] = [
  {
    id: 1,
    userId: 101,
    messageCode: 'SYSTEM_NOTICE',
    payload: {},
    isRead: false,
    createdAt: '2026-10-31T09:00:00',
    actionType: 'NONE',
    actionTargetId: null,
    isActionAvailable: false,
  },
  {
    id: 2,
    userId: 101,
    messageCode: 'REFERRAL_UPDATED',
    payload: {},
    isRead: false,
    createdAt: '2026-10-31T10:00:00',
    actionType: 'VIEW_REFERRAL',
    actionTargetId: 5,
    isActionAvailable: true,
  },
];

function createAuthMock(overrides: Partial<AuthContextType> = {}): AuthContextType {
  return {
    student: mockStudent,
    token: 'student-token',
    role: 'STUDENT',
    loading: false,
    login: vi.fn(),
    loginWithSms: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshStudent: vi.fn(),
    ...overrides,
  };
}

const TestConsumer: React.FC<{ onActionError?: (err: unknown) => void }> = ({ onActionError }) => {
  const { notifications, unreadCount, loading, error, markAsRead, markAllAsRead } =
    useNotifications();

  return (
    <div>
      <div data-testid="loading">{loading ? 'loading' : 'idle'}</div>
      <div data-testid="error">{error ?? 'none'}</div>
      <div data-testid="count">{notifications.length}</div>
      <div data-testid="unread">{unreadCount}</div>
      <ul data-testid="list">
        {notifications.map((n) => (
          <li key={n.id} data-testid={`notif-${n.id}`}>
            {n.messageCode}:{n.isRead ? 'read' : 'unread'}
          </li>
        ))}
      </ul>
      <button
        data-testid="btn-mark-one"
        onClick={() => {
          void markAsRead(1).catch((err) => onActionError?.(err));
        }}
      >
        Mark 1
      </button>
      <button
        data-testid="btn-mark-all"
        onClick={() => {
          void markAllAsRead().catch((err) => onActionError?.(err));
        }}
      >
        Mark All
      </button>
    </div>
  );
};

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
}

describe('NotificationContext', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setDocumentHidden(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    setDocumentHidden(false);
  });

  it('skips fetch and polling for TEACHER and HEAD_COUNSELLOR roles', async () => {
    vi.useFakeTimers();
    const getSpy = vi.spyOn(intakeApi, 'getNotifications').mockResolvedValue(mockNotifications);

    const { rerender } = render(
      <AuthContext.Provider value={createAuthMock({ role: 'TEACHER' })}>
        <NotificationProvider>
          <TestConsumer />
        </NotificationProvider>
      </AuthContext.Provider>
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(getSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('count').textContent).toBe('0');
    expect(screen.getByTestId('loading').textContent).toBe('idle');
    expect(screen.getByTestId('error').textContent).toBe('none');

    rerender(
      <AuthContext.Provider value={createAuthMock({ role: 'HEAD_COUNSELLOR' })}>
        <NotificationProvider>
          <TestConsumer />
        </NotificationProvider>
      </AuthContext.Provider>
    );

    await act(async () => {
      vi.advanceTimersByTime(NOTIFICATION_POLL_INTERVAL_MS * 2);
      await Promise.resolve();
    });

    expect(getSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('pauses polling while document.hidden and does a single silent refresh on visible', async () => {
    vi.useFakeTimers();
    const getSpy = vi.spyOn(intakeApi, 'getNotifications').mockResolvedValue(mockNotifications);

    render(
      <AuthContext.Provider value={createAuthMock()}>
        <NotificationProvider>
          <TestConsumer />
        </NotificationProvider>
      </AuthContext.Provider>
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(1);

    // Hide document -> pause polling
    setDocumentHidden(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await act(async () => {
      vi.advanceTimersByTime(NOTIFICATION_POLL_INTERVAL_MS * 3);
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(1);

    // Show document -> single silent refresh immediately and resume polling
    setDocumentHidden(false);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      vi.advanceTimersByTime(NOTIFICATION_POLL_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(3);
  });

  it('halts polling on ApiError 401/403 and resets when token changes', async () => {
    vi.useFakeTimers();
    const getSpy = vi
      .spyOn(intakeApi, 'getNotifications')
      .mockRejectedValueOnce(new ApiError('Unauthorized', 401))
      .mockResolvedValue(mockNotifications);

    const { rerender } = render(
      <AuthContext.Provider value={createAuthMock({ token: 'expired-token' })}>
        <NotificationProvider>
          <TestConsumer />
        </NotificationProvider>
      </AuthContext.Provider>
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('error').textContent).toBe('Unauthorized');

    // Polling must stay halted after 401
    await act(async () => {
      vi.advanceTimersByTime(NOTIFICATION_POLL_INTERVAL_MS * 3);
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(1);

    // Changing token resets halt flag and restarts fetching/polling
    rerender(
      <AuthContext.Provider value={createAuthMock({ token: 'fresh-token' })}>
        <NotificationProvider>
          <TestConsumer />
        </NotificationProvider>
      </AuthContext.Provider>
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('count').textContent).toBe('2');

    await act(async () => {
      vi.advanceTimersByTime(NOTIFICATION_POLL_INTERVAL_MS);
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(3);
  });

  it('restores optimistic snapshot on markAsRead failure without masking error', async () => {
    const getSpy = vi
      .spyOn(intakeApi, 'getNotifications')
      .mockResolvedValueOnce(mockNotifications)
      .mockRejectedValueOnce(new Error('Background refresh failed'));
    const markSpy = vi
      .spyOn(intakeApi, 'markNotificationRead')
      .mockRejectedValueOnce(new Error('Mark failed'));

    const onActionError = vi.fn();

    render(
      <AuthContext.Provider value={createAuthMock()}>
        <NotificationProvider>
          <TestConsumer onActionError={onActionError} />
        </NotificationProvider>
      </AuthContext.Provider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('unread').textContent).toBe('2');
    });

    await act(async () => {
      screen.getByTestId('btn-mark-one').click();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(markSpy).toHaveBeenCalledWith(1);
      expect(onActionError).toHaveBeenCalledTimes(1);
      expect((onActionError.mock.calls[0][0] as Error).message).toBe('Mark failed');
    });

    // Snapshot restored even though best-effort background refresh failed
    expect(screen.getByTestId('notif-1').textContent).toBe('SYSTEM_NOTICE:unread');
    expect(screen.getByTestId('unread').textContent).toBe('2');
    expect(getSpy).toHaveBeenCalledTimes(2);
  });
});
