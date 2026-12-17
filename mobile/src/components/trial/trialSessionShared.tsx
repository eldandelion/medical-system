/**
 * Shared timers, session controls header, and post-session check widgets
 * for MIST and Control training workspaces.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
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

export const PENDING_TECH_ISSUE_THRESHOLD_MS = 15_000;
export const SESSION_TIMER_PERSIST_INTERVAL_MS = 5_000;

export function timerJournalKey(sessionId: number): string {
  return `trial_session_timer_${sessionId}`;
}

type TimerMode = 'active' | 'pending' | 'tech' | 'none';

interface TimerJournal {
  activeMs: number;
  techMs: number;
  pendingStartAt: number | null;
  pendingHadFailure: boolean;
  updatedAt: number;
}

const monotonicNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

const isTerminalState = (state: TrialSessionState): boolean =>
  state === 'SKIPPED' || state === 'ABANDONED' || state === 'COMPLETED';

/**
 * Auto-gated session clock. Time accrues from monotonic timestamps rather than
 * interval counters: it ticks as active while ACTIVE + visible + online + idle,
 * freezes while a tracked request is pending (classified on settle), counts
 * offline spans as technical wait, discards hidden-tab time, and journals state
 * to localStorage so reloads/crashes reconcile monotonically with the server.
 */
export function useSessionTimers(
  serverActiveSeconds: number,
  serverTechnicalIssueSeconds: number,
  state: TrialSessionState,
  sessionId: number
): {
  activeSeconds: number;
  technicalIssueSeconds: number;
  runTrackedRequest: <T>(fn: () => Promise<T>) => Promise<T>;
} {
  const activeMsRef = useRef(serverActiveSeconds * 1000);
  const techMsRef = useRef(serverTechnicalIssueSeconds * 1000);
  const pendingMsRef = useRef(0);
  const pendingCountRef = useRef(0);
  const pendingHadFailureRef = useRef(false);
  const pendingStartAtRef = useRef<number | null>(null);
  const lastTickRef = useRef(monotonicNow());
  const lastPersistRef = useRef(0);
  const stateRef = useRef(state);
  const hiddenRef = useRef(
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const onlineRef = useRef(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const [display, setDisplay] = useState({
    activeSeconds: serverActiveSeconds,
    technicalIssueSeconds: serverTechnicalIssueSeconds,
  });

  // none: not ACTIVE or hidden tab
  // pending: ACTIVE + visible + request in flight (takes priority over offline)
  // tech: ACTIVE + visible + idle + offline
  // active: ACTIVE + visible + idle + online
  const currentMode = useCallback((): TimerMode => {
    if (stateRef.current !== 'ACTIVE') return 'none';
    if (hiddenRef.current) return 'none';
    if (pendingCountRef.current > 0) return 'pending';
    if (!onlineRef.current) return 'tech';
    return 'active';
  }, []);

  const consumeElapsed = useCallback((now: number, mode: TimerMode) => {
    const elapsed = now - lastTickRef.current;
    lastTickRef.current = now;
    if (elapsed <= 0) return;
    if (mode === 'active') {
      activeMsRef.current += elapsed;
    } else if (mode === 'pending') {
      pendingMsRef.current += elapsed;
    } else if (mode === 'tech') {
      techMsRef.current += elapsed;
    }
  }, []);

  const syncDisplay = useCallback(() => {
    const nextActive = Math.floor(activeMsRef.current / 1000);
    const nextTech = Math.floor(techMsRef.current / 1000);
    setDisplay((prev) =>
      prev.activeSeconds === nextActive && prev.technicalIssueSeconds === nextTech
        ? prev
        : { activeSeconds: nextActive, technicalIssueSeconds: nextTech }
    );
  }, []);

  const persistNow = useCallback(() => {
    try {
      if (isTerminalState(stateRef.current)) {
        localStorage.removeItem(timerJournalKey(sessionId));
        return;
      }
      const journal: TimerJournal = {
        activeMs: Math.floor(activeMsRef.current),
        techMs: Math.floor(techMsRef.current),
        pendingStartAt: pendingCountRef.current > 0 ? pendingStartAtRef.current : null,
        pendingHadFailure: pendingHadFailureRef.current,
        updatedAt: Date.now(),
      };
      localStorage.setItem(timerJournalKey(sessionId), JSON.stringify(journal));
    } catch (e) {
      console.warn('Failed to persist session timer journal:', e);
    } finally {
      lastPersistRef.current = Date.now();
    }
  }, [sessionId]);

  // Server snapshot merge (monotonic max, mirrors backend applyTimingUpdates)
  useEffect(() => {
    activeMsRef.current = Math.max(activeMsRef.current, serverActiveSeconds * 1000);
    techMsRef.current = Math.max(techMsRef.current, serverTechnicalIssueSeconds * 1000);
    syncDisplay();
  }, [serverActiveSeconds, serverTechnicalIssueSeconds, syncDisplay]);

  // Journal hydration on mount / session switch
  useEffect(() => {
    activeMsRef.current = Math.max(activeMsRef.current, serverActiveSeconds * 1000);
    techMsRef.current = Math.max(techMsRef.current, serverTechnicalIssueSeconds * 1000);
    try {
      const raw = localStorage.getItem(timerJournalKey(sessionId));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TimerJournal> | null;
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.activeMs === 'number' && Number.isFinite(parsed.activeMs)) {
            activeMsRef.current = Math.max(activeMsRef.current, parsed.activeMs);
          }
          if (typeof parsed.techMs === 'number' && Number.isFinite(parsed.techMs)) {
            techMsRef.current = Math.max(techMsRef.current, parsed.techMs);
          }
          if (
            typeof parsed.pendingStartAt === 'number' &&
            Number.isFinite(parsed.pendingStartAt) &&
            typeof parsed.updatedAt === 'number' &&
            Number.isFinite(parsed.updatedAt)
          ) {
            const waited = Math.max(0, parsed.updatedAt - parsed.pendingStartAt);
            if (parsed.pendingHadFailure || waited > PENDING_TECH_ISSUE_THRESHOLD_MS) {
              techMsRef.current += waited;
            }
          }
        }
      }
    } catch (e) {
      console.warn('Failed to hydrate session timer journal:', e);
    }
    lastTickRef.current = monotonicNow();
    syncDisplay();
    persistNow();
    // Hydrate once per session; server snapshots are merged by the effect above.
  }, [sessionId]);

  // State transition flush: consume before switching so the elapsed span
  // belongs to the previous state, then freeze/clear as appropriate.
  useEffect(() => {
    consumeElapsed(monotonicNow(), currentMode());
    stateRef.current = state;
    syncDisplay();
    persistNow();
  }, [state, consumeElapsed, currentMode, syncDisplay, persistNow]);

  // Interval + visibility/network/pagehide listeners
  useEffect(() => {
    const tick = () => {
      consumeElapsed(monotonicNow(), currentMode());
      syncDisplay();
      if (Date.now() - lastPersistRef.current >= SESSION_TIMER_PERSIST_INTERVAL_MS) {
        persistNow();
      }
    };
    const intervalId = window.setInterval(tick, 1000);

    const handleVisibilityChange = () => {
      const now = monotonicNow();
      consumeElapsed(now, currentMode());
      hiddenRef.current = document.visibilityState === 'hidden';
      syncDisplay();
      persistNow();
    };

    const handleOnline = () => {
      consumeElapsed(monotonicNow(), currentMode());
      onlineRef.current = true;
      syncDisplay();
      persistNow();
    };

    const handleOffline = () => {
      consumeElapsed(monotonicNow(), currentMode());
      onlineRef.current = false;
      syncDisplay();
      persistNow();
    };

    const handlePageHide = () => {
      consumeElapsed(monotonicNow(), currentMode());
      syncDisplay();
      persistNow();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      consumeElapsed(monotonicNow(), currentMode());
      persistNow();
    };
  }, [consumeElapsed, currentMode, syncDisplay, persistNow]);

  const runTrackedRequest = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      const start = monotonicNow();
      consumeElapsed(start, currentMode());
      if (pendingCountRef.current === 0) {
        pendingMsRef.current = 0;
        pendingHadFailureRef.current = false;
        pendingStartAtRef.current = Date.now();
      }
      pendingCountRef.current += 1;
      persistNow();
      try {
        return await fn();
      } catch (err) {
        pendingHadFailureRef.current = true;
        throw err;
      } finally {
        const end = monotonicNow();
        consumeElapsed(end, currentMode());
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
        if (pendingCountRef.current === 0) {
          const waitMs = pendingMsRef.current;
          const failed = pendingHadFailureRef.current;
          pendingMsRef.current = 0;
          pendingHadFailureRef.current = false;
          pendingStartAtRef.current = null;
          if (failed || waitMs > PENDING_TECH_ISSUE_THRESHOLD_MS) {
            techMsRef.current += waitMs;
          }
        }
        syncDisplay();
        persistNow();
      }
    },
    [consumeElapsed, currentMode, persistNow, syncDisplay]
  );

  return {
    activeSeconds: display.activeSeconds,
    technicalIssueSeconds: display.technicalIssueSeconds,
    runTrackedRequest,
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
  stateUpdating: boolean;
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
  stateUpdating,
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

      {/* Timers */}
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] font-mono font-semibold"
          >
            <md-icon style={{ '--md-icon-size': '14px' } as React.CSSProperties}>hourglass_top</md-icon>
            故障/等待 {formatDuration(technicalIssueSeconds)}
          </span>
        </div>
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
