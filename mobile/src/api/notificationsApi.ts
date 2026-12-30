import { encodePathSegment, request, requestVoid } from './httpClient';
import type { NotificationDto } from './types/notifications';

export const notificationsApi = {
  getNotifications: () => request<NotificationDto[]>('/api/notifications'),

  markNotificationRead: (id: number) =>
    requestVoid(`/api/notifications/${encodePathSegment(id)}/read`, {
      method: 'PATCH',
    }),

  markAllNotificationsRead: () =>
    requestVoid('/api/notifications/read-all', {
      method: 'PATCH',
    }),
};
