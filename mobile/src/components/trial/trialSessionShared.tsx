/**
 * Shared timers, session controls header, messenger-style chat scaffolding,
 * and post-session check widgets for MIST and Control training workspaces.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  TrialPracticeSessionDto,
  TrialSessionAction,
  TrialSessionState,
} from '../../api/intakeApi';
import { DestructiveButton } from '../common/DestructiveButton';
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
  const prevSessionIdRef = useRef(sessionId);
  const sessionEpochRef = useRef(0);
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
    sessionId,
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
      prev.sessionId === sessionId &&
      prev.activeSeconds === nextActive &&
      prev.technicalIssueSeconds === nextTech
        ? prev
        : { sessionId, activeSeconds: nextActive, technicalIssueSeconds: nextTech }
    );
  }, [sessionId]);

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

  // Journal hydration on mount / session switch (runs before server snapshot merge)
  useEffect(() => {
    const isSessionSwitch = prevSessionIdRef.current !== sessionId;
    if (isSessionSwitch) {
      prevSessionIdRef.current = sessionId;
      sessionEpochRef.current += 1;
      activeMsRef.current = serverActiveSeconds * 1000;
      techMsRef.current = serverTechnicalIssueSeconds * 1000;
      pendingMsRef.current = 0;
      pendingCountRef.current = 0;
      pendingHadFailureRef.current = false;
      pendingStartAtRef.current = null;
      lastTickRef.current = monotonicNow();
      lastPersistRef.current = 0;
      stateRef.current = state;
      setDisplay({
        sessionId,
        activeSeconds: serverActiveSeconds,
        technicalIssueSeconds: serverTechnicalIssueSeconds,
      });
    } else {
      activeMsRef.current = Math.max(activeMsRef.current, serverActiveSeconds * 1000);
      techMsRef.current = Math.max(techMsRef.current, serverTechnicalIssueSeconds * 1000);
    }
    try {
      const raw = localStorage.getItem(timerJournalKey(sessionId));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TimerJournal> | null;
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.activeMs === 'number' && Number.isFinite(parsed.activeMs)) {
            activeMsRef.current = Math.max(activeMsRef.current, Math.max(0, parsed.activeMs));
          }
          if (typeof parsed.techMs === 'number' && Number.isFinite(parsed.techMs)) {
            techMsRef.current = Math.max(techMsRef.current, Math.max(0, parsed.techMs));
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
    // Hydrate once per session; server snapshots are merged by the effect below.
  }, [sessionId]);

  // Server snapshot merge (monotonic max, mirrors backend applyTimingUpdates)
  useEffect(() => {
    activeMsRef.current = Math.max(activeMsRef.current, serverActiveSeconds * 1000);
    techMsRef.current = Math.max(techMsRef.current, serverTechnicalIssueSeconds * 1000);
    syncDisplay();
  }, [serverActiveSeconds, serverTechnicalIssueSeconds, syncDisplay]);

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
      const requestEpoch = sessionEpochRef.current;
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
        if (sessionEpochRef.current === requestEpoch) {
          pendingHadFailureRef.current = true;
        }
        throw err;
      } finally {
        if (sessionEpochRef.current === requestEpoch) {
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
      }
    },
    [consumeElapsed, currentMode, persistNow, syncDisplay]
  );

  return {
    activeSeconds:
      display.sessionId === sessionId ? display.activeSeconds : serverActiveSeconds,
    technicalIssueSeconds:
      display.sessionId === sessionId
        ? display.technicalIssueSeconds
        : serverTechnicalIssueSeconds,
    runTrackedRequest,
  };
}

/**
 * Keeps a fixed full-screen container fitted to the visual viewport so
 * bottom-pinned UI (the chat composer) rises above the virtual keyboard on
 * mobile browsers, where the layout viewport stays full-height while the
 * visual viewport shrinks.
 */
export function useVisualViewportSync<T extends HTMLElement>(
  containerRef: React.RefObject<T | null>
): void {
  useEffect(() => {
    const el = containerRef.current;
    const viewport = typeof window === 'undefined' ? null : window.visualViewport;
    if (!el || !viewport) return;

    const sync = () => {
      el.style.height = `${viewport.height}px`;
      el.style.bottom = 'auto';
      el.style.transform = `translateY(${viewport.offsetTop}px)`;
    };

    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      el.style.height = '';
      el.style.bottom = '';
      el.style.transform = '';
    };
  }, [containerRef]);
}

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parseTimestamp(timestamp: string): Date | null {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatChatDayLabel(timestamp: string): string {
  const date = parseTimestamp(timestamp);
  if (!date) return '';
  return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_LABELS[date.getDay()]}`;
}

export interface ChatDayGroup<T extends { timestamp: string }> {
  key: string;
  label: string;
  turns: T[];
}

export function groupTurnsByDay<T extends { timestamp: string }>(
  turns: T[]
): ChatDayGroup<T>[] {
  const groups: ChatDayGroup<T>[] = [];
  for (const turn of turns) {
    const date = parseTimestamp(turn.timestamp);
    const key = date
      ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
      : 'unknown';
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.turns.push(turn);
    } else {
      groups.push({ key, label: formatChatDayLabel(turn.timestamp), turns: [turn] });
    }
  }
  return groups;
}

export const ChatDateDivider: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center justify-center py-1">
    <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
      {label}
    </span>
  </div>
);

export interface TrialChatScrollAreaProps {
  scrollKey: string | number;
  children: React.ReactNode;
  /** Marks the end of the message stream when trailing panels follow it. */
  endAnchorRef?: React.RefObject<HTMLElement | null>;
}

const SCROLL_TO_BOTTOM_THRESHOLD_PX = 80;

/**
 * Scrollable messenger chat region: keeps the newest content in view whenever
 * scrollKey changes, layout grows, or the viewport shrinks, and offers a
 * floating jump control when the user scrolls away from the latest message.
 */
export const TrialChatScrollArea: React.FC<TrialChatScrollAreaProps> = ({
  scrollKey,
  children,
  endAnchorRef,
}) => {
  const scrollRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const autoFollowRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  const scrollToLatest = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    autoFollowRef.current = true;
    const anchor = endAnchorRef?.current;
    if (anchor && el.contains(anchor) && typeof anchor.scrollIntoView === 'function') {
      anchor.scrollIntoView({ block: 'end', inline: 'nearest' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    lastScrollTopRef.current = el.scrollTop;
    setShowScrollToBottom(false);
  }, [endAnchorRef]);

  useEffect(() => {
    scrollToLatest();
  }, [scrollKey, scrollToLatest]);

  // Custom element upgrades, font swaps, and keyboard resizes change layout
  // after the first paint, so re-pin to the newest message while auto-following.
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() => {
      if (!autoFollowRef.current) return;
      scrollToLatest();
    });
    observer.observe(scroller);
    if (contentRef.current) observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [scrollToLatest]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const previousTop = lastScrollTopRef.current;
    lastScrollTopRef.current = currentTop;
    const anchor = endAnchorRef?.current;
    const elRect = el.getBoundingClientRect();
    let nearLatest: boolean;
    if (anchor && el.contains(anchor) && elRect.height > 0) {
      const anchorRect = anchor.getBoundingClientRect();
      nearLatest =
        anchorRect.bottom <= elRect.bottom + SCROLL_TO_BOTTOM_THRESHOLD_PX &&
        anchorRect.bottom >= elRect.top;
    } else {
      nearLatest =
        el.scrollHeight - currentTop - el.clientHeight <= SCROLL_TO_BOTTOM_THRESHOLD_PX;
    }
    if (nearLatest) {
      autoFollowRef.current = true;
      setShowScrollToBottom(false);
      return;
    }
    if (autoFollowRef.current && currentTop === previousTop) {
      // A scroll event queued before late layout growth can land after the
      // content expanded; stay pinned instead of treating it as a user scroll.
      scrollToLatest();
      return;
    }
    autoFollowRef.current = false;
    setShowScrollToBottom(true);
  }, [endAnchorRef, scrollToLatest]);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <main
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
      >
        <div ref={contentRef}>{children}</div>
      </main>
      {showScrollToBottom && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 rounded-full">
          <md-elevation
            style={{ '--md-elevation-level': '3' } as React.CSSProperties}
          />
          <md-filled-tonal-icon-button
            aria-label="滚动到最新消息"
            className="relative"
            onClick={scrollToLatest}
          >
            <md-icon>arrow_downward</md-icon>
          </md-filled-tonal-icon-button>
        </div>
      )}
    </div>
  );
};

export const ChatComposer: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <footer
    aria-label="消息输入"
    className="shrink-0 bg-[var(--md-sys-color-surface)] px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+0.625rem)]"
  >
    <div className="max-w-md mx-auto space-y-2">{children}</div>
  </footer>
);

export interface ChatInputFieldProps {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export const ChatInputField: React.FC<ChatInputFieldProps> = ({
  label,
  value,
  disabled = false,
  onChange,
}) => {
  const inputId = React.useId();
  const [focused, setFocused] = useState(false);
  const floated = focused || value.length > 0;

  return (
    <div className="relative flex-1 min-w-0 h-12 rounded-[24px] bg-[var(--md-sys-color-surface-container-high)]">
      <input
        id={inputId}
        type="text"
        value={value}
        disabled={disabled}
        className="h-full w-full rounded-[24px] bg-transparent px-4 pt-5 pb-1 text-sm leading-6 text-[var(--md-sys-color-on-surface)] outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:opacity-60"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
      />
      <label
        htmlFor={inputId}
        className={`pointer-events-none absolute left-4 text-[var(--md-sys-color-on-surface-variant)] transition-all duration-150 ${
          floated ? 'top-1 text-[11px] leading-4' : 'top-1/2 -translate-y-1/2 text-sm leading-6'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        {label}
      </label>
    </div>
  );
};

export const SESSION_STATE_LABELS: Record<TrialSessionState, string> = {
  ACTIVE: '进行中',
  PAUSED: '已暂停',
  SKIPPED: '已跳过',
  ABANDONED: '已结束',
  COMPLETED: '已完成',
};

interface ConfirmAlertDialogProps {
  open: boolean;
  ariaLabel: string;
  title: string;
  icon: string;
  iconClassName?: string;
  description: string;
  confirmLabel: string;
  confirmIcon?: string;
  confirmVariant?: 'destructive' | 'secondary';
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const ConfirmAlertDialog: React.FC<ConfirmAlertDialogProps> = ({
  open,
  ariaLabel,
  title,
  icon,
  iconClassName = 'text-[var(--md-sys-color-primary)]',
  description,
  confirmLabel,
  confirmIcon,
  confirmVariant = 'secondary',
  disabled = false,
  onCancel,
  onConfirm,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const descriptionId = React.useId();
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Material Web hosts only become focusable after custom-element upgrade.
    const focusRaf = requestAnimationFrame(() => {
      dialog?.querySelector<HTMLElement>('md-outlined-button')?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!disabledRef.current) {
          onCancelRef.current();
        }
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, md-outlined-button, md-filled-button, md-filled-tonal-button, [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', handleKeyDown, true);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div
        className="absolute inset-0 bg-[var(--md-sys-color-scrim,#000)]/40"
        aria-hidden="true"
        onClick={() => {
          if (!disabled) onCancel();
        }}
      />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-describedby={descriptionId}
        className="relative w-full max-w-sm rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center gap-2 text-base font-bold text-[var(--md-sys-color-on-surface)]">
          <md-icon className={iconClassName}>{icon}</md-icon>
          {title}
        </div>
        <p
          id={descriptionId}
          className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]"
        >
          {description}
        </p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <OutlinedButton
            label="取消"
            className="h-10 min-h-[40px] px-5 text-sm rounded-full"
            disabled={disabled}
            onClick={onCancel}
          />
          {confirmVariant === 'destructive' ? (
            <DestructiveButton
              label={confirmLabel}
              icon={confirmIcon}
              className="h-10 min-h-[40px] px-5 text-sm rounded-full"
              disabled={disabled}
              onClick={onConfirm}
            />
          ) : (
            <SecondaryButton
              label={confirmLabel}
              icon={confirmIcon}
              className="h-10 min-h-[40px] px-5 text-sm rounded-full"
              disabled={disabled}
              onClick={onConfirm}
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export interface PracticeSessionHeaderProps {
  session: TrialPracticeSessionDto;
  armLabel: string;
  activeSeconds: number;
  stateUpdating: boolean;
  onStateAction: (action: TrialSessionAction) => void;
  onOpenHelp: () => void;
  onBack: () => void;
  onPauseAndBack?: () => void;
  children?: React.ReactNode;
}

export const PracticeSessionHeader: React.FC<PracticeSessionHeaderProps> = ({
  session,
  armLabel,
  activeSeconds,
  stateUpdating,
  onStateAction,
  onOpenHelp,
  onBack,
  onPauseAndBack,
  children,
}) => {
  const isTerminal = session.state === 'SKIPPED' || session.state === 'ABANDONED';
  const isCompleted = session.state === 'COMPLETED';
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [confirmPauseBackOpen, setConfirmPauseBackOpen] = useState(false);

  const handleBackClick = useCallback(() => {
    if (session.state === 'ACTIVE') {
      setConfirmPauseBackOpen(true);
    } else {
      onBack();
    }
  }, [session.state, onBack]);

  return (
    <header className="shrink-0 bg-[var(--md-sys-color-surface)] px-4 py-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <md-icon-button onClick={handleBackClick} aria-label="返回训练中心">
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

        <md-icon-button
          onClick={onOpenHelp}
          aria-label="帮助"
          title="帮助"
          className="cursor-pointer shrink-0"
        >
          <md-icon>help</md-icon>
        </md-icon-button>
      </div>

      {children}

      {/* Session Lifecycle Controls and Main Timer */}
      <div className="flex flex-wrap items-center gap-2">
        {!isTerminal && !isCompleted && (
          <>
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
              label="结束"
              icon="stop_circle"
              className="h-8 min-h-[32px] px-3 text-xs rounded-full"
              iconSize="16px"
              disabled={stateUpdating}
              onClick={() => setConfirmEndOpen(true)}
            />
          </>
        )}

        <span
          data-testid="active-timer"
          className="ml-auto shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-mono font-semibold text-xs"
        >
          <md-icon style={{ '--md-icon-size': '14px' } as React.CSSProperties}>timer</md-icon>
          练习 {formatDuration(activeSeconds)}
        </span>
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
    <div className="rounded-2xl bg-[var(--md-sys-color-surface-container-low)] p-4 space-y-4">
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
