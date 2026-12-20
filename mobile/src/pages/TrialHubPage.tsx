/**
 * Trial Hub Page (Mobile MD3)
 * Central 7-day RCT training roadmap, Daily Short Measure card,
 * onboarding status gate, Day 1/7 BehavioralTaskPlayer & Endpoint QuestionnairePlayerPage launchers,
 * and arm-specific MistTrainingWorkspace / ControlTrainingWorkspace launchers.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  BehavioralTaskTimepoint,
  intakeApi,
  TrialDailyLogDto,
  TrialOnboardingStatusDto,
  TrialPracticeSessionDto,
  TrialTimelineDto,
  TrialTimelinePracticeSlotDto,
} from '../api/intakeApi';
import { OutlinedButton, PrimaryButton, SecondaryButton } from '../components/common/Buttons';
import { GroupedInfoList } from '../components/common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../components/common/GroupedInfoList';
import { BehavioralTaskPlayer } from '../components/trial/BehavioralTaskPlayer';
import { ControlTrainingWorkspace } from '../components/trial/ControlTrainingWorkspace';
import { DailyShortMeasureSheet } from '../components/trial/DailyShortMeasureSheet';
import { MistTrainingWorkspace } from '../components/trial/MistTrainingWorkspace';
import { TrialHelpModal } from '../components/trial/TrialHelpModal';
import { TrialIntroScreen } from '../components/trial/TrialIntroScreen';
import { TrialPostSessionRecoveryModal } from '../components/trial/TrialPostSessionRecoveryModal';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useSnackbar } from '../contexts/SnackbarContext';
import { QuestionnairePlayerPage } from './QuestionnairePlayerPage';

export interface TrialHubPageProps {
  openDailyMeasureOnMount?: boolean;
  onDailyMeasureHandled?: () => void;
  onNavigateToAssessments?: () => void;
  helpModalOpen?: boolean;
  onHelpModalClose?: () => void;
}

const SCALE_TITLES: Record<string, string> = {
  lsas_sr: 'LSAS-SR 社交焦虑量表',
  comm_self_efficacy: '社交沟通自我效能感量表',
  trial_baseline_covariates: '基线背景与既往情况问卷',
  trial_endpoint_feedback: '7 天训练体验与反馈问卷',
};

const ARM_LABELS: Record<string, string> = {
  MIST: 'MIST AI 沟通训练组',
  CONTROL: '标准化书面练习对照组',
};

type SessionState = TrialPracticeSessionDto['state'];

interface PracticeRowState {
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

const isPracticeSessionEnded = (state: SessionState | null | undefined): boolean =>
  state === 'COMPLETED' || state === 'ABANDONED';

const getPracticeRowState = (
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

interface FollowUpRowState {
  statusLabel: string;
  actionLabel: string;
  disabled: boolean;
}

const getFollowUpRowState = ({
  unlocked,
  isPracticeEnded,
  isDone,
}: {
  unlocked: boolean;
  isPracticeEnded: boolean;
  isDone: boolean;
}): FollowUpRowState => {
  if (isDone) {
    return { statusLabel: '已完成', actionLabel: '已完成', disabled: true };
  }
  if (!isPracticeEnded) {
    return { statusLabel: '完成练习后开放', actionLabel: '开始填写', disabled: true };
  }
  return { statusLabel: '待填写', actionLabel: '开始填写', disabled: !unlocked };
};

interface ObservationDayConfig {
  dayNumber: 3 | 5;
  badgeLabel: string;
  title: string;
  description: string;
}

const OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY: Partial<Record<number, ObservationDayConfig>> = {
  2: {
    dayNumber: 3,
    badgeLabel: '日常观察',
    title: '日常生活观察',
    description: '无需训练，按固定时间完成今日简短记录（有无交往机会、是否尝试或回避）。',
  },
  4: {
    dayNumber: 5,
    badgeLabel: '日常观察',
    title: '日常生活观察与支持',
    description: '无需训练，可报告训练困难、申请暂停或联系工作人员。',
  },
};

type ObservationDayStatus = 'upcoming' | 'current' | 'past';

const getObservationDayStatus = (
  currentTrialDay: number,
  observationDay: number
): ObservationDayStatus => {
  if (currentTrialDay < observationDay) return 'upcoming';
  if (currentTrialDay === observationDay) return 'current';
  return 'past';
};

const OBSERVATION_DAY_STATUS_LABELS: Record<Exclude<ObservationDayStatus, 'current'>, string> = {
  upcoming: '届时开放',
  past: '已过观察日',
};

interface ObservationDayCardProps {
  config: ObservationDayConfig;
  currentTrialDay: number;
  isTodayCompleted: boolean;
  onOpenDailyMeasure: () => void;
}

const ObservationDayCard: React.FC<ObservationDayCardProps> = ({
  config,
  currentTrialDay,
  isTodayCompleted,
  onOpenDailyMeasure,
}) => {
  const status = getObservationDayStatus(currentTrialDay, config.dayNumber);
  const isCurrentDay = status === 'current';

  const containerClassName = isCurrentDay
    ? 'rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/35 space-y-2.5'
    : 'rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-2.5';

  return (
    <div className={containerClassName}>
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
              第 {config.dayNumber} 天
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-primary)]">
              {config.badgeLabel}
            </span>
          </div>
          <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
            {config.title}
          </h4>
        </div>
        {status !== 'current' && (
          <span className="text-xs text-[var(--md-sys-color-on-surface-variant)] shrink-0">
            {OBSERVATION_DAY_STATUS_LABELS[status]}
          </span>
        )}
      </div>

      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {config.description}
      </p>

      {isCurrentDay && (
        <div className="pt-1">
          <GroupedInfoList
            rowClassName="bg-[var(--md-sys-color-surface-container)]"
            items={[
              {
                id: `observation-daily-measure-${config.dayNumber}`,
                icon: 'calendar_month',
                label: '今日心情与沟通记录',
                value: isTodayCompleted ? '已完成' : '待填写',
                trailing: (
                  <OutlinedButton
                    label={isTodayCompleted ? '已完成' : '开始填写'}
                    className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                    disabled={isTodayCompleted}
                    onClick={onOpenDailyMeasure}
                  />
                ),
              },
            ]}
          />
        </div>
      )}
    </div>
  );
};

export const TrialHubPage: React.FC<TrialHubPageProps> = ({
  openDailyMeasureOnMount = false,
  onDailyMeasureHandled,
  onNavigateToAssessments,
  helpModalOpen = false,
  onHelpModalClose,
}) => {
  const auth = useOptionalAuth();
  const student = auth?.student ?? null;
  const token = auth?.token ?? null;
  const { showSnackbar } = useSnackbar();

  const [timeline, setTimeline] = useState<TrialTimelineDto | null>(null);
  const [todayMeasure, setTodayMeasure] = useState<TrialDailyLogDto | null>(null);
  const [onboarding, setOnboarding] = useState<TrialOnboardingStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dailyMeasureOpen, setDailyMeasureOpen] = useState(false);
  const [introSlot, setIntroSlot] = useState<TrialTimelinePracticeSlotDto | null>(null);
  const [activeSession, setActiveSession] = useState<TrialPracticeSessionDto | null>(null);
  const [startingSlotDay, setStartingSlotDay] = useState<number | null>(null);
  const [activeBehavioralTimepoint, setActiveBehavioralTimepoint] =
    useState<BehavioralTaskTimepoint | null>(null);
  const [recoverySession, setRecoverySession] = useState<TrialPracticeSessionDto | null>(null);
  const [activeTrialScale, setActiveTrialScale] = useState<{
    scaleCode: string;
    timepoint: 'BASELINE' | 'ENDPOINT' | 'DAY_2' | 'DAY_4' | 'DAY_6';
  } | null>(null);

  const refreshData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [timelineRes, todayRes, onboardingRes] = await Promise.all([
        intakeApi.getTrialTimeline().catch(() => null),
        intakeApi.getTodayDailyMeasure().catch(() => null),
        intakeApi.getOnboardingStatus().catch(() => null),
      ]);
      setTimeline(timelineRes);
      setTodayMeasure(todayRes ?? timelineRes?.todayDailyMeasure ?? null);
      setOnboarding(onboardingRes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '加载训练日程失败';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData, student?.studentNumber, token]);

  useEffect(() => {
    if (openDailyMeasureOnMount) {
      setDailyMeasureOpen(true);
      onDailyMeasureHandled?.();
    }
  }, [openDailyMeasureOnMount, onDailyMeasureHandled]);

  const handleLaunchSlot = (slot: TrialTimelinePracticeSlotDto) => {
    if (!slot.unlocked || startingSlotDay !== null) return;
    if (slot.session?.state === 'ACTIVE' || slot.session?.state === 'SKIPPED') {
      setActiveSession(slot.session);
      return;
    }

    setIntroSlot(slot);
  };

  const handleConfirmStartFromIntro = async (slot: TrialTimelinePracticeSlotDto) => {
    if (startingSlotDay !== null) return;

    setStartingSlotDay(slot.dayNumber);
    try {
      if (slot.session?.state === 'PAUSED') {
        const resumed = await intakeApi.updateTrialSessionState(slot.session.id, {
          action: 'RESUME',
          activeSeconds: slot.session.activeSeconds,
          technicalIssueSeconds: slot.session.technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        });
        setIntroSlot(null);
        setActiveSession(resumed);
        void refreshData();
        return;
      }

      const started = isPracticeSessionEnded(slot.session?.state)
        ? await intakeApi.startTrialSession(slot.dayNumber, slot.practiceNumber, { forceNew: true })
        : await intakeApi.startTrialSession(slot.dayNumber, slot.practiceNumber);
      setIntroSlot(null);
      setActiveSession(started);
      void refreshData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '无法开启本次练习';
      showSnackbar({ message: msg, variant: 'error', icon: 'error' });
    } finally {
      setStartingSlotDay(null);
    }
  };

  const effectiveArm = activeSession?.trialArm ?? timeline?.trialArm ?? onboarding?.trialArm ?? null;
  const activeSlot = activeSession
    ? timeline?.practiceSlots.find(
        (s) =>
          s.dayNumber === activeSession.trialDay &&
          s.practiceNumber === activeSession.practiceNumber
      ) ?? null
    : null;
  const isRandomized = Boolean(timeline?.enrolled || onboarding?.trialArm);
  const isTodayCompleted = todayMeasure?.status === 'COMPLETED';
  const baselineBehavioral = timeline?.behavioralTasks?.find(
    (t) => t.timepoint === 'BASELINE'
  );
  const endpointBehavioral = timeline?.behavioralTasks?.find(
    (t) => t.timepoint === 'ENDPOINT'
  );
  const studyCode = timeline?.studyCode || onboarding?.studyCode || null;
  const showStudyInfo = isRandomized || Boolean(studyCode);
  const studyTitle = effectiveArm ? ARM_LABELS[effectiveArm] || effectiveArm : '尚未分组';
  const studySubtitle = studyCode ? `研究编号：${studyCode}` : '暂无研究编号';

  const baselineItems: GroupedInfoItemProps[] = [];
  if (baselineBehavioral) {
    const isSubmitted = baselineBehavioral.status === 'SUBMITTED';
    baselineItems.push({
      id: 'baselineBehavioral',
      icon: 'assignment',
      label: baselineBehavioral.title,
      value: isSubmitted ? '已完成提交' : '2 轮情境迁移任务',
      trailing: (
        <SecondaryButton
          label="开始任务"
          icon="play_arrow"
          className="h-8 min-h-[32px] px-3 text-xs rounded-full"
          iconSize="16px"
          disabled={isSubmitted || !baselineBehavioral.unlocked}
          onClick={() => setActiveBehavioralTimepoint('BASELINE')}
        />
      ),
    });
  }
  for (const item of timeline?.baselineAssessments ?? []) {
    const isDone = item.status === 'COMPLETED';
    baselineItems.push({
      id: item.scaleCode,
      icon: 'fact_check',
      label: SCALE_TITLES[item.scaleCode] || item.scaleCode,
      value: isDone ? '已完成' : '待填写',
      trailing: (
        <OutlinedButton
          label="开始填写"
          className="h-8 min-h-[32px] px-3 text-xs rounded-full"
          disabled={isDone}
          onClick={() => setActiveTrialScale({ scaleCode: item.scaleCode, timepoint: 'BASELINE' })}
        />
      ),
    });
  }

  const endpointItems: GroupedInfoItemProps[] = [];
  if (endpointBehavioral) {
    const isSubmitted = endpointBehavioral.status === 'SUBMITTED';
    endpointItems.push({
      id: 'endpointBehavioral',
      icon: 'assignment',
      label: endpointBehavioral.title,
      value: isSubmitted ? '已完成提交' : '2 轮情境迁移任务',
      trailing: (
        <SecondaryButton
          label="开始任务"
          icon="play_arrow"
          className="h-8 min-h-[32px] px-3 text-xs rounded-full"
          iconSize="16px"
          disabled={!timeline?.endpointUnlocked || isSubmitted}
          onClick={() => setActiveBehavioralTimepoint('ENDPOINT')}
        />
      ),
    });
  }
  for (const item of timeline?.endpointAssessments ?? []) {
    const isDone = item.status === 'COMPLETED';
    endpointItems.push({
      id: item.scaleCode,
      icon: 'fact_check',
      label: SCALE_TITLES[item.scaleCode] || item.scaleCode,
      value: isDone ? '已完成' : '终点评估问卷',
      trailing: (
        <OutlinedButton
          label="开始填写"
          className="h-8 min-h-[32px] px-3 text-xs rounded-full"
          disabled={!timeline?.endpointUnlocked || isDone}
          onClick={() => setActiveTrialScale({ scaleCode: item.scaleCode, timepoint: 'ENDPOINT' })}
        />
      ),
    });
  }

  return (
    <div className="space-y-4">
      <h2 className="sr-only">自主训练</h2>

      {/* Prominent Daily Short Measure Card */}
      <section
        aria-label="今日每日短测"
        className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/50 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-4 min-w-0">
            <span
              className="material-symbols-outlined text-[22px] text-[var(--md-sys-color-on-surface-variant)] shrink-0"
              aria-hidden="true"
            >
              calendar_month
            </span>
            <div className="space-y-0.5 min-w-0">
              <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                今日心情与沟通记录
              </h4>
              <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                每日短测（共4道题，约30秒）
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {isTodayCompleted ? (
            <OutlinedButton
              label="查看记录"
              className="h-10 min-h-[40px] px-4 text-xs font-medium rounded-full opacity-80"
              onClick={() => setDailyMeasureOpen(true)}
            />
          ) : (
            <PrimaryButton
              label="开始填写"
              icon="edit_note"
              className="h-10 min-h-[40px] px-4 text-xs font-medium rounded-full"
              iconSize="18px"
              onClick={() => setDailyMeasureOpen(true)}
            />
          )}
        </div>
      </section>

      {showStudyInfo && (
        <GroupedInfoList
          items={[
            {
              id: 'studyGroup',
              icon: 'science',
              label: studyTitle,
              value: studySubtitle,
              copyable: Boolean(studyCode),
              copyValue: studyCode ?? undefined,
              copyLabel: '研究编号',
            },
          ]}
        />
      )}

      {/* Loading / Error State */}
      {loading && (
        <div className="py-8 flex flex-col items-center justify-center">
          <md-circular-progress indeterminate />
          <span className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-3">
            正在同步 7 天训练日程...
          </span>
        </div>
      )}

      {!loading && loadError && (
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] space-y-2 text-xs">
          <p>{loadError}</p>
          <OutlinedButton
            label="重新加载"
            icon="refresh"
            className="h-9 min-h-[36px] px-4 text-xs rounded-full"
            onClick={() => void refreshData()}
          />
        </div>
      )}

      {/* Not Yet Randomized Onboarding CTA */}
      {!loading && onboarding && !isRandomized && (
        <section
          aria-label="尚未完成入组引导"
          className="rounded-2xl p-5 bg-[var(--md-sys-color-surface-container-low)] space-y-3"
        >
          {onboarding.status === 'SCREENED_INELIGIBLE' ? (
            <>
              <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                感谢您完成社交焦虑筛查
              </h4>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                您当前的筛查得分未达到本次 7 天强化训练入组阈值，感谢您的热心参与！您仍可在“问卷测评”与“就医转诊”中使用学校心理支持服务。
              </p>
            </>
          ) : (
            <>
              <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                尚未完成入组与随机分组
              </h4>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                请先完成知情同意、LSAS-SR 筛查、基线问卷及第 1 天行为任务，即可随机进入 7 天自主沟通训练日程。
              </p>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/50">
                  知情同意：{onboarding.consentAccepted ? '已完成' : '待完成'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/50">
                  基线问卷：{onboarding.baselineCovariatesCompleted ? '已完成' : '待完成'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/50">
                  第1天任务：{onboarding.day1BehavioralTaskCompleted ? '已完成' : '待完成'}
                </span>
              </div>

              {onNavigateToAssessments ? (
                <PrimaryButton
                  label="前往完成入组流程"
                  icon="arrow_forward"
                  trailingIcon
                  className="h-10 min-h-[40px] px-4 text-xs rounded-full"
                  iconSize="18px"
                  onClick={onNavigateToAssessments}
                />
              ) : (
                <p className="text-xs font-medium text-[var(--md-sys-color-primary)]">
                  请切换至底部“问卷测评”标签页继续完成入组流程。
                </p>
              )}
            </>
          )}
        </section>
      )}

      {/* 7-Day Timeline Roadmap */}
      {!loading && timeline && isRandomized && (
        <section aria-label="7天训练日程路线图" className="space-y-3">
          <div className="px-1 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
              7 天训练日程
            </h3>
            <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              当前第 {timeline.currentTrialDay} 天
            </span>
          </div>

          {/* Day 1 Baseline Card */}
          <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                  第 1 天
                </span>
                <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  基线评估与迁移任务
                </span>
              </div>
            </div>

            {baselineItems.length > 0 && (
              <div className="pt-1">
                <GroupedInfoList
                  rowClassName="bg-[var(--md-sys-color-surface-container)]"
                  items={baselineItems}
                />
              </div>
            )}
          </div>

          {/* Day 2 / Day 4 / Day 6 Practice Cards */}
          {timeline.practiceSlots.map((slot) => {
            const session = slot.session ?? null;
            const sessionState = session?.state ?? null;
            const slotArm = session?.trialArm ?? effectiveArm;
            const isStarting = startingSlotDay === slot.dayNumber;
            const isCurrentDay = timeline.currentTrialDay === slot.dayNumber;
            const isPracticeEnded = isPracticeSessionEnded(sessionState);
            const isRatingsDone = session?.postMood != null && session?.postBurden != null;
            const isPostCheckDone = slot.postSessionAssessment?.status === 'COMPLETED';
            const practiceRow = getPracticeRowState(sessionState, isStarting);
            const ratingsRow = getFollowUpRowState({
              unlocked: slot.unlocked,
              isPracticeEnded,
              isDone: isRatingsDone,
            });
            const postCheckRow = getFollowUpRowState({
              unlocked: slot.unlocked,
              isPracticeEnded,
              isDone: isPostCheckDone,
            });
            const postCheckTimepoint = `DAY_${slot.dayNumber}` as 'DAY_2' | 'DAY_4' | 'DAY_6';

            const slotItems: GroupedInfoItemProps[] = [
              {
                id: `practice-${slot.practiceNumber}`,
                icon: slotArm === 'MIST' ? 'forum' : 'edit_note',
                label: slotArm === 'MIST' ? '情景对话练习' : '标准化书面练习',
                value: practiceRow.statusLabel,
                trailing: (
                  <SecondaryButton
                    label={practiceRow.actionLabel}
                    icon="play_arrow"
                    className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                    iconSize="16px"
                    disabled={isStarting || !slot.unlocked}
                    onClick={() => handleLaunchSlot(slot)}
                  />
                ),
              },
              {
                id: `post-ratings-${slot.practiceNumber}`,
                icon: 'mood',
                label: '练习后感受记录',
                value: ratingsRow.statusLabel,
                trailing: (
                  <OutlinedButton
                    label={ratingsRow.actionLabel}
                    className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                    disabled={ratingsRow.disabled}
                    onClick={() => {
                      if (session) setRecoverySession(session);
                    }}
                  />
                ),
              },
              {
                id: `post-check-${slot.practiceNumber}`,
                icon: 'fact_check',
                label: '干预后即时体验评估',
                value: postCheckRow.statusLabel,
                trailing: (
                  <OutlinedButton
                    label={postCheckRow.actionLabel}
                    className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                    disabled={postCheckRow.disabled}
                    onClick={() =>
                      setActiveTrialScale({
                        scaleCode: 'trial_post_session_check',
                        timepoint: postCheckTimepoint,
                      })
                    }
                  />
                ),
              },
            ];

            const observationDay = OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY[slot.dayNumber];

            return (
              <React.Fragment key={slot.practiceNumber}>
                <div
                  className={`rounded-2xl p-4 space-y-2.5 ${
                    isCurrentDay && slot.unlocked
                      ? 'bg-[var(--md-sys-color-secondary-container)]/35'
                      : 'bg-[var(--md-sys-color-surface-container-low)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                          第 {slot.dayNumber} 天
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-primary)]">
                          {slot.theme}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                        {slot.scenarioTitle}
                      </h4>
                    </div>
                  </div>

                  {session && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      <span>对话 {session.transcript.length} 轮</span>
                      {session.repracticeCount > 0 && (
                        <span>· 再练 {session.repracticeCount} 次</span>
                      )}
                    </div>
                  )}

                  <div className="pt-1">
                    <GroupedInfoList
                      rowClassName="bg-[var(--md-sys-color-surface-container)]"
                      items={slotItems}
                    />
                  </div>
                </div>
                {observationDay && (
                  <ObservationDayCard
                    config={observationDay}
                    currentTrialDay={timeline.currentTrialDay}
                    isTodayCompleted={isTodayCompleted}
                    onOpenDailyMeasure={() => setDailyMeasureOpen(true)}
                  />
                )}
              </React.Fragment>
            );
          })}

          {/* Day 7 Endpoint Card */}
          <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
                  第 7 天
                </span>
                <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  终点行为迁移任务与结项评估
                </span>
              </div>
            </div>

            {endpointItems.length > 0 && (
              <div className="pt-1">
                <GroupedInfoList
                  rowClassName="bg-[var(--md-sys-color-surface-container)]"
                  items={endpointItems}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {/* Daily Short Measure Sheet */}
      <DailyShortMeasureSheet
        open={dailyMeasureOpen}
        measure={todayMeasure}
        onClose={() => setDailyMeasureOpen(false)}
        onSubmitted={(saved) => {
          setTodayMeasure(saved);
          void refreshData();
        }}
      />

      {/* Separated Help Modal */}
      <TrialHelpModal
        open={helpModalOpen}
        trialDay={timeline?.currentTrialDay ?? 1}
        onClose={() => onHelpModalClose?.()}
      />

      {/* Pre-Practice Intro Screen */}
      {introSlot && !activeSession && (
        <TrialIntroScreen
          slot={introSlot}
          isResuming={introSlot.session?.state === 'PAUSED'}
          starting={startingSlotDay === introSlot.dayNumber}
          onStart={() => void handleConfirmStartFromIntro(introSlot)}
          onBack={() => setIntroSlot(null)}
        />
      )}

      {/* Active MIST or Control Workspace */}
      {activeSession && effectiveArm === 'MIST' && (
        <MistTrainingWorkspace
          session={activeSession}
          studentNumber={student?.studentNumber}
          initialPostCheckCompleted={activeSlot?.postSessionAssessment?.status === 'COMPLETED'}
          onBack={() => {
            setActiveSession(null);
            void refreshData();
          }}
          onSessionUpdated={(updated) => setActiveSession(updated)}
        />
      )}

      {activeSession && effectiveArm === 'CONTROL' && (
        <ControlTrainingWorkspace
          session={activeSession}
          studentNumber={student?.studentNumber}
          initialPostCheckCompleted={activeSlot?.postSessionAssessment?.status === 'COMPLETED'}
          onBack={() => {
            setActiveSession(null);
            void refreshData();
          }}
          onSessionUpdated={(updated) => setActiveSession(updated)}
        />
      )}

      {/* Post-Session Feelings Recovery Modal */}
      {recoverySession && (
        <TrialPostSessionRecoveryModal
          session={recoverySession}
          onClose={() => {
            setRecoverySession(null);
            void refreshData();
          }}
          onCompleted={() => {
            setRecoverySession(null);
            void refreshData();
          }}
        />
      )}

      {/* Behavioral Task Overlay */}
      {activeBehavioralTimepoint && (
        <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden">
          <header className="shrink-0 px-4 py-2.5 border-b border-[var(--md-sys-color-outline-variant)]/60 flex items-center gap-2">
            <md-icon-button
              onClick={() => setActiveBehavioralTimepoint(null)}
              aria-label="返回训练中心"
            >
              <md-icon>arrow_back</md-icon>
            </md-icon-button>
            <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
              {activeBehavioralTimepoint === 'BASELINE'
                ? '第 1 天基线行为迁移任务'
                : '第 7 天终点行为迁移任务'}
            </h3>
          </header>
          <main className="flex-1 overflow-y-auto p-4">
            <div className="max-w-md mx-auto">
              <BehavioralTaskPlayer
                timepoint={activeBehavioralTimepoint}
                onComplete={() => {
                  setActiveBehavioralTimepoint(null);
                  void refreshData();
                }}
              />
            </div>
          </main>
        </div>
      )}

      {/* Trial Questionnaire Overlay */}
      {activeTrialScale && (
        <QuestionnairePlayerPage
          scaleCode={activeTrialScale.scaleCode}
          studentNumber={student?.studentNumber || ''}
          trialTimepoint={activeTrialScale.timepoint}
          onClose={(completed) => {
            setActiveTrialScale(null);
            if (completed) {
              void refreshData();
            }
          }}
        />
      )}
    </div>
  );
};
