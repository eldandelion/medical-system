import React from 'react';
import { NotificationItem } from './NotificationItem';
import { useNotifications } from '../../hooks/useNotifications';
import { useAuth } from '../../contexts/AuthContext';
import { useCreationOverlay } from '../../contexts/CreationContext';
import { ReferralCreationForm } from '../records/ReferralCreationForm';
import { NotificationDto } from '../../api/notifications';
import { SevereRiskFactorType } from '../../types';
import { getNotificationText } from '../../utils/notificationText';

interface NotificationsViewProps {
  onViewReferral?: (referralId: string) => void;
  onViewRecords?: () => void;
  onViewStudent?: (studentId: string) => void;
  onViewTrialHelp?: () => void;
}

const getNotificationTitle = (notification: NotificationDto) => {
  if (notification.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_HC' || notification.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_TEACHER') return '高危心理测评预警';
  if (notification.messageCode === 'EXTERNAL_RISK_ALERT_TEACHER') return '外部风险预警';
  if (notification.messageCode === 'ASSESSMENT_ASSIGNED_STUDENT') return '新测评任务提醒';
  if (notification.messageCode === 'ASSESSMENT_COMPLETED_TEACHER') return '学生已完成测评';
  if (notification.messageCode === 'STUDENT_ASSIGNED_TEACHER') return '学生分配通知';
  if (notification.messageCode === 'DAILY_LOG_REMINDER') return '每日心情短测提醒';
  if (notification.messageCode === 'TRIAL_HELP_REQUEST') return '试验受试者人工求助';
  if (notification.messageCode === 'REFERRAL_INITIATED') return '转诊申请已发起';
  if (notification.messageCode === 'REFERRAL_STATUS_CHANGED') return '转诊状态更新';
  if (notification.messageCode === 'APPOINTMENT_SCHEDULED') return '就诊预约已确认';
  if (notification.messageCode === 'EVALUATION_COMPLETED') return '就诊评估完成';
  if (notification.messageCode === 'REFERRAL_SUBMITTED_INITIATOR') return '转诊申请提交成功';
  if (notification.messageCode === 'REFERRAL_CREATED_FOR_STUDENT_TEACHER') return '学生转诊申请已创建';
  if (notification.messageCode.includes('SUBMITTED')) return '转诊申请已提交';
  if (notification.messageCode.includes('REVIEW') || notification.messageCode.includes('NEEDS')) return '待处理转诊申请';
  if (notification.messageCode.includes('APPROVED')) return '转诊申请已通过';
  if (notification.messageCode.includes('ASSIGNED')) return '已分配医生';
  if (notification.messageCode.includes('SCHEDULED')) return '就诊时间已排期';
  if (notification.messageCode.includes('FEEDBACK')) return '就诊反馈已提交';
  if (notification.messageCode.includes('CLOSED')) return '转诊已完成';
  if (notification.messageCode.includes('REJECTED')) return '转诊被拒绝';
  if (notification.messageCode.includes('RECALLED')) return '转诊已撤回';
  return '系统通知';
};

const getNotificationIcon = (notification: NotificationDto) => {
  if (notification.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_HC' || notification.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_TEACHER') return 'warning';
  if (notification.messageCode === 'EXTERNAL_RISK_ALERT_TEACHER') return 'notification_important';
  if (notification.messageCode.startsWith('ASSESSMENT_')) return 'assignment';
  if (notification.actionType === 'REVIEW_REFERRAL') return 'assignment_turned_in';
  if (notification.actionType === 'ASSIGN_DOCTOR') return 'person_add';
  if (notification.actionType === 'CREATE_APPOINTMENT') return 'edit_calendar';
  if (notification.actionType === 'APPROVE_FEEDBACK') return 'fact_check';
  if (notification.messageCode === 'REFERRAL_CREATED_FOR_STUDENT_TEACHER') return 'assignment_ind';
  if (notification.messageCode === 'STUDENT_ASSIGNED_TEACHER') return 'person_add';
  if (notification.messageCode === 'DAILY_LOG_REMINDER') return 'edit_note';
  if (notification.messageCode === 'TRIAL_HELP_REQUEST') return 'support_agent';
  if (notification.messageCode.includes('SUBMITTED')) return 'send';
  if (notification.messageCode.includes('APPROVED')) return 'check_circle';
  if (notification.messageCode.includes('ASSIGNED')) return 'local_hospital';
  if (notification.messageCode.includes('SCHEDULED')) return 'event_available';
  if (notification.messageCode.includes('CLOSED')) return 'task_alt';
  if (notification.messageCode.includes('REJECTED') || notification.messageCode.includes('NEEDS_REASSIGNMENT')) return 'error_outline';
  if (notification.messageCode.includes('RECALLED')) return 'settings_backup_restore';
  return 'info';
};

export function NotificationsView({ onViewReferral, onViewRecords, onViewStudent, onViewTrialHelp }: NotificationsViewProps) {
  const { session } = useAuth();
  const { openCreation, closeCreation, expandToFullscreen } = useCreationOverlay();
  const { notifications, markAsRead, markAllAsRead, isMarkingAllAsRead, isLoading } = useNotifications(session?.token);

  const unreadIdsSignature = React.useMemo(
    () =>
      notifications
        .filter((n) => !n.isRead)
        .map((n) => n.id)
        .sort((a, b) => a - b)
        .join(','),
    [notifications]
  );
  const lastAttemptedKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (isLoading || !session?.token || isMarkingAllAsRead || !unreadIdsSignature) {
      return;
    }
    const attemptKey = `${session.token}:${unreadIdsSignature}`;
    if (lastAttemptedKeyRef.current === attemptKey) {
      return;
    }
    lastAttemptedKeyRef.current = attemptKey;
    markAllAsRead?.();
  }, [isLoading, session?.token, isMarkingAllAsRead, unreadIdsSignature, markAllAsRead]);

  const handleInitiateReferral = (notification: NotificationDto) => {
    const studentId = notification.payload?.studentId || notification.actionTargetId;
    const studentName = notification.payload?.studentName || '未知学生';
    const studentNumber = notification.payload?.studentNumber || '';
    const riskStatus = notification.payload?.riskStatus || 'HIGH';
    const rawFlags: string[] = Array.isArray(notification.payload?.riskFlags)
      ? notification.payload.riskFlags
      : [];
    const severeRiskFactors = rawFlags.filter((f): f is SevereRiskFactorType =>
      ['SUICIDAL_IDEATION', 'SUICIDE_ATTEMPT', 'SELF_HARM'].includes(f)
    );
    openCreation(
      `发起转诊 - ${studentName}`,
      <ReferralCreationForm
        onClose={closeCreation}
        initialData={{
          studentId: studentId ? String(studentId) : '',
          title: studentNumber ? `高风险筛查转诊 - ${studentName} (${studentNumber})` : `高风险筛查转诊 - ${studentName}`,
          riskLevel: riskStatus,
          severeRiskFactors,
        }}
      />
    );
    setTimeout(expandToFullscreen, 10);
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[200px]">
        {/* @ts-ignore */}
        <md-circular-progress indeterminate></md-circular-progress>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-stretch overflow-y-auto px-6 md:px-12 lg:px-24 pb-20 pt-4">
      <div className="max-w-lg w-full flex flex-col mx-auto">
        <h3 className="text-[12px] font-medium tracking-wide text-[var(--md-sys-color-on-surface-variant)] mb-5 uppercase">
          所有通知
        </h3>
        
        <div className="flex flex-col gap-6 mb-4">
          {notifications.map((notification: NotificationDto) => (
            <NotificationItem 
              key={notification.id}
              icon={getNotificationIcon(notification)}
              iconBgColor={notification.isRead ? 'var(--md-sys-color-surface-variant)' : 'var(--md-sys-color-secondary-container)'}
              iconTextColor={notification.isRead ? 'var(--md-sys-color-on-surface-variant)' : 'var(--md-sys-color-on-secondary-container)'}
              header={getNotificationTitle(notification)}
              time={new Date(notification.createdAt).toLocaleString()}
              body={getNotificationText(notification)}
              actions={[
                ...((notification.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_HC' || notification.messageCode === 'ASSESSMENT_HIGH_RISK_ALERT_TEACHER') && notification.canCreateReferral !== false ? [{
                  label: '发起转诊',
                  variant: 'filled' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    handleInitiateReferral(notification);
                  }
                }] : []),
                ...(['VIEW_REFERRAL', 'REVIEW_REFERRAL'].includes(notification.actionType) ? [{
                  label: '查看详情',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    const targetId = notification.payload?.referralId || notification.actionTargetId;
                    if (onViewReferral && targetId) onViewReferral(String(targetId));
                  }
                }] : []),
                ...(notification.actionType === 'ASSIGN_DOCTOR' ? [{
                  label: '立即分诊',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    const targetId = notification.payload?.referralId || notification.actionTargetId;
                    if (onViewReferral && targetId) onViewReferral(String(targetId));
                  }
                }] : []),
                ...(notification.actionType === 'CREATE_APPOINTMENT' ? [{
                  label: '安排就诊',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    const targetId = notification.payload?.referralId || notification.actionTargetId;
                    if (onViewReferral && targetId) onViewReferral(String(targetId));
                  }
                }] : []),
                ...(notification.actionType === 'APPROVE_FEEDBACK' ? [{
                  label: '确认反馈',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    const targetId = notification.payload?.referralId || notification.actionTargetId;
                    if (onViewReferral && targetId) onViewReferral(String(targetId));
                  }
                }] : []),
                ...(notification.actionType === 'VIEW_RECORDS' ? [{
                  label: '查看记录',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    const studentId = notification.payload?.studentId || notification.actionTargetId;
                    if (onViewStudent && studentId) {
                      onViewStudent(String(studentId));
                    } else if (onViewRecords) {
                      onViewRecords();
                    }
                  }
                }] : []),
                ...(notification.actionType === 'VIEW_STUDENT' ? [{
                  label: '查看学生',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    const studentId = notification.payload?.studentId || notification.actionTargetId;
                    if (onViewStudent && studentId) {
                      onViewStudent(String(studentId));
                    } else if (onViewRecords) {
                      onViewRecords();
                    }
                  }
                }] : []),
                ...(notification.messageCode === 'TRIAL_HELP_REQUEST' && onViewTrialHelp ? [{
                  label: '查看求助',
                  variant: 'text' as const,
                  onClick: () => {
                    if (!notification.isRead) markAsRead(notification.id);
                    onViewTrialHelp();
                  }
                }] : [])
              ]}
            />
          ))}
          
          {notifications.length === 0 && (
            <div className="text-center text-[var(--md-sys-color-on-surface-variant)] pt-12">
              暂无通知
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
