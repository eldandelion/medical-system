import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  PENDING_TECH_ISSUE_THRESHOLD_MS,
  timerJournalKey,
  useSessionTimers,
} from './trialSessionShared';
import type { TrialSessionState } from '../../api/intakeApi';

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface TimerHookProps {
  active: number;
  tech: number;
  state: TrialSessionState;
}

const initialProps: TimerHookProps = { active: 10, tech: 0, state: 'ACTIVE' };

function renderTimers(overrides: Partial<TimerHookProps> = {}) {
  return renderHook(
    ({ active, tech, state }: TimerHookProps) =>
      useSessionTimers(active, tech, state, 101),
    { initialProps: { ...initialProps, ...overrides } }
  );
}

describe('useSessionTimers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('ticks active when ACTIVE, visible, and online', () => {
    const { result } = renderTimers();
    expect(result.current.activeSeconds).toBe(10);
    expect(result.current.technicalIssueSeconds).toBe(0);

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(result.current.activeSeconds).toBe(13);
    expect(result.current.technicalIssueSeconds).toBe(0);
  });

  it('pauses active timer during pending requests and discards short success latency', async () => {
    const { result } = renderTimers();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.activeSeconds).toBe(13);

    const deferred = createDeferred<string>();
    let pending!: Promise<string>;
    act(() => {
      pending = result.current.runTrackedRequest(() => deferred.promise);
    });

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(result.current.activeSeconds).toBe(13);
    expect(result.current.technicalIssueSeconds).toBe(0);

    await act(async () => {
      deferred.resolve('ok');
      await pending;
    });
    await expect(pending).resolves.toBe('ok');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(15);
    expect(result.current.technicalIssueSeconds).toBe(0);
  });

  it('attributes the full successful wait >15s into technicalIssueSeconds', async () => {
    const { result } = renderTimers();
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    const deferred = createDeferred<string>();
    let pending!: Promise<string>;
    act(() => {
      pending = result.current.runTrackedRequest(() => deferred.promise);
    });

    act(() => {
      vi.advanceTimersByTime(16000);
    });
    expect(result.current.activeSeconds).toBe(13);
    expect(result.current.technicalIssueSeconds).toBe(0);

    await act(async () => {
      deferred.resolve('ok');
      await pending;
    });

    expect(result.current.technicalIssueSeconds).toBe(16);
    expect(result.current.activeSeconds).toBe(13);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(15);
    expect(result.current.technicalIssueSeconds).toBe(16);
  });

  it('treats a successful wait of exactly the 15s threshold as latency', async () => {
    const { result } = renderTimers();
    const deferred = createDeferred<string>();
    let pending!: Promise<string>;
    act(() => {
      pending = result.current.runTrackedRequest(() => deferred.promise);
    });

    act(() => {
      vi.advanceTimersByTime(PENDING_TECH_ISSUE_THRESHOLD_MS);
    });

    await act(async () => {
      deferred.resolve('ok');
      await pending;
    });

    expect(result.current.technicalIssueSeconds).toBe(0);
    expect(result.current.activeSeconds).toBe(10);
  });

  it('attributes failed request waits into technicalIssueSeconds and rethrows the original error', async () => {
    const { result } = renderTimers();
    const deferred = createDeferred<string>();
    let pending!: Promise<string>;
    act(() => {
      pending = result.current.runTrackedRequest(() => deferred.promise);
    });

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    await act(async () => {
      deferred.reject(new Error('network down'));
      await expect(pending).rejects.toThrow('network down');
    });

    expect(result.current.technicalIssueSeconds).toBe(4);
    expect(result.current.activeSeconds).toBe(10);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(12);
    expect(result.current.technicalIssueSeconds).toBe(4);
  });

  it('treats overlapping tracked requests as one pending window and any failure flags the whole window', async () => {
    const { result } = renderTimers();
    const first = createDeferred<string>();
    const second = createDeferred<string>();
    let firstPromise!: Promise<string>;
    let secondPromise!: Promise<string>;

    act(() => {
      firstPromise = result.current.runTrackedRequest(() => first.promise);
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    act(() => {
      secondPromise = result.current.runTrackedRequest(() => second.promise);
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    await act(async () => {
      second.resolve('ok');
      await secondPromise;
    });
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    await act(async () => {
      first.reject(new Error('boom'));
      await expect(firstPromise).rejects.toThrow('boom');
    });

    expect(result.current.technicalIssueSeconds).toBe(9);
    expect(result.current.activeSeconds).toBe(10);
  });

  it('freezes both timers while the tab is hidden and resumes when visible', () => {
    const { result } = renderTimers();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(12);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.activeSeconds).toBe(12);
    expect(result.current.technicalIssueSeconds).toBe(0);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(14);
    expect(result.current.technicalIssueSeconds).toBe(0);
  });

  it('counts offline spans as technical wait and resumes active when back online', () => {
    const { result } = renderTimers();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(12);

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.activeSeconds).toBe(12);
    expect(result.current.technicalIssueSeconds).toBe(5);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(14);
    expect(result.current.technicalIssueSeconds).toBe(5);
  });

  it('freezes the clock in non-ACTIVE states and resumes on ACTIVE', () => {
    const { result, rerender } = renderTimers();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(12);

    rerender({ active: 10, tech: 0, state: 'PAUSED' });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.activeSeconds).toBe(12);
    expect(result.current.technicalIssueSeconds).toBe(0);

    rerender({ active: 10, tech: 0, state: 'ACTIVE' });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(14);
  });

  it('hydrates timers from the localStorage journal monotonically with server values', () => {
    localStorage.setItem(
      timerJournalKey(101),
      JSON.stringify({
        activeMs: 30000,
        techMs: 4000,
        pendingStartAt: null,
        pendingHadFailure: false,
        updatedAt: Date.now(),
      })
    );

    const { result } = renderTimers();
    expect(result.current.activeSeconds).toBe(30);
    expect(result.current.technicalIssueSeconds).toBe(4);
  });

  it('recovers a stale pending window >15s from the journal into technicalIssueSeconds', () => {
    const start = Date.now();
    localStorage.setItem(
      timerJournalKey(101),
      JSON.stringify({
        activeMs: 10000,
        techMs: 0,
        pendingStartAt: start,
        pendingHadFailure: false,
        updatedAt: start + 20000,
      })
    );

    const { result } = renderTimers();
    expect(result.current.activeSeconds).toBe(10);
    expect(result.current.technicalIssueSeconds).toBe(20);
  });

  it('recovers a failed pending window shorter than the threshold from the journal', () => {
    const start = Date.now();
    localStorage.setItem(
      timerJournalKey(101),
      JSON.stringify({
        activeMs: 10000,
        techMs: 0,
        pendingStartAt: start,
        pendingHadFailure: true,
        updatedAt: start + 4000,
      })
    );

    const { result } = renderTimers();
    expect(result.current.technicalIssueSeconds).toBe(4);
  });

  it('clears the journal when entering a terminal state', () => {
    for (const terminal of ['SKIPPED', 'ABANDONED', 'COMPLETED'] as const) {
      const { rerender, unmount } = renderTimers();
      expect(localStorage.getItem(timerJournalKey(101))).not.toBeNull();

      rerender({ active: 10, tech: 0, state: terminal });

      expect(localStorage.getItem(timerJournalKey(101))).toBeNull();
      unmount();
    }
  });

  it('merges server snapshots monotonically', () => {
    const { result, rerender } = renderTimers();

    rerender({ active: 50, tech: 0, state: 'ACTIVE' });
    expect(result.current.activeSeconds).toBe(50);

    rerender({ active: 20, tech: 0, state: 'ACTIVE' });
    expect(result.current.activeSeconds).toBe(50);
  });
});
