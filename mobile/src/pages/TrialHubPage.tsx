/**
 * Trial Hub Page (Mobile MD3)
 * Central 7-day RCT training roadmap, Daily Short Measure card,
 * onboarding status gate, Day 1/7 BehavioralTaskPlayer & Endpoint QuestionnairePlayerPage launchers,
 * and arm-specific MistTrainingWorkspace / ControlTrainingWorkspace launchers.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BehavioralTaskTimepoint,
  intakeApi,
  TrialDailyLogDto,
  TrialOnboardingStatusDto,
  TrialPracticeSessionDto,
  TrialTimelineDto,
  TrialTimelinePracticeSlotDto,
} from '../api/intakeApi';
import { OutlinedButton, PrimaryButton } from '../components/common/Buttons';
import { ErrorState } from '../components/common/AsyncStates';
import { TrialHubTabSkeleton } from '../components/common/TabSkeletons';
import { HeroBannerCard } from '../components/common/HeroBannerCard';
import { GroupedInfoList } from '../components/common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../components/common/GroupedInfoList';
import { ARM_LABELS, isPracticeSessionEnded } from '../components/trial/trialRowState';
import { TrialTimelineSection } from '../components/trial/TrialTimelineSection';
import { TrialOverlayHost } from '../components/trial/TrialOverlayHost';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useEverOpened } from '../hooks/useEverOpened';
import { useSubmissionErrorSnackbar } from '../hooks/useSubmissionErrorSnackbar';
import { createIdempotencyKey } from '../utils/idempotency';

export interface TrialHubPageProps {
  openDailyMeasureOnMount?: boolean;
  onDailyMeasureHandled?: () => void;
  onNavigateToAssessments?: () => void;
  helpModalOpen?: boolean;
  onHelpModalClose?: () => void;
}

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
            <OutlinedButton label="已完成" size="sm" disabled />
          ) : (
            <PrimaryButton label="去完成" size="sm" onClick={() => setWizardOpen(true)} />
          ),
        },
        {
          id: 'baseline',
          icon: 'assignment',
          label: '基线问卷',
          value: onboarding.baselineCovariatesCompleted ? '已完成' : '待完成',
          trailing: onboarding.baselineCovariatesCompleted ? (
            <OutlinedButton label="已完成" size="sm" disabled />
          ) : (
            <PrimaryButton label="去完成" size="sm" onClick={() => setWizardOpen(true)} />
          ),
        },
        {
          id: 'day1Behavioral',
          icon: 'record_voice_over',
          label: '第 1 天行为任务',
          value: onboarding.day1BehavioralTaskCompleted ? '已完成' : '待完成',
          trailing: onboarding.day1BehavioralTaskCompleted ? (
            <OutlinedButton label="已完成" size="sm" disabled />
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
        <TrialTimelineSection
          timeline={timeline}
          effectiveArm={effectiveArm}
          startingSlotDay={startingSlotDay}
          todayStatus={todayStatus}
          onLaunchSlot={handleLaunchSlot}
          onOpenDailyMeasure={() => setDailyMeasureOpen(true)}
          onOpenPostSession={(dayNumber) => setActivePostSessionDay(dayNumber)}
          onOpenBehavioralTask={(timepoint) => setActiveBehavioralTimepoint(timepoint)}
          onOpenTrialScale={(scale) => setActiveTrialScale(scale)}
        />
      )}

      <TrialOverlayHost
        studentNumber={student?.studentNumber}
        timeline={timeline}
        onboarding={onboarding}
        todayMeasure={todayMeasure}
        effectiveArm={effectiveArm}
        activeSlot={activeSlot}
        dailyMeasureOpen={dailyMeasureOpen}
        dailyMeasureEverOpened={dailyMeasureEverOpened}
        onDailyMeasureClose={() => setDailyMeasureOpen(false)}
        onDailyMeasureSubmitted={(saved) => {
          setTodayMeasure(saved);
          void refreshData();
        }}
        helpModalOpen={helpModalOpen}
        helpModalEverOpened={helpModalEverOpened}
        onHelpModalClose={onHelpModalClose}
        introSlot={introSlot}
        startingSlotDay={startingSlotDay}
        onConfirmStartFromIntro={(slot) => void handleConfirmStartFromIntro(slot)}
        onCloseIntro={() => setIntroSlot(null)}
        activeSession={activeSession}
        onSessionUpdated={(updated) => setActiveSession(updated)}
        onCloseSession={() => {
          setActiveSession(null);
          void refreshData();
        }}
        activePostSessionDay={activePostSessionDay}
        onClosePostSession={() => setActivePostSessionDay(null)}
        onCompletePostSession={() => {
          setActivePostSessionDay(null);
          void refreshData();
        }}
        activeBehavioralTimepoint={activeBehavioralTimepoint}
        onCloseBehavioralTask={() => setActiveBehavioralTimepoint(null)}
        onCompleteBehavioralTask={() => {
          setActiveBehavioralTimepoint(null);
          void refreshData();
        }}
        activeTrialScale={activeTrialScale}
        onCloseTrialScale={(completed) => {
          setActiveTrialScale(null);
          if (completed) {
            void refreshData();
          }
        }}
        wizardOpen={wizardOpen}
        wizardEverOpened={wizardEverOpened}
        onCloseWizard={() => {
          setWizardOpen(false);
          void refreshData();
        }}
        onOnboardingStatusChange={(next) => setOnboarding(next)}
        onRefresh={() => void refreshData()}
      />
    </div>
  );
};
