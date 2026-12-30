/**
 * Shared timers, session controls header, messenger-style chat scaffolding,
 * and post-session check widgets for MIST and Control training workspaces.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/iconbutton/filled-icon-button.js';
import '@material/web/iconbutton/filled-tonal-icon-button.js';
import '@material/web/textfield/outlined-text-field.js';
import {
  intakeApi,
  TrialPracticeSessionDto,
  TrialReadingEventRequestDto,
  TrialReadingEventType,
  TrialSessionAction,
  TrialSessionState,
} from '../../api/intakeApi';
import { ConfirmAlertDialog, type ConfirmAlertDialogProps } from '../common/ConfirmAlertDialog';

export { ConfirmAlertDialog, type ConfirmAlertDialogProps };

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

import { createIdempotencyKey } from '../../utils/idempotency';
export { createIdempotencyKey };

export const PENDING_TECH_ISSUE_THRESHOLD_MS = 15_000;
const SESSION_TIMER_PERSIST_INTERVAL_MS = 5_000;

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
  /** Floating composer rendered over the bottom edge of the rounded chat sheet. */
  composer?: React.ReactNode;
  /** Bottom padding on `<main>` so the last message can scroll above the floating composer. */
  scrollPaddingBottomClassName?: string;
  /** Vertical offset class for the floating scroll-to-bottom button. */
  scrollToBottomBottomClassName?: string;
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
  composer,
  scrollPaddingBottomClassName = 'pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)] scroll-pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)]',
  scrollToBottomBottomClassName = 'bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)]',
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

  const effectivePaddingBottom = composer ? scrollPaddingBottomClassName : 'pb-4';
  const effectiveScrollToBottomOffset = composer ? scrollToBottomBottomClassName : 'bottom-3';

  return (
    <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface-container)]">
      <div className="relative flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface)] rounded-t-[28px] overflow-hidden">
        <main
          ref={scrollRef}
          onScroll={handleScroll}
          className={`flex-1 overflow-y-auto overscroll-contain px-4 pt-4 ${effectivePaddingBottom}`}
        >
          <div ref={contentRef}>{children}</div>
        </main>
        {composer}
      </div>
      {showScrollToBottom && (
        <div
          className={`absolute ${effectiveScrollToBottomOffset} left-1/2 -translate-x-1/2 z-30 rounded-full`}
        >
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
    className="absolute inset-x-0 bottom-0 z-20 pointer-events-none px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]"
  >
    <div className="max-w-md mx-auto space-y-2">{children}</div>
  </footer>
);

export const MAX_CHAT_INPUT_LENGTH = 1000;

export interface ChatInputFieldProps {
  label: string;
  value: string;
  disabled?: boolean;
  maxLength?: number;
  onChange: (value: string) => void;
  onSubmit?: () => void;
}

const CHAT_INPUT_STYLE: React.CSSProperties = {
  '--md-outlined-text-field-container-shape': '9999px',
  '--md-outlined-text-field-outline-color': 'transparent',
  '--md-outlined-text-field-hover-outline-color': 'transparent',
  '--md-outlined-text-field-focus-outline-color': 'var(--md-sys-color-primary)',
  '--md-outlined-text-field-outline-width': '0px',
  '--md-outlined-text-field-hover-outline-width': '0px',
  '--md-outlined-text-field-focus-outline-width': '2px',
  '--md-outlined-text-field-top-space': '10px',
  '--md-outlined-text-field-bottom-space': '10px',
  '--md-outlined-text-field-leading-space': '16px',
  '--md-outlined-text-field-trailing-space': '16px',
  '--md-outlined-text-field-input-text-size': '14px',
  '--md-outlined-text-field-input-text-line-height': '24px',
  '--md-outlined-text-field-input-text-color': 'var(--md-sys-color-on-surface)',
  '--md-outlined-text-field-input-text-placeholder-color': 'var(--md-sys-color-on-surface-variant)',
  '--md-outlined-text-field-disabled-outline-color': 'transparent',
  '--md-outlined-text-field-disabled-outline-width': '0px',
} as React.CSSProperties;

export const ChatInputField: React.FC<ChatInputFieldProps> = ({
  label,
  value,
  disabled = false,
  maxLength = MAX_CHAT_INPUT_LENGTH,
  onChange,
  onSubmit,
}) => {
  const handleValueEvent = (e: Event | React.SyntheticEvent<HTMLElement>) => {
    const target = e.target as HTMLInputElement | null;
    const raw = target?.value ?? '';
    const clamped = raw.length > maxLength ? raw.slice(0, maxLength) : raw;
    if (target && target.value !== clamped) {
      target.value = clamped;
    }
    onChange(clamped);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || !onSubmit) return;
    const nativeComposing = Boolean((e.nativeEvent as KeyboardEvent | undefined)?.isComposing);
    const directComposing = Boolean((e as unknown as { isComposing?: boolean }).isComposing);
    if (nativeComposing || directComposing) return;
    e.preventDefault();
    onSubmit();
  };

  return (
    <div className="relative flex-1 min-w-0 h-11 rounded-full bg-[var(--md-sys-color-surface)] flex items-center">
      <md-outlined-text-field
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={maxLength}
        disabled={disabled || undefined}
        style={CHAT_INPUT_STYLE}
        className="w-full"
        onInput={handleValueEvent}
        onChange={handleValueEvent}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

export interface ChatSendButtonProps {
  canSend: boolean;
  sending?: boolean;
  ariaLabel: string;
  onSend: () => void;
}

const SEND_FILLED_STYLE: React.CSSProperties = {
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
} as React.CSSProperties;

const SEND_DISABLED_STYLE: React.CSSProperties = {
  '--md-icon-button-state-layer-height': '44px',
  '--md-icon-button-state-layer-width': '44px',
  '--md-icon-button-icon-size': '22px',
  '--md-icon-button-icon-color': 'var(--md-sys-color-on-primary-container)',
} as React.CSSProperties;

export const ChatSendButton: React.FC<ChatSendButtonProps> = ({
  canSend,
  sending = false,
  ariaLabel,
  onSend,
}) => {
  if (canSend) {
    return (
      <md-filled-icon-button
        aria-label={ariaLabel}
        className="shrink-0"
        style={SEND_FILLED_STYLE}
        onClick={onSend}
      >
        <md-icon>send</md-icon>
      </md-filled-icon-button>
    );
  }
  return (
    <md-icon-button
      aria-label={ariaLabel}
      className="shrink-0"
      style={SEND_DISABLED_STYLE}
      disabled
    >
      <md-icon>{sending ? 'hourglass_top' : 'send'}</md-icon>
    </md-icon-button>
  );
};

export interface ChatMessageBubbleProps {
  role: 'user' | 'assistant';
  children: React.ReactNode;
  pending?: boolean;
  className?: string;
}

export const ChatMessageBubble: React.FC<ChatMessageBubbleProps> = ({
  role,
  children,
  pending = false,
  className = '',
}) => {
  const isUser = role === 'user';
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
          isUser
            ? pending
              ? 'rounded-tr-sm bg-[var(--md-sys-color-primary-container)]/80 text-[var(--md-sys-color-on-primary-container)]'
              : 'rounded-tr-sm bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
            : 'rounded-tl-sm bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]'
        } ${className}`}
      >
        {children}
      </div>
    </div>
  );
};

export interface ChatStatusBubbleProps {
  ariaLabel?: string;
  children: React.ReactNode;
}

export const ChatStatusBubble: React.FC<ChatStatusBubbleProps> = ({
  ariaLabel,
  children,
}) => (
  <div className="flex justify-start">
    <div
      role="status"
      aria-label={ariaLabel}
      className="max-w-[85%] rounded-2xl rounded-tl-sm px-4 py-3 bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] text-xs flex items-center gap-3"
    >
      <md-circular-progress
        indeterminate
        style={{ '--md-circular-progress-size': '20px' } as React.CSSProperties}
      />
      {children}
    </div>
  </div>
);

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

// ---------------------------------------------------------------------------
// Static Reading Session Timer & Offline Event Journal
// ---------------------------------------------------------------------------

function readingJournalKey(sessionId: number): string {
  return `trial_reading_journal_${sessionId}`;
}

export interface ReadingJournalState {
  visibleSec: number;
  pauseSec: number;
  waitSec: number;
  currentPageNumber: number;
  viewedPageNumbers: number[];
  pendingEvents: TrialReadingEventRequestDto[];
}

export interface UseReadingSessionTimersOptions {
  sessionId: number;
  state: TrialSessionState;
  serverVisibleSec: number;
  serverPauseSec: number;
  serverWaitSec: number;
  initialPageNumber: number;
  initialViewedPages: number[];
  serverViewedPages?: number[];
  deviceSessionToken?: string | null;
  onSessionSynced?: (updated: TrialPracticeSessionDto) => void;
}

type ReadingTimerMode = 'visible' | 'pause' | 'wait' | 'none';

function isNonRetryableClientError(err: unknown): boolean {
  if (!err || typeof err !== 'object' || !('status' in err)) return false;
  const status = (err as { status?: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

function isPermanentQueueRejection(err: unknown): boolean {
  if (!err || typeof err !== 'object' || !('status' in err)) return false;
  const status = (err as { status?: unknown }).status;
  return status === 400 || status === 404 || status === 409 || status === 422;
}

const STALLED_FLUSH_RETRY_INTERVAL_MS = 10_000;

export function useReadingSessionTimers({
  sessionId,
  state,
  serverVisibleSec,
  serverPauseSec,
  serverWaitSec,
  initialPageNumber,
  initialViewedPages,
  serverViewedPages,
  deviceSessionToken,
  onSessionSynced,
}: UseReadingSessionTimersOptions) {
  const visibleMsRef = useRef(Math.max(0, serverVisibleSec) * 1000);
  const pauseMsRef = useRef(Math.max(0, serverPauseSec) * 1000);
  const waitMsRef = useRef(Math.max(0, serverWaitSec) * 1000);
  const lastTickRef = useRef(monotonicNow());
  const lastPersistRef = useRef(0);
  const stateRef = useRef(state);
  const hiddenRef = useRef(
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const onlineRef = useRef(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const stalledRef = useRef(false);
  const flushingRef = useRef(false);
  const lastFlushAttemptRef = useRef(0);
  const lastFlushErrorRef = useRef<unknown>(null);
  const pendingEventsRef = useRef<TrialReadingEventRequestDto[]>([]);
  const onSessionSyncedRef = useRef(onSessionSynced);
  onSessionSyncedRef.current = onSessionSynced;

  const dedupePages = (pages: number[]): number[] => {
    const seen = new Set<number>();
    const out: number[] = [];
    for (const p of pages) {
      if (Number.isFinite(p) && !seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
    return out;
  };

  const currentPageRef = useRef<number>(initialPageNumber);
  const viewedPagesRef = useRef<number[]>(dedupePages(initialViewedPages));

  const [display, setDisplay] = useState({
    visibleSec: Math.max(0, serverVisibleSec),
    pauseSec: Math.max(0, serverPauseSec),
    waitSec: Math.max(0, serverWaitSec),
    currentPageNumber: initialPageNumber,
    viewedPageNumbers: dedupePages(initialViewedPages),
  });

  const currentMode = useCallback((): ReadingTimerMode => {
    if (isTerminalState(stateRef.current)) return 'none';
    if (!onlineRef.current || stalledRef.current) return 'wait';
    if (stateRef.current === 'PAUSED' || hiddenRef.current) return 'pause';
    if (stateRef.current === 'ACTIVE') return 'visible';
    return 'none';
  }, []);

  const consumeElapsed = useCallback((now: number, mode: ReadingTimerMode) => {
    const elapsed = now - lastTickRef.current;
    lastTickRef.current = now;
    if (elapsed <= 0) return;
    if (mode === 'visible') {
      visibleMsRef.current += elapsed;
    } else if (mode === 'pause') {
      pauseMsRef.current += elapsed;
    } else if (mode === 'wait') {
      waitMsRef.current += elapsed;
    }
  }, []);

  const syncDisplay = useCallback(() => {
    const nextVisible = Math.floor(visibleMsRef.current / 1000);
    const nextPause = Math.floor(pauseMsRef.current / 1000);
    const nextWait = Math.floor(waitMsRef.current / 1000);
    const nextPage = currentPageRef.current;
    const nextViewed = [...viewedPagesRef.current];
    setDisplay((prev) => {
      const sameViewed =
        prev.viewedPageNumbers.length === nextViewed.length &&
        prev.viewedPageNumbers.every((v, i) => v === nextViewed[i]);
      if (
        prev.visibleSec === nextVisible &&
        prev.pauseSec === nextPause &&
        prev.waitSec === nextWait &&
        prev.currentPageNumber === nextPage &&
        sameViewed
      ) {
        return prev;
      }
      return {
        visibleSec: nextVisible,
        pauseSec: nextPause,
        waitSec: nextWait,
        currentPageNumber: nextPage,
        viewedPageNumbers: nextViewed,
      };
    });
  }, []);

  const persistNow = useCallback(() => {
    try {
      if (isTerminalState(stateRef.current) && pendingEventsRef.current.length === 0) {
        localStorage.removeItem(readingJournalKey(sessionId));
        return;
      }
      const journal: ReadingJournalState = {
        visibleSec: Math.floor(visibleMsRef.current / 1000),
        pauseSec: Math.floor(pauseMsRef.current / 1000),
        waitSec: Math.floor(waitMsRef.current / 1000),
        currentPageNumber: currentPageRef.current,
        viewedPageNumbers: [...viewedPagesRef.current],
        pendingEvents: [...pendingEventsRef.current],
      };
      localStorage.setItem(readingJournalKey(sessionId), JSON.stringify(journal));
    } catch (e) {
      console.warn('Failed to persist reading journal:', e);
    } finally {
      lastPersistRef.current = Date.now();
    }
  }, [sessionId]);

  const flushPendingEvents = useCallback(async (): Promise<Map<string, unknown>> => {
    const droppedErrors = new Map<string, unknown>();
    if (flushingRef.current) return droppedErrors;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return droppedErrors;
    if (pendingEventsRef.current.length === 0) {
      stalledRef.current = false;
      return droppedErrors;
    }

    lastFlushAttemptRef.current = Date.now();
    lastFlushErrorRef.current = null;
    flushingRef.current = true;
    try {
      while (pendingEventsRef.current.length > 0) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        const nextEvent = pendingEventsRef.current[0];
        try {
          const updated = await intakeApi.recordReadingEvent(sessionId, nextEvent);
          stalledRef.current = false;
          pendingEventsRef.current = pendingEventsRef.current.slice(1);
          persistNow();
          if (updated) {
            onSessionSyncedRef.current?.(updated);
          }
        } catch (err) {
          if (isPermanentQueueRejection(err)) {
            droppedErrors.set(nextEvent.eventId, err);
            pendingEventsRef.current = pendingEventsRef.current.slice(1);
            stalledRef.current = false;
            persistNow();
            continue;
          }
          lastFlushErrorRef.current = err;
          stalledRef.current = true;
          persistNow();
          break;
        }
      }
    } finally {
      flushingRef.current = false;
    }
    return droppedErrors;
  }, [sessionId, persistNow]);

  const sendOrQueueEvent = useCallback(
    async (
      eventType: TrialReadingEventType,
      extras?: Partial<Omit<TrialReadingEventRequestDto, 'eventId' | 'eventType'>>,
      options?: { queueOnTransientError?: boolean }
    ): Promise<TrialPracticeSessionDto | null> => {
      const queueOnTransientError = options?.queueOnTransientError ?? true;
      consumeElapsed(monotonicNow(), currentMode());
      const payload: TrialReadingEventRequestDto = {
        eventId: createIdempotencyKey(),
        eventType,
        pageNumber: extras?.pageNumber ?? currentPageRef.current,
        visibleSec: Math.floor(visibleMsRef.current / 1000),
        pauseSec: Math.floor(pauseMsRef.current / 1000),
        waitSec: Math.floor(waitMsRef.current / 1000),
        ...(extras?.confirmed !== undefined ? { confirmed: extras.confirmed } : {}),
        ...(deviceSessionToken ? { deviceSessionToken } : {}),
        clientEventAt: new Date().toISOString(),
      };

      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!isOnline) {
        pendingEventsRef.current = [...pendingEventsRef.current, payload];
        persistNow();
        syncDisplay();
        return null;
      }

      if (pendingEventsRef.current.length > 0) {
        if (!queueOnTransientError) {
          await flushPendingEvents();
          if (pendingEventsRef.current.length > 0) {
            throw lastFlushErrorRef.current ?? new Error('网络同步尚未完成，请稍后重试');
          }
        } else {
          pendingEventsRef.current = [...pendingEventsRef.current, payload];
          persistNow();
          const droppedErrors = await flushPendingEvents();
          if (droppedErrors.has(payload.eventId)) {
            throw droppedErrors.get(payload.eventId);
          }
          if (isNonRetryableClientError(lastFlushErrorRef.current)) {
            throw lastFlushErrorRef.current;
          }
          return null;
        }
      }

      try {
        const updated = await intakeApi.recordReadingEvent(sessionId, payload);
        stalledRef.current = false;
        if (updated) {
          onSessionSyncedRef.current?.(updated);
        }
        persistNow();
        syncDisplay();
        return updated;
      } catch (err) {
        if (isNonRetryableClientError(err) || !queueOnTransientError) {
          throw err;
        }
        stalledRef.current = true;
        pendingEventsRef.current = [...pendingEventsRef.current, payload];
        persistNow();
        syncDisplay();
        throw err;
      }
    },
    [sessionId, deviceSessionToken, consumeElapsed, currentMode, flushPendingEvents, persistNow, syncDisplay]
  );

  const navigateToPage = useCallback(
    (pageNumber: number) => {
      currentPageRef.current = pageNumber;
      if (!viewedPagesRef.current.includes(pageNumber)) {
        viewedPagesRef.current = [...viewedPagesRef.current, pageNumber];
      }
      persistNow();
      syncDisplay();
      void sendOrQueueEvent('PAGE_VIEW', { pageNumber }).catch(() => {
        // Queued offline/on error inside sendOrQueueEvent
      });
    },
    [persistNow, syncDisplay, sendOrQueueEvent]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(readingJournalKey(sessionId));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ReadingJournalState> | null;
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.visibleSec === 'number' && Number.isFinite(parsed.visibleSec)) {
            visibleMsRef.current = Math.max(visibleMsRef.current, Math.max(0, parsed.visibleSec) * 1000);
          }
          if (typeof parsed.pauseSec === 'number' && Number.isFinite(parsed.pauseSec)) {
            pauseMsRef.current = Math.max(pauseMsRef.current, Math.max(0, parsed.pauseSec) * 1000);
          }
          if (typeof parsed.waitSec === 'number' && Number.isFinite(parsed.waitSec)) {
            waitMsRef.current = Math.max(waitMsRef.current, Math.max(0, parsed.waitSec) * 1000);
          }
          if (typeof parsed.currentPageNumber === 'number' && Number.isFinite(parsed.currentPageNumber)) {
            currentPageRef.current = parsed.currentPageNumber;
          }
          if (Array.isArray(parsed.viewedPageNumbers)) {
            viewedPagesRef.current = dedupePages([
              ...viewedPagesRef.current,
              ...parsed.viewedPageNumbers,
            ]);
          }
          if (Array.isArray(parsed.pendingEvents)) {
            pendingEventsRef.current = parsed.pendingEvents;
          }
        }
      }
    } catch (e) {
      console.warn('Failed to hydrate reading journal:', e);
    }
    let cancelled = false;
    lastTickRef.current = monotonicNow();
    syncDisplay();
    persistNow();
    void flushPendingEvents().then(() => {
      if (cancelled) return;
      if (
        !isTerminalState(stateRef.current) &&
        Array.isArray(serverViewedPages) &&
        !serverViewedPages.includes(initialPageNumber)
      ) {
        void sendOrQueueEvent('PAGE_VIEW', { pageNumber: initialPageNumber }).catch(() => {
          // Handled inside sendOrQueueEvent
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    visibleMsRef.current = Math.max(visibleMsRef.current, Math.max(0, serverVisibleSec) * 1000);
    pauseMsRef.current = Math.max(pauseMsRef.current, Math.max(0, serverPauseSec) * 1000);
    waitMsRef.current = Math.max(waitMsRef.current, Math.max(0, serverWaitSec) * 1000);
    syncDisplay();
  }, [serverVisibleSec, serverPauseSec, serverWaitSec, syncDisplay]);

  useEffect(() => {
    consumeElapsed(monotonicNow(), currentMode());
    stateRef.current = state;
    syncDisplay();
    persistNow();
  }, [state, consumeElapsed, currentMode, syncDisplay, persistNow]);

  useEffect(() => {
    const tick = () => {
      consumeElapsed(monotonicNow(), currentMode());
      syncDisplay();
      if (Date.now() - lastPersistRef.current >= SESSION_TIMER_PERSIST_INTERVAL_MS) {
        persistNow();
      }
      if (
        stalledRef.current &&
        pendingEventsRef.current.length > 0 &&
        onlineRef.current &&
        !isTerminalState(stateRef.current) &&
        Date.now() - lastFlushAttemptRef.current >= STALLED_FLUSH_RETRY_INTERVAL_MS
      ) {
        void flushPendingEvents();
      }
    };
    const intervalId = window.setInterval(tick, 1000);

    const handleVisibilityChange = () => {
      consumeElapsed(monotonicNow(), currentMode());
      hiddenRef.current = document.visibilityState === 'hidden';
      syncDisplay();
      persistNow();
      if (
        !hiddenRef.current &&
        pendingEventsRef.current.length > 0 &&
        onlineRef.current &&
        !isTerminalState(stateRef.current)
      ) {
        void flushPendingEvents();
      }
    };

    const handleOnline = () => {
      consumeElapsed(monotonicNow(), currentMode());
      onlineRef.current = true;
      stalledRef.current = false;
      syncDisplay();
      persistNow();
      void flushPendingEvents();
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
  }, [consumeElapsed, currentMode, syncDisplay, persistNow, flushPendingEvents]);

  return {
    visibleSec: display.visibleSec,
    pauseSec: display.pauseSec,
    waitSec: display.waitSec,
    currentPageNumber: display.currentPageNumber,
    viewedPageNumbers: display.viewedPageNumbers,
    navigateToPage,
    sendOrQueueEvent,
    flushPendingEvents,
    persistNow,
  };
}
