/**
 * MIST AI Training Workspace (Mobile MD3)
 * Interactive roleplay workspace with stage progress (1..4 -> 完成),
 * active vs technical-wait timers, coaching strategy & editable example chip,
 * multi-dimension review report, re-practice tracking, post-session check,
 * and help bottom sheet.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  classifyTrialTurnError,
  intakeApi,
  TrialPracticeSessionDto,
  TrialSessionAction,
  TrialSessionCoachingEntryDto,
} from '../../api/intakeApi';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { PrimaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { TrialHelpSheet } from './TrialHelpSheet';
import {
  MistReportCard,
  parseMistReport,
  TrialNextStepScreen,
  TrialPostSessionSurveyScreen,
  TrialSessionPhase,
  TrialSuccessScreen,
} from './TrialPostSessionFlow';
import {
  ChatComposer,
  ChatDateDivider,
  ChatInputField,
  createIdempotencyKey,
  groupTurnsByDay,
  PracticeSessionHeader,
  TrialChatScrollArea,
  useSessionTimers,
  useVisualViewportSync,
} from './trialSessionShared';

const STRATEGY_TIP_DISMISSED_PREFIX = 'mist_strategy_tip_dismissed';

function strategyTipDismissedKey(studyCode?: string | null): string {
  return `${STRATEGY_TIP_DISMISSED_PREFIX}:${studyCode || 'default'}`;
}

function readStrategyTipDismissed(studyCode?: string | null): boolean {
  try {
    return localStorage.getItem(strategyTipDismissedKey(studyCode)) === '1';
  } catch (e) {
    console.warn('Failed to read strategy tip dismissed state:', e);
    return false;
  }
}

function writeStrategyTipDismissed(studyCode?: string | null): void {
  try {
    localStorage.setItem(strategyTipDismissedKey(studyCode), '1');
  } catch (e) {
    console.warn('Failed to persist strategy tip dismissed state:', e);
  }
}

export interface MistTrainingWorkspaceProps {
  session: TrialPracticeSessionDto;
  studentNumber?: string;
  initialPostCheckCompleted?: boolean;
  fixedChecklist?: string[];
  onBack: () => void;
  onSessionUpdated?: (session: TrialPracticeSessionDto) => void;
}

interface CoachingCueCardProps {
  entry: TrialSessionCoachingEntryDto;
  disabled: boolean;
  onAdoptExample: (exampleSentence: string) => void;
}

const CoachingCueCard: React.FC<CoachingCueCardProps> = ({
  entry,
  disabled,
  onAdoptExample,
}) => (
  <section
    aria-label="策略辅导建议"
    className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/50 space-y-2.5"
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--md-sys-color-on-surface)]">
        <md-icon className="text-[var(--md-sys-color-primary)]">psychology_alt</md-icon>
        <span>策略辅导（第 {entry.turnNumber} 轮）</span>
      </div>
      {typeof entry.score === 'number' && (
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)]">
          阻力分 {entry.score}/10
        </span>
      )}
    </div>

    {entry.goalContent && (
      <div className="text-xs text-[var(--md-sys-color-on-surface)]">
        <span className="font-semibold">当前目标：</span>
        {entry.goalContent}
      </div>
    )}

    {entry.strategyName && (
      <div className="text-xs text-[var(--md-sys-color-on-surface)]">
        <span className="font-semibold">推荐策略：</span>
        {entry.strategyName}
      </div>
    )}

    {entry.strategyDescription && (
      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {entry.strategyDescription}
      </p>
    )}

    {entry.exampleSentence && (
      <div className="pt-1 space-y-2">
        <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)] text-xs text-[var(--md-sys-color-on-surface)] leading-relaxed">
          <span className="font-semibold text-[var(--md-sys-color-primary)]">示例参考：</span>
          {entry.exampleSentence}
        </div>
        <md-assist-chip
          label="填入可编辑示例句"
          aria-label="填入可编辑示例句"
          disabled={disabled}
          onClick={() => onAdoptExample(entry.exampleSentence!)}
        >
          <md-icon slot="icon">edit_note</md-icon>
        </md-assist-chip>
      </div>
    )}
  </section>
);

export const MistTrainingWorkspace: React.FC<MistTrainingWorkspaceProps> = ({
  session: initialSession,
  initialPostCheckCompleted = false,
  fixedChecklist,
  onBack,
  onSessionUpdated,
}) => {
  const { showSnackbar } = useSnackbar();
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();

  const [session, setSession] = useState<TrialPracticeSessionDto>(initialSession);
  const [phase, setPhase] = useState<TrialSessionPhase>(
    initialSession.state === 'COMPLETED' ? 'success' : 'chat'
  );
  const [inputText, setInputText] = useState('');
  const [promptAdopted, setPromptAdopted] = useState(false);

  const [sendingTurn, setSendingTurn] = useState(false);
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [failedTurn, setFailedTurn] = useState<{
    text: string;
    promptAdopted: boolean;
    idempotencyKey: string;
    error: string;
    attemptCount: number;
  } | null>(null);

  const [loadingCoaching, setLoadingCoaching] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [stateUpdating, setStateUpdating] = useState(false);
  const [repracticing, setRepracticing] = useState(false);
  const [repracticeNote, setRepracticeNote] = useState('');

  const [postCheckCompleted, setPostCheckCompleted] = useState(initialPostCheckCompleted);
  const [helpSheetOpen, setHelpSheetOpen] = useState(false);
  const [checklistUpdated, setChecklistUpdated] = useState(false);
  const [coachingHintDismissed, setCoachingHintDismissed] = useState(() =>
    readStrategyTipDismissed(initialSession.studyCode)
  );

  const reportIdempotencyKeyRef = useRef<string | null>(null);
  const repracticeRecordedForSessionIdRef = useRef<number | null>(null);
  const latestRetryFailedTurnRef = useRef<() => Promise<void>>(async () => {});
  const latestRequestReportRef = useRef<() => Promise<void>>(async () => {});
  const latestRepracticeRef = useRef<() => Promise<void>>(async () => {});
  const latestStateActionRef = useRef<(action: TrialSessionAction) => Promise<void>>(
    async () => {}
  );
  const latestPauseAndBackRef = useRef<() => Promise<void>>(async () => {});
  const rootRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  useVisualViewportSync(rootRef);

  const {
    activeSeconds,
    technicalIssueSeconds,
    runTrackedRequest,
  } = useSessionTimers(
    session.activeSeconds,
    session.technicalIssueSeconds,
    session.state,
    session.id
  );

  const applySessionUpdate = (updated: TrialPracticeSessionDto) => {
    setSession(updated);
    onSessionUpdated?.(updated);
  };

  const resetForNewSession = (nextSession: TrialPracticeSessionDto) => {
    setInputText('');
    setPromptAdopted(false);
    setPendingUserText(null);
    setFailedTurn(null);
    reportIdempotencyKeyRef.current = null;
    setRepracticeNote('');
    repracticeRecordedForSessionIdRef.current = null;
    setHelpSheetOpen(false);
    setChecklistUpdated(false);
    setPhase('chat');
    applySessionUpdate(nextSession);
  };

  const handleOpenHelp = () => {
    setChecklistUpdated(false);
    setHelpSheetOpen(true);
  };

  const latestCoaching: TrialSessionCoachingEntryDto | null = useMemo(() => {
    if (!session.coachingHistory || session.coachingHistory.length === 0) return null;
    return session.coachingHistory[session.coachingHistory.length - 1];
  }, [session.coachingHistory]);

  const { coachingByTurn, orphanCoachingEntries } = useMemo(() => {
    const byTurn = new Map<number, TrialSessionCoachingEntryDto[]>();
    const orphans: TrialSessionCoachingEntryDto[] = [];
    const turnNumbers = new Set(session.transcript.map((turn) => turn.turnNumber));
    for (const entry of session.coachingHistory ?? []) {
      if (turnNumbers.has(entry.turnNumber)) {
        const list = byTurn.get(entry.turnNumber);
        if (list) {
          list.push(entry);
        } else {
          byTurn.set(entry.turnNumber, [entry]);
        }
      } else {
        orphans.push(entry);
      }
    }
    return { coachingByTurn: byTurn, orphanCoachingEntries: orphans };
  }, [session.coachingHistory, session.transcript]);

  const hasUserMessage = useMemo(
    () => session.transcript.some((turn) => Boolean(turn.userText?.trim())),
    [session.transcript]
  );

  const progressValue = useMemo(() => {
    if (session.state === 'COMPLETED' || session.report) return 5;
    if (!hasUserMessage) return 0;
    return Math.min(5, Math.max(1, latestCoaching?.currentStage ?? 1));
  }, [hasUserMessage, session.state, session.report, latestCoaching]);

  const parsedReport = useMemo(() => parseMistReport(session.report), [session.report]);

  const isActive = session.state === 'ACTIVE';
  const hasDialogue = session.transcript.length > 0;
  const isTerminal = session.state === 'SKIPPED' || session.state === 'ABANDONED';
  const canSend = isActive && !sendingTurn && !loadingReport && Boolean(inputText.trim());

  const sendTurnInternal = async (
    text: string,
    adopted: boolean,
    idempotencyKey: string,
    previousFailures = 0
  ) => {
    setSendingTurn(true);
    setPendingUserText(text);
    setFailedTurn(null);
    clearSubmitError();
    const startedAt = Date.now();
    const nextTurnNumber = session.transcript.length + 1;
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.submitTrialTurn(session.id, {
          userText: text,
          firstResponse: session.transcript.length === 0 ? text : undefined,
          promptAdopted: adopted,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
          idempotencyKey,
        })
      );
      if (previousFailures > 0) {
        console.warn('[MistTrainingWorkspace] turn_retry_succeeded', {
          trialDay: session.trialDay,
          sessionId: session.id,
          turnNumber: nextTurnNumber,
          errorCategory: null,
          latencyMs: Date.now() - startedAt,
          retryCount: previousFailures,
          outcome: 'succeeded',
        });
      }
      applySessionUpdate(updated);
      setInputText('');
      setPromptAdopted(false);
    } catch (err: unknown) {
      const classified = classifyTrialTurnError(err);
      const attemptCount = previousFailures + 1;
      const logPayload = {
        trialDay: session.trialDay,
        sessionId: session.id,
        turnNumber: nextTurnNumber,
        errorCategory: classified.category,
        latencyMs: Date.now() - startedAt,
        retryCount: previousFailures,
        outcome: 'failed',
      };
      if (attemptCount >= 2) {
        console.error('[MistTrainingWorkspace] turn_send_failed', logPayload);
      } else {
        console.warn('[MistTrainingWorkspace] turn_send_failed', logPayload);
      }
      setFailedTurn({
        text,
        promptAdopted: adopted,
        idempotencyKey,
        error: classified.message,
        attemptCount,
      });
      showSubmitError(classified.message, () => {
        void latestRetryFailedTurnRef.current();
      });
    } finally {
      setSendingTurn(false);
      setPendingUserText(null);
    }
  };

  const handleSendTurn = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || sendingTurn || loadingReport || !isActive) return;
    const isSameFailedTurn =
      failedTurn !== null &&
      trimmed === failedTurn.text &&
      promptAdopted === failedTurn.promptAdopted;
    const key = isSameFailedTurn ? failedTurn.idempotencyKey : createIdempotencyKey();
    const previousFailures = isSameFailedTurn ? failedTurn.attemptCount : 0;
    await sendTurnInternal(trimmed, promptAdopted, key, previousFailures);
  };

  const handleRetryFailedTurn = async () => {
    if (!failedTurn || sendingTurn || loadingReport || !isActive) return;
    await sendTurnInternal(
      failedTurn.text,
      failedTurn.promptAdopted,
      failedTurn.idempotencyKey,
      failedTurn.attemptCount
    );
  };
  latestRetryFailedTurnRef.current = handleRetryFailedTurn;

  const handleRequestCoaching = async () => {
    if (loadingCoaching || loadingReport || !isActive || !hasDialogue) return;
    setLoadingCoaching(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.requestTrialCoaching(session.id, {
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
          idempotencyKey: createIdempotencyKey(),
        })
      );
      const nextLatestCoaching =
        updated.coachingHistory && updated.coachingHistory.length > 0
          ? updated.coachingHistory[updated.coachingHistory.length - 1]
          : null;
      const nextChecklist = nextLatestCoaching?.checklist ?? [];
      if (
        nextChecklist.length > 0 &&
        JSON.stringify(nextChecklist) !== JSON.stringify(helpChecklistItems)
      ) {
        setChecklistUpdated(true);
      }
      applySessionUpdate(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '获取策略建议失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setLoadingCoaching(false);
    }
  };

  const handleAdoptExampleSentence = (exampleSentence: string) => {
    if (!exampleSentence || loadingReport) return;
    setInputText(exampleSentence);
    setPromptAdopted(true);
    setFailedTurn(null);
  };

  const handleDismissCoachingHint = () => {
    setCoachingHintDismissed(true);
    writeStrategyTipDismissed(session.studyCode);
  };

  const handleRequestReport = async () => {
    if (loadingReport || sendingTurn || !hasDialogue || isTerminal) return;
    const reportKey = reportIdempotencyKeyRef.current ?? createIdempotencyKey();
    reportIdempotencyKeyRef.current = reportKey;
    clearSubmitError();
    setLoadingReport(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.requestTrialReport(session.id, {
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
          idempotencyKey: reportKey,
        })
      );
      reportIdempotencyKeyRef.current = null;
      applySessionUpdate(updated);
      setPhase('success');
      const hasParsedReport = Boolean(parseMistReport(updated.report));
      if (hasParsedReport) {
        showSnackbar({ message: '已生成复盘报告', icon: 'task_alt' });
      } else {
        showSnackbar({
          message: '本次对话暂未生成可展示的复盘报告，你可以稍后重试或继续。',
          icon: 'info',
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '生成复盘报告失败，请重试';
      showSubmitError(message, () => {
        void latestRequestReportRef.current();
      });
    } finally {
      setLoadingReport(false);
    }
  };
  latestRequestReportRef.current = handleRequestReport;

  const handleRepractice = async () => {
    if (repracticing || session.state === 'SKIPPED') return;
    clearSubmitError();
    setRepracticing(true);
    try {
      if (repracticeRecordedForSessionIdRef.current !== session.id) {
        const updated = await runTrackedRequest(() =>
          intakeApi.recordTrialRepractice(session.id, 'COMPLETED', {
            note: repracticeNote.trim() || undefined,
            activeSeconds,
            technicalIssueSeconds,
            clientEventAt: new Date().toISOString(),
          })
        );
        repracticeRecordedForSessionIdRef.current = session.id;
        applySessionUpdate(updated);
      }
      const rootSessionId =
        session.rootSessionId != null && session.rootSessionId > 0
          ? session.rootSessionId
          : session.id;
      const nextSession = await intakeApi.startTrialSession(
        session.trialDay,
        session.practiceNumber,
        { forceNew: true, rootSessionId }
      );
      resetForNewSession(nextSession);
      showSnackbar({
        message: '已开启新一轮针对性练习',
        icon: 'replay',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '开启新练习失败，请重试';
      showSubmitError(message, () => {
        void latestRepracticeRef.current();
      });
    } finally {
      setRepracticing(false);
    }
  };
  latestRepracticeRef.current = handleRepractice;

  const handleStateAction = async (action: TrialSessionAction) => {
    if (stateUpdating || loadingReport) return;
    if (action === 'ABANDON' && hasDialogue && !isTerminal) {
      await handleRequestReport();
      return;
    }
    clearSubmitError();
    setStateUpdating(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.updateTrialSessionState(session.id, {
          action,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        })
      );
      applySessionUpdate(updated);
      if (action === 'ABANDON') {
        setPhase('success');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '更新练习状态失败';
      showSubmitError(message, () => {
        void latestStateActionRef.current(action);
      });
    } finally {
      setStateUpdating(false);
    }
  };
  latestStateActionRef.current = handleStateAction;

  const handlePauseAndBack = async () => {
    if (stateUpdating || loadingReport) return;
    clearSubmitError();
    setStateUpdating(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.updateTrialSessionState(session.id, {
          action: 'PAUSE',
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        })
      );
      applySessionUpdate(updated);
      onBack();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '暂停练习失败，请重试';
      showSubmitError(message, () => {
        void latestPauseAndBackRef.current();
      });
    } finally {
      setStateUpdating(false);
    }
  };
  latestPauseAndBackRef.current = handlePauseAndBack;

  const selfAssessmentCompleted = postCheckCompleted;

  const handleFinishNextStep = () => {
    if (postCheckCompleted) {
      onBack();
    } else {
      setPhase('post_session');
    }
  };

  const chatScrollKey = `${session.transcript.length}|${pendingUserText ? 'pending' : ''}|${failedTurn ? 'failed' : ''}|${session.coachingHistory?.length ?? 0}`;

  const helpChecklistItems = latestCoaching?.checklist?.length
    ? latestCoaching.checklist
    : (fixedChecklist ?? []);
  const helpTopic = (
    <section
      aria-label="当前主题"
      className="rounded-2xl p-3 bg-[var(--md-sys-color-surface-container-low)] space-y-1.5"
    >
      <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
        当前主题
      </div>
      <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
        {session.scenarioTitle}
      </h3>
    </section>
  );
  const helpChecklist = helpChecklistItems.length > 0 ? (
    <section
      aria-label="自我核对清单"
      className="rounded-2xl p-3 bg-[var(--md-sys-color-surface-container-low)] space-y-2.5"
    >
      <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
        核对清单
      </h3>
      <GroupedInfoList
        fallbackText=""
        rowClassName="bg-[var(--md-sys-color-surface-container)]"
        items={helpChecklistItems.map((item, idx) => ({
          id: `checklist-${idx}`,
          label: item,
          value: '',
          labelClassName: 'whitespace-normal!',
        }))}
      />
    </section>
  ) : null;

  return (
    <div
      ref={rootRef}
      data-testid="training-workspace"
      className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      {phase === 'chat' ? (
        <>
          <PracticeSessionHeader
            session={session}
            armLabel="MIST AI 沟通训练"
            activeSeconds={activeSeconds}
            stateUpdating={stateUpdating || loadingReport || sendingTurn}
            onStateAction={(action) => void handleStateAction(action)}
            onOpenHelp={handleOpenHelp}
            helpHasUpdate={checklistUpdated}
            onBack={onBack}
            onPauseAndBack={() => void handlePauseAndBack()}
            topProgress={
              <md-linear-progress
                aria-label="训练阶段进度"
                value={progressValue}
                max={5}
                style={
                  {
                    width: '100%',
                    '--md-linear-progress-track-height': '4px',
                    display: 'block',
                  } as React.CSSProperties
                }
              ></md-linear-progress>
            }
          />

          <TrialChatScrollArea
            scrollKey={chatScrollKey}
            endAnchorRef={chatEndRef}
            scrollPaddingBottomClassName="pb-[calc(env(safe-area-inset-bottom,0px)+6rem)]"
            scrollToBottomBottomClassName="bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)]"
            composer={
              !isTerminal && session.state !== 'COMPLETED' ? (
                <ChatComposer>
                  {!hasDialogue && (
                    <p className="px-2 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      完成第一轮对话后，即可点击“获取策略建议”查看分步沟通技巧。
                    </p>
                  )}

                  <div className="pointer-events-auto bg-[var(--md-sys-color-primary-container)] rounded-full p-1.5 shadow-md flex items-center gap-1.5">
                    <md-icon-button
                      aria-label={loadingCoaching ? '生成建议中' : '获取策略建议'}
                      className="shrink-0"
                      style={
                        {
                          '--md-icon-button-state-layer-height': '44px',
                          '--md-icon-button-state-layer-width': '44px',
                          '--md-icon-button-icon-size': '22px',
                          '--md-icon-button-icon-color':
                            'var(--md-sys-color-on-primary-container)',
                        } as React.CSSProperties
                      }
                      disabled={!isActive || !hasDialogue || loadingCoaching || sendingTurn || loadingReport}
                      onClick={() => void handleRequestCoaching()}
                    >
                      <md-icon>{loadingCoaching ? 'hourglass_top' : 'lightbulb'}</md-icon>
                    </md-icon-button>

                    <ChatInputField
                      label="您的练习反思"
                      value={inputText}
                      disabled={!isActive || sendingTurn || loadingReport}
                      onChange={setInputText}
                    />

                    {canSend ? (
                      <md-filled-icon-button
                        aria-label="发送"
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
                        onClick={() => void handleSendTurn()}
                      >
                        <md-icon>send</md-icon>
                      </md-filled-icon-button>
                    ) : (
                      <md-icon-button
                        aria-label={sendingTurn ? '发送中' : '发送'}
                        className="shrink-0"
                        style={
                          {
                            '--md-icon-button-state-layer-height': '44px',
                            '--md-icon-button-state-layer-width': '44px',
                            '--md-icon-button-icon-size': '22px',
                            '--md-icon-button-icon-color':
                              'var(--md-sys-color-on-primary-container)',
                          } as React.CSSProperties
                        }
                        disabled
                      >
                        <md-icon>{sendingTurn ? 'hourglass_top' : 'send'}</md-icon>
                      </md-icon-button>
                    )}
                  </div>
                </ChatComposer>
              ) : null
            }
          >
            <div className="max-w-md mx-auto flex flex-col gap-3 pb-8">
              {/* Terminal Banner */}
              {isTerminal && (
                <div className="rounded-2xl p-3.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] text-xs font-medium">
                  本次练习已{session.state === 'SKIPPED' ? '跳过' : '结束'}。您仍可返回训练中心查看其他日程或提交人工求助。
                </div>
              )}

              {/* Dialogue Stream */}
              <div>
                <section aria-label="情景对话记录" className="flex flex-col gap-3">
                  {session.transcript.length === 0 && !pendingUserText && (
                    <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                      请像在真实生活场景中一样，在下方输入您的第一句话，开启与模拟角色的沟通练习。
                    </div>
                  )}

                  {groupTurnsByDay(session.transcript).map((group) => (
                    <React.Fragment key={group.key}>
                      {group.label && <ChatDateDivider label={group.label} />}
                      {group.turns.map((turn) => (
                        <React.Fragment key={`${turn.turnNumber}-${turn.timestamp}`}>
                          <div className="flex justify-end">
                            <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed">
                              {turn.userText}
                            </div>
                          </div>

                          <div className="flex justify-start">
                            <div className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-2.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-sm leading-relaxed space-y-1">
                              <div>{turn.npcText}</div>
                              {turn.botEmotion && (
                                <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                                  角色状态：{turn.botEmotion}
                                </div>
                              )}
                            </div>
                          </div>

                          {(coachingByTurn.get(turn.turnNumber) ?? []).map((entry, idx) => (
                            <CoachingCueCard
                              key={`${entry.turnNumber}-${entry.requestedAt}-${idx}`}
                              entry={entry}
                              disabled={!isActive || sendingTurn || loadingReport}
                              onAdoptExample={handleAdoptExampleSentence}
                            />
                          ))}
                        </React.Fragment>
                      ))}
                    </React.Fragment>
                  ))}

                  {isActive && hasDialogue && !isTerminal && session.state !== 'COMPLETED' && !coachingHintDismissed && (
                    <aside
                      aria-label="策略提示"
                      className="rounded-2xl p-3 bg-[var(--md-sys-color-primary-container)]/55 text-[var(--md-sys-color-on-primary-container)] flex items-start gap-2.5"
                    >
                      <span
                        aria-hidden="true"
                        className="shrink-0 w-8 h-8 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center"
                      >
                        <md-icon style={{ '--md-icon-size': '18px' } as React.CSSProperties}>
                          lightbulb
                        </md-icon>
                      </span>
                      <p className="flex-1 text-xs leading-relaxed pt-1">
                        不知道下一句怎么说？点击输入框左侧的灯泡图标，可以查看沟通思路和示例。
                      </p>
                      <md-icon-button
                        aria-label="关闭策略提示"
                        className="shrink-0 -mt-1 -mr-1"
                        style={
                          {
                            '--md-icon-button-state-layer-height': '36px',
                            '--md-icon-button-state-layer-width': '36px',
                            '--md-icon-button-icon-size': '18px',
                            '--md-icon-button-icon-color':
                              'var(--md-sys-color-on-primary-container)',
                          } as React.CSSProperties
                        }
                        onClick={handleDismissCoachingHint}
                      >
                        <md-icon>close</md-icon>
                      </md-icon-button>
                    </aside>
                  )}

                  {checklistUpdated && (
                    <div
                      role="status"
                      aria-label="核对清单已更新"
                      className="rounded-2xl pl-3 pr-1.5 py-1.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] flex items-center gap-2"
                    >
                      <md-icon
                        aria-hidden="true"
                        className="shrink-0 text-[var(--md-sys-color-primary)]"
                        style={{ '--md-icon-size': '18px' } as React.CSSProperties}
                      >
                        checklist
                      </md-icon>
                      <span className="flex-1 text-xs font-medium">核对清单已更新</span>
                      <md-text-button onClick={handleOpenHelp}>查看清单</md-text-button>
                    </div>
                  )}

                  {orphanCoachingEntries.map((entry, idx) => (
                    <CoachingCueCard
                      key={`orphan-${entry.turnNumber}-${entry.requestedAt}-${idx}`}
                      entry={entry}
                      disabled={!isActive || sendingTurn || loadingReport}
                      onAdoptExample={handleAdoptExampleSentence}
                    />
                  ))}

                  {pendingUserText && (
                    <>
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[var(--md-sys-color-primary-container)]/80 text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed">
                          {pendingUserText}
                        </div>
                      </div>
                      <div className="flex justify-start">
                        <div
                          role="status"
                          className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-3 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-xs flex items-center gap-3"
                        >
                          <md-circular-progress indeterminate style={{ '--md-circular-progress-size': '20px' } as React.CSSProperties} />
                          <div className="space-y-0.5">
                            <div className="font-semibold">AI 角色正在思考回复...</div>
                            <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                              若等待超过 15 秒，本次等待将自动计入“故障/等待”
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {failedTurn && (
                    <div className="rounded-2xl p-3.5 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] text-xs space-y-2">
                      <div className="font-semibold">发送失败：{failedTurn.error}</div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate opacity-80">待重试：{failedTurn.text}</span>
                        <PrimaryButton
                          label="重试发送"
                          icon="refresh"
                          className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                          iconSize="16px"
                          disabled={sendingTurn || loadingReport || !isActive}
                          onClick={() => void handleRetryFailedTurn()}
                        />
                      </div>
                      {failedTurn.attemptCount >= 2 && (
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          <span className="opacity-85">已连续失败 {failedTurn.attemptCount} 次，您也可以：</span>
                          <md-outlined-button
                            type="button"
                            disabled={stateUpdating || loadingReport}
                            onClick={() => void handlePauseAndBack()}
                          >
                            <md-icon slot="icon">pause_circle</md-icon>
                            暂停并返回
                          </md-outlined-button>
                          <md-text-button
                            type="button"
                            onClick={() => setHelpSheetOpen(true)}
                          >
                            <md-icon slot="icon">support_agent</md-icon>
                            人工求助
                          </md-text-button>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {session.state === 'PAUSED' && (
                  <div className="mt-3 rounded-2xl p-3.5 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-xs font-medium flex items-center justify-between gap-2">
                    <span>当前练习已暂停，点击上方“继续”可恢复对话。</span>
                  </div>
                )}

                <div ref={chatEndRef} aria-hidden="true" className="h-0" />
              </div>

              {loadingReport && (
                <div
                  role="status"
                  className="rounded-2xl p-3.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-xs flex items-center gap-3"
                >
                  <md-circular-progress
                    indeterminate
                    style={{ '--md-circular-progress-size': '20px' } as React.CSSProperties}
                  />
                  <span className="font-semibold">正在生成复盘报告...</span>
                </div>
              )}
            </div>
          </TrialChatScrollArea>

          <TrialHelpSheet
            open={helpSheetOpen}
            onClose={() => setHelpSheetOpen(false)}
            topic={helpTopic}
            checklist={helpChecklist}
          />
        </>
      ) : phase === 'success' ? (
        <TrialSuccessScreen
          title={session.state === 'ABANDONED' ? '本次练习已结束' : '已完成本次沟通练习！'}
          subtitle={`第 ${session.trialDay} 天 · 第 ${session.practiceNumber} 次 · ${session.scenarioTitle}`}
          attemptNumber={session.attemptNumber}
          onContinue={() => setPhase('next_step')}
        >
          {parsedReport ? (
            <MistReportCard report={parsedReport} />
          ) : session.state === 'ABANDONED' ? (
            <p className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)] text-center">
              本次练习共记录 {session.transcript.length} 轮对话。请点击下方按钮继续记录练习后感受。
            </p>
          ) : null}
        </TrialSuccessScreen>
      ) : phase === 'post_session' ? (
        <TrialPostSessionSurveyScreen
          trialDay={session.trialDay}
          onComplete={() => {
            setPostCheckCompleted(true);
            onBack();
          }}
          onCancel={onBack}
        />
      ) : (
        <TrialNextStepScreen
          title="难点巩固再练"
          description="回想刚才的对话难点，尝试结合复盘建议重新组织一句更从容、具体的回应，再开启一轮巩固练习。"
          ariaLabel="难点巩固再练"
          attemptNumber={session.attemptNumber}
          selfAssessmentCompleted={selfAssessmentCompleted}
          repracticeCount={session.repracticeCount}
          repracticeNote={repracticeNote}
          noteLabel="再练一句试试（可选记录）"
          notePlaceholder="试着根据复盘建议重新组织一句话..."
          repracticing={repracticing}
          noteDisabled={repracticeRecordedForSessionIdRef.current === session.id}
          onRepracticeNoteChange={setRepracticeNote}
          onRepractice={() => void handleRepractice()}
          onFinish={handleFinishNextStep}
        />
      )}

      <SubmissionBlockingOverlay
        open={loadingReport || repracticing || stateUpdating}
      />
    </div>
  );
};
