import { useCallback, useEffect, useRef, useState } from 'react';
import { TrialSessionState } from '../api/intakeApi';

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

export const monotonicNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

export const isTerminalState = (state: TrialSessionState): boolean =>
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
