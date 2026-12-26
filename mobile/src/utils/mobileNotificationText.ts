import { NotificationDto } from '../api/intakeApi';

const RISK_FACTOR_LABELS: Record<string, string> = {
  SUICIDE_IDEATION: '自杀意念',
  SUICIDE_ATTEMPT: '自杀未遂史',
  SELF_HARM: '自伤行为',
  SEVERE_DEPRESSION: '重度抑郁倾向',
  SEVERE_ANXIETY: '重度焦虑倾向',
  SLEEP_CRISIS: '严重睡眠障碍',
};

function formatCrisisFlags(flags?: unknown): string {
  if (!flags) return '';
  const flagList = Array.isArray(flags)
    ? flags.map((item) => String(item))
    : typeof flags === 'string'
      ? flags.split(/[,，]\s*/).map((s) => s.trim()).filter(Boolean)
      : [];

  if (flagList.length === 0) return '';
  return flagList.map((flag) => RISK_FACTOR_LABELS[flag] || flag).join('、');
}

export function getMobileNotificationText(notification?: Pick<NotificationDto, 'messageCode' | 'payload'>): string {
  if (!notification || !notification.messageCode) {
    return '';
  }

  const payload = notification.payload ?? {};
  const studentName = typeof payload.studentName === 'string' && payload.studentName ? payload.studentName : '未知学生';
  const initiatorName = typeof payload.initiatorName === 'string' && payload.initiatorName ? payload.initiatorName : '教师';

  switch (notification.messageCode) {
    case 'REFERRAL_INITIATED':
      return `关于 ${studentName} 的新转诊申请已发起，等待后续处理。`;
    case 'REFERRAL_STATUS_CHANGED':
      return `关于 ${studentName} 的转诊申请状态已发生变更，请进入系统查看最新进展。`;
    case 'APPOINTMENT_SCHEDULED':
      return `医生已为 ${studentName} 安排了预约就诊时间。`;
    case 'EVALUATION_COMPLETED':
      return `医生已完成对 ${studentName} 的就诊评估与随访建议。`;
    case 'REFERRAL_SUBMITTED_STUDENT':
      return `由 ${initiatorName} 发起的转诊申请已成功提交。`;
    case 'REFERRAL_SUBMITTED_INITIATOR':
      return `您为 ${studentName} 发起的转诊申请已成功记录，并进入后续评估流程。`;
    case 'REFERRAL_REQUIRES_REVIEW_HC':
      return `由 ${initiatorName} 为 ${studentName} 发起的转诊申请需要您审核。`;
    case 'REFERRAL_CREATED_FOR_STUDENT_TEACHER':
      return `心理咨询师 ${initiatorName} 为您的学生 ${studentName} 发起了转诊申请。`;
    case 'REFERRAL_APPROVED_BY_HC_TEACHER':
    case 'REFERRAL_APPROVED_BY_HC_STUDENT':
      return `转诊中心已审核通过 ${studentName} 的转诊申请，正在等待医院分诊。`;
    case 'REFERRAL_NEEDS_TRIAGE_ADMIN':
      return `有一份关于 ${studentName} 的新转诊申请，请及时分配医生。`;
    case 'REFERRAL_DOCTOR_ASSIGNED_DOCTOR':
      return `您被分配了一份关于 ${studentName} 的转诊申请，请尽快安排就诊时间。`;
    case 'REFERRAL_DOCTOR_ASSIGNED_TEACHER':
    case 'REFERRAL_DOCTOR_ASSIGNED_STUDENT':
    case 'REFERRAL_DOCTOR_ASSIGNED_HC':
      return `${studentName} 的转诊申请已分配医生，正在等待排期。`;
    case 'REFERRAL_SCHEDULED_STUDENT':
    case 'REFERRAL_SCHEDULED_TEACHER':
    case 'REFERRAL_SCHEDULED_HC':
    case 'REFERRAL_SCHEDULED_ADMIN':
      return `医生已为 ${studentName} 安排了就诊时间。`;
    case 'REFERRAL_FEEDBACK_SUBMITTED_HC':
      return `医生已提交 ${studentName} 的就诊反馈，请审核。`;
    case 'REFERRAL_FEEDBACK_SUBMITTED_TEACHER':
    case 'REFERRAL_FEEDBACK_SUBMITTED_ADMIN':
    case 'REFERRAL_FEEDBACK_SUBMITTED_STUDENT':
      return `医生已提交 ${studentName} 的就诊反馈。`;
    case 'REFERRAL_CLOSED_TEACHER':
    case 'REFERRAL_CLOSED_STUDENT':
      return `${studentName} 的转诊流程已完成并关闭。`;
    case 'REFERRAL_REJECTED_TEACHER':
    case 'REFERRAL_REJECTED_STUDENT':
    case 'REFERRAL_REJECTED_HC':
      return `关于 ${studentName} 的转诊申请已被拒绝。`;
    case 'REFERRAL_NEEDS_REASSIGNMENT_ADMIN':
      return `医生要求重新分配 ${studentName} 的转诊申请，请处理。`;
    case 'REFERRAL_RECALLED_HC':
      return `关于 ${studentName} 的转诊申请已被撤回。`;
    case 'ASSESSMENT_HIGH_RISK_ALERT_HC':
    case 'ASSESSMENT_HIGH_RISK_ALERT_TEACHER': {
      const rawFlags = payload.crisisFlags || payload.riskFlags;
      const formattedFlags = formatCrisisFlags(rawFlags);
      const flags = formattedFlags ? `（${formattedFlags}）` : '';
      return `学生 ${studentName} 的心理测评结果触发高危预警${flags}，请及时关注并干预处理。`;
    }
    case 'EXTERNAL_RISK_ALERT_TEACHER': {
      const rawFlags = payload.riskFlags || payload.crisisFlags;
      const formattedFlags = formatCrisisFlags(rawFlags);
      const flags = formattedFlags ? `（${formattedFlags}）` : '';
      return `学生 ${studentName} 在外部追踪中触发中度风险预警${flags}，请及时关注并跟进。`;
    }
    case 'ASSESSMENT_ASSIGNED_STUDENT':
      return '您收到了一项新的心理健康测评任务，请及时前往完成测评。';
    case 'ASSESSMENT_COMPLETED_TEACHER':
      return `您的学生 ${studentName} 已完成心理健康测评。`;
    case 'STUDENT_ASSIGNED_TEACHER': {
      const assignerName = typeof payload.assignerName === 'string' ? payload.assignerName : '';
      const studentNumber = typeof payload.studentNumber === 'string' ? payload.studentNumber : '';
      const studentInfo = studentNumber ? `${studentName}（${studentNumber}）` : studentName;
      return assignerName
        ? `${assignerName} 已将学生 ${studentInfo} 分配给您负责，请关注该学生的健康与学业动态。`
        : `学生 ${studentInfo} 已分配给您负责，请关注该学生的健康与学业动态。`;
    }
    case 'DAILY_LOG_REMINDER': {
      const dayNumber = payload.dayNumber;
      const prefix = dayNumber != null && dayNumber !== '' ? `【试验第${dayNumber}天】` : '';
      return `${prefix}请完成今日每日心情记录（共5道题，约1分钟）`;
    }
    case 'TRIAL_HELP_REQUEST':
      return '您的试验协助请求状态已更新，请前往自主训练页面查看处理进展。';
    default:
      return notification.messageCode.replace(/_/g, ' ');
  }
}

export function getNotificationCategoryMeta(messageCode: string): { label: string; icon: string } {
  if (messageCode === 'DAILY_LOG_REMINDER') {
    return { label: '每日短测提醒', icon: 'edit_calendar' };
  }
  if (messageCode === 'TRIAL_HELP_REQUEST') {
    return { label: '试验协助反馈', icon: 'support_agent' };
  }
  if (messageCode.startsWith('ASSESSMENT_')) {
    return { label: '心理测评通知', icon: 'assignment' };
  }
  if (messageCode.startsWith('REFERRAL_') || messageCode === 'APPOINTMENT_SCHEDULED' || messageCode === 'EVALUATION_COMPLETED') {
    return { label: '医疗转诊进展', icon: 'medical_services' };
  }
  return { label: '系统通知', icon: 'notifications' };
}

export function formatNotificationTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${month}月${day}日 ${hours}:${minutes}`;
}

function toBeijingDateKey(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function isPastNotificationDate(isoString: string, now: Date = new Date()): boolean {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return toBeijingDateKey(date) < toBeijingDateKey(now);
}
