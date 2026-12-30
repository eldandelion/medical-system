/**
 * Notification Context & State Management
 * Provides scoped student notification list, unread count, read actions, and 30s polling
 */

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { ApiError, intakeApi, NotificationDto } from '../api/intakeApi';
import { useOptionalAuth } from './AuthContext';

export const NOTIFICATION_POLL_INTERVAL_MS = 30_000;

const STAFF_ROLES = new Set(['TEACHER', 'HEAD_COUNSELLOR']);

export interface NotificationContextValue {
  notifications: NotificationDto[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  markAsRead: (id: number) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useOptionalAuth();
  const hasAuthProvider = auth !== null;
  const studentNumber = auth?.student?.studentNumber ?? null;
  const token = auth?.token ?? null;
  const role = auth?.role ? auth.role.trim().toUpperCase() : null;
  const isStaffRole = role !== null && STAFF_ROLES.has(role);

  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [pollingHalted, setPollingHalted] = useState<boolean>(false);

  const notificationsRef = useRef<NotificationDto[]>([]);
  const requestIdRef = useRef<number>(0);
  const pollingHaltedRef = useRef<boolean>(false);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  useEffect(() => {
    pollingHaltedRef.current = false;
    setPollingHalted(false);
  }, [studentNumber, token]);

  const fetchNotifications = useCallback(
    async (silent = false) => {
      const reqId = ++requestIdRef.current;

      if (isStaffRole || (hasAuthProvider && (!studentNumber || !token))) {
        notificationsRef.current = [];
        setNotifications([]);
        setLoading(false);
        setError(null);
        return;
      }

      try {
        if (!silent) {
          setLoading(true);
        }
        setError(null);
        const data = await intakeApi.getNotifications();
        if (reqId !== requestIdRef.current) return;
        const nextList = Array.isArray(data) ? data : [];
        notificationsRef.current = nextList;
        setNotifications(nextList);
      } catch (err: unknown) {
        if (reqId !== requestIdRef.current) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          notificationsRef.current = [];
          setNotifications([]);
          pollingHaltedRef.current = true;
          setPollingHalted(true);
        }
        if (!silent) {
          const msg = err instanceof Error ? err.message : '获取消息通知失败';
          setError(msg);
        }
      } finally {
        if (!silent && reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [hasAuthProvider, studentNumber, token, isStaffRole]
  );

  useEffect(() => {
    void fetchNotifications(false);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!studentNumber || !token || isStaffRole || pollingHalted) {
      return;
    }

    let timer: number | undefined;

    const startPolling = () => {
      if (timer !== undefined || document.hidden || pollingHaltedRef.current) {
        return;
      }
      timer = window.setInterval(() => {
        if (document.hidden || pollingHaltedRef.current) {
          return;
        }
        void fetchNotifications(true);
      }, NOTIFICATION_POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else if (!pollingHaltedRef.current) {
        void fetchNotifications(true);
        startPolling();
      }
    };

    startPolling();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [studentNumber, token, isStaffRole, pollingHalted, fetchNotifications]);

  const markAsRead = useCallback(
    async (id: number) => {
      const snapshot = notificationsRef.current;
      setNotifications((prev) => {
        const next = prev.map((item) => (item.id === id ? { ...item, isRead: true } : item));
        notificationsRef.current = next;
        return next;
      });
      try {
        await intakeApi.markNotificationRead(id);
      } catch (err) {
        notificationsRef.current = snapshot;
        setNotifications(snapshot);
        void fetchNotifications(true).catch(() => {
          // Best-effort resync; do not mask original error
        });
        throw err;
      }
    },
    [fetchNotifications]
  );

  const markAllAsRead = useCallback(async () => {
    const snapshot = notificationsRef.current;
    setNotifications((prev) => {
      const next = prev.map((item) => ({ ...item, isRead: true }));
      notificationsRef.current = next;
      return next;
    });
    try {
      await intakeApi.markAllNotificationsRead();
    } catch (err) {
      notificationsRef.current = snapshot;
      setNotifications(snapshot);
      void fetchNotifications(true).catch(() => {
        // Best-effort resync; do not mask original error
      });
      throw err;
    }
  }, [fetchNotifications]);

  const refreshNotifications = useCallback(async () => {
    await fetchNotifications(false);
  }, [fetchNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications]
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      loading,
      error,
      markAsRead,
      markAllAsRead,
      refreshNotifications,
    }),
    [
      notifications,
      unreadCount,
      loading,
      error,
      markAsRead,
      markAllAsRead,
      refreshNotifications,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}

export function useOptionalNotifications(): NotificationContextValue | null {
  return useContext(NotificationContext) ?? null;
}
