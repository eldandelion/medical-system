/**
 * Notification Context & State Management
 * Provides scoped student notification list, unread count, read actions, and 30s polling
 */

import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { intakeApi, NotificationDto } from '../api/intakeApi';
import { useOptionalAuth } from './AuthContext';

export const NOTIFICATION_POLL_INTERVAL_MS = 30_000;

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
  const student = auth?.student;
  const token = auth?.token;

  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(
    async (silent = false) => {
      if (auth && (!student || !token)) {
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
        setNotifications(Array.isArray(data) ? data : []);
      } catch (err: unknown) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : '获取消息通知失败';
          setError(msg);
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [auth, student, token]
  );

  useEffect(() => {
    fetchNotifications(false);
  }, [fetchNotifications]);

  useEffect(() => {
    if (!student || !token) {
      return;
    }

    const timer = window.setInterval(() => {
      void fetchNotifications(true);
    }, NOTIFICATION_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [student, token, fetchNotifications]);

  const markAsRead = useCallback(
    async (id: number) => {
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
      );
      try {
        await intakeApi.markNotificationRead(id);
      } catch (err) {
        await fetchNotifications(true);
        throw err;
      }
    },
    [fetchNotifications]
  );

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    try {
      await intakeApi.markAllNotificationsRead();
    } catch (err) {
      await fetchNotifications(true);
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
