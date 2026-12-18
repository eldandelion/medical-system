/**
 * MIST AI Training Workspace (Mobile MD3)
 * Interactive roleplay workspace with stage progress (1..4 -> 完成),
 * active vs technical-wait timers, coaching strategy & editable example chip,
 * multi-dimension review report, re-practice tracking, post-session check,
 * and completely isolated "人工求助" modal.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  intakeApi,
  TrialPracticeSessionDto,
  TrialSessionAction,
  TrialSessionCoachingEntryDto,
} from '../../api/intakeApi';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { QuestionnairePlayerPage } from '../../pages/QuestionnairePlayerPage';
import { OutlinedButton, PrimaryButton, SecondaryButton } from '../common/Buttons';
import { TrialHelpModal } from './TrialHelpModal';
import {
  ChatComposer,
  ChatDateDivider,
  createIdempotencyKey,
  groupTurnsByDay,
  PostSessionRatingSection,
  PracticeSessionHeader,
  TrialChatScrollArea,
  useSessionTimers,
  useVisualViewportSync,
} from './trialSessionShared';

export interface MistTrainingWorkspaceProps {
  session: TrialPracticeSessionDto;
  studentNumber?: string;
  onBack: () => void;
  onSessionUpdated?: (session: TrialPracticeSessionDto) => void;
}

interface ParsedDimensionScore {
  dimension: string;
  score: number;
  justification?: string;
  suggestion?: string;
}

interface ParsedMistReport {
  strengths: string[];
  dimensions: ParsedDimensionScore[];
  summary?: string;
  overallScore?: number;
}

function parseMistReport(rawReport: unknown): ParsedMistReport | null {
  if (!rawReport) return null;

  const listCandidate = Array.isArray(rawReport)
    ? rawReport
    : typeof rawReport === 'object' && Array.isArray((rawReport as Record<string, unknown>).items)
      ? ((rawReport as Record<string, unknown>).items as unknown[])
      : null;

  if (listCandidate) {
    const strengths: string[] = [];
    const dimensions: ParsedDimensionScore[] = [];

    for (const item of listCandidate) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      for (const key of ['strengths_01', 'strengths_02', 'strengths_03']) {
        if (typeof obj[key] === 'string' && obj[key].trim()) {
          strengths.push(obj[key].trim());
        }
      }
      if (typeof obj.dimension === 'string' && obj.dimension.trim()) {
        dimensions.push({
          dimension: obj.dimension.trim(),
          score: typeof obj.score === 'number' ? obj.score : Number(obj.score ?? 0),
          justification: typeof obj.justification === 'string' ? obj.justification : undefined,
          suggestion: typeof obj.suggestion === 'string' ? obj.suggestion : undefined,
        });
      }
    }

    if (strengths.length > 0 || dimensions.length > 0) {
      return { strengths, dimensions };
    }
  }

  if (typeof rawReport === 'object') {
    const obj = rawReport as Record<string, unknown>;
    const strengths: string[] = [];
    for (const key of ['strengths_01', 'strengths_02', 'strengths_03']) {
      if (typeof obj[key] === 'string' && obj[key].trim()) {
        strengths.push(obj[key].trim());
      }
    }
    if (Array.isArray(obj.strengths)) {
      for (const s of obj.strengths) {
        if (typeof s === 'string' && s.trim()) strengths.push(s.trim());
      }
    }

    const dimensions: ParsedDimensionScore[] = [];
    if (Array.isArray(obj.dimensions)) {
      for (const d of obj.dimensions) {
        if (d && typeof d === 'object') {
          const item = d as Record<string, unknown>;
          if (typeof item.dimension === 'string') {
            dimensions.push({
              dimension: item.dimension,
              score: typeof item.score === 'number' ? item.score : Number(item.score ?? 0),
              justification: typeof item.justification === 'string' ? item.justification : undefined,
              suggestion: typeof item.suggestion === 'string' ? item.suggestion : undefined,
            });
          }
        }
      }
    }

    return {
      strengths,
      dimensions,
      summary: typeof obj.summary === 'string' ? obj.summary : undefined,
      overallScore: typeof obj.overall_score === 'number' ? obj.overall_score : undefined,
    };
  }

  return null;
}

const STAGE_STEPS = [
  { stage: 1, label: '1' },
  { stage: 2, label: '2' },
  { stage: 3, label: '3' },
  { stage: 4, label: '4' },
  { stage: 5, label: '完成' },
] as const;

export const MistTrainingWorkspace: React.FC<MistTrainingWorkspaceProps> = ({
  session: initialSession,
  studentNumber,
  onBack,
  onSessionUpdated,
}) => {
  const auth = useOptionalAuth();
  const { showSnackbar } = useSnackbar();
  const resolvedStudentNumber = studentNumber || auth?.student?.studentNumber || '';

  const [session, setSession] = useState<TrialPracticeSessionDto>(initialSession);
  const [inputText, setInputText] = useState('');
  const [promptAdopted, setPromptAdopted] = useState(false);

  const [sendingTurn, setSendingTurn] = useState(false);
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [failedTurn, setFailedTurn] = useState<{
    text: string;
    promptAdopted: boolean;
    idempotencyKey: string;
    error: string;
  } | null>(null);

  const [loadingCoaching, setLoadingCoaching] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [stateUpdating, setStateUpdating] = useState(false);
  const [repracticing, setRepracticing] = useState(false);
  const [repracticeNote, setRepracticeNote] = useState('');

  const [postMood, setPostMood] = useState<number>(initialSession.postMood ?? 6);
  const [postBurden, setPostBurden] = useState<number>(initialSession.postBurden ?? 2);
  const [savingRatings, setSavingRatings] = useState(false);
  const [postCheckOpen, setPostCheckOpen] = useState(false);
  const [postCheckCompleted, setPostCheckCompleted] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  const reportIdempotencyKeyRef = useRef<string | null>(null);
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

  const latestCoaching: TrialSessionCoachingEntryDto | null = useMemo(() => {
    if (!session.coachingHistory || session.coachingHistory.length === 0) return null;
    return session.coachingHistory[session.coachingHistory.length - 1];
  }, [session.coachingHistory]);

  const currentStage = useMemo(() => {
    if (session.state === 'COMPLETED' || session.report) return 5;
    const stageFromCoaching = latestCoaching?.currentStage;
    if (typeof stageFromCoaching === 'number' && stageFromCoaching >= 1) {
      return Math.min(5, stageFromCoaching);
    }
    return 1;
  }, [session.state, session.report, latestCoaching]);

  const parsedReport = useMemo(() => parseMistReport(session.report), [session.report]);

  const isActive = session.state === 'ACTIVE';
  const hasDialogue = session.transcript.length > 0;
  const isTerminal = session.state === 'SKIPPED' || session.state === 'ABANDONED';

  const sendTurnInternal = async (
    text: string,
    adopted: boolean,
    idempotencyKey: string
  ) => {
    setSendingTurn(true);
    setPendingUserText(text);
    setFailedTurn(null);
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
      applySessionUpdate(updated);
      setInputText('');
      setPromptAdopted(false);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '发送回复失败，请重试';
      setFailedTurn({
        text,
        promptAdopted: adopted,
        idempotencyKey,
        error: message,
      });
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setSendingTurn(false);
      setPendingUserText(null);
    }
  };

  const handleSendTurn = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || sendingTurn || !isActive) return;
    const key = createIdempotencyKey();
    await sendTurnInternal(trimmed, promptAdopted, key);
  };

  const handleRetryFailedTurn = async () => {
    if (!failedTurn || sendingTurn || !isActive) return;
    await sendTurnInternal(
      failedTurn.text,
      failedTurn.promptAdopted,
      failedTurn.idempotencyKey
    );
  };

  const handleRequestCoaching = async () => {
    if (loadingCoaching || !isActive || !hasDialogue) return;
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
      applySessionUpdate(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '获取策略建议失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setLoadingCoaching(false);
    }
  };

  const handleAdoptExampleSentence = () => {
    if (!latestCoaching?.exampleSentence) return;
    setInputText(latestCoaching.exampleSentence);
    setPromptAdopted(true);
    setFailedTurn(null);
  };

  const handleRequestReport = async () => {
    if (loadingReport || !hasDialogue || isTerminal) return;
    const reportKey = reportIdempotencyKeyRef.current ?? createIdempotencyKey();
    reportIdempotencyKeyRef.current = reportKey;
    setLoadingReport(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.requestTrialReport(session.id, {
          postMood,
          postBurden,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
          idempotencyKey: reportKey,
        })
      );
      reportIdempotencyKeyRef.current = null;
      applySessionUpdate(updated);
      showSnackbar({ message: '已生成复盘报告', icon: 'task_alt' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '生成复盘报告失败，请重试';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setLoadingReport(false);
    }
  };

  const handleRepractice = async () => {
    if (repracticing || isTerminal) return;
    setRepracticing(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.recordTrialRepractice(session.id, 'COMPLETED', {
          note: repracticeNote.trim() || undefined,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        })
      );
      applySessionUpdate(updated);
      setRepracticeNote('');
      showSnackbar({
        message: `已记录针对难点再练（累计 ${updated.repracticeCount} 次）`,
        icon: 'replay',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '记录再练失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setRepracticing(false);
    }
  };

  const handleStateAction = async (action: TrialSessionAction) => {
    if (stateUpdating) return;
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
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '更新练习状态失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setStateUpdating(false);
    }
  };

  const handleSaveRatings = async () => {
    if (savingRatings) return;
    setSavingRatings(true);
    try {
      const updated = await runTrackedRequest(() =>
        intakeApi.updateTrialSessionState(session.id, {
          action: 'COMPLETE',
          postMood,
          postBurden,
          activeSeconds,
          technicalIssueSeconds,
          clientEventAt: new Date().toISOString(),
        })
      );
      applySessionUpdate(updated);
      showSnackbar({ message: '已保存练习后心情与负担评分', icon: 'check_circle' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '保存评分失败';
      showSnackbar({ message, variant: 'error', icon: 'error' });
    } finally {
      setSavingRatings(false);
    }
  };

  const chatScrollKey = `${session.transcript.length}|${pendingUserText ? 'pending' : ''}|${failedTurn ? 'failed' : ''}|${session.coachingHistory?.length ?? 0}`;

  return (
    <div
      ref={rootRef}
      data-testid="training-workspace"
      className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
    >
      <PracticeSessionHeader
        session={session}
        armLabel="MIST AI 沟通训练"
        activeSeconds={activeSeconds}
        stateUpdating={stateUpdating}
        onStateAction={(action) => void handleStateAction(action)}
        onOpenHelp={() => setHelpModalOpen(true)}
        onBack={onBack}
      >
        {/* Stage Progress Indicator (1..4 -> 完成) */}
        <div
          aria-label="训练阶段进度"
          className="flex items-center gap-1.5 pt-0.5"
        >
          <span className="text-[11px] font-semibold text-[var(--md-sys-color-on-surface-variant)] shrink-0 mr-1">
            阶段进度
          </span>
          {STAGE_STEPS.map((step) => {
            const isDone = currentStage > step.stage;
            const isCurrent = currentStage === step.stage;
            return (
              <div
                key={step.stage}
                data-stage={step.stage}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex-1 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : isDone
                      ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                      : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {step.label}
              </div>
            );
          })}
        </div>
      </PracticeSessionHeader>

      <TrialChatScrollArea scrollKey={chatScrollKey} endAnchorRef={chatEndRef}>
        <div className="max-w-md mx-auto space-y-4 pb-8">
          {/* Paused / Terminal Banner */}
          {session.state === 'PAUSED' && (
            <div className="rounded-2xl p-3.5 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-xs font-medium flex items-center justify-between gap-2">
              <span>当前练习已暂停，点击上方“继续”可恢复对话。</span>
            </div>
          )}
          {isTerminal && (
            <div className="rounded-2xl p-3.5 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] text-xs font-medium">
              本次练习已{session.state === 'SKIPPED' ? '跳过' : '中止'}。您仍可返回训练中心查看其他日程或提交人工求助。
            </div>
          )}

          {/* Dialogue Stream */}
          <section aria-label="情景对话记录" className="space-y-3">
            {session.transcript.length === 0 && !pendingUserText && (
              <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                请像在真实生活场景中一样，在下方输入您的第一句话，开启与模拟角色的沟通练习。
              </div>
            )}

            {groupTurnsByDay(session.transcript).map((group) => (
              <React.Fragment key={group.key}>
                {group.label && <ChatDateDivider label={group.label} />}
                {group.turns.map((turn) => (
                  <div key={`${turn.turnNumber}-${turn.timestamp}`} className="space-y-2.5">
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
                  </div>
                ))}
              </React.Fragment>
            ))}

            {pendingUserText && (
              <div className="space-y-2.5">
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
              </div>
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
                    disabled={sendingTurn || !isActive}
                    onClick={() => void handleRetryFailedTurn()}
                  />
                </div>
              </div>
            )}
          </section>

          <div ref={chatEndRef} aria-hidden="true" className="-mt-4 h-0" />

          {/* Coaching Strategy Panel */}
          {latestCoaching && (
            <section
              aria-label="策略辅导建议"
              className="rounded-2xl p-4 bg-[var(--md-sys-color-secondary-container)]/50 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  <md-icon className="text-[var(--md-sys-color-primary)]">psychology_alt</md-icon>
                  <span>策略辅导（第 {latestCoaching.turnNumber} 轮）</span>
                </div>
                {typeof latestCoaching.score === 'number' && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)]">
                    阻力分 {latestCoaching.score}/10
                  </span>
                )}
              </div>

              {latestCoaching.goalContent && (
                <div className="text-xs text-[var(--md-sys-color-on-surface)]">
                  <span className="font-semibold">当前目标：</span>
                  {latestCoaching.goalContent}
                </div>
              )}

              {latestCoaching.strategyName && (
                <div className="text-xs text-[var(--md-sys-color-on-surface)]">
                  <span className="font-semibold">推荐策略：</span>
                  {latestCoaching.strategyName}
                </div>
              )}

              {latestCoaching.strategyDescription && (
                <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  {latestCoaching.strategyDescription}
                </p>
              )}

              {latestCoaching.exampleSentence && (
                <div className="pt-1 space-y-2">
                  <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)] text-xs text-[var(--md-sys-color-on-surface)] leading-relaxed">
                    <span className="font-semibold text-[var(--md-sys-color-primary)]">示例参考：</span>
                    {latestCoaching.exampleSentence}
                  </div>
                  <md-assist-chip
                    label="填入可编辑示例句"
                    aria-label="填入可编辑示例句"
                    disabled={!isActive || sendingTurn}
                    onClick={handleAdoptExampleSentence}
                  >
                    <md-icon slot="icon">edit_note</md-icon>
                  </md-assist-chip>
                </div>
              )}
            </section>
          )}

          {/* Pre-Report Finish & Post-Session Mood/Burden */}
          {!parsedReport && hasDialogue && !isTerminal && (
            <section className="space-y-3">
              <PostSessionRatingSection
                trialDay={session.trialDay}
                postMood={postMood}
                postBurden={postBurden}
                onPostMoodChange={setPostMood}
                onPostBurdenChange={setPostBurden}
                postCheckCompleted={postCheckCompleted}
                onOpenPostCheck={() => setPostCheckOpen(true)}
              />

              <PrimaryButton
                label={loadingReport ? '正在生成复盘报告...' : '生成复盘报告'}
                icon="summarize"
                className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
                disabled={loadingReport || sendingTurn}
                onClick={() => void handleRequestReport()}
              />
            </section>
          )}

          {/* Review Report & Re-practice View */}
          {parsedReport && (
            <section aria-label="练习复盘报告" className="space-y-4">
              <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)]">
                    练习复盘报告
                  </h3>
                  {typeof parsedReport.overallScore === 'number' && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                      综合 {parsedReport.overallScore} 分
                    </span>
                  )}
                </div>

                {parsedReport.summary && (
                  <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                    {parsedReport.summary}
                  </p>
                )}

                {parsedReport.strengths.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[var(--md-sys-color-primary)]">
                      本次表现亮点
                    </div>
                    <ul className="space-y-1.5">
                      {parsedReport.strengths.map((item, idx) => (
                        <li
                          key={idx}
                          className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface)] bg-[var(--md-sys-color-primary-container)]/40 px-3 py-2 rounded-xl"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {parsedReport.dimensions.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
                      四维能力评估（0–10 分）
                    </div>
                    {parsedReport.dimensions.map((dim) => (
                      <div
                        key={dim.dimension}
                        className="rounded-xl p-3 bg-[var(--md-sys-color-surface)] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--md-sys-color-on-surface)]">
                            {dim.dimension}
                          </span>
                          <span className="text-xs font-mono font-bold text-[var(--md-sys-color-primary)]">
                            {dim.score} / 10
                          </span>
                        </div>
                        <md-linear-progress value={dim.score} max={10} />
                        {dim.justification && (
                          <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                            评价：{dim.justification}
                          </p>
                        )}
                        {dim.suggestion && (
                          <p className="text-[11px] text-[var(--md-sys-color-primary)]">
                            建议：{dim.suggestion}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <PostSessionRatingSection
                trialDay={session.trialDay}
                postMood={postMood}
                postBurden={postBurden}
                onPostMoodChange={setPostMood}
                onPostBurdenChange={setPostBurden}
                postCheckCompleted={postCheckCompleted}
                onOpenPostCheck={() => setPostCheckOpen(true)}
                showSaveRatingsButton
                savingRatings={savingRatings}
                onSaveRatings={() => void handleSaveRatings()}
              />

              {/* Re-practice Card */}
              <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                    难点巩固再练
                  </h4>
                  <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
                    已再练 {session.repracticeCount} 次
                  </span>
                </div>

                <md-outlined-text-field
                  type="textarea"
                  rows={2}
                  label="再练一句试试（可选记录）"
                  placeholder="试着根据复盘建议重新组织一句话..."
                  value={repracticeNote}
                  disabled={repracticing}
                  className="w-full"
                  onInput={(e: Event) => {
                    const target = e.target as HTMLInputElement | null;
                    setRepracticeNote(target?.value ?? '');
                  }}
                />

                <div className="flex items-center justify-between gap-2">
                  <SecondaryButton
                    label={repracticing ? '记录中...' : '针对难点再练一次'}
                    icon="replay"
                    className="h-10 min-h-[40px] px-4 text-xs rounded-full"
                    iconSize="18px"
                    disabled={repracticing}
                    onClick={() => void handleRepractice()}
                  />
                  <OutlinedButton
                    label="返回训练中心"
                    className="h-10 min-h-[40px] px-4 text-xs rounded-full"
                    onClick={onBack}
                  />
                </div>
              </div>
            </section>
          )}
        </div>
      </TrialChatScrollArea>

      {/* Message Composer pinned to the bottom, riding above the virtual keyboard */}
      {!parsedReport && !isTerminal && (
        <ChatComposer>
          <div className="flex items-end gap-2">
            <md-filled-tonal-icon-button
              aria-label={loadingCoaching ? '生成建议中' : '获取策略建议'}
              className="shrink-0"
              style={
                {
                  '--md-filled-tonal-icon-button-container-height': '48px',
                  '--md-filled-tonal-icon-button-container-width': '48px',
                  '--md-filled-tonal-icon-button-icon-size': '22px',
                } as React.CSSProperties
              }
              disabled={!isActive || !hasDialogue || loadingCoaching || sendingTurn}
              onClick={() => void handleRequestCoaching()}
            >
              <md-icon>{loadingCoaching ? 'hourglass_top' : 'lightbulb'}</md-icon>
            </md-filled-tonal-icon-button>

            <md-filled-text-field
              label="输入您的沟通回复"
              value={inputText}
              disabled={!isActive || sendingTurn}
              className="flex-1 min-w-0"
              style={
                {
                  '--md-filled-text-field-container-shape': '24px',
                  '--md-filled-text-field-container-color':
                    'var(--md-sys-color-surface-container-high)',
                  '--md-filled-text-field-active-indicator-height': '0px',
                  '--md-filled-text-field-focus-active-indicator-height': '0px',
                  '--md-filled-text-field-hover-active-indicator-height': '0px',
                  '--md-filled-text-field-disabled-active-indicator-height': '0px',
                  '--md-filled-text-field-disabled-container-color':
                    'var(--md-sys-color-surface-container-high)',
                  '--md-filled-text-field-disabled-container-opacity': '1',
                  '--md-filled-text-field-with-label-top-space': '4px',
                  '--md-filled-text-field-with-label-bottom-space': '4px',
                } as React.CSSProperties
              }
              onInput={(e: Event) => {
                const target = e.target as HTMLInputElement | null;
                setInputText(target?.value ?? '');
              }}
              onChange={(e: Event) => {
                const target = e.target as HTMLInputElement | null;
                setInputText(target?.value ?? '');
              }}
            />

            <md-filled-icon-button
              aria-label={sendingTurn ? '发送中' : '发送'}
              className="shrink-0"
              style={
                {
                  '--md-filled-icon-button-container-height': '48px',
                  '--md-filled-icon-button-container-width': '48px',
                  '--md-filled-icon-button-icon-size': '22px',
                } as React.CSSProperties
              }
              disabled={!isActive || sendingTurn || !inputText.trim()}
              onClick={() => void handleSendTurn()}
            >
              <md-icon>{sendingTurn ? 'hourglass_top' : 'send'}</md-icon>
            </md-filled-icon-button>
          </div>

          {!hasDialogue && (
            <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
              完成第一轮对话后，即可点击“获取策略建议”查看分步沟通技巧。
            </p>
          )}
        </ChatComposer>
      )}

      <TrialHelpModal
        open={helpModalOpen}
        trialDay={session.trialDay}
        sessionId={session.id}
        onClose={() => setHelpModalOpen(false)}
      />

      {postCheckOpen && (
        <QuestionnairePlayerPage
          scaleCode="trial_post_session_check"
          studentNumber={resolvedStudentNumber}
          trialTimepoint={`DAY_${session.trialDay}`}
          onClose={(completed) => {
            setPostCheckOpen(false);
            if (completed) {
              setPostCheckCompleted(true);
            }
          }}
        />
      )}
    </div>
  );
};
