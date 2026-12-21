/**
 * Control Group Training Workspace (Mobile MD3)
 * Structured scripted practice for Days 2/4/6 with preset reply <md-filter-chip> options,
 * <md-outlined-text-field> reflection input, fixed <md-checkbox> self-check checklist,
 * re-practice steps, completion summary, post-session check, and help bottom sheet.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ControlPresetOptionDto,
  intakeApi,
  TrialPracticeSessionDto,
  TrialSessionAction,
} from '../../api/intakeApi';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { QuestionnairePlayerPage } from '../../pages/QuestionnairePlayerPage';
import { SecondaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';
import { TrialHelpSheet } from './TrialHelpSheet';
import {
  resolvePostSessionNextPhase,
  TrialNextStepScreen,
  TrialPostBurdenScreen,
  TrialPostMoodScreen,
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

export interface ControlTrainingWorkspaceProps {
  session: TrialPracticeSessionDto;
  studentNumber?: string;
  initialPostCheckCompleted?: boolean;
  onBack: () => void;
  onSessionUpdated?: (session: TrialPracticeSessionDto) => void;
}

export const ControlTrainingWorkspace: React.FC<ControlTrainingWorkspaceProps> = ({
  session: initialSession,
  studentNumber,
  initialPostCheckCompleted = false,
  onBack,
  onSessionUpdated,
}) => {
  const auth = useOptionalAuth();
  const { showSnackbar } = useSnackbar();
  const resolvedStudentNumber = studentNumber || auth?.student?.studentNumber || '';

  const [session, setSession] = useState<TrialPracticeSessionDto>(initialSession);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [reflectionText, setReflectionText] = useState('');
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  const [sendingTurn, setSendingTurn] = useState(false);
  const [syncingChecklist, setSyncingChecklist] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [stateUpdating, setStateUpdating] = useState(false);
  const [repracticing, setRepracticing] = useState(false);
  const [repracticeNote, setRepracticeNote] = useState('');

  const [postMood, setPostMood] = useState<number>(initialSession.postMood ?? 6);
  const [postBurden, setPostBurden] = useState<number>(initialSession.postBurden ?? 2);
  const [savingRatings, setSavingRatings] = useState(false);
  const [postCheckCompleted, setPostCheckCompleted] = useState(initialPostCheckCompleted);
  const [helpSheetOpen, setHelpSheetOpen] = useState(false);
  const [phase, setPhase] = useState<TrialSessionPhase>(
    initialSession.state === 'COMPLETED' ? 'success' : 'chat'
  );

  const reportIdempotencyKeyRef = useRef<string | null>(null);
  const repracticeRecordedForSessionIdRef = useRef<number | null>(null);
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
    setSelectedPresetId(null);
    setReflectionText('');
    setCheckedItems({});
    reportIdempotencyKeyRef.current = null;
    setPostMood(nextSession.postMood ?? 6);
    setPostBurden(nextSession.postBurden ?? 2);
    setRepracticeNote('');
    repracticeRecordedForSessionIdRef.current = null;
    setHelpSheetOpen(false);
    setPhase('chat');
    applySessionUpdate(nextSession);
  };

  const script = session.controlScript ?? null;
  const nextTurnNumber = session.transcript.length + 1;
  const isActive = session.state === 'ACTIVE';
  const hasDialogue = session.transcript.length > 0;
  const isTerminal = session.state === 'SKIPPED' || session.state === 'ABANDONED';
  const hasReport = Boolean(session.report);
  const canSend = isActive && !sendingTurn && Boolean(reflectionText.trim() || selectedPresetId);

  const presetOptionsForTurn: ControlPresetOptionDto[] = useMemo(() => {
    if (!script?.presetReplyOptions?.length) return [];
    const matching = script.presetReplyOptions.filter(
      (opt) => opt.turnNumber === nextTurnNumber
    );
    return matching.length > 0 ? matching : script.presetReplyOptions;
  }, [script, nextTurnNumber]);

  const checklistItems: string[] = useMemo(() => {
    if (script?.fixedChecklist?.length) return script.fixedChecklist;
    const lastCoaching = session.coachingHistory[session.coachingHistory.length - 1];
    return lastCoaching?.checklist ?? [];
  }, [script, session.coachingHistory]);

  const checkedCount = checklistItems.filter((_, idx) => Boolean(checkedItems[idx])).length;

  const handleSelectPreset = (opt: ControlPresetOptionDto) => {
    if (!isActive || sendingTurn) return;
    if (selectedPresetId === opt.id) {
      setSelectedPresetId(null);
      return;
    }
    setSelectedPresetId(opt.id);
    setReflectionText(opt.text);
  };

  const handleToggleChecklist = (index: number, nextChecked?: boolean) => {
    setCheckedItems((prev) => ({
      ...prev,
      [index]: nextChecked !== undefined ? nextChecked : !prev[index],
    }));
  };

  const handleSubmitTurn = async () => {
    if (!isActive || sendingTurn) return;
    const trimmed = reflectionText.trim();
    if (!trimmed && !selectedPresetId) return;

    setSendingTurn(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.submitTrialTurn(session.id, {
          ...(trimmed ? { userText: trimmed } : {}),
          ...(selectedPresetId ? { presetOptionId: selectedPresetId } : {}),
          firstResponse:
            session.transcript.length === 0
              ? trimmed ||
                presetOptionsForTurn.find((o) => o.id === selectedPresetId)?.text
              : undefined,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
          idempotencyKey: createIdempotencyKey(),
        })
      );
      applySessionUpdate(updated);
      setReflectionText('');
      setSelectedPresetId(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '提交练习回应失败，请重试';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setSendingTurn(false);
    }
  };

  const handleSyncChecklist = async () => {
    if (!isActive || !hasDialogue || syncingChecklist) return;
    setSyncingChecklist(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.requestTrialCoaching(session.id, {
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
          idempotencyKey: createIdempotencyKey(),
        })
      );
      applySessionUpdate(updated);
      showSnackbar({ message: '已记录自查清单状态', icon: 'checklist' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '记录自查清单失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setSyncingChecklist(false);
    }
  };

  const handleRepractice = async () => {
    if (session.state === 'SKIPPED' || repracticing) return;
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
      const message = err instanceof Error ? err.message : '开启新一轮练习失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setRepracticing(false);
    }
  };

  const handleRequestReport = async () => {
    if (loadingReport || sendingTurn || !hasDialogue || isTerminal) return;
    const reportKey = reportIdempotencyKeyRef.current ?? createIdempotencyKey();
    reportIdempotencyKeyRef.current = reportKey;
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
      showSnackbar({ message: '已生成练习小结', icon: 'task_alt' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '生成练习小结失败，请重试';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setLoadingReport(false);
    }
  };

  const handleStateAction = async (action: TrialSessionAction) => {
    if (stateUpdating || loadingReport) return;
    if (action === 'ABANDON' && hasDialogue && !isTerminal) {
      await handleRequestReport();
      return;
    }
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
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setStateUpdating(false);
    }
  };

  const handlePauseAndBack = async () => {
    if (stateUpdating) return;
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
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setStateUpdating(false);
    }
  };

  const handleSavePostMood = async () => {
    if (savingRatings) return;
    setSavingRatings(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.updateTrialSessionState(session.id, {
          action: session.state === 'ABANDONED' ? 'ABANDON' : 'COMPLETE',
          postMood,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        })
      );
      applySessionUpdate(updated);
      showSnackbar({ message: '已保存练习后心情评分', icon: 'check_circle' });
      const nextPhase = resolvePostSessionNextPhase(updated, postCheckCompleted);
      if (nextPhase) {
        setPhase(nextPhase);
      } else {
        onBack();
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '保存心情评分失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setSavingRatings(false);
    }
  };

  const handleSavePostBurden = async () => {
    if (savingRatings) return;
    setSavingRatings(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.updateTrialSessionState(session.id, {
          action: session.state === 'ABANDONED' ? 'ABANDON' : 'COMPLETE',
          postBurden,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        })
      );
      applySessionUpdate(updated);
      showSnackbar({ message: '已保存主观心理负担评分', icon: 'check_circle' });
      const nextPhase = resolvePostSessionNextPhase(updated, postCheckCompleted);
      if (nextPhase) {
        setPhase(nextPhase);
      } else {
        onBack();
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '保存负担评分失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setSavingRatings(false);
    }
  };

  const selfAssessmentCompleted =
    resolvePostSessionNextPhase(session, postCheckCompleted) === null;

  const handleFinishNextStep = () => {
    const nextPhase = resolvePostSessionNextPhase(session, postCheckCompleted);
    if (nextPhase) {
      setPhase(nextPhase);
    } else {
      onBack();
    }
  };

  const helpTopic = script ? (
    <section
      aria-label="情境脚本说明"
      className="rounded-2xl p-3 bg-[var(--md-sys-color-surface-container-low)] space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
          主题：{script.theme}
        </h3>
        <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
          第 {session.transcript.length} / {script.npcTurns.length || 3} 轮
        </span>
      </div>

      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface)]">
        {script.scenarioContext}
      </p>

      <div className="p-3 rounded-xl bg-[var(--md-sys-color-secondary-container)]/40 text-xs text-[var(--md-sys-color-on-surface)]">
        <div className="flex items-center gap-1.5 font-semibold text-[var(--md-sys-color-primary)]">
          <md-icon style={{ '--md-icon-size': '16px' } as React.CSSProperties}>lightbulb</md-icon>
          引导提示
        </div>
        <p className="mt-1 leading-relaxed">{script.fixedPrompt}</p>
      </div>
    </section>
  ) : null;

  const helpChecklist = checklistItems.length > 0 ? (
    <section
      aria-label="自我核对清单"
      className="rounded-2xl p-3 bg-[var(--md-sys-color-surface-container-low)] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
          固定自我核对清单
        </h3>
        <span className="text-xs font-mono font-semibold text-[var(--md-sys-color-primary)]">
          {checkedCount} / {checklistItems.length}
        </span>
      </div>

      <GroupedInfoList
        fallbackText=""
        rowClassName="bg-[var(--md-sys-color-surface-container)]"
        items={checklistItems.map((item, idx) => ({
          id: `checklist-${idx}`,
          label: item,
          value: '',
          labelClassName: 'whitespace-normal!',
          onClick: () => handleToggleChecklist(idx),
          trailing: (
            <md-checkbox
              checked={Boolean(checkedItems[idx])}
              aria-label={item}
              onClick={(e: React.MouseEvent) => e.stopPropagation()}
              onChange={(e: Event) => {
                const target = e.target as HTMLInputElement | null;
                handleToggleChecklist(idx, Boolean(target?.checked));
              }}
            />
          ),
        }))}
      />

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
          {session.coachingHistory.length > 0
            ? `已同步核对记录 ${session.coachingHistory.length} 次`
            : '完成一轮回应后可同步核对记录'}
        </span>
        <SecondaryButton
          label={syncingChecklist ? '同步中...' : '同步核对记录'}
          icon="checklist"
          className="h-9 min-h-[36px] px-4 text-xs rounded-full"
          iconSize="16px"
          disabled={!isActive || !hasDialogue || syncingChecklist}
          onClick={() => void handleSyncChecklist()}
        />
      </div>
    </section>
  ) : null;

  return (
    <div
      ref={rootRef}
      data-testid="training-workspace"
      className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      {phase === 'chat' && (
        <>
          <PracticeSessionHeader
            session={session}
            armLabel="标准化书面练习"
            activeSeconds={activeSeconds}
            stateUpdating={stateUpdating || loadingReport}
            onStateAction={(action) => void handleStateAction(action)}
            onOpenHelp={() => setHelpSheetOpen(true)}
            onBack={onBack}
            onPauseAndBack={() => void handlePauseAndBack()}
          />

          <TrialChatScrollArea
            scrollKey={session.transcript.length}
            endAnchorRef={chatEndRef}
            scrollPaddingBottomClassName={
              presetOptionsForTurn.length > 0
                ? 'pb-[calc(env(safe-area-inset-bottom,0px)+9rem)]'
                : 'pb-[calc(env(safe-area-inset-bottom,0px)+6rem)]'
            }
            scrollToBottomBottomClassName={
              presetOptionsForTurn.length > 0
                ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+9rem)]'
                : 'bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)]'
            }
            composer={
              !hasReport && !isTerminal ? (
                <ChatComposer>
                  {presetOptionsForTurn.length > 0 && (
                    <div className="pointer-events-auto overflow-x-auto overflow-y-hidden overscroll-x-contain -mx-1 px-1 py-1">
                      <md-chip-set aria-label="预设回应选项" className="flex-nowrap w-max">
                        {presetOptionsForTurn.map((opt) => (
                          <md-filter-chip
                            key={opt.id}
                            className="shrink-0"
                            label={opt.label}
                            aria-label={opt.label}
                            selected={selectedPresetId === opt.id}
                            disabled={!isActive || sendingTurn}
                            onClick={() => handleSelectPreset(opt)}
                          />
                        ))}
                      </md-chip-set>
                    </div>
                  )}

                  <div className="pointer-events-auto bg-[var(--md-sys-color-primary-container)] rounded-full p-1.5 shadow-md flex items-center gap-1.5">
                    <ChatInputField
                      label="您的练习反思"
                      value={reflectionText}
                      disabled={!isActive || sendingTurn}
                      onChange={setReflectionText}
                    />

                    {canSend ? (
                      <md-filled-icon-button
                        aria-label="提交本轮回应"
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
                        onClick={() => void handleSubmitTurn()}
                      >
                        <md-icon>send</md-icon>
                      </md-filled-icon-button>
                    ) : (
                      <md-icon-button
                        aria-label={sendingTurn ? '提交中' : '提交本轮回应'}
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
            <div className="max-w-md mx-auto space-y-4 pb-8">
              {/* Dialogue History */}
              {session.transcript.length > 0 && (
                <section aria-label="脚本练习记录" className="space-y-3">
                  {groupTurnsByDay(session.transcript).map((group) => (
                    <React.Fragment key={group.key}>
                      {group.label && <ChatDateDivider label={group.label} />}
                      {group.turns.map((turn) => (
                        <div key={`${turn.turnNumber}-${turn.timestamp}`} className="space-y-2">
                          <div className="flex justify-end">
                            <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm leading-relaxed">
                              {turn.userText}
                            </div>
                          </div>
                          <div className="flex justify-start">
                            <div className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-2.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-sm leading-relaxed">
                              {turn.npcText}
                            </div>
                          </div>
                        </div>
                      ))}
                    </React.Fragment>
                  ))}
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
        </>
      )}

      {phase === 'success' && (
        <TrialSuccessScreen
          title={session.state === 'ABANDONED' ? '本次练习已结束' : '本次标准化脚本练习已完成'}
          subtitle={`第 ${session.trialDay} 天 · 标准化书面练习`}
          attemptNumber={session.attemptNumber}
          onContinue={() => setPhase('next_step')}
        >
          <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-2">
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] leading-relaxed text-center">
              {session.state === 'ABANDONED'
                ? `本次练习已提前结束，共记录 ${session.transcript.length} 轮书面练习回应，累计再练 ${session.repracticeCount} 次。`
                : `您已完成 ${session.transcript.length} 轮书面练习回应，累计再练 ${session.repracticeCount} 次。`}
            </p>
          </div>
        </TrialSuccessScreen>
      )}

      {phase === 'post_mood' && (
        <TrialPostMoodScreen
          trialDay={session.trialDay}
          postMood={postMood}
          onPostMoodChange={setPostMood}
          saving={savingRatings}
          onSaveAndContinue={() => void handleSavePostMood()}
        />
      )}

      {phase === 'post_burden' && (
        <TrialPostBurdenScreen
          trialDay={session.trialDay}
          postBurden={postBurden}
          onPostBurdenChange={setPostBurden}
          saving={savingRatings}
          onSaveAndContinue={() => void handleSavePostBurden()}
        />
      )}

      {phase === 'post_check' && (
        <QuestionnairePlayerPage
          scaleCode="trial_post_session_check"
          studentNumber={resolvedStudentNumber}
          trialTimepoint={`DAY_${session.trialDay}`}
          disableExit
          alwaysShowIntro
          onClose={(completed) => {
            if (completed) {
              setPostCheckCompleted(true);
              onBack();
            }
          }}
        />
      )}

      {phase === 'next_step' && (
        <TrialNextStepScreen
          title="巩固再练步骤"
          ariaLabel="难点再练步骤"
          description="您可以根据以下巩固步骤进行针对性再练，或继续完成自评。"
          attemptNumber={session.attemptNumber}
          selfAssessmentCompleted={selfAssessmentCompleted}
          repracticeCount={session.repracticeCount}
          repracticeSteps={script?.repracticeSteps}
          repracticeNote={repracticeNote}
          noteLabel="再练巩固记录（可选）"
          notePlaceholder="写下你调整后的表达或练习体会..."
          repracticing={repracticing}
          noteDisabled={repracticeRecordedForSessionIdRef.current === session.id}
          onRepracticeNoteChange={setRepracticeNote}
          onRepractice={() => void handleRepractice()}
          onFinish={handleFinishNextStep}
        />
      )}
    </div>
  );
};
