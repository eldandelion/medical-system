/**
 * Shared timers, session controls header, and post-session check widgets
 * for MIST and Control training workspaces.
 */

import React, { useEffect, useState } from 'react';
import {
  TrialPracticeSessionDto,
  TrialSessionAction,
  TrialSessionState,
} from '../../api/intakeApi';
import { OutlinedButton, SecondaryButton } from '../common/Buttons';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useSessionTimers(
  serverActiveSeconds: number,
  serverTechSeconds: number,
  state: TrialSessionState
) {
  const [activeSeconds, setActiveSeconds] = useState(serverActiveSeconds);
  const [technicalIssueSeconds, setTechnicalIssueSeconds] = useState(serverTechSeconds);
  const [isTechnicalWait, setIsTechnicalWait] = useState(false);

  useEffect(() => {
    setActiveSeconds((prev) => Math.max(prev, serverActiveSeconds));
  }, [serverActiveSeconds]);

  useEffect(() => {
    setTechnicalIssueSeconds((prev) => Math.max(prev, serverTechSeconds));
  }, [serverTechSeconds]);

  useEffect(() => {
    if (state !== 'ACTIVE') {
      return;
    }
    const timer = window.setInterval(() => {
      if (isTechnicalWait) {
        setTechnicalIssueSeconds((prev) => prev + 1);
      } else {
        setActiveSeconds((prev) => prev + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state, isTechnicalWait]);

  const toggleTechnicalWait = () => setIsTechnicalWait((prev) => !prev);

  return {
    activeSeconds,
    technicalIssueSeconds,
    isTechnicalWait,
    toggleTechnicalWait,
    setIsTechnicalWait,
  };
}

export const SESSION_STATE_LABELS: Record<TrialSessionState, string> = {
  ACTIVE: '进行中',
  PAUSED: '已暂停',
  SKIPPED: '已跳过',
  ABANDONED: '已中止',
  COMPLETED: '已完成',
};

export interface PracticeSessionHeaderProps {
  session: TrialPracticeSessionDto;
  armLabel: string;
  activeSeconds: number;
  technicalIssueSeconds: number;
  isTechnicalWait: boolean;
  stateUpdating: boolean;
  onToggleTechnicalWait: () => void;
  onStateAction: (action: TrialSessionAction) => void;
  onOpenHelp: () => void;
  onBack: () => void;
  children?: React.ReactNode;
}

export const PracticeSessionHeader: React.FC<PracticeSessionHeaderProps> = ({
  session,
  armLabel,
  activeSeconds,
  technicalIssueSeconds,
  isTechnicalWait,
  stateUpdating,
  onToggleTechnicalWait,
  onStateAction,
  onOpenHelp,
  onBack,
  children,
}) => {
  const isTerminal = session.state === 'SKIPPED' || session.state === 'ABANDONED';
  const isCompleted = session.state === 'COMPLETED';

  return (
    <header className="shrink-0 bg-[var(--md-sys-color-surface)] border-b border-[var(--md-sys-color-outline-variant)]/60 px-4 py-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <md-icon-button onClick={onBack} aria-label="返回训练中心">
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

        <md-outlined-button
          role="button"
          className="h-9 min-h-[36px] px-3 text-xs shrink-0"
          onClick={onOpenHelp}
        >
          <md-icon slot="icon" style={{ '--md-icon-size': '16px' } as React.CSSProperties}>
            support_agent
          </md-icon>
          人工求助
        </md-outlined-button>
      </div>

      {/* Timers & Tech-wait Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            data-testid="active-timer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-mono font-semibold"
          >
            <md-icon style={{ '--md-icon-size': '14px' } as React.CSSProperties}>timer</md-icon>
            练习 {formatDuration(activeSeconds)}
          </span>
          <span
            data-testid="tech-wait-timer"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono font-semibold ${
              isTechnicalWait
                ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            <md-icon style={{ '--md-icon-size': '14px' } as React.CSSProperties}>hourglass_top</md-icon>
            故障/等待 {formatDuration(technicalIssueSeconds)}
          </span>
        </div>

        {session.state === 'ACTIVE' && (
          <md-filter-chip
            label={isTechnicalWait ? '结束故障等待' : '技术故障/等待'}
            aria-label={isTechnicalWait ? '结束故障等待' : '技术故障/等待'}
            selected={isTechnicalWait}
            onClick={onToggleTechnicalWait}
          />
        )}
      </div>

      {children}

      {/* Session Lifecycle Controls */}
      {!isTerminal && !isCompleted && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {session.state === 'ACTIVE' ? (
            <OutlinedButton
              label="暂停"
              icon="pause"
              className="h-8 min-h-[32px] px-3 text-xs rounded-full"
              iconSize="16px"
              disabled={stateUpdating}
              onClick={() => onStateAction('PAUSE')}
            />
          ) : session.state === 'PAUSED' ? (
            <SecondaryButton
              label="继续"
              icon="play_arrow"
              className="h-8 min-h-[32px] px-3 text-xs rounded-full"
              iconSize="16px"
              disabled={stateUpdating}
              onClick={() => onStateAction('RESUME')}
            />
          ) : null}

          <OutlinedButton
            label="跳过"
            icon="skip_next"
            className="h-8 min-h-[32px] px-3 text-xs rounded-full"
            iconSize="16px"
            disabled={stateUpdating}
            onClick={() => onStateAction('SKIP')}
          />
          <OutlinedButton
            label="中止"
            icon="stop_circle"
            className="h-8 min-h-[32px] px-3 text-xs rounded-full"
            iconSize="16px"
            disabled={stateUpdating}
            onClick={() => onStateAction('ABANDON')}
          />
        </div>
      )}
    </header>
  );
};

export interface PostSessionRatingSectionProps {
  trialDay: number;
  postMood: number;
  postBurden: number;
  onPostMoodChange: (value: number) => void;
  onPostBurdenChange: (value: number) => void;
  postCheckCompleted: boolean;
  onOpenPostCheck: () => void;
  showSaveRatingsButton?: boolean;
  savingRatings?: boolean;
  onSaveRatings?: () => void;
}

export const PostSessionRatingSection: React.FC<PostSessionRatingSectionProps> = ({
  trialDay,
  postMood,
  postBurden,
  onPostMoodChange,
  onPostBurdenChange,
  postCheckCompleted,
  onOpenPostCheck,
  showSaveRatingsButton = false,
  savingRatings = false,
  onSaveRatings,
}) => {
  return (
    <div className="rounded-2xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
          练习后即时心情与负担记录（第 {trialDay} 天）
        </h4>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--md-sys-color-on-surface)]">
            练习后心情评分（0–10）
          </span>
          <span className="font-mono font-bold text-[var(--md-sys-color-primary)]">
            {postMood} / 10
          </span>
        </div>
        <md-slider
          aria-label="练习后心情评分"
          min={0}
          max={10}
          step={1}
          value={postMood}
          labeled
          ticks
          className="w-full"
          onInput={(e: Event) => {
            const val = Number((e.target as HTMLInputElement | null)?.value);
            if (!Number.isNaN(val)) onPostMoodChange(val);
          }}
          onChange={(e: Event) => {
            const val = Number((e.target as HTMLInputElement | null)?.value);
            if (!Number.isNaN(val)) onPostMoodChange(val);
          }}
        />
        <div className="flex justify-between text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
          <span>0 = 很差</span>
          <span>10 = 很好</span>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--md-sys-color-on-surface)]">
            主观心理负担（1–5）
          </span>
          <span className="font-mono font-bold text-[var(--md-sys-color-tertiary)]">
            {postBurden} / 5
          </span>
        </div>
        <md-slider
          aria-label="主观心理负担"
          min={1}
          max={5}
          step={1}
          value={postBurden}
          labeled
          ticks
          className="w-full"
          onInput={(e: Event) => {
            const val = Number((e.target as HTMLInputElement | null)?.value);
            if (!Number.isNaN(val)) onPostBurdenChange(val);
          }}
          onChange={(e: Event) => {
            const val = Number((e.target as HTMLInputElement | null)?.value);
            if (!Number.isNaN(val)) onPostBurdenChange(val);
          }}
        />
        <div className="flex justify-between text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
          <span>1 = 几乎无负担</span>
          <span>5 = 负担很重</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {showSaveRatingsButton && onSaveRatings && (
          <OutlinedButton
            label={savingRatings ? '保存中...' : '保存心情与负担评分'}
            icon="save"
            className="h-9 min-h-[36px] px-4 text-xs rounded-full"
            iconSize="16px"
            disabled={savingRatings}
            onClick={onSaveRatings}
          />
        )}

        <SecondaryButton
          label={postCheckCompleted ? '已完成即时体验问卷' : '填写干预后即时体验评估'}
          icon={postCheckCompleted ? 'check_circle' : 'assignment'}
          className="h-9 min-h-[36px] px-4 text-xs rounded-full"
          iconSize="16px"
          disabled={postCheckCompleted}
          onClick={onOpenPostCheck}
        />
      </div>
    </div>
  );
};
