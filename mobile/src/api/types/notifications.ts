export type NotificationPayloadValue = string | number | boolean | string[] | null | undefined;

export interface NotificationDto {
  id: number;
  userId: number;
  messageCode: string;
  payload: Record<string, NotificationPayloadValue>;
  isRead: boolean;
  createdAt: string;
  actionType: string;
  actionTargetId: number | null;
  isActionAvailable: boolean;
  canCreateReferral?: boolean | null;
}
