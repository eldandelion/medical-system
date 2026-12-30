import { useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, renderHook, act, screen, within } from '@testing-library/react';
import {
  ChatInputField,
  PENDING_TECH_ISSUE_THRESHOLD_MS,
  PracticeSessionHeader,
  SESSION_STATE_LABELS,
  TrialChatScrollArea,
  formatChatDayLabel,
  groupTurnsByDay,
  timerJournalKey,
  useSessionTimers,
  useVisualViewportSync,
} from './trialSessionShared';
import type { TrialPracticeSessionDto, TrialSessionState } from '../../api/intakeApi';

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
  sessionId?: number;
}

const initialProps: TimerHookProps = {
  active: 10,
  tech: 0,
  state: 'ACTIVE',
  sessionId: 101,
};

function renderTimers(overrides: Partial<TimerHookProps> = {}) {
  return renderHook(
    ({ active, tech, state, sessionId }: TimerHookProps) =>
      useSessionTimers(active, tech, state, sessionId ?? 101),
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

  it('resets timers and pending telemetry cleanly when switching sessionId', async () => {
    const { result, rerender } = renderTimers({
      active: 45,
      tech: 5,
      state: 'ACTIVE',
      sessionId: 101,
    });

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.activeSeconds).toBe(48);
    expect(result.current.technicalIssueSeconds).toBe(5);

    const deferred = createDeferred<string>();
    let pendingFrom101!: Promise<string>;
    act(() => {
      pendingFrom101 = result.current.runTrackedRequest(() => deferred.promise);
    });
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    rerender({ active: 0, tech: 0, state: 'ACTIVE', sessionId: 102 });

    expect(result.current.activeSeconds).toBe(0);
    expect(result.current.technicalIssueSeconds).toBe(0);

    const journal102 = JSON.parse(localStorage.getItem(timerJournalKey(102)) ?? 'null');
    expect(journal102).toMatchObject({
      activeMs: 0,
      techMs: 0,
      pendingStartAt: null,
      pendingHadFailure: false,
    });

    const journal101 = JSON.parse(localStorage.getItem(timerJournalKey(101)) ?? 'null');
    expect(journal101).toMatchObject({
      activeMs: 48000,
      techMs: 5000,
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.activeSeconds).toBe(2);
    expect(result.current.technicalIssueSeconds).toBe(0);

    await act(async () => {
      deferred.reject(new Error('stale session 101 failure'));
      await expect(pendingFrom101).rejects.toThrow('stale session 101 failure');
    });
    expect(result.current.technicalIssueSeconds).toBe(0);
  });

  it('hydrates only the target session localStorage journal when switching sessionId', () => {
    localStorage.setItem(
      timerJournalKey(101),
      JSON.stringify({
        activeMs: 90000,
        techMs: 12000,
        pendingStartAt: null,
        pendingHadFailure: false,
        updatedAt: Date.now(),
      })
    );
    localStorage.setItem(
      timerJournalKey(102),
      JSON.stringify({
        activeMs: 15000,
        techMs: 2000,
        pendingStartAt: null,
        pendingHadFailure: false,
        updatedAt: Date.now(),
      })
    );

    const { result, rerender } = renderTimers({
      active: 45,
      tech: 5,
      state: 'ACTIVE',
      sessionId: 101,
    });
    expect(result.current.activeSeconds).toBe(90);
    expect(result.current.technicalIssueSeconds).toBe(12);

    rerender({ active: 0, tech: 0, state: 'ACTIVE', sessionId: 102 });
    expect(result.current.activeSeconds).toBe(15);
    expect(result.current.technicalIssueSeconds).toBe(2);

    rerender({ active: 3, tech: 1, state: 'ACTIVE', sessionId: 103 });
    expect(result.current.activeSeconds).toBe(3);
    expect(result.current.technicalIssueSeconds).toBe(1);

    const journal103 = JSON.parse(localStorage.getItem(timerJournalKey(103)) ?? 'null');
    expect(journal103).toMatchObject({
      activeMs: 3000,
      techMs: 1000,
      pendingStartAt: null,
      pendingHadFailure: false,
    });
  });

  it('ignores stale A -> B -> A tracked request settlement from the earlier A visit', async () => {
    const { result, rerender } = renderTimers({
      active: 0,
      tech: 0,
      state: 'ACTIVE',
      sessionId: 101,
    });

    const staleFromFirstA = createDeferred<string>();
    let stalePromise!: Promise<string>;
    act(() => {
      stalePromise = result.current.runTrackedRequest(() => staleFromFirstA.promise);
    });
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    // Switch A (101) -> B (102) -> A (101)
    rerender({ active: 0, tech: 0, state: 'ACTIVE', sessionId: 102 });
    localStorage.removeItem(timerJournalKey(101));
    rerender({ active: 0, tech: 0, state: 'ACTIVE', sessionId: 101 });

    expect(result.current.activeSeconds).toBe(0);
    expect(result.current.technicalIssueSeconds).toBe(0);

    // Start a fresh request in the second A visit while staleFromFirstA is still pending
    const freshInSecondA = createDeferred<string>();
    let freshPromise!: Promise<string>;
    act(() => {
      freshPromise = result.current.runTrackedRequest(() => freshInSecondA.promise);
    });
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    // Stale request from first A rejects while freshInSecondA is still in flight
    await act(async () => {
      staleFromFirstA.reject(new Error('stale A failure'));
      await expect(stalePromise).rejects.toThrow('stale A failure');
    });

    expect(result.current.technicalIssueSeconds).toBe(0);

    // Fresh request in second A settles quickly and successfully -> 0 tech seconds
    await act(async () => {
      freshInSecondA.resolve('ok');
      await freshPromise;
    });
    expect(result.current.technicalIssueSeconds).toBe(0);
  });

  it('returns server seconds on the very first render frame after sessionId changes (no stale flash)', () => {
    const renderFrames: Array<{
      sessionId: number;
      activeSeconds: number;
      technicalIssueSeconds: number;
    }> = [];

    function Harness(props: TimerHookProps) {
      const { activeSeconds, technicalIssueSeconds } = useSessionTimers(
        props.active,
        props.tech,
        props.state,
        props.sessionId ?? 202
      );
      renderFrames.push({
        sessionId: props.sessionId ?? 202,
        activeSeconds,
        technicalIssueSeconds,
      });
      return (
        <span data-testid="timer">
          {activeSeconds}:{technicalIssueSeconds}
        </span>
      );
    }

    const { rerender } = render(
      <Harness active={45} tech={5} state="ACTIVE" sessionId={202} />
    );

    rerender(<Harness active={0} tech={0} state="ACTIVE" sessionId={303} />);

    const framesFor303 = renderFrames.filter((f) => f.sessionId === 303);
    expect(framesFor303.length).toBeGreaterThan(0);
    for (const frame of framesFor303) {
      expect(frame).toEqual({
        sessionId: 303,
        activeSeconds: 0,
        technicalIssueSeconds: 0,
      });
    }
  });

  it('clamps negative activeMs and techMs values hydrated from localStorage to >= 0', () => {
    localStorage.setItem(
      timerJournalKey(101),
      JSON.stringify({
        activeMs: -5000,
        techMs: -2000,
        pendingStartAt: null,
        pendingHadFailure: false,
        updatedAt: Date.now(),
      })
    );

    const { result } = renderTimers({ active: 0, tech: 0, sessionId: 101 });
    expect(result.current.activeSeconds).toBe(0);
    expect(result.current.technicalIssueSeconds).toBe(0);
  });
});

describe('chat day grouping', () => {
  it('groups turns by local calendar day and formats centered Chinese labels', () => {
    const dayOneMorning = new Date(2026, 11, 15, 9, 30).toISOString();
    const dayOneEvening = new Date(2026, 11, 15, 21, 5).toISOString();
    const dayTwo = new Date(2026, 11, 16, 8, 0).toISOString();

    expect(formatChatDayLabel(dayOneMorning)).toBe('12月15日 周二');

    const groups = groupTurnsByDay([
      { id: 'a', timestamp: dayOneMorning },
      { id: 'b', timestamp: dayOneEvening },
      { id: 'c', timestamp: dayTwo },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0].label).toBe('12月15日 周二');
    expect(groups[0].turns.map((t) => t.id)).toEqual(['a', 'b']);
    expect(groups[1].label).toBe('12月16日 周三');
    expect(groups[1].turns.map((t) => t.id)).toEqual(['c']);
  });

  it('returns an empty label for an invalid timestamp', () => {
    expect(formatChatDayLabel('not-a-date')).toBe('');
  });
});

function installMockResizeObserver() {
  const callbacks: Array<() => void> = [];
  const original = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    constructor(callback: () => void) {
      callbacks.push(callback);
    }
  }
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    value: MockResizeObserver,
  });
  return {
    callbacks,
    restore: () =>
      Object.defineProperty(globalThis, 'ResizeObserver', {
        configurable: true,
        value: original,
      }),
  };
}

describe('ChatInputField', () => {
  it('renders a vertically centered plain input with placeholder, propagates changes, and honors disabled and maxLength', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ChatInputField label="您的练习反思" value="" onChange={onChange} />
    );
    const input = screen.getByLabelText('您的练习反思') as HTMLInputElement;
    const shell = input.parentElement!;

    expect(input.tagName.toLowerCase()).toBe('input');
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('placeholder')).toBe('您的练习反思');
    expect(input.getAttribute('maxlength')).toBe('1000');
    expect(shell.querySelector('label')).toBeNull();
    expect(shell.className).toContain('h-11');
    expect(shell.className).toContain('rounded-full');
    expect(shell.className).toContain('bg-[var(--md-sys-color-surface)]');
    expect(input.className).not.toContain('pt-5');
    expect(input.className).not.toContain('pb-1');
    expect(input.className).toContain('outline-none');
    expect(input.className).not.toContain('focus-visible:outline-2');

    fireEvent.change(input, { target: { value: '练习内容' } });
    expect(onChange).toHaveBeenCalledWith('练习内容');

    rerender(<ChatInputField label="您的练习反思" value="练习内容" onChange={onChange} />);
    expect(input.value).toBe('练习内容');

    rerender(<ChatInputField label="您的练习反思" value="" disabled onChange={onChange} />);
    expect(input.disabled).toBe(true);
    expect(input.className).toContain('disabled:opacity-60');
  });
});

describe('TrialChatScrollArea', () => {
  it('auto-scrolls to newest content and shows a scroll-to-bottom button when scrolled up', () => {
    const { rerender, getByLabelText, queryByLabelText } = render(
      <TrialChatScrollArea scrollKey="1">
        <p>第一条消息</p>
      </TrialChatScrollArea>
    );
    const main = screen.getByRole('main');
    expect(main.textContent).toContain('第一条消息');
    const sheetWrapper = main.parentElement!;
    expect(sheetWrapper.className).toContain('bg-[var(--md-sys-color-surface)]');
    expect(sheetWrapper.className).toContain('rounded-t-[28px]');
    expect(sheetWrapper.className).toContain('overflow-hidden');
    const outerWrapper = sheetWrapper.parentElement!;
    expect(outerWrapper.className).toContain('bg-[var(--md-sys-color-surface-container)]');

    Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(main, 'clientHeight', { configurable: true, value: 300 });

    main.scrollTop = 100;
    fireEvent.scroll(main);
    const jumpButton = getByLabelText('滚动到最新消息');
    expect(jumpButton.tagName.toLowerCase()).toBe('md-filled-tonal-icon-button');
    expect(jumpButton.className).not.toContain('shadow-md');
    const elevationWrapper = jumpButton.parentElement!;
    expect(elevationWrapper.className).toContain('rounded-full');
    const elevation = elevationWrapper.querySelector('md-elevation') as HTMLElement | null;
    expect(elevation).not.toBeNull();
    expect(elevation?.style.getPropertyValue('--md-elevation-level')).toBe('3');
    expect(jumpButton).toBeDefined();

    fireEvent.click(jumpButton);
    expect(main.scrollTop).toBe(1000);
    expect(queryByLabelText('滚动到最新消息')).toBeNull();

    main.scrollTop = 50;
    fireEvent.scroll(main);
    expect(getByLabelText('滚动到最新消息')).toBeDefined();

    rerender(
      <TrialChatScrollArea scrollKey="2">
        <p>第二条消息</p>
      </TrialChatScrollArea>
    );
    expect(main.scrollTop).toBe(1000);
    expect(queryByLabelText('滚动到最新消息')).toBeNull();
  });

  it('re-pins to the bottom on late layout growth unless the user scrolled up', () => {
    const observer = installMockResizeObserver();

    try {
      const { getByLabelText, queryByLabelText } = render(
        <TrialChatScrollArea scrollKey="1">
          <p>消息</p>
        </TrialChatScrollArea>
      );
      const main = screen.getByRole('main');
      expect(observer.callbacks.length).toBeGreaterThan(0);

      Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 900 });
      Object.defineProperty(main, 'clientHeight', { configurable: true, value: 300 });
      main.scrollTop = 0;

      act(() => {
        observer.callbacks.forEach((cb) => cb());
      });
      expect(main.scrollTop).toBe(900);
      expect(queryByLabelText('滚动到最新消息')).toBeNull();

      main.scrollTop = 100;
      fireEvent.scroll(main);
      expect(getByLabelText('滚动到最新消息')).toBeDefined();

      act(() => {
        observer.callbacks.forEach((cb) => cb());
      });
      expect(main.scrollTop).toBe(100);
      expect(getByLabelText('滚动到最新消息')).toBeDefined();
    } finally {
      observer.restore();
    }
  });

  it('scrolls the end-of-dialogue anchor into view for the jump control and resize re-pins', () => {
    const observer = installMockResizeObserver();

    try {
      function Harness() {
        const anchorRef = useRef<HTMLDivElement>(null);
        return (
          <TrialChatScrollArea scrollKey="1" endAnchorRef={anchorRef}>
            <p>最新回复</p>
            <div ref={anchorRef} data-testid="chat-end" />
            <p>评估卡片</p>
          </TrialChatScrollArea>
        );
      }

      const { getByLabelText, getByTestId } = render(<Harness />);
      const main = screen.getByRole('main');
      Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 1000 });
      Object.defineProperty(main, 'clientHeight', { configurable: true, value: 300 });

      const anchor = getByTestId('chat-end');
      const scrollIntoView = vi.fn();
      Object.defineProperty(anchor, 'scrollIntoView', {
        configurable: true,
        value: scrollIntoView,
      });

      main.scrollTop = 100;
      fireEvent.scroll(main);
      fireEvent.click(getByLabelText('滚动到最新消息'));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'end', inline: 'nearest' });

      scrollIntoView.mockClear();
      act(() => {
        observer.callbacks.forEach((cb) => cb());
      });
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'end', inline: 'nearest' });
    } finally {
      observer.restore();
    }
  });

  it('resumes auto-follow after the user scrolls back to the newest message', () => {
    const observer = installMockResizeObserver();

    try {
      const { getByLabelText, queryByLabelText } = render(
        <TrialChatScrollArea scrollKey="1">
          <p>消息</p>
        </TrialChatScrollArea>
      );
      const main = screen.getByRole('main');
      Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 900 });
      Object.defineProperty(main, 'clientHeight', { configurable: true, value: 300 });

      main.scrollTop = 100;
      fireEvent.scroll(main);
      expect(getByLabelText('滚动到最新消息')).toBeDefined();

      main.scrollTop = 600;
      fireEvent.scroll(main);
      expect(queryByLabelText('滚动到最新消息')).toBeNull();

      Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 1100 });
      act(() => {
        observer.callbacks.forEach((cb) => cb());
      });
      expect(main.scrollTop).toBe(1100);
    } finally {
      observer.restore();
    }
  });

  it('applies scroll-pb-* clearance on main when a floating composer is present (QA-12)', () => {
    render(
      <TrialChatScrollArea scrollKey="1" composer={<div>composer</div>}>
        <p>消息</p>
      </TrialChatScrollArea>
    );

    const main = screen.getByRole('main');
    expect(main.className).toContain('scroll-pb-');
  });
});

describe('useVisualViewportSync', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'visualViewport');
  });

  it('fits a fixed container to the visual viewport and follows keyboard resize and offset', () => {
    const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });

    function Harness() {
      const ref = useRef<HTMLDivElement>(null);
      useVisualViewportSync(ref);
      return <div ref={ref} data-testid="viewport-container" className="fixed inset-0" />;
    }

    const { getByTestId, unmount } = render(<Harness />);
    const container = getByTestId('viewport-container');

    expect(container.style.height).toBe('800px');
    expect(container.style.transform).toBe('translateY(0px)');

    act(() => {
      vv.height = 480;
      vv.dispatchEvent(new Event('resize'));
    });
    expect(container.style.height).toBe('480px');

    act(() => {
      vv.offsetTop = 120;
      vv.dispatchEvent(new Event('scroll'));
    });
    expect(container.style.transform).toBe('translateY(120px)');

    unmount();
    act(() => {
      vv.height = 700;
      vv.dispatchEvent(new Event('resize'));
    });
    expect(container.style.height).toBe('');
  });

  it('is a no-op when visualViewport is unavailable', () => {
    function Harness() {
      const ref = useRef<HTMLDivElement>(null);
      useVisualViewportSync(ref);
      return <div ref={ref} data-testid="viewport-container" className="fixed inset-0" />;
    }

    const { getByTestId } = render(<Harness />);
    expect(getByTestId('viewport-container').style.height).toBe('');
  });
});

describe('PracticeSessionHeader', () => {
  const session: TrialPracticeSessionDto = {
    id: 101,
    studyCode: 'STUDY-001',
    trialArm: 'MIST',
    trialDay: 2,
    practiceNumber: 1,
    sessionDate: '2026-12-15',
    scenarioTitle: '课堂讨论主动加入陌生小组',
    state: 'ACTIVE',
    transcript: [],
    coachingHistory: [],
    report: null,
    repracticeCount: 0,
    activeSeconds: 0,
    technicalIssueSeconds: 0,
    hadTechnicalIssue: false,
    createdAt: '2026-12-15T10:00:00Z',
    updatedAt: '2026-12-15T10:00:00Z',
  };

  it('renders a help icon button instead of 人工求助 and opens help on click', () => {
    const onOpenHelp = vi.fn();
    render(
      <PracticeSessionHeader
        session={session}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={vi.fn()}
        onOpenHelp={onOpenHelp}
        onBack={vi.fn()}
      />
    );

    expect(screen.queryByLabelText('人工求助')).toBeNull();
    const header = document.querySelector('header')!;
    expect(header.className).toContain('bg-[var(--md-sys-color-surface-container)]');
    expect(header.className).not.toContain('border');
    const helpButton = screen.getByLabelText('帮助');
    expect(helpButton.tagName.toLowerCase()).toBe('md-icon-button');
    expect(helpButton.getAttribute('title')).toBe('帮助');
    expect(helpButton.querySelector('md-icon')?.textContent).toBe('help');

    fireEvent.click(helpButton);
    expect(onOpenHelp).toHaveBeenCalledTimes(1);
  });

  it('maps ABANDONED label to 已结束 while preserving legacy SKIPPED label', () => {
    expect(SESSION_STATE_LABELS.ABANDONED).toBe('已结束');
    expect(SESSION_STATE_LABELS.SKIPPED).toBe('已跳过');
  });

  it('does not render a 跳过 button for ACTIVE or PAUSED sessions', () => {
    const { rerender } = render(
      <PracticeSessionHeader
        session={{ ...session, state: 'ACTIVE' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={vi.fn()}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );
    expect(screen.queryByText('跳过')).toBeNull();

    rerender(
      <PracticeSessionHeader
        session={{ ...session, state: 'PAUSED' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={vi.fn()}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );
    expect(screen.queryByText('跳过')).toBeNull();
  });

  it('asks for confirmation before ending: clicking 结束 opens a dialog without dispatching ABANDON', () => {
    const onStateAction = vi.fn();
    render(
      <PracticeSessionHeader
        session={session}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={onStateAction}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(screen.queryByText('中止')).toBeNull();
    fireEvent.click(screen.getByLabelText('结束'));

    const dialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    expect(dialog).toBeDefined();
    expect(dialog.textContent).toContain('结束本次练习？');
    expect(dialog.textContent).toContain('复盘');
    expect(onStateAction).not.toHaveBeenCalled();
  });

  it('cancelling the end confirmation closes the dialog without dispatching any action', () => {
    const onStateAction = vi.fn();
    render(
      <PracticeSessionHeader
        session={session}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={onStateAction}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );

    fireEvent.click(screen.getByLabelText('结束'));
    const dialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    fireEvent.click(within(dialog).getByText('取消'));

    expect(screen.queryByRole('alertdialog', { name: '结束本次练习' })).toBeNull();
    expect(onStateAction).not.toHaveBeenCalled();
  });

  it('pressing Escape dismisses the end confirmation without dispatching any action', () => {
    const onStateAction = vi.fn();
    render(
      <PracticeSessionHeader
        session={session}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={onStateAction}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );

    fireEvent.click(screen.getByLabelText('结束'));
    expect(screen.getByRole('alertdialog', { name: '结束本次练习' })).toBeDefined();

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('alertdialog', { name: '结束本次练习' })).toBeNull();
    expect(onStateAction).not.toHaveBeenCalled();
  });

  it('confirming the end dialog dispatches ABANDON exactly once and closes the dialog', () => {
    const onStateAction = vi.fn();
    render(
      <PracticeSessionHeader
        session={session}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={onStateAction}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );

    fireEvent.click(screen.getByLabelText('结束'));
    const dialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    fireEvent.click(within(dialog).getByText('确认结束'));

    expect(onStateAction).toHaveBeenCalledTimes(1);
    expect(onStateAction).toHaveBeenCalledWith('ABANDON');
    expect(screen.queryByRole('alertdialog', { name: '结束本次练习' })).toBeNull();
  });

  it('does not offer 结束 or its confirmation for terminal or completed sessions', () => {
    for (const terminalState of ['ABANDONED', 'SKIPPED', 'COMPLETED'] as const) {
      const { unmount } = render(
        <PracticeSessionHeader
          session={{ ...session, state: terminalState }}
          armLabel="MIST AI 沟通训练"
          activeSeconds={0}
          stateUpdating={false}
          onStateAction={vi.fn()}
          onOpenHelp={vi.fn()}
          onBack={vi.fn()}
        />
      );

      expect(screen.queryByLabelText('结束')).toBeNull();
      expect(screen.queryByRole('alertdialog', { name: '结束本次练习' })).toBeNull();
      unmount();
    }
  });

  it('opens a pause confirmation dialog when clicking back during an ACTIVE session', () => {
    const onBack = vi.fn();
    const onPauseAndBack = vi.fn();
    render(
      <PracticeSessionHeader
        session={{ ...session, state: 'ACTIVE' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={0}
        stateUpdating={false}
        onStateAction={vi.fn()}
        onOpenHelp={vi.fn()}
        onBack={onBack}
        onPauseAndBack={onPauseAndBack}
      />
    );

    fireEvent.click(screen.getByLabelText('返回训练中心'));

    const dialog = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    expect(dialog).toBeDefined();
    expect(dialog.textContent).toContain('暂离本次练习？');
    expect(dialog.textContent).toContain('返回后本次练习将自动暂停');
    expect(onBack).not.toHaveBeenCalled();
    expect(onPauseAndBack).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByText('取消'));
    expect(screen.queryByRole('alertdialog', { name: '暂离本次练习' })).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
    expect(onPauseAndBack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(screen.getByRole('alertdialog', { name: '暂离本次练习' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog', { name: '暂离本次练习' })).toBeNull();
    expect(onPauseAndBack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    const reopened = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    fireEvent.click(within(reopened).getByText('暂停并返回'));
    expect(screen.queryByRole('alertdialog', { name: '暂离本次练习' })).toBeNull();
    expect(onPauseAndBack).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('calls onBack directly with no dialog when state is not ACTIVE', () => {
    for (const nonActiveState of ['PAUSED', 'COMPLETED', 'ABANDONED', 'SKIPPED'] as const) {
      const onBack = vi.fn();
      const onPauseAndBack = vi.fn();
      const { unmount } = render(
        <PracticeSessionHeader
          session={{ ...session, state: nonActiveState }}
          armLabel="MIST AI 沟通训练"
          activeSeconds={0}
          stateUpdating={false}
          onStateAction={vi.fn()}
          onOpenHelp={vi.fn()}
          onBack={onBack}
          onPauseAndBack={onPauseAndBack}
        />
      );

      fireEvent.click(screen.getByLabelText('返回训练中心'));

      expect(screen.queryByRole('alertdialog', { name: '暂离本次练习' })).toBeNull();
      expect(onBack).toHaveBeenCalledTimes(1);
      expect(onPauseAndBack).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('keeps keyboard focus inside ConfirmAlertDialog across timer re-renders and ignores Escape/backdrop while disabled', async () => {
    const { rerender } = render(
      <PracticeSessionHeader
        session={{ ...session, state: 'ACTIVE' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={1}
        stateUpdating={false}
        onStateAction={vi.fn()}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
        onPauseAndBack={vi.fn()}
      />
    );

    fireEvent.click(screen.getByLabelText('结束'));
    const dialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    const confirmBtn = within(dialog).getByText('确认结束').closest('md-outlined-button, md-filled-tonal-button, md-filled-button, button') as HTMLElement | null;
    expect(confirmBtn).not.toBeNull();
    confirmBtn!.focus();
    const focusedBeforeTick = document.activeElement;

    // Simulate a 1-second activeSeconds tick re-render
    rerender(
      <PracticeSessionHeader
        session={{ ...session, state: 'ACTIVE' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={2}
        stateUpdating={false}
        onStateAction={vi.fn()}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
        onPauseAndBack={vi.fn()}
      />
    );
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(document.activeElement).toBe(focusedBeforeTick);

    // While stateUpdating is true, Escape and scrim click must not dismiss the dialog
    rerender(
      <PracticeSessionHeader
        session={{ ...session, state: 'ACTIVE' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={3}
        stateUpdating={true}
        onStateAction={vi.fn()}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
        onPauseAndBack={vi.fn()}
      />
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('alertdialog', { name: '结束本次练习' })).toBeDefined();

    const scrim = dialog.previousElementSibling as HTMLElement | null;
    expect(scrim).not.toBeNull();
    fireEvent.click(scrim!);
    expect(screen.getByRole('alertdialog', { name: '结束本次练习' })).toBeDefined();
  });

  it('renders stop icon button and stretched pill pause/resume button with tertiary PAUSED state, and omits 练习 from timer', () => {
    const onStateAction = vi.fn();
    const { rerender } = render(
      <PracticeSessionHeader
        session={{ ...session, state: 'ACTIVE' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={75}
        stateUpdating={false}
        onStateAction={onStateAction}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );

    const endBtn = document.querySelector(
      'md-filled-tonal-icon-button[aria-label="结束"]'
    ) as HTMLElement;
    expect(endBtn).not.toBeNull();
    expect(endBtn.getAttribute('title')).toBe('结束');
    expect(endBtn.querySelector('md-icon')?.textContent).toBe('stop');
    expect(endBtn.style.getPropertyValue('--md-filled-tonal-icon-button-container-color')).toBe(
      'var(--md-sys-color-surface-container-high)'
    );
    expect(endBtn.style.getPropertyValue('--md-filled-tonal-icon-button-icon-color')).toBe(
      'var(--md-sys-color-on-surface-variant)'
    );

    const pauseBtn = document.querySelector(
      'md-filled-tonal-button[aria-label="暂停"]'
    ) as HTMLElement;
    expect(pauseBtn).not.toBeNull();
    expect(pauseBtn.getAttribute('title')).toBe('暂停');
    expect(pauseBtn.querySelector('md-icon')?.textContent).toBe('pause');
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-container-shape')).toBe(
      '9999px'
    );
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-container-color')).toBe(
      'var(--md-sys-color-surface-container-high)'
    );
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-label-text-color')).toBe(
      'var(--md-sys-color-on-surface-variant)'
    );

    const timerChip = screen.getByTestId('active-timer');
    expect(timerChip.textContent).toContain('01:15');
    expect(timerChip.textContent).not.toContain('练习');

    fireEvent.click(pauseBtn);
    expect(onStateAction).toHaveBeenCalledWith('PAUSE');

    rerender(
      <PracticeSessionHeader
        session={{ ...session, state: 'PAUSED' }}
        armLabel="MIST AI 沟通训练"
        activeSeconds={75}
        stateUpdating={false}
        onStateAction={onStateAction}
        onOpenHelp={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(document.querySelector('md-filled-tonal-button[aria-label="暂停"]')).toBeNull();
    const resumeBtn = document.querySelector(
      'md-filled-button[aria-label="继续"]'
    ) as HTMLElement;
    expect(resumeBtn).not.toBeNull();
    expect(resumeBtn.getAttribute('title')).toBe('继续');
    expect(resumeBtn.querySelector('md-icon')?.textContent).toBe('play_arrow');
    expect(resumeBtn.querySelector('md-icon')?.classList.contains('filled')).toBe(true);
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-container-shape')).toBe(
      '9999px'
    );
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-container-color')).toBe(
      'var(--md-sys-color-tertiary)'
    );
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-label-text-color')).toBe(
      'var(--md-sys-color-on-tertiary)'
    );

    fireEvent.click(resumeBtn);
    expect(onStateAction).toHaveBeenCalledWith('RESUME');
  });
});
