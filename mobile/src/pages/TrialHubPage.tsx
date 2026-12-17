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
  TrialSessionState,
  TrialTimelineDto,
  TrialTimelinePracticeSlotDto,
} from '../api/intakeApi';
import { OutlinedButton, PrimaryButton, SecondaryButton } from '../components/common/Buttons';
import { BehavioralTaskPlayer } from '../components/trial/BehavioralTaskPlayer';
import { ControlTrainingWorkspace } from '../components/trial/ControlTrainingWorkspace';
import { DailyShortMeasureSheet } from '../components/trial/DailyShortMeasureSheet';
import { MistTrainingWorkspace } from '../components/trial/MistTrainingWorkspace';
import { TrialHelpModal } from '../components/trial/TrialHelpModal';
import { SESSION_STATE_LABELS } from '../components/trial/trialSessionShared';
import { useOptionalAuth } from '../contexts/AuthContext';
import { useSnackbar } from '../contexts/SnackbarContext';
import { QuestionnairePlayerPage } from './QuestionnairePlayerPage';

export interface TrialHubPageProps {
  openDailyMeasureOnMount?: boolean;
  onDailyMeasureHandled?: () => void;
  onNavigateToAssessments?: () => void;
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

function getSessionActionLabel(state?: TrialSessionState | null): string {
  if (!state) return '开始练习';
  if (state === 'PAUSED') return '继续练习';
  if (state === 'COMPLETED') return '查看复盘';
  if (state === 'ACTIVE') return '进入练习';
  return '查看详情';
}

export const TrialHubPage: React.FC<TrialHubPageProps> = ({
  openDailyMeasureOnMount = false,
  onDailyMeasureHandled,
  onNavigateToAssessments,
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
  const [activeSession, setActiveSession] = useState<TrialPracticeSessionDto | null>(null);
  const [startingSlotDay, setStartingSlotDay] = useState<number | null>(null);
  const [activeBehavioralTimepoint, setActiveBehavioralTimepoint] =
    useState<BehavioralTaskTimepoint | null>(null);
  const [activeEndpointScale, setActiveEndpointScale] = useState<string | null>(null);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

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

  const handleLaunchSlot = async (slot: TrialTimelinePracticeSlotDto) => {
    if (!slot.unlocked || startingSlotDay !== null) return;
    if (slot.session && slot.session.state !== 'ABANDONED') {
      setActiveSession(slot.session);
      return;
    }

    setStartingSlotDay(slot.dayNumber);
    try {
      const started = await intakeApi.startTrialSession(
        slot.dayNumber,
        slot.practiceNumber
      );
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
  const isRandomized = Boolean(timeline?.enrolled || onboarding?.trialArm);
  const isTodayCompleted = todayMeasure?.status === 'COMPLETED';
  const baselineBehavioral = timeline?.behavioralTasks?.find(
    (t) => t.timepoint === 'BASELINE'
  );
  const endpointBehavioral = timeline?.behavioralTasks?.find(
    (t) => t.timepoint === 'ENDPOINT'
  );

  return (
    <div className="space-y-4">
      <h2 className="sr-only">自主训练</h2>

      {/* Hero Summary Card */}
      <section className="rounded-[24px] p-5 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center shrink-0">
              <md-icon style={{ '--md-icon-size': '24px' } as React.CSSProperties}>
                psychology
              </md-icon>
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)]">
                MIST 7天社交沟通训练
              </h3>
              <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                {isRandomized && timeline
                  ? `第 ${timeline.currentTrialDay} / 7 天 · ${
                      effectiveArm ? ARM_LABELS[effectiveArm] || effectiveArm : '已入组'
                    }`
                  : '包含知情入组、每日短测记录与情景模拟练习'}
              </p>
            </div>
          </div>

          <md-outlined-button
            role="button"
            className="h-9 min-h-[36px] px-3 text-xs shrink-0"
            onClick={() => setHelpModalOpen(true)}
          >
            <md-icon slot="icon" style={{ '--md-icon-size': '16px' } as React.CSSProperties}>
              support_agent
            </md-icon>
            人工求助
          </md-outlined-button>
        </div>

        {(timeline?.studyCode || onboarding?.studyCode) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/60 font-mono font-semibold text-[var(--md-sys-color-on-surface)]">
              研究编号：{timeline?.studyCode || onboarding?.studyCode}
            </span>
            {timeline && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold">
                每日记录 {timeline.dailyMeasuresCompleted} / {Math.max(timeline.dailyMeasuresAssigned, 1)} 天
              </span>
            )}
          </div>
        )}
      </section>

      {/* Prominent Daily Short Measure Card */}
      <section
        aria-label="今日每日短测"
        className="rounded-[22px] p-4 bg-[var(--md-sys-color-secondary-container)]/50 border border-[var(--md-sys-color-primary)]/30 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                今日心情与沟通记录
              </h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  isTodayCompleted
                    ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                    : 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                }`}
              >
                {isTodayCompleted ? '今日已完成' : '今日待完成'}
              </span>
            </div>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              每日短测（共4道题，约30秒）
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <PrimaryButton
            label={isTodayCompleted ? '查看或更新今日记录' : '今日心情与沟通记录'}
            icon="edit_note"
            className="h-10 min-h-[40px] px-4 text-xs font-medium rounded-full"
            iconSize="18px"
            onClick={() => setDailyMeasureOpen(true)}
          />
        </div>
      </section>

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
          className="rounded-[22px] p-5 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-3"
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
          <div className="rounded-[20px] p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                  第 1 天
                </span>
                <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  基线评估与迁移任务
                </span>
              </div>
              <span className="text-xs font-semibold text-[var(--md-sys-color-primary)]">
                {baselineBehavioral?.status === 'SUBMITTED' ? '已完成' : '待完成'}
              </span>
            </div>

            {timeline.baselineAssessments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {timeline.baselineAssessments.map((item) => (
                  <span
                    key={item.scaleCode}
                    className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/50 text-[var(--md-sys-color-on-surface-variant)]"
                  >
                    {SCALE_TITLES[item.scaleCode] || item.scaleCode}：
                    {item.status === 'COMPLETED' ? '已完成' : '待填写'}
                  </span>
                ))}
              </div>
            )}

            {baselineBehavioral && baselineBehavioral.status !== 'SUBMITTED' && (
              <div className="pt-1 flex justify-end">
                <SecondaryButton
                  label="完成第 1 天行为任务"
                  icon="play_circle"
                  className="h-9 min-h-[36px] px-4 text-xs rounded-full"
                  iconSize="16px"
                  onClick={() => setActiveBehavioralTimepoint('BASELINE')}
                />
              </div>
            )}
          </div>

          {/* Day 2 / Day 4 / Day 6 Practice Cards */}
          {timeline.practiceSlots.map((slot) => {
            const sessionState = slot.session?.state ?? null;
            const isStarting = startingSlotDay === slot.dayNumber;
            const isCurrentDay = timeline.currentTrialDay === slot.dayNumber;

            return (
              <div
                key={slot.practiceNumber}
                className={`rounded-[20px] p-4 border space-y-2.5 ${
                  isCurrentDay && slot.unlocked
                    ? 'bg-[var(--md-sys-color-secondary-container)]/35 border-[var(--md-sys-color-primary)]/40'
                    : 'bg-[var(--md-sys-color-surface-container-low)] border-[var(--md-sys-color-outline-variant)]/60'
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

                  <span className="text-[11px] font-semibold text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                    {!slot.unlocked
                      ? '尚未解锁'
                      : sessionState
                        ? SESSION_STATE_LABELS[sessionState]
                        : '未开始'}
                  </span>
                </div>

                {slot.session && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                    <span>对话 {slot.session.transcript.length} 轮</span>
                    {slot.session.repracticeCount > 0 && (
                      <span>· 再练 {slot.session.repracticeCount} 次</span>
                    )}
                  </div>
                )}

                <div className="flex justify-end pt-0.5">
                  {slot.unlocked ? (
                    <PrimaryButton
                      label={isStarting ? '进入中...' : getSessionActionLabel(sessionState)}
                      icon={sessionState === 'COMPLETED' ? 'visibility' : 'play_arrow'}
                      className="h-9 min-h-[36px] px-4 text-xs rounded-full"
                      iconSize="16px"
                      disabled={isStarting}
                      onClick={() => void handleLaunchSlot(slot)}
                    />
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                      <md-icon style={{ '--md-icon-size': '16px' } as React.CSSProperties}>
                        lock
                      </md-icon>
                      第 {slot.dayNumber} 天开放
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {/* Day 7 Endpoint Card */}
          <div className="rounded-[20px] p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
                  第 7 天
                </span>
                <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  终点行为迁移任务与结项评估
                </span>
              </div>
              <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                {timeline.endpointUnlocked ? '已解锁' : '第 7 天解锁'}
              </span>
            </div>

            {endpointBehavioral && (
              <div className="rounded-xl p-3 bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/50 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)] truncate">
                    {endpointBehavioral.title}
                  </div>
                  <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                    {endpointBehavioral.status === 'SUBMITTED' ? '已完成提交' : '2 轮情境迁移任务'}
                  </div>
                </div>
                {endpointBehavioral.status === 'SUBMITTED' ? (
                  <span className="text-xs font-semibold text-[var(--md-sys-color-primary)] shrink-0">
                    已完成
                  </span>
                ) : (
                  <SecondaryButton
                    label="开始任务"
                    icon="play_arrow"
                    className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                    iconSize="16px"
                    disabled={!timeline.endpointUnlocked}
                    onClick={() => setActiveBehavioralTimepoint('ENDPOINT')}
                  />
                )}
              </div>
            )}

            {timeline.endpointAssessments.length > 0 && (
              <div className="space-y-2">
                {timeline.endpointAssessments.map((item) => {
                  const isDone = item.status === 'COMPLETED';
                  return (
                    <div
                      key={item.scaleCode}
                      className="rounded-xl p-3 bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/50 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)] truncate">
                          {SCALE_TITLES[item.scaleCode] || item.scaleCode}
                        </div>
                        <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                          {isDone ? '已完成' : '终点评估问卷'}
                        </div>
                      </div>
                      {isDone ? (
                        <span className="text-xs font-semibold text-[var(--md-sys-color-primary)] shrink-0">
                          已完成
                        </span>
                      ) : (
                        <OutlinedButton
                          label="开始填写"
                          className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                          disabled={!timeline.endpointUnlocked}
                          onClick={() => setActiveEndpointScale(item.scaleCode)}
                        />
                      )}
                    </div>
                  );
                })}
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
        onClose={() => setHelpModalOpen(false)}
      />

      {/* Active MIST or Control Workspace */}
      {activeSession && effectiveArm === 'MIST' && (
        <MistTrainingWorkspace
          session={activeSession}
          studentNumber={student?.studentNumber}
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
          onBack={() => {
            setActiveSession(null);
            void refreshData();
          }}
          onSessionUpdated={(updated) => setActiveSession(updated)}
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

      {/* Endpoint Questionnaire Overlay */}
      {activeEndpointScale && (
        <QuestionnairePlayerPage
          scaleCode={activeEndpointScale}
          studentNumber={student?.studentNumber || ''}
          trialTimepoint="ENDPOINT"
          onClose={(completed) => {
            setActiveEndpointScale(null);
            if (completed) {
              void refreshData();
            }
          }}
        />
      )}
    </div>
  );
};
