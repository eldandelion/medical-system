import React from 'react';
import '@material/web/iconbutton/icon-button.js';
import type {
  TrialPracticeSessionDto,
  TrialSessionCoachingEntryDto,
} from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { MistCoachingCueCard } from './MistCoachingCueCard';
import {
  ChatDateDivider,
  ChatMessageBubble,
  ChatStatusBubble,
  groupTurnsByDay,
} from './trialSessionShared';

export interface FailedTurnState {
  text: string;
  promptAdopted: boolean;
  idempotencyKey: string;
  error: string;
  attemptCount: number;
}

export interface MistDialogueStreamProps {
  session: TrialPracticeSessionDto;
  isActive: boolean;
  hasDialogue: boolean;
  isTerminal: boolean;
  sendingTurn: boolean;
  loadingReport: boolean;
  stateUpdating: boolean;
  pendingUserText: string | null;
  failedTurn: FailedTurnState | null;
  coachingByTurn: Map<number, TrialSessionCoachingEntryDto[]>;
  orphanCoachingEntries: TrialSessionCoachingEntryDto[];
  coachingHintDismissed: boolean;
  checklistUpdated: boolean;
  chatEndRef: React.RefObject<HTMLDivElement | null>;
  onAdoptExample: (exampleSentence: string) => void;
  onDismissCoachingHint: () => void;
  onOpenHelp: () => void;
  onRetryFailedTurn: () => void;
  onPauseAndBack: () => void;
}

export const MistDialogueStream: React.FC<MistDialogueStreamProps> = ({
  session,
  isActive,
  hasDialogue,
  isTerminal,
  sendingTurn,
  loadingReport,
  stateUpdating,
  pendingUserText,
  failedTurn,
  coachingByTurn,
  orphanCoachingEntries,
  coachingHintDismissed,
  checklistUpdated,
  chatEndRef,
  onAdoptExample,
  onDismissCoachingHint,
  onOpenHelp,
  onRetryFailedTurn,
  onPauseAndBack,
}) => (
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
                <ChatMessageBubble role="user">
                  {turn.userText}
                </ChatMessageBubble>

                <ChatMessageBubble role="assistant" className="space-y-1">
                  <div>{turn.npcText}</div>
                  {turn.botEmotion && (
                    <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      角色状态：{turn.botEmotion}
                    </div>
                  )}
                </ChatMessageBubble>

                {(coachingByTurn.get(turn.turnNumber) ?? []).map((entry, idx) => (
                  <MistCoachingCueCard
                    key={`${entry.turnNumber}-${entry.requestedAt}-${idx}`}
                    entry={entry}
                    disabled={!isActive || sendingTurn || loadingReport}
                    onAdoptExample={onAdoptExample}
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
              onClick={onDismissCoachingHint}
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
            <md-text-button onClick={onOpenHelp}>查看清单</md-text-button>
          </div>
        )}

        {orphanCoachingEntries.map((entry, idx) => (
          <MistCoachingCueCard
            key={`orphan-${entry.turnNumber}-${entry.requestedAt}-${idx}`}
            entry={entry}
            disabled={!isActive || sendingTurn || loadingReport}
            onAdoptExample={onAdoptExample}
          />
        ))}

        {pendingUserText && (
          <>
            <ChatMessageBubble role="user" pending>
              {pendingUserText}
            </ChatMessageBubble>
            <ChatStatusBubble>
              <div className="space-y-0.5">
                <div className="font-semibold">AI 角色正在思考回复...</div>
                <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  若等待超过 15 秒，本次等待将自动计入“故障/等待”
                </div>
              </div>
            </ChatStatusBubble>
          </>
        )}

        {failedTurn && (
          <div
            role="alert"
            className="rounded-2xl p-3.5 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] text-xs space-y-2"
          >
            <div className="font-semibold">发送失败：{failedTurn.error}</div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate opacity-80">待重试：{failedTurn.text}</span>
              <PrimaryButton
                label="重试发送"
                icon="refresh"
                className="h-8 min-h-[32px] px-3 text-xs rounded-full"
                iconSize="16px"
                disabled={sendingTurn || loadingReport || !isActive}
                onClick={onRetryFailedTurn}
              />
            </div>
            {failedTurn.attemptCount >= 2 && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <span className="opacity-85">已连续失败 {failedTurn.attemptCount} 次，您也可以：</span>
                <md-outlined-button
                  type="button"
                  disabled={stateUpdating || loadingReport}
                  onClick={onPauseAndBack}
                >
                  <md-icon slot="icon">pause_circle</md-icon>
                  暂停并返回
                </md-outlined-button>
                <md-text-button
                  type="button"
                  onClick={onOpenHelp}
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
);
