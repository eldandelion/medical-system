import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'motion/react';
import {
  intakeApi,
  BehavioralTaskDefinitionResponseDto,
  BehavioralTaskSubmissionDto,
} from '../../api/intakeApi';
import { PrimaryButton, OutlinedButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import type { GroupedInfoItemProps } from '../common/GroupedInfoList';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import {
  ChatComposer,
  ChatInputField,
  TrialChatScrollArea,
  useVisualViewportSync,
} from './trialSessionShared';
import { TrialHelpSheet } from './TrialHelpSheet';

export interface BehavioralTaskPlayerProps {
  timepoint: 'BASELINE' | 'ENDPOINT';
  onComplete?: () => void;
  /** Fired when the task definition loads and is already submitted. */
  onAlreadySubmitted?: () => void;
  onBack?: () => void;
}

const SCREEN_ENTER_MOTION = {
  initial: { opacity: 0, scale: 0.97 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: 0.22, ease: 'easeOut' as const },
};

const DAY_TITLE_PREFIX_REGEX = /^第\s*\d+\s*天[^：:]*[：:]\s*/;

const formatTaskTitle = (rawTitle: string): string =>
  rawTitle.replace(DAY_TITLE_PREFIX_REGEX, '').trim() || rawTitle;

const TASK_GUIDE_ITEMS: GroupedInfoItemProps[] = [
  {
    id: 'guide-turns',
    icon: 'forum',
    label: '共 2 轮文字对话：先主动回应场景，再根据对方回复继续表达。',
    value: '',
    labelClassName: 'whitespace-normal!',
  },
  {
    id: 'guide-independent',
    icon: 'edit_note',
    label: '请按你的真实想法自然表达，本任务不提供提示模板或限时倒计时。',
    value: '',
    labelClassName: 'whitespace-normal!',
  },
  {
    id: 'guide-blind',
    icon: 'lock',
    label: '提交后记录将匿名保存，仅用于后续盲评分析，不影响随机分组结果。',
    value: '',
    labelClassName: 'whitespace-normal!',
  },
];

interface BehavioralTaskChatOverlayProps {
  definition: BehavioralTaskDefinitionResponseDto;
  dayLabel: string;
  taskBadgeLabel: string;
  turn1: string;
  turn2: string;
  turn1Locked: boolean;
  submitting: boolean;
  submission: BehavioralTaskSubmissionDto | null;
  onChangeTurn1: (value: string) => void;
  onChangeTurn2: (value: string) => void;
  onSend: () => void;
  onBackToOverview: () => void;
  onFinish: () => void;
}

const BehavioralTaskChatOverlay: React.FC<BehavioralTaskChatOverlayProps> = ({
  definition,
  dayLabel,
  taskBadgeLabel,
  turn1,
  turn2,
  turn1Locked,
  submitting,
  submission,
  onChangeTurn1,
  onChangeTurn2,
  onSend,
  onBackToOverview,
  onFinish,
}) => {
  const [helpSheetOpen, setHelpSheetOpen] = useState<boolean>(false);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  useVisualViewportSync(chatContainerRef);

  const closingReply = submission?.turn2NpcReply || definition.turn2ClosingNpcReply || '';
  const firstNpcReply = submission?.turn1NpcReply || definition.turn1FixedNpcReply || '';
  const secondPrompt = submission?.secondPrompt || definition.secondPrompt || '';
  const completedTurns = submission ? 2 : turn1Locked ? 1 : 0;
  const currentDraft = turn1Locked ? turn2 : turn1;
  const canSend = !submission && !submitting && Boolean(currentDraft.trim());
  const scrollKey = `chat-${completedTurns}-${submitting ? 's' : 'i'}`;

  const sendButtonAriaLabel = !turn1Locked
    ? '发送第一轮回复'
    : submitting
      ? '提交中'
      : '提交任务';
  const inputLabel = !turn1Locked ? '第一轮回复' : '第二轮回复';

  const helpTopic = (
    <section className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container)] space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
          {dayLabel}
        </span>
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-primary)]">
          {taskBadgeLabel}
        </span>
      </div>
      <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
        {definition.title}
      </h4>
      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {definition.prompt}
      </p>
    </section>
  );

  const helpChecklist = (
    <section className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container)] space-y-2">
      <h4 className="text-xs font-bold text-[var(--md-sys-color-on-surface)]">任务说明</h4>
      <GroupedInfoList
        items={TASK_GUIDE_ITEMS}
        fallbackText=""
        rowClassName="bg-[var(--md-sys-color-surface-container-low)]"
      />
    </section>
  );

  return (
    <div
      ref={chatContainerRef}
      className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface-container)] flex flex-col overflow-hidden"
    >
      {/* Lightweight Session Header matching training day chrome */}
      <header className="shrink-0 bg-[var(--md-sys-color-surface-container)]">
        <md-linear-progress
          value={completedTurns / 2}
          aria-label="对话进度"
          className="w-full block"
          style={
            {
              '--md-linear-progress-track-height': '3px',
              '--md-linear-progress-active-indicator-height': '3px',
            } as React.CSSProperties
          }
        />
        <div className="max-w-md mx-auto w-full px-2 py-2 flex items-center gap-1">
          <md-icon-button
            aria-label="返回任务说明"
            disabled={submitting}
            onClick={() => {
              setHelpSheetOpen(false);
              onBackToOverview();
            }}
          >
            <md-icon>arrow_back</md-icon>
          </md-icon-button>

          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium text-[var(--md-sys-color-primary)] leading-tight truncate">
              {dayLabel} · {taskBadgeLabel} · {completedTurns}/2 轮
            </div>
            <h2 className="text-sm font-bold text-[var(--md-sys-color-on-surface)] leading-snug truncate">
              {definition.title}
            </h2>
          </div>

          <md-icon-button
            aria-label="帮助"
            onClick={() => setHelpSheetOpen(true)}
          >
            <md-icon>help</md-icon>
          </md-icon-button>
        </div>
      </header>

      {/* Reusable Training Chat Scroll Area + Pill Composer */}
      <TrialChatScrollArea
        scrollKey={scrollKey}
        endAnchorRef={chatEndRef}
        scrollPaddingBottomClassName={submission ? 'pb-28' : 'pb-24'}
        scrollToBottomBottomClassName="bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)]"
        composer={
          submission ? (
            <ChatComposer>
              <div className="pointer-events-auto">
                <PrimaryButton
                  label="完成任务"
                  icon="check"
                  className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold shadow-md"
                  onClick={onFinish}
                />
              </div>
            </ChatComposer>
          ) : (
            <ChatComposer>
              <div className="pointer-events-auto bg-[var(--md-sys-color-primary-container)] rounded-full p-1.5 shadow-md flex items-center gap-1.5">
                <ChatInputField
                  label={inputLabel}
                  value={currentDraft}
                  disabled={submitting}
                  onChange={(value) => {
                    if (!turn1Locked) {
                      onChangeTurn1(value);
                    } else {
                      onChangeTurn2(value);
                    }
                  }}
                />

                {canSend ? (
                  <md-filled-icon-button
                    aria-label={sendButtonAriaLabel}
                    className="shrink-0"
                    style={
                      {
                        '--md-filled-icon-button-container-width': '44px',
                        '--md-filled-icon-button-container-height': '44px',
                        '--md-filled-icon-button-icon-size': '22px',
                        '--md-filled-icon-button-container-color': 'var(--md-sys-color-tertiary)',
                        '--md-filled-icon-button-icon-color': 'var(--md-sys-color-on-tertiary)',
                        '--md-filled-icon-button-hover-icon-color': 'var(--md-sys-color-on-tertiary)',
                        '--md-filled-icon-button-focus-icon-color': 'var(--md-sys-color-on-tertiary)',
                        '--md-filled-icon-button-pressed-icon-color': 'var(--md-sys-color-on-tertiary)',
                        '--md-filled-icon-button-hover-state-layer-color': 'var(--md-sys-color-on-tertiary)',
                        '--md-filled-icon-button-pressed-state-layer-color': 'var(--md-sys-color-on-tertiary)',
                      } as React.CSSProperties
                    }
                    onClick={onSend}
                  >
                    <md-icon>send</md-icon>
                  </md-filled-icon-button>
                ) : (
                  <md-icon-button
                    aria-label={sendButtonAriaLabel}
                    className="shrink-0"
                    style={
                      {
                        '--md-icon-button-state-layer-height': '44px',
                        '--md-icon-button-state-layer-width': '44px',
                        '--md-icon-button-icon-size': '22px',
                        '--md-icon-button-icon-color': 'var(--md-sys-color-on-primary-container)',
                      } as React.CSSProperties
                    }
                    disabled
                  >
                    <md-icon>{submitting ? 'hourglass_top' : 'send'}</md-icon>
                  </md-icon-button>
                )}
              </div>
            </ChatComposer>
          )
        }
      >
        <div className="max-w-md mx-auto space-y-4 pb-8">
          {/* Scenario Context Bubble */}
          <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-1.5">
            <div className="text-[11px] font-bold text-[var(--md-sys-color-primary)]">
              情景背景
            </div>
            <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              {definition.prompt}
            </p>
          </div>

          {/* Turn 1 + NPC Reply */}
          {turn1Locked && (
            <section aria-label="对话记录" className="space-y-2.5">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed whitespace-pre-wrap">
                  {submission?.turn1UserText || turn1}
                </div>
              </div>

              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-2.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-sm leading-relaxed whitespace-pre-wrap">
                  {firstNpcReply}
                </div>
              </div>

              {secondPrompt && (
                <div className="rounded-2xl p-3.5 bg-[var(--md-sys-color-surface-container-low)] text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  {secondPrompt}
                </div>
              )}

              {/* Submitting Status Bubble */}
              {submitting && (
                <div
                  role="status"
                  aria-label="正在提交回复"
                  className="flex justify-start"
                >
                  <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-[var(--md-sys-color-surface-container-high)] flex items-center gap-2">
                    <md-circular-progress
                      indeterminate
                      style={{ '--md-circular-progress-size': '20px' } as React.CSSProperties}
                    />
                    <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                      正在提交并获取回应...
                    </span>
                  </div>
                </div>
              )}

              {/* Turn 2 + Closing Reply */}
              {submission && (
                <>
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed whitespace-pre-wrap">
                      {submission.turn2UserText}
                    </div>
                  </div>

                  {closingReply.trim() && (
                    <div className="flex justify-start">
                      <div className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-2.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-sm leading-relaxed whitespace-pre-wrap">
                        {closingReply}
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/70 text-[var(--md-sys-color-on-secondary-container)] flex items-center gap-3">
                    <md-icon style={{ '--md-icon-size': '22px' } as React.CSSProperties}>
                      task_alt
                    </md-icon>
                    <div className="text-xs leading-relaxed">
                      <div className="font-bold text-sm">情景沟通任务已提交</div>
                      <div>作答记录已加密保存用于盲评分析。</div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          <div ref={chatEndRef} aria-hidden="true" className="-mt-4 h-0" />
        </div>
      </TrialChatScrollArea>

      <TrialHelpSheet
        open={helpSheetOpen}
        onClose={() => setHelpSheetOpen(false)}
        topic={helpTopic}
        checklist={helpChecklist}
      />
    </div>
  );
};

export const BehavioralTaskPlayer: React.FC<BehavioralTaskPlayerProps> = ({
  timepoint,
  onComplete,
  onAlreadySubmitted,
  onBack,
}) => {
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const onAlreadySubmittedRef = useRef(onAlreadySubmitted);
  onAlreadySubmittedRef.current = onAlreadySubmitted;
  const latestSendDraftRef = useRef<() => Promise<void>>(async () => {});
  const [definition, setDefinition] = useState<BehavioralTaskDefinitionResponseDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'overview' | 'chat'>('overview');

  const [turn1, setTurn1] = useState<string>('');
  const [turn1Locked, setTurn1Locked] = useState<boolean>(false);
  const [turn2, setTurn2] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submission, setSubmission] = useState<BehavioralTaskSubmissionDto | null>(null);

  const loadDefinition = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const def = await intakeApi.getBehavioralTaskDefinition(timepoint);
      setDefinition(def);
      if (def.submitted && def.submission) {
        setSubmission(def.submission);
        setTurn1(def.submission.turn1UserText);
        setTurn2(def.submission.turn2UserText);
        setTurn1Locked(true);
        onAlreadySubmittedRef.current?.();
      } else if (def.turn1Submitted === true || def.submission?.status === 'TURN1_SUBMITTED') {
        setSubmission(null);
        setTurn1(def.submission?.turn1UserText ?? '');
        setTurn2('');
        setTurn1Locked(true);
      } else {
        setSubmission(null);
        setTurn1('');
        setTurn2('');
        setTurn1Locked(false);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '加载行为任务失败，请重试');
    } finally {
      setLoading(false);
    }
  }, [timepoint]);

  useEffect(() => {
    loadDefinition();
  }, [loadDefinition]);

  const handleSendDraft = async () => {
    if (!turn1Locked) {
      const cleanTurn1 = turn1.trim();
      if (!cleanTurn1 || submitting) return;
      clearSubmitError();
      setSubmitting(true);
      try {
        const updated = await intakeApi.submitBehavioralTaskTurn1(timepoint, {
          turn1UserText: cleanTurn1,
        });
        setDefinition((prev) =>
          prev
            ? {
                ...prev,
                ...updated,
                title: updated.title || prev.title,
                prompt: updated.prompt || prev.prompt,
              }
            : updated
        );
        setTurn1(updated.submission?.turn1UserText ?? cleanTurn1);
        setTurn1Locked(true);
      } catch (err: unknown) {
        showSubmitError(
          err instanceof Error ? err.message : '提交第一轮回复失败，请重试',
          () => {
            void latestSendDraftRef.current();
          }
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const cleanTurn1 = turn1.trim();
    const cleanTurn2 = turn2.trim();
    if (!cleanTurn1 || !cleanTurn2 || submitting) return;

    clearSubmitError();
    setSubmitting(true);
    try {
      const saved = await intakeApi.submitBehavioralTask(timepoint, cleanTurn1, cleanTurn2);
      setSubmission(saved);
    } catch (err: unknown) {
      showSubmitError(
        err instanceof Error ? err.message : '提交行为任务失败，请重试',
        () => {
          void latestSendDraftRef.current();
        }
      );
    } finally {
      setSubmitting(false);
    }
  };
  latestSendDraftRef.current = handleSendDraft;

  const wrapWithOverlay = (content: React.ReactNode, footer?: React.ReactNode) => {
    if (!onBack) return content;

    return (
      <div className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden">
        <header className="shrink-0 px-4 py-2.5 bg-transparent flex items-center gap-2">
          <div className="max-w-md mx-auto w-full flex items-center gap-2">
            <md-icon-button onClick={onBack} aria-label="返回训练中心">
              <md-icon>arrow_back</md-icon>
            </md-icon-button>
            <h2 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
              任务前说明
            </h2>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5">
          <div className="max-w-md mx-auto w-full">{content}</div>
        </div>

        {footer && (
          <footer
            className="shrink-0 px-5 pt-3 bg-[var(--md-sys-color-surface)]"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}
          >
            <div className="max-w-md mx-auto w-full">{footer}</div>
          </footer>
        )}
      </div>
    );
  };

  if (loading) {
    return wrapWithOverlay(
      <div className="py-10 flex flex-col items-center justify-center text-center gap-3">
        <md-circular-progress indeterminate></md-circular-progress>
        <p className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
          正在加载情景沟通任务...
        </p>
      </div>
    );
  }

  if (error || !definition) {
    return wrapWithOverlay(
      <div className="p-5 rounded-2xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] space-y-3 text-center">
        <p className="text-sm font-medium">{error || '无法获取行为任务定义'}</p>
        <OutlinedButton
          label="重新加载"
          icon="refresh"
          className="h-10 min-h-[40px] px-4 text-sm"
          onClick={loadDefinition}
        />
      </div>
    );
  }

  const dayLabel = `第 ${definition.dayNumber} 天`;
  const taskBadgeLabel = timepoint === 'BASELINE' ? '基线情景任务' : '终点情景任务';
  const displayTitle = formatTaskTitle(definition.title);

  if (phase === 'overview') {
    const ctaLabel = submission ? '查看记录' : turn1Locked ? '继续任务' : '开始任务';
    const ctaButton = (
      <PrimaryButton
        label={ctaLabel}
        icon={submission ? 'visibility' : 'play_arrow'}
        className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
        onClick={() => setPhase('chat')}
      />
    );

    return wrapWithOverlay(
      <motion.div
        {...SCREEN_ENTER_MOTION}
        className={
          onBack
            ? 'flex flex-col space-y-6'
            : 'flex-1 flex flex-col justify-between gap-6'
        }
      >
        <div className="space-y-6">
          {/* Topic Heading */}
          <section
            aria-label="本次任务主题"
            className="space-y-2.5"
          >
            <h3 className="text-3xl font-normal leading-tight tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)]">
              {displayTitle}
            </h3>

            <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
              {definition.prompt}
            </p>
          </section>

          {/* Read-only Guide Section */}
          <section
            aria-label="任务说明"
            className="space-y-2.5"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                任务说明
              </h3>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                对话中可随时点击右上角“帮助”回顾情景说明。
              </p>
            </div>

            <GroupedInfoList
              items={TASK_GUIDE_ITEMS}
              fallbackText=""
            />
          </section>
        </div>

        {!onBack && <div className="pt-2">{ctaButton}</div>}
      </motion.div>,
      onBack ? ctaButton : undefined
    );
  }

  return (
    <>
      <BehavioralTaskChatOverlay
        definition={{ ...definition, title: displayTitle }}
        dayLabel={dayLabel}
        taskBadgeLabel={taskBadgeLabel}
        turn1={turn1}
        turn2={turn2}
        turn1Locked={turn1Locked}
        submitting={submitting}
        submission={submission}
        onChangeTurn1={setTurn1}
        onChangeTurn2={setTurn2}
        onSend={() => void handleSendDraft()}
        onBackToOverview={() => setPhase('overview')}
        onFinish={() => {
          setPhase('overview');
          onComplete?.();
        }}
      />
      <SubmissionBlockingOverlay open={submitting} />
    </>
  );
};
