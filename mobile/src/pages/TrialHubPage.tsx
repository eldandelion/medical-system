/**
 * Trial Hub Page (Mobile MD3)
 * Central 7-day RCT training roadmap, Daily Short Measure card,
 * onboarding status gate, Day 1/7 BehavioralTaskPlayer & Endpoint QuestionnairePlayerPage launchers,
 * and arm-specific MistTrainingWorkspace / ControlTrainingWorkspace launchers.
 */

import React, { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import { AnimatePresence, m } from 'motion/react';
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
import { ErrorState, LoadingState } from '../components/common/AsyncStates';
import { TrialHubTabSkeleton } from '../components/common/TabSkeletons';
import { ChunkErrorBoundary } from '../components/common/ChunkErrorBoundary';
import { HeroBannerCard } from '../components/common/HeroBannerCard';
import { GroupedInfoList } from '../components/common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../components/common/GroupedInfoList';
import { SubmissionBlockingOverlay } from '../components/common/SubmissionBlockingOverlay';
import { TrialIntroScreen } from '../components/trial/TrialIntroScreen';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useEverOpened } from '../hooks/useEverOpened';
import { useSubmissionErrorSnackbar } from '../hooks/useSubmissionErrorSnackbar';
import { createIdempotencyKey } from '../utils/idempotency';
import { lazyNamed } from '../utils/lazyWithRetry';

const BehavioralTaskPlayer = lazyNamed(
  () => import('../components/trial/BehavioralTaskPlayer'),
  'BehavioralTaskPlayer',
);
const ControlTrainingWorkspace = lazyNamed(
  () => import('../components/trial/ControlTrainingWorkspace'),
  'ControlTrainingWorkspace',
);
const DailyShortMeasureSheet = lazyNamed(
  () => import('../components/trial/DailyShortMeasureSheet'),
  'DailyShortMeasureSheet',
);
const MistTrainingWorkspace = lazyNamed(
  () => import('../components/trial/MistTrainingWorkspace'),
  'MistTrainingWorkspace',
);
const TrialHelpModal = lazyNamed(
  () => import('../components/trial/TrialHelpModal'),
  'TrialHelpModal',
);
const TrialOnboardingWizard = lazyNamed(
  () => import('../components/trial/TrialOnboardingWizard'),
  'TrialOnboardingWizard',
);
const TrialPostSessionSurveyScreen = lazyNamed(
  () => import('../components/trial/TrialPostSessionFlow'),
  'TrialPostSessionSurveyScreen',
);
const QuestionnairePlayerPage = lazyNamed(
  () => import('./QuestionnairePlayerPage'),
  'QuestionnairePlayerPage',
);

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
  bfne_12: 'BFNE-12 简版负面评价恐惧量表',
  trial_baseline_covariates: '基线背景与既往情况问卷',
  trial_endpoint_feedback: '7 天训练体验与反馈问卷',
  post_session: '活动后感受记录',
};

const ARM_LABELS: Record<string, string> = {
  MIST: 'MIST AI 沟通训练组',
  CONTROL: '静态阅读对照组',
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

const getReadingRowState = (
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

interface ObservationDayConfig {
  dayNumber: 3 | 5;
  title: string;
}

const OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY: Partial<Record<number, ObservationDayConfig>> = {
  2: {
    dayNumber: 3,
    title: '日常生活观察',
  },
  4: {
    dayNumber: 5,
    title: '日常生活观察与支持',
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

interface DaySectionHeaderProps {
  dayNumber: number;
  title: string;
  isCurrentDay: boolean;
}

const DaySectionHeader: React.FC<DaySectionHeaderProps> = ({
  dayNumber,
  title,
  isCurrentDay,
}) => (
  <div className="px-1 flex items-center gap-1.5">
    {isCurrentDay && (
      <span
        aria-hidden="true"
        data-current-day-dot=""
        className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--md-sys-color-tertiary)] shrink-0"
      />
    )}
    <h4
      className={`text-xs font-medium leading-tight ${
        isCurrentDay
          ? 'text-[var(--md-sys-color-on-surface)]'
          : 'text-[var(--md-sys-color-on-surface-variant)]'
      }`}
    >
      第 {dayNumber} 天 · {title}
    </h4>
  </div>
);

interface ObservationDayCardProps {
  config: ObservationDayConfig;
  currentTrialDay: number;
  todayStatus: TrialDailyLogDto['status'] | null;
  onOpenDailyMeasure: () => void;
}

const ObservationDayCard: React.FC<ObservationDayCardProps> = ({
  config,
  currentTrialDay,
  todayStatus,
  onOpenDailyMeasure,
}) => {
  const status = getObservationDayStatus(currentTrialDay, config.dayNumber);
  const isCurrentDay = status === 'current';
  const isCompleted = todayStatus === 'COMPLETED';
  const isSkipped = todayStatus === 'SKIPPED';

  return (
    <div data-trial-day={config.dayNumber} className="space-y-1.5">
      <DaySectionHeader
        dayNumber={config.dayNumber}
        title={config.title}
        isCurrentDay={isCurrentDay}
      />

      <GroupedInfoList
        fallbackText=""
        items={[
          {
            id: `observation-daily-measure-${config.dayNumber}`,
            icon: 'calendar_month',
            label: '今日心情与沟通记录',
            value: isCurrentDay
              ? isSkipped
                ? '已跳过'
                : isCompleted
                  ? '已完成'
                  : '待填写'
              : '',
            trailing: (
              <OutlinedButton
                label={
                  isCurrentDay && isSkipped
                    ? '查看记录'
                    : isCurrentDay && isCompleted
                      ? '已完成'
                      : '开始填写'
                }
                size="sm"
                disabled={!isCurrentDay || isCompleted}
                onClick={onOpenDailyMeasure}
              />
            ),
          },
        ]}
      />
    </div>
  );
};

export const TrialHubPage: React.FC<TrialHubPageProps> = ({
  openDailyMeasureOnMount = false,
  onDailyMeasureHandled,
  helpModalOpen = false,
  onHelpModalClose,
}) => {
  const auth = useOptionalAuth();
  const student = auth?.student ?? null;
  const token = auth?.token ?? null;
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const latestConfirmStartRef = useRef<(slot: TrialTimelinePracticeSlotDto) => Promise<void>>(
    async () => {}
  );

  const [timeline, setTimeline] = useState<TrialTimelineDto | null>(null);
  const [todayMeasure, setTodayMeasure] = useState<TrialDailyLogDto | null>(null);
  const [onboarding, setOnboarding] = useState<TrialOnboardingStatusDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dailyMeasureOpen, setDailyMeasureOpen] = useState(false);
  const dailyMeasureEverOpened = useEverOpened(dailyMeasureOpen);
  const helpModalEverOpened = useEverOpened(helpModalOpen);
  const [introSlot, setIntroSlot] = useState<TrialTimelinePracticeSlotDto | null>(null);
  const [activeSession, setActiveSession] = useState<TrialPracticeSessionDto | null>(null);
  const [startingSlotDay, setStartingSlotDay] = useState<number | null>(null);
  const [activeBehavioralTimepoint, setActiveBehavioralTimepoint] =
    useState<BehavioralTaskTimepoint | null>(null);
  const [activePostSessionDay, setActivePostSessionDay] = useState<number | null>(null);
  const [activeTrialScale, setActiveTrialScale] = useState<{
    scaleCode: string;
    timepoint: 'BASELINE' | 'ENDPOINT' | 'DAY_2' | 'DAY_4' | 'DAY_6';
  } | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const wizardEverOpened = useEverOpened(wizardOpen);

  const refreshData = useCallback(async () => {
    const isNotFound = (err: unknown): boolean =>
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      (err as { status?: unknown }).status === 404;

    setLoading(true);
    setLoadError(null);
    try {
      const [timelineRes, todayRes, onboardingRes] = await Promise.all([
        intakeApi.getTrialTimeline().catch((err: unknown) => {
          if (isNotFound(err)) return null;
          throw err;
        }),
        intakeApi.getTodayDailyMeasure().catch((err: unknown) => {
          const status =
            typeof err === 'object' && err !== null && 'status' in err
              ? (err as { status?: unknown }).status
              : undefined;
          if (status === 404) return null;
          if (status === 401 || status === 403) throw err;
          console.warn('Failed to fetch today daily measure:', err);
          return null;
        }),
        intakeApi.getOnboardingStatus().catch((err: unknown) => {
          if (isNotFound(err)) return null;
          throw err;
        }),
      ]);
      if (onboardingRes?.trialArm && !timelineRes) {
        setLoadError('加载训练日程失败，请重试');
        setTimeline(null);
        setOnboarding(onboardingRes);
        setTodayMeasure(todayRes ?? null);
        return;
      }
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

  const isDailyMeasureUnavailable =
    timeline?.dailyMeasureAvailable === false && !todayMeasure;

  useEffect(() => {
    if (openDailyMeasureOnMount && !loading) {
      if (!isDailyMeasureUnavailable) {
        setDailyMeasureOpen(true);
      }
      onDailyMeasureHandled?.();
    }
  }, [openDailyMeasureOnMount, loading, isDailyMeasureUnavailable, onDailyMeasureHandled]);

  const handleLaunchSlot = (slot: TrialTimelinePracticeSlotDto) => {
    if (!slot.unlocked || startingSlotDay !== null) return;
    const isControlArm =
      (slot.session?.trialArm ?? timeline?.trialArm ?? onboarding?.trialArm) === 'CONTROL';
    if (!isControlArm && (slot.session?.state === 'ACTIVE' || slot.session?.state === 'SKIPPED')) {
      setActiveSession(slot.session);
      return;
    }

    setIntroSlot(slot);
  };

  const handleConfirmStartFromIntro = async (slot: TrialTimelinePracticeSlotDto) => {
    if (startingSlotDay !== null) return;

    clearSubmitError();
    setStartingSlotDay(slot.dayNumber);
    try {
      const isControlArm =
        (slot.session?.trialArm ?? timeline?.trialArm ?? onboarding?.trialArm) === 'CONTROL';
      if (isControlArm && (slot.session?.state === 'ACTIVE' || slot.session?.state === 'SKIPPED')) {
        setIntroSlot(null);
        setActiveSession(slot.session);
        return;
      }

      if (slot.session?.state === 'PAUSED') {
        const resumed = isControlArm
          ? await intakeApi.recordReadingEvent(slot.session.id, {
              eventId: createIdempotencyKey(),
              eventType: 'RESUME',
              visibleSec: slot.session.readingSession?.visibleSeconds ?? slot.session.activeSeconds,
              pauseSec: slot.session.readingSession?.pauseSeconds ?? 0,
              waitSec: slot.session.readingSession?.waitSeconds ?? slot.session.technicalIssueSeconds,
              clientEventAt: new Date().toISOString(),
            })
          : await intakeApi.updateTrialSessionState(slot.session.id, {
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
      showSubmitError(msg, () => {
        void latestConfirmStartRef.current(slot);
      });
    } finally {
      setStartingSlotDay(null);
    }
  };
  latestConfirmStartRef.current = handleConfirmStartFromIntro;

  const effectiveArm = activeSession?.trialArm ?? timeline?.trialArm ?? onboarding?.trialArm ?? null;
  const activeSlot = activeSession
    ? timeline?.practiceSlots.find(
        (s) =>
          s.dayNumber === activeSession.trialDay &&
          s.practiceNumber === activeSession.practiceNumber
      ) ?? null
    : null;
  const isRandomized = Boolean(timeline?.enrolled || onboarding?.trialArm);
  const todayStatus = todayMeasure?.status ?? null;
  const isTodayCompleted = todayStatus === 'COMPLETED';
  const isTodaySkipped = todayStatus === 'SKIPPED';
  const baselineBehavioral = timeline?.behavioralTasks?.find(
    (t) => t.timepoint === 'BASELINE'
  );
  const endpointBehavioral = timeline?.behavioralTasks?.find(
    (t) => t.timepoint === 'ENDPOINT'
  );
  const studyCode = timeline?.studyCode || onboarding?.studyCode || null;
  const showStudyInfo = isRandomized;
  const studyTitle = effectiveArm ? ARM_LABELS[effectiveArm] || effectiveArm : '尚未分组';
  const studySubtitle = studyCode ? `研究编号：${studyCode}` : '暂无研究编号';

  const onboardingItems: GroupedInfoItemProps[] = onboarding
    ? [
        {
          id: 'consent',
          icon: 'fact_check',
          label: '知情同意与筛查',
          value: onboarding.consentAccepted ? '已完成' : '待完成',
          trailing: onboarding.consentAccepted ? (
            <OutlinedButton
              label="已完成"
              size="sm"
              disabled
            />
          ) : (
            <PrimaryButton
              label="去完成"
              size="sm"
              onClick={() => setWizardOpen(true)}
            />
          ),
        },
        {
          id: 'baseline',
          icon: 'assignment',
          label: '基线问卷',
          value: onboarding.baselineCovariatesCompleted ? '已完成' : '待完成',
          trailing: onboarding.baselineCovariatesCompleted ? (
            <OutlinedButton
              label="已完成"
              size="sm"
              disabled
            />
          ) : (
            <PrimaryButton
              label="去完成"
              size="sm"
              onClick={() => setWizardOpen(true)}
            />
          ),
        },
        {
          id: 'day1Behavioral',
          icon: 'record_voice_over',
          label: '第 1 天行为任务',
          value: onboarding.day1BehavioralTaskCompleted ? '已完成' : '待完成',
          trailing: onboarding.day1BehavioralTaskCompleted ? (
            <OutlinedButton
              label="已完成"
              size="sm"
              disabled
            />
          ) : (
            <PrimaryButton
              label="去完成"
              size="sm"
              onClick={() => setActiveBehavioralTimepoint('BASELINE')}
            />
          ),
        },
      ]
    : [];

  const baselineItems: GroupedInfoItemProps[] = [];
  if (baselineBehavioral) {
    const isSubmitted = baselineBehavioral.status === 'SUBMITTED';
    baselineItems.push({
      id: 'baselineBehavioral',
      icon: 'assignment',
      label: baselineBehavioral.title,
      value: isSubmitted ? '已完成提交' : '2 轮情境迁移任务',
      trailing: isSubmitted ? (
        <OutlinedButton
          label="已完成"
          size="sm"
          disabled
        />
      ) : (
        <SecondaryButton
          label="开始任务"
          icon="play_arrow"
          size="sm"
          iconSize="16px"
          disabled={!baselineBehavioral.unlocked}
          onClick={() => setActiveBehavioralTimepoint('BASELINE')}
        />
      ),
    });
  }
  for (const item of timeline?.baselineAssessments ?? []) {
    const isDone = item.status === 'COMPLETED';
    const isSkipped = item.status === 'SKIPPED';
    baselineItems.push({
      id: item.scaleCode,
      icon: 'fact_check',
      label: SCALE_TITLES[item.scaleCode] || item.scaleCode,
      value: isSkipped ? '已跳过' : isDone ? '已完成' : '待填写',
      trailing: (
        <OutlinedButton
          label={isSkipped ? '已跳过' : isDone ? '已完成' : '开始填写'}
          size="sm"
          disabled={isDone || isSkipped}
          onClick={() => setActiveTrialScale({ scaleCode: item.scaleCode, timepoint: 'BASELINE' })}
        />
      ),
    });
  }

  const endpointItems: GroupedInfoItemProps[] = [];
  const endpointLsasItem = (timeline?.endpointAssessments ?? []).find(
    (a) => a.scaleCode === 'lsas_sr'
  );
  const endpointLsasDone =
    endpointLsasItem?.status === 'COMPLETED' || endpointLsasItem?.status === 'SKIPPED';
  const endpointBehavioralLocked = !timeline?.endpointUnlocked || !endpointLsasDone;
  const endpointBehavioralItem: GroupedInfoItemProps | null = endpointBehavioral
    ? {
        id: 'endpointBehavioral',
        icon: 'assignment',
        label: endpointBehavioral.title,
        value:
          endpointBehavioral.status === 'SUBMITTED'
            ? '已完成提交'
            : timeline?.endpointUnlocked && !endpointLsasDone
            ? '请先完成 LSAS-SR 量表'
            : '2 轮情境迁移任务',
        trailing:
          endpointBehavioral.status === 'SUBMITTED' ? (
            <OutlinedButton
              label="查看记录"
              icon="visibility"
              size="sm"
              iconSize="16px"
              disabled={!timeline?.endpointUnlocked}
              onClick={() => setActiveBehavioralTimepoint('ENDPOINT')}
            />
          ) : (
            <SecondaryButton
              label="开始任务"
              icon="play_arrow"
              size="sm"
              iconSize="16px"
              disabled={endpointBehavioralLocked}
              onClick={() => setActiveBehavioralTimepoint('ENDPOINT')}
            />
          ),
      }
    : null;
  let endpointBehavioralInserted = false;
  for (const item of timeline?.endpointAssessments ?? []) {
    if (
      endpointBehavioralItem &&
      !endpointBehavioralInserted &&
      item.scaleCode === 'trial_endpoint_feedback'
    ) {
      endpointItems.push(endpointBehavioralItem);
      endpointBehavioralInserted = true;
    }
    const isDone = item.status === 'COMPLETED';
    const isSkipped = item.status === 'SKIPPED';
    endpointItems.push({
      id: item.scaleCode,
      icon: 'fact_check',
      label: SCALE_TITLES[item.scaleCode] || item.scaleCode,
      value: isSkipped ? '已跳过' : isDone ? '已完成' : '终点评估问卷',
      trailing: (
        <OutlinedButton
          label={isSkipped ? '已跳过' : isDone ? '已完成' : '开始填写'}
          size="sm"
          disabled={!timeline?.endpointUnlocked || isDone || isSkipped}
          onClick={() => setActiveTrialScale({ scaleCode: item.scaleCode, timepoint: 'ENDPOINT' })}
        />
      ),
    });
  }
  if (endpointBehavioralItem && !endpointBehavioralInserted) {
    endpointItems.push(endpointBehavioralItem);
  }

  return (
    <div className="space-y-4">
      <h2 className="sr-only">自主训练</h2>

      {/* Prominent Daily Short Measure Card */}
      {!loading && isRandomized && (
        <HeroBannerCard
          ariaLabel="今日每日短测"
          headingAs="h4"
          titleClassName="text-balance text-2xl leading-8 font-normal text-[var(--md-sys-color-on-surface)]"
          title="今日心情与沟通记录"
          subtitle={
            <>
              <span>
                {isDailyMeasureUnavailable
                  ? '当前不在第 1–7 天每日记录窗口内'
                  : '每日短测（共5道题，约1分钟）'}
              </span>
              {isTodaySkipped && <span className="font-medium shrink-0">已跳过</span>}
            </>
          }
          actionClassName="flex flex-wrap items-center justify-end gap-2"
          action={
            isTodayCompleted || isTodaySkipped ? (
              <OutlinedButton
                label="查看记录"
                className="h-10 min-h-[40px] px-4 text-xs font-medium rounded-full"
                onClick={() => setDailyMeasureOpen(true)}
              />
            ) : isDailyMeasureUnavailable ? (
              <OutlinedButton
                label="暂不可用"
                className="h-10 min-h-[40px] px-4 text-xs font-medium rounded-full"
                disabled
              />
            ) : (
              <PrimaryButton
                label="开始填写"
                icon="edit_note"
                className="h-10 min-h-[40px] px-4 text-xs font-medium rounded-full"
                iconSize="18px"
                onClick={() => setDailyMeasureOpen(true)}
              />
            )
          }
        />
      )}

      {!loading && showStudyInfo && (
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
      {loading && <TrialHubTabSkeleton />}

      {!loading && loadError && (
        <ErrorState
          message={loadError}
          onRetry={() => void refreshData()}
          retryVariant="outlined"
          className="rounded-2xl p-4 text-xs"
        />
      )}

      {!loading && !loadError && !isRandomized && !onboarding && (
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)] space-y-2 text-xs">
          <p>暂未获取到入组状态，请检查网络后重试。</p>
          <OutlinedButton
            label="重新加载"
            icon="refresh"
            className="min-h-[44px] px-4 text-xs rounded-full"
            onClick={() => void refreshData()}
          />
        </div>
      )}

      {/* Not Yet Randomized Onboarding CTA */}
      {!loading && onboarding && !isRandomized && (
        <section aria-label="尚未完成入组引导" className="space-y-3">
          {onboarding.status === 'SCREENED_INELIGIBLE' ? (
            <>
              <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
                感谢您完成社交焦虑筛查
              </h3>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                您当前的筛查得分未达到本次 7 天强化训练入组阈值，感谢您的热心参与！您仍可在“问卷测评”与“就医转诊”中使用学校心理支持服务。
              </p>
            </>
          ) : (
            <>
              <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
                尚未完成入组与随机分组
              </h3>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                请先完成知情同意、LSAS-SR 筛查、基线问卷及第 1 天行为任务，即可随机进入 7 天自主沟通训练日程。
              </p>

              <GroupedInfoList items={onboardingItems} />
            </>
          )}
        </section>
      )}

      {/* 7-Day Timeline Roadmap */}
      {!loading && timeline && isRandomized && (
        <section aria-label="7天训练日程路线图" className="space-y-6">
          <div className="px-1 flex items-center justify-between">
            <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
              7 天训练日程
            </h3>
            <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              当前第 {timeline.currentTrialDay} 天
            </span>
          </div>

          {/* Day 1 Baseline Card */}
          <div data-trial-day={1} className="space-y-1.5">
            <DaySectionHeader
              dayNumber={1}
              title="基线评估与迁移任务"
              isCurrentDay={timeline.currentTrialDay === 1}
            />

            {baselineItems.length > 0 && (
              <GroupedInfoList
                items={baselineItems}
              />
            )}
          </div>

          {/* Day 2 / Day 4 / Day 6 Practice Cards */}
          {timeline.practiceSlots.map((slot) => {
            const session = slot.session ?? null;
            const sessionState = session?.state ?? null;
            const slotArm = session?.trialArm ?? effectiveArm;
            const isStarting = startingSlotDay === slot.dayNumber;
            const isPracticeEnded = isPracticeSessionEnded(sessionState);
            const isReadingSlot = slotArm === 'CONTROL' || slot.readingSlot != null;
            const isPostCheckDone = slot.postSessionAssessment?.status === 'COMPLETED';
            const isPostCheckSkipped = slot.postSessionAssessment?.status === 'SKIPPED';
            const practiceRow = isReadingSlot
              ? getReadingRowState(sessionState, isStarting)
              : getPracticeRowState(sessionState, isStarting);
            const postCheckRow = getFollowUpRowState({
              unlocked: slot.unlocked,
              isPracticeEnded,
              isDone: isPostCheckDone,
              isSkipped: isPostCheckSkipped,
            });

            const slotItems: GroupedInfoItemProps[] = isReadingSlot
              ? [
                  {
                    id: `practice-${slot.practiceNumber}`,
                    icon: 'menu_book',
                    label: '阅读材料',
                    value: practiceRow.statusLabel,
                    trailing: (
                      <SecondaryButton
                        label={practiceRow.actionLabel}
                        icon="play_arrow"
                        size="sm"
                        iconSize="16px"
                        disabled={isStarting || !slot.unlocked}
                        onClick={() => handleLaunchSlot(slot)}
                      />
                    ),
                  },
                  {
                    id: `post-session-${slot.practiceNumber}`,
                    icon: 'mood',
                    label: '活动后感受记录',
                    value: postCheckRow.statusLabel,
                    trailing: (
                      <OutlinedButton
                        label={postCheckRow.actionLabel}
                        size="sm"
                        disabled={postCheckRow.disabled}
                        onClick={() => setActivePostSessionDay(slot.dayNumber)}
                      />
                    ),
                  },
                ]
              : [
                  {
                    id: `practice-${slot.practiceNumber}`,
                    icon: 'forum',
                    label: '情景对话练习',
                    value: practiceRow.statusLabel,
                    trailing: (
                      <SecondaryButton
                        label={practiceRow.actionLabel}
                        icon="play_arrow"
                        size="sm"
                        iconSize="16px"
                        disabled={isStarting || !slot.unlocked}
                        onClick={() => handleLaunchSlot(slot)}
                      />
                    ),
                  },
                  {
                    id: `post-session-${slot.practiceNumber}`,
                    icon: 'mood',
                    label: '活动后感受记录',
                    value: postCheckRow.statusLabel,
                    trailing: (
                      <OutlinedButton
                        label={postCheckRow.actionLabel}
                        size="sm"
                        disabled={postCheckRow.disabled}
                        onClick={() => setActivePostSessionDay(slot.dayNumber)}
                      />
                    ),
                  },
                ];

            const observationDay = OBSERVATION_DAYS_BY_AFTER_PRACTICE_DAY[slot.dayNumber];

            return (
              <React.Fragment key={slot.practiceNumber}>
                <div data-trial-day={slot.dayNumber} className="space-y-1.5">
                  <DaySectionHeader
                    dayNumber={slot.dayNumber}
                    title={slot.scenarioTitle}
                    isCurrentDay={timeline.currentTrialDay === slot.dayNumber}
                  />

                  <GroupedInfoList
                    items={slotItems}
                  />
                </div>
                {observationDay && (
                  <ObservationDayCard
                    config={observationDay}
                    currentTrialDay={timeline.currentTrialDay}
                    todayStatus={todayStatus}
                    onOpenDailyMeasure={() => setDailyMeasureOpen(true)}
                  />
                )}
              </React.Fragment>
            );
          })}

          {/* Day 7 Endpoint Card */}
          <div data-trial-day={7} className="space-y-1.5">
            <DaySectionHeader
              dayNumber={7}
              title="终点行为迁移任务与结项评估"
              isCurrentDay={timeline.currentTrialDay === 7}
            />

            {endpointItems.length > 0 && (
              <GroupedInfoList
                items={endpointItems}
              />
            )}
          </div>
        </section>
      )}

      {/* Daily Short Measure Sheet */}
      {dailyMeasureEverOpened && (
        <ChunkErrorBoundary fallbackMessage="每日短测加载失败，请重试">
          <Suspense fallback={null}>
            <DailyShortMeasureSheet
              open={dailyMeasureOpen}
              measure={todayMeasure}
              onClose={() => setDailyMeasureOpen(false)}
              onSubmitted={(saved) => {
                setTodayMeasure(saved);
                void refreshData();
              }}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {/* Separated Help Modal */}
      {helpModalEverOpened && (
        <ChunkErrorBoundary fallbackMessage="求助页面加载失败，请重试">
          <Suspense fallback={null}>
            <TrialHelpModal
              open={helpModalOpen}
              trialDay={timeline?.currentTrialDay ?? 1}
              onClose={() => onHelpModalClose?.()}
              onWithdrawn={() => void refreshData()}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      {/* Pre-Practice Intro Screen */}
      <AnimatePresence>
        {introSlot && !activeSession && (
          <m.div
            key="trial-intro"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50"
          >
            <ChunkErrorBoundary
              fallbackMessage="练习说明加载失败，请重试"
              onReset={() => setIntroSlot(null)}
            >
              <TrialIntroScreen
                slot={introSlot}
                isResuming={introSlot.session?.state === 'PAUSED'}
                starting={startingSlotDay === introSlot.dayNumber}
                onStart={() => void handleConfirmStartFromIntro(introSlot)}
                onBack={() => setIntroSlot(null)}
              />
            </ChunkErrorBoundary>
          </m.div>
        )}
      </AnimatePresence>

      {/* Active MIST or Control Workspace */}
      <AnimatePresence>
        {activeSession && effectiveArm === 'MIST' && (
          <m.div
            key="mist-workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50"
          >
            <ChunkErrorBoundary fallbackMessage="训练页面加载失败，请重试">
              <Suspense
                fallback={
                  <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                    <LoadingState message="正在加载训练页面..." />
                  </div>
                }
              >
                <MistTrainingWorkspace
                  session={activeSession}
                  studentNumber={student?.studentNumber}
                  fixedChecklist={
                    activeSlot?.fixedChecklist?.length
                      ? activeSlot.fixedChecklist
                      : activeSlot?.session?.controlScript?.fixedChecklist
                  }
                  initialPostCheckCompleted={
                    activeSlot?.postSessionAssessment?.status === 'COMPLETED' ||
                    activeSlot?.postSessionAssessment?.status === 'SKIPPED'
                  }
                  onBack={() => {
                    setActiveSession(null);
                    void refreshData();
                  }}
                  onSessionUpdated={(updated) => setActiveSession(updated)}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </m.div>
        )}

        {activeSession && effectiveArm === 'CONTROL' && (
          <m.div
            key="control-workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50"
          >
            <ChunkErrorBoundary fallbackMessage="阅读页面加载失败，请重试">
              <Suspense
                fallback={
                  <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                    <LoadingState message="正在加载阅读页面..." />
                  </div>
                }
              >
                <ControlTrainingWorkspace
                  session={activeSession}
                  studentNumber={student?.studentNumber}
                  initialPostCheckCompleted={
                    activeSlot?.postSessionAssessment?.status === 'COMPLETED' ||
                    activeSlot?.postSessionAssessment?.status === 'SKIPPED'
                  }
                  onBack={() => {
                    setActiveSession(null);
                    void refreshData();
                  }}
                  onSessionUpdated={(updated) => setActiveSession(updated)}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </m.div>
        )}
      </AnimatePresence>

      {/* Unified Post-Session Survey Overlay */}
      <AnimatePresence>
        {activePostSessionDay !== null && (
          <m.div
            key="post-session-survey"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
          >
            <ChunkErrorBoundary fallbackMessage="活动后问卷加载失败，请重试">
              <Suspense fallback={<LoadingState message="正在加载问卷..." className="py-16" />}>
                <TrialPostSessionSurveyScreen
                  trialDay={activePostSessionDay}
                  onCancel={() => setActivePostSessionDay(null)}
                  onComplete={() => {
                    setActivePostSessionDay(null);
                    void refreshData();
                  }}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </m.div>
        )}
      </AnimatePresence>

      {/* Behavioral Task Overlay */}
      <AnimatePresence>
        {activeBehavioralTimepoint && (
          <m.div
            key="behavioral-task"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50"
          >
            <ChunkErrorBoundary fallbackMessage="行为任务加载失败，请重试">
              <Suspense
                fallback={
                  <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                    <LoadingState message="正在加载行为任务..." />
                  </div>
                }
              >
                <BehavioralTaskPlayer
                  timepoint={activeBehavioralTimepoint}
                  onBack={() => setActiveBehavioralTimepoint(null)}
                  onComplete={() => {
                    setActiveBehavioralTimepoint(null);
                    void refreshData();
                  }}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </m.div>
        )}
      </AnimatePresence>

      {/* Trial Questionnaire Overlay */}
      <AnimatePresence>
        {activeTrialScale && (
          <m.div
            key="trial-scale"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50"
          >
            <ChunkErrorBoundary fallbackMessage="问卷加载失败，请重试">
              <Suspense
                fallback={
                  <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                    <LoadingState message="正在加载问卷..." />
                  </div>
                }
              >
                <QuestionnairePlayerPage
                  key={`${activeTrialScale.scaleCode}_${activeTrialScale.timepoint}`}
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
              </Suspense>
            </ChunkErrorBoundary>
          </m.div>
        )}
      </AnimatePresence>

      {/* Onboarding Wizard Overlay */}
      {wizardEverOpened && (
        <ChunkErrorBoundary fallbackMessage="引导流程加载失败，请重试">
          <Suspense fallback={null}>
            <TrialOnboardingWizard
              open={wizardOpen}
              studentNumber={student?.studentNumber || ''}
              initialStatus={onboarding}
              onClose={() => {
                setWizardOpen(false);
                void refreshData();
              }}
              onStatusChange={(next) => setOnboarding(next)}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      <SubmissionBlockingOverlay open={startingSlotDay !== null} />
    </div>
  );
};
