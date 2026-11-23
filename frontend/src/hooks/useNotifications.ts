import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  NotificationDto,
} from '../api/notifications';

export const isDashboardQueryKey = (queryKey: readonly unknown[]): boolean => {
  const first = queryKey[0];
  return typeof first === 'string' && (first.startsWith('/api/dashboard') || first === 'dashboard');
};

const READ_ACTIVITY_TYPES_TO_PRUNE = new Set(['UNREAD_NOTIFICATION', 'SYSTEM_NOTIFICATION']);

function applyOptimisticDashboardReadSync(old: unknown): unknown {
  if (!old || typeof old !== 'object') return old;
  const record = old as Record<string, unknown>;
  let nextRecord = record;

  if (
    record.metrics &&
    typeof record.metrics === 'object' &&
    'notificationsCount' in (record.metrics as Record<string, unknown>)
  ) {
    nextRecord = {
      ...nextRecord,
      metrics: {
        ...(record.metrics as Record<string, unknown>),
        notificationsCount: 0,
      },
    };
  }

  if (Array.isArray(record.activities)) {
    const filtered = record.activities.filter(
      (item) =>
        !item ||
        typeof item !== 'object' ||
        !READ_ACTIVITY_TYPES_TO_PRUNE.has(String((item as Record<string, unknown>).type ?? ''))
    );
    if (filtered.length !== record.activities.length) {
      nextRecord = {
        ...nextRecord,
        activities: filtered,
      };
    }
  }

  return nextRecord;
}

export function useNotifications(token?: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['notifications', token],
    queryFn: () => fetchNotifications(token!),
    enabled: !!token,
    refetchInterval: 30000, // Poll every 30s
  });

  const invalidateNotificationAndDashboardQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ predicate: (q) => isDashboardQueryKey(q.queryKey) });
  };

  const markAsRead = useMutation({
    mutationFn: (id: number) => markNotificationRead(id, token!),
    onSuccess: () => {
      invalidateNotificationAndDashboardQueries();
    },
  });

  const markAllAsRead = useMutation({
    mutationFn: () => {
      if (!token) {
        return Promise.reject(new Error('Missing auth token'));
      }
      return markAllNotificationsRead(token);
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      await queryClient.cancelQueries({ predicate: (q) => isDashboardQueryKey(q.queryKey) });

      const notificationsKey = ['notifications', token] as const;
      const previousNotifications = queryClient.getQueryData<NotificationDto[]>(notificationsKey);
      const previousDashboards = queryClient.getQueriesData({
        predicate: (q) => isDashboardQueryKey(q.queryKey),
      });

      queryClient.setQueryData<NotificationDto[]>(notificationsKey, (old) =>
        old ? old.map((n) => (n.isRead ? n : { ...n, isRead: true })) : old
      );

      queryClient.setQueriesData(
        { predicate: (q) => isDashboardQueryKey(q.queryKey) },
        (old) => applyOptimisticDashboardReadSync(old)
      );

      return { notificationsKey, previousNotifications, previousDashboards };
    },
    onError: (_err, _vars, context) => {
      if (!context) return;
      if (context.previousNotifications !== undefined) {
        queryClient.setQueryData(context.notificationsKey, context.previousNotifications);
      }
      for (const [key, data] of context.previousDashboards) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => {
      invalidateNotificationAndDashboardQueries();
    },
  });

  return {
    notifications: query.data || [],
    unreadCount: query.data?.filter((n: NotificationDto) => !n.isRead).length || 0,
    isLoading: query.isLoading,
    markAsRead: markAsRead.mutate,
    markAllAsRead: markAllAsRead.mutate,
    isMarkingAllAsRead: markAllAsRead.isPending,
  };
}
