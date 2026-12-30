import { useCallback, useEffect, useRef, useState } from 'react';
import {
  intakeApi,
  TrialPracticeSessionDto,
  TrialReadingEventRequestDto,
  TrialReadingEventType,
  TrialSessionState,
} from '../api/intakeApi';
import { createIdempotencyKey } from '../utils/idempotency';
import {
  isTerminalState,
  monotonicNow,
  SESSION_TIMER_PERSIST_INTERVAL_MS,
} from './useSessionTimers';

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
    // Hydrate once per session; server snapshots are merged by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
