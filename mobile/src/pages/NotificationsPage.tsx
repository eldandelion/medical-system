/**
 * Notifications Page (Mobile MD3)
 * Displays student notifications with unread indicator pill, mark-all-read action,
 * and contextual CTA for DAILY_LOG_REMINDER (OPEN_DAILY_MEASURE).
 */

import React, { useState } from 'react';
import { useNotifications } from '../contexts/NotificationContext';
import { useSnackbar } from '../contexts/SnackbarContext';
import { NotificationDto } from '../api/intakeApi';
import { PrimaryButton, OutlinedButton, SecondaryButton } from '../components/common/Buttons';
import {
  getMobileNotificationText,
  getNotificationCategoryMeta,
  formatNotificationTime,
  isPastNotificationDate,
} from '../utils/mobileNotificationText';

export interface NotificationsPageProps {
  onOpenDailyMeasure?: () => void;
  onNavigateTab?: (tabIndex: number) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  onOpenDailyMeasure,
  onNavigateTab,
}) => {
  const {
    notifications,
    unreadCount,
    loading,
    error,
    markAsRead,
    markAllAsRead,
    refreshNotifications,
  } = useNotifications();
  const { showSnackbar } = useSnackbar();
  const [markingAll, setMarkingAll] = useState(false);

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllAsRead();
      showSnackbar('已全部标为已读');
    } catch {
      showSnackbar('操作失败，请稍后重试');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleCardClick = async (item: NotificationDto) => {
    if (item.isRead) return;
    try {
      await markAsRead(item.id);
    } catch {
      showSnackbar('标记已读失败');
    }
  };

  const triggerDailyMeasureCta = async (item: NotificationDto) => {
    if (!item.isRead) {
      try {
        await markAsRead(item.id);
      } catch {
        // Proceed to open daily measure even if read sync fails transiently
      }
    }
    onOpenDailyMeasure?.();
  };

  const triggerSecondaryRouteCta = async (item: NotificationDto, targetTab: number) => {
    if (!item.isRead) {
      try {
        await markAsRead(item.id);
      } catch {
        // Non-blocking
      }
    }
    onNavigateTab?.(targetTab);
  };

  return (
    <div className="space-y-4">
      <h2 className="sr-only">消息通知</h2>

      {/* Summary & Bulk Action Bar */}
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            {unreadCount > 0 ? `共 ${unreadCount} 条未读消息` : '全部消息已读'}
          </span>
        </div>
        <OutlinedButton
          label={markingAll ? '处理中...' : '全部已读'}
          icon="done_all"
          className="h-9 min-h-[36px] px-4 text-xs font-medium rounded-full"
          iconSize="16px"
          disabled={unreadCount === 0 || markingAll}
          onClick={handleMarkAllRead}
        />
      </div>

      {/* Body */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-12">
          <md-circular-progress indeterminate></md-circular-progress>
          <span className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-3">
            加载消息通知中...
          </span>
        </div>
      ) : error ? (
        <div className="p-6 text-center rounded-2xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]">
          <p className="text-sm font-medium">{error}</p>
          <div className="mt-3">
            <PrimaryButton label="重新加载" icon="refresh" onClick={refreshNotifications} />
          </div>
        </div>
      ) : notifications.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-center text-[var(--md-sys-color-on-surface-variant)]">
          <span className="material-symbols-outlined text-[48px] opacity-40">
            notifications_none
          </span>
          <p className="text-sm mt-3 font-medium">暂无消息通知</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((item) => {
            const category = getNotificationCategoryMeta(item.messageCode);
            const messageText = getMobileNotificationText(item);
            const isDailyMeasureAction = item.actionType === 'OPEN_DAILY_MEASURE';
            const isAssessmentAction =
              item.actionType === 'START_ASSESSMENT' || item.actionType === 'CONTINUE_ASSESSMENT';
            const isReferralAction =
              item.actionType === 'VIEW_REFERRAL' || item.actionType === 'VIEW_APPOINTMENT';

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleCardClick(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleCardClick(item);
                  }
                }}
                className={`relative rounded-[20px] p-4 transition-colors cursor-pointer ${
                  item.isRead
                    ? 'bg-[var(--md-sys-color-surface-container-low)]'
                    : 'bg-[var(--md-sys-color-secondary-container)]/40'
                }`}
              >
                <md-ripple></md-ripple>
                <div className="flex items-start gap-3">
                  <div
                    className={`flex items-center justify-center shrink-0 pt-0.5 ${
                      item.isRead
                        ? 'text-[var(--md-sys-color-on-surface-variant)]'
                        : 'text-[var(--md-sys-color-primary)]'
                    }`}
                  >
                    <md-icon style={{ '--md-icon-size': '22px' } as React.CSSProperties}>
                      {category.icon}
                    </md-icon>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface)] truncate">
                          {category.label}
                        </span>
                        {!item.isRead && (
                          <span
                            data-testid={`unread-pill-${item.id}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--md-sys-color-error)] text-[var(--md-sys-color-on-error)] shrink-0"
                          >
                            未读
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                        {formatNotificationTime(item.createdAt)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--md-sys-color-on-surface)]">
                      {messageText}
                    </p>

                    {isDailyMeasureAction && (
                      <div
                        className="mt-3 flex items-center justify-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.isActionAvailable === false ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                            <md-icon style={{ '--md-icon-size': '14px' } as React.CSSProperties}>
                              check_circle
                            </md-icon>
                            已完成今日记录
                          </span>
                        ) : isPastNotificationDate(item.createdAt) ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                            <md-icon style={{ '--md-icon-size': '14px' } as React.CSSProperties}>
                              schedule
                            </md-icon>
                            已过期
                          </span>
                        ) : (
                          <PrimaryButton
                            label="去填写"
                            icon="edit_note"
                            className="h-9 min-h-[36px] px-4 text-xs font-medium rounded-full"
                            iconSize="18px"
                            onClick={() => void triggerDailyMeasureCta(item)}
                          />
                        )}
                      </div>
                    )}

                    {!isDailyMeasureAction && isAssessmentAction && item.isActionAvailable && onNavigateTab && (
                      <div
                        className="mt-3 flex items-center justify-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <SecondaryButton
                          label="前往问卷测评"
                          icon="arrow_forward"
                          trailingIcon
                          className="h-9 min-h-[36px] px-4 text-xs font-medium rounded-full"
                          iconSize="16px"
                          onClick={() => void triggerSecondaryRouteCta(item, 0)}
                        />
                      </div>
                    )}

                    {!isDailyMeasureAction && isReferralAction && item.isActionAvailable && onNavigateTab && (
                      <div
                        className="mt-3 flex items-center justify-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <SecondaryButton
                          label="查看转诊进度"
                          icon="arrow_forward"
                          trailingIcon
                          className="h-9 min-h-[36px] px-4 text-xs font-medium rounded-full"
                          iconSize="16px"
                          onClick={() => void triggerSecondaryRouteCta(item, 2)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
