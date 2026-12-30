import React, { useCallback, useState } from 'react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/iconbutton/filled-tonal-icon-button.js';
import {
  TrialPracticeSessionDto,
  TrialSessionAction,
  TrialSessionState,
} from '../../api/intakeApi';
import { ConfirmAlertDialog } from '../common/ConfirmAlertDialog';

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const SESSION_STATE_LABELS: Record<TrialSessionState, string> = {
  ACTIVE: '进行中',
  PAUSED: '已暂停',
  SKIPPED: '已跳过',
  ABANDONED: '已结束',
  COMPLETED: '已完成',
};

export interface PracticeSessionHeaderProps {
  session: TrialPracticeSessionDto;
  armLabel: string;
  activeSeconds: number;
  stateUpdating: boolean;
  onStateAction: (action: TrialSessionAction) => void;
  onOpenHelp?: () => void;
  helpHasUpdate?: boolean;
  onBack: () => void;
  onPauseAndBack?: () => void;
  /** Optional custom back handler (bypasses the built-in pause-and-back confirmation). */
  onBackOverride?: () => void;
  backAriaLabel?: string;
  backDisabled?: boolean;
  /** Show the stop/abandon icon button (default: `true`). */
  showStopButton?: boolean;
  /** Keep the pause/resume control visible even when completed or terminal (default: `false`). */
  alwaysShowPauseControl?: boolean;
  /** Optional custom trailing header action; replaces the default help button when set. */
  trailingSlot?: React.ReactNode;
  /** Optional progress bar rendered flush at the top edge of the header. */
  topProgress?: React.ReactNode;
  children?: React.ReactNode;
}

export const PracticeSessionHeader: React.FC<PracticeSessionHeaderProps> = ({
  session,
  armLabel,
  activeSeconds,
  stateUpdating,
  onStateAction,
  onOpenHelp,
  helpHasUpdate = false,
  onBack,
  onPauseAndBack,
  onBackOverride,
  backAriaLabel = '返回训练中心',
  backDisabled = false,
  showStopButton = true,
  alwaysShowPauseControl = false,
  trailingSlot,
  topProgress,
  children,
}) => {
  const isTerminal = session.state === 'SKIPPED' || session.state === 'ABANDONED';
  const isCompleted = session.state === 'COMPLETED';
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [confirmPauseBackOpen, setConfirmPauseBackOpen] = useState(false);

  const handleBackClick = useCallback(() => {
    if (onBackOverride) {
      onBackOverride();
      return;
    }
    if (session.state === 'ACTIVE') {
      setConfirmPauseBackOpen(true);
    } else {
      onBack();
    }
  }, [onBackOverride, session.state, onBack]);

  return (
    <header className="shrink-0 bg-[var(--md-sys-color-surface-container)]">
      {topProgress}

      <div className="px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <md-icon-button
              onClick={handleBackClick}
              aria-label={backAriaLabel}
              disabled={backDisabled || undefined}
            >
              <md-icon>arrow_back</md-icon>
            </md-icon-button>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[var(--md-sys-color-primary)] truncate">
                第 {session.trialDay} 天 · {armLabel} · {SESSION_STATE_LABELS[session.state]}
              </div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate">
                {session.scenarioTitle}
              </h2>
            </div>
          </div>

          {trailingSlot ? (
            <div className="flex items-center gap-1 shrink-0">{trailingSlot}</div>
          ) : onOpenHelp ? (
            <div className="relative shrink-0">
              <md-icon-button
                onClick={onOpenHelp}
                aria-label={helpHasUpdate ? '帮助，有核对清单更新' : '帮助'}
                title={helpHasUpdate ? '帮助，有核对清单更新' : '帮助'}
                className="cursor-pointer"
              >
                <md-icon>help</md-icon>
              </md-icon-button>
              {helpHasUpdate && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--md-sys-color-error)]"
                />
              )}
            </div>
          ) : null}
        </div>

        {children}

        {/* Session Lifecycle Controls and Main Timer */}
        <div className="flex items-center gap-2.5">
          {(!isTerminal && !isCompleted) || alwaysShowPauseControl ? (
            <>
              {showStopButton && !isTerminal && !isCompleted && (
                <md-filled-tonal-icon-button
                  aria-label="结束"
                  title="结束"
                  disabled={stateUpdating}
                  onClick={() => setConfirmEndOpen(true)}
                  className="shrink-0"
                  style={
                    {
                      '--md-filled-tonal-icon-button-container-color':
                        'var(--md-sys-color-surface-container-high)',
                      '--md-filled-tonal-icon-button-icon-color':
                        'var(--md-sys-color-on-surface-variant)',
                      '--md-filled-tonal-icon-button-container-width': '36px',
                      '--md-filled-tonal-icon-button-container-height': '36px',
                      '--md-filled-tonal-icon-button-icon-size': '20px',
                    } as React.CSSProperties
                  }
                >
                  <md-icon>stop</md-icon>
                </md-filled-tonal-icon-button>
              )}

              <div className="flex-1 min-w-0">
                {session.state === 'PAUSED' ? (
                  <md-filled-button
                    aria-label="继续"
                    title="继续"
                    disabled={stateUpdating}
                    onClick={() => onStateAction('RESUME')}
                    className="w-full"
                    style={
                      {
                        '--md-filled-button-container-shape': '9999px',
                        '--md-filled-button-container-height': '36px',
                        '--md-filled-button-container-color': 'var(--md-sys-color-tertiary)',
                        '--md-filled-button-label-text-color': 'var(--md-sys-color-on-tertiary)',
                        '--md-filled-button-icon-color': 'var(--md-sys-color-on-tertiary)',
                      } as React.CSSProperties
                    }
                  >
                    <md-icon slot="icon" className="filled">play_arrow</md-icon>
                    继续
                  </md-filled-button>
                ) : (session.state === 'ACTIVE' || alwaysShowPauseControl) ? (
                  <md-filled-tonal-button
                    aria-label="暂停"
                    title="暂停"
                    disabled={stateUpdating}
                    onClick={() => onStateAction('PAUSE')}
                    className="w-full"
                    style={
                      {
                        '--md-filled-tonal-button-container-shape': '9999px',
                        '--md-filled-tonal-button-container-height': '36px',
                        '--md-filled-tonal-button-container-color':
                          'var(--md-sys-color-surface-container-high)',
                        '--md-filled-tonal-button-label-text-color':
                          'var(--md-sys-color-on-surface-variant)',
                        '--md-filled-tonal-button-icon-color':
                          'var(--md-sys-color-on-surface-variant)',
                      } as React.CSSProperties
                    }
                  >
                    <md-icon slot="icon">pause</md-icon>
                    暂停
                  </md-filled-tonal-button>
                ) : null}
              </div>
            </>
          ) : null}

          <span
            data-testid="active-timer"
            className="ml-auto shrink-0 inline-flex items-center gap-1.5 font-mono font-semibold text-sm text-[var(--md-sys-color-on-surface-variant)]"
          >
            <md-icon style={{ '--md-icon-size': '18px' } as React.CSSProperties}>timer</md-icon>
            {formatDuration(activeSeconds)}
          </span>
        </div>
      </div>

      <ConfirmAlertDialog
        open={confirmEndOpen}
        ariaLabel="结束本次练习"
        title="结束本次练习？"
        icon="stop_circle"
        iconClassName="text-[var(--md-sys-color-error)]"
        description="结束后本次练习将进入复盘与感受记录；已记录的对话和计时会保留。确定要结束吗？"
        confirmLabel="确认结束"
        confirmIcon="stop_circle"
        confirmVariant="destructive"
        disabled={stateUpdating}
        onCancel={() => setConfirmEndOpen(false)}
        onConfirm={() => {
          setConfirmEndOpen(false);
          onStateAction('ABANDON');
        }}
      />

      <ConfirmAlertDialog
        open={confirmPauseBackOpen}
        ariaLabel="暂离本次练习"
        title="暂离本次练习？"
        icon="pause_circle"
        iconClassName="text-[var(--md-sys-color-primary)]"
        description="返回后本次练习将自动暂停，已记录的对话和计时会保留。之后可点击“继续练习”恢复。"
        confirmLabel="暂停并返回"
        confirmIcon="pause"
        confirmVariant="secondary"
        disabled={stateUpdating}
        onCancel={() => setConfirmPauseBackOpen(false)}
        onConfirm={() => {
          setConfirmPauseBackOpen(false);
          if (onPauseAndBack) {
            onPauseAndBack();
          } else {
            onBack();
          }
        }}
      />
    </header>
  );
};
