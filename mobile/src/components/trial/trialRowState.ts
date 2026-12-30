import type { TrialPracticeSessionDto } from '../../api/intakeApi';

export const SCALE_TITLES: Record<string, string> = {
  lsas_sr: 'LSAS-SR 社交焦虑量表',
  comm_self_efficacy: '社交沟通自我效能感量表',
  bfne_12: 'BFNE-12 简版负面评价恐惧量表',
  trial_baseline_covariates: '基线背景与既往情况问卷',
  trial_endpoint_feedback: '7 天训练体验与反馈问卷',
  post_session: '活动后感受记录',
};

export const ARM_LABELS: Record<string, string> = {
  MIST: 'MIST AI 沟通训练组',
  CONTROL: '静态阅读对照组',
};

export type SessionState = TrialPracticeSessionDto['state'];

export interface PracticeRowState {
  statusLabel: string;
  actionLabel: string;
}

const DEFAULT_PRACTICE_ROW_STATE: PracticeRowState = {
  statusLabel: '待开始',
  actionLabel: '开始任务',
};

const PRACTICE_ROW_STATE_BY_SESSION: Partial<Record<SessionState, PracticeRowState>> = {
  PAUSED: { statusLabel: '已暂停', actionLabel: '继续练习' },
  ACTIVE: { statusLabel: '进行中', actionLabel: '继续练习' },
  COMPLETED: { statusLabel: '已完成', actionLabel: '重新练习' },
  ABANDONED: { statusLabel: '已结束', actionLabel: '重新练习' },
};

const READING_ROW_STATE_BY_SESSION: Partial<Record<SessionState, PracticeRowState>> = {
  PAUSED: { statusLabel: '已暂停', actionLabel: '继续阅读' },
  ACTIVE: { statusLabel: '阅读中', actionLabel: '继续阅读' },
  COMPLETED: { statusLabel: '已读完', actionLabel: '再次阅读' },
  ABANDONED: { statusLabel: '已提前结束', actionLabel: '再次阅读' },
};

const DEFAULT_READING_ROW_STATE: PracticeRowState = {
  statusLabel: '待阅读',
  actionLabel: '开始阅读',
};

export const getReadingRowState = (
  state: SessionState | null | undefined,
  isStarting: boolean
): PracticeRowState => {
  const base = state
    ? READING_ROW_STATE_BY_SESSION[state] ?? DEFAULT_READING_ROW_STATE
    : DEFAULT_READING_ROW_STATE;
  if (isStarting) {
    return { ...base, actionLabel: '进入中...' };
  }
  return base;
};

export const isPracticeSessionEnded = (state: SessionState | null | undefined): boolean =>
  state === 'COMPLETED' || state === 'ABANDONED';

export const getPracticeRowState = (
  state: SessionState | null | undefined,
  isStarting: boolean
): PracticeRowState => {
  const base = state
    ? PRACTICE_ROW_STATE_BY_SESSION[state] ?? DEFAULT_PRACTICE_ROW_STATE
    : DEFAULT_PRACTICE_ROW_STATE;
  if (isStarting) {
    return { ...base, actionLabel: '进入中...' };
  }
  return base;
};

export interface FollowUpRowState {
  statusLabel: string;
  actionLabel: string;
  disabled: boolean;
}

export const getFollowUpRowState = ({
  unlocked,
  isPracticeEnded,
  isDone,
  isSkipped = false,
}: {
  unlocked: boolean;
  isPracticeEnded: boolean;
  isDone: boolean;
  isSkipped?: boolean;
}): FollowUpRowState => {
  if (isSkipped) {
    return { statusLabel: '已跳过', actionLabel: '已跳过', disabled: true };
  }
  if (isDone) {
    return { statusLabel: '已完成', actionLabel: '已完成', disabled: true };
  }
  if (!isPracticeEnded) {
    return { statusLabel: '完成练习后开放', actionLabel: '开始填写', disabled: true };
  }
  return { statusLabel: '待填写', actionLabel: '开始填写', disabled: !unlocked };
};

export interface ObservationDayConfig {
  dayNumber: 3 | 5;
  title: string;
}

export const OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY: Partial<Record<number, ObservationDayConfig>> = {
  2: {
    dayNumber: 3,
    title: '日常生活观察',
  },
  4: {
    dayNumber: 5,
    title: '日常生活观察与支持',
  },
};

export type ObservationDayStatus = 'upcoming' | 'current' | 'past';

export const getObservationDayStatus = (
  currentTrialDay: number,
  observationDay: number
): ObservationDayStatus => {
  if (currentTrialDay < observationDay) return 'upcoming';
  if (currentTrialDay === observationDay) return 'current';
  return 'past';
};
