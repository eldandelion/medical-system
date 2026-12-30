import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { ControlTrainingWorkspace } from './ControlTrainingWorkspace';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { ApiError, intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';

const readingSessionFixture: TrialPracticeSessionDto = {
  id: 501,
  studyCode: 'STUDY-R01',
  trialArm: 'CONTROL',
  trialDay: 2,
  practiceNumber: 1,
  sessionDate: '2026-12-23',
  scenarioTitle: '第 1 次阅读：认识社交焦虑',
  state: 'ACTIVE',
  mistConversationId: null,
  transcript: [],
  coachingHistory: [],
  report: null,
  firstResponse: null,
  promptAdopted: null,
  repracticeCount: null,
  repracticeOutcome: null,
  activeSeconds: 0,
  technicalIssueSeconds: 0,
  hadTechnicalIssue: false,
  postMood: null,
  postBurden: null,
  lastClientEventAt: null,
  controlScript: null,
  readingSession: {
    taskCode: 'READ_D2_P1',
    materialVersion: 'STATIC_v1',
    pageNumbers: [1, 2],
    viewedPages: [1],
    currentPage: 1,
    visibleSeconds: 0,
    pauseSeconds: 0,
    waitSeconds: 0,
    readingConfirmed: false,
    completedAt: null,
    activeDeviceToken: 'dev-token-1',
    displayNotice: '本材料为科普阅读，不构成医疗诊断。',
    instructions: '请按顺序静心阅读各页内容，未满 30 分钟也可以结束。',
    pages: [
      {
        pageNumber: 1,
        blocks: [
          { type: 'heading', text: '第一章：什么是社交焦虑' },
          { type: 'text', text: '这是第 1 页的正文内容。' },
        ],
      },
      {
        pageNumber: 2,
        blocks: [
          { type: 'heading', text: '第二章：日常调适视角' },
          { type: 'text', text: '这是第 2 页的正文内容。' },
        ],
      },
    ],
  },
  createdAt: '2026-12-23T10:00:00Z',
  updatedAt: '2026-12-23T10:00:00Z',
};

describe('ControlTrainingWorkspace (Static Reading Reader)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderWorkspace = (
    session: TrialPracticeSessionDto = readingSessionFixture,
    onBack: () => void = vi.fn(),
    initialPostCheckCompleted = false,
    onSessionUpdated?: (updated: TrialPracticeSessionDto) => void
  ) =>
    render(
      <SnackbarProvider>
        <ControlTrainingWorkspace
          session={session}
          studentNumber="8209220533"
          onBack={onBack}
          onSessionUpdated={onSessionUpdated}
          initialPostCheckCompleted={initialPostCheckCompleted}
        />
      </SnackbarProvider>
    );

  it('renders read-only MD3 reader with zero native inputs, zero checkboxes, and zero AI/turn calls', () => {
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn');
    const coachingSpy = vi.spyOn(intakeApi, 'requestTrialCoaching');
    const reportSpy = vi.spyOn(intakeApi, 'requestTrialReport');
    const repracticeSpy = vi.spyOn(intakeApi, 'recordTrialRepractice');
    vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue(readingSessionFixture);

    const { container } = renderWorkspace();

    // Header info
    expect(screen.getByText(/第 2 天 · 静态阅读 · 进行中/)).toBeDefined();
    expect(screen.getByText('第 1 次阅读：认识社交焦虑')).toBeDefined();
    expect(screen.getByTestId('active-timer').textContent).toContain('00:00');

    // Progress indicator (without 已读 suffix)
    expect(screen.getByText('第 1 / 2 页')).toBeDefined();
    expect(screen.queryByText(/（已读/)).toBeNull();
    const progress = container.querySelector('md-linear-progress');
    expect(progress).not.toBeNull();
    expect(progress?.getAttribute('value')).toBe('1');
    expect(progress?.getAttribute('max')).toBe('2');

    // Reading sheet has rounded-[28px] and overflow-hidden inside surface-container outer wrapper
    const article = screen.getByRole('article', { name: '第 1 页内容' });
    const scrollArea = article.parentElement?.parentElement;
    const innerSheet = scrollArea?.parentElement;
    const outerWrapper = innerSheet?.parentElement;
    expect(innerSheet?.className).toContain('rounded-[28px]');
    expect(innerSheet?.className).toContain('overflow-hidden');
    expect(outerWrapper?.className).toContain('bg-[var(--md-sys-color-surface-container)]');

    // Footer matches header surface-container background
    const footer = container.querySelector('footer');
    expect(footer?.className).toContain('bg-[var(--md-sys-color-surface-container)]');

    // Removed actions: 提前结束 and 人工求助 are NOT rendered
    expect(screen.queryByLabelText('提前结束')).toBeNull();
    expect(screen.queryByLabelText('人工求助')).toBeNull();

    // Pause button matches PracticeSessionHeader full-width pill styling
    const pauseBtn = screen.getByLabelText('暂停') as HTMLElement;
    expect(pauseBtn.tagName.toLowerCase()).toBe('md-filled-tonal-button');
    expect(pauseBtn.className).toContain('w-full');
    expect(pauseBtn.parentElement?.className).toContain('flex-1');
    expect(pauseBtn.parentElement?.className).toContain('min-w-0');
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-container-shape')).toBe('9999px');
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-container-height')).toBe('36px');
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-container-color')).toBe(
      'var(--md-sys-color-surface-container-high)'
    );
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-label-text-color')).toBe(
      'var(--md-sys-color-on-surface-variant)'
    );
    expect(pauseBtn.style.getPropertyValue('--md-filled-tonal-button-icon-color')).toBe(
      'var(--md-sys-color-on-surface-variant)'
    );

    // Notice banner
    expect(screen.getByText('本材料为科普阅读，不构成医疗诊断。')).toBeDefined();
    expect(screen.getByText('请按顺序静心阅读各页内容，未满 30 分钟也可以结束。')).toBeDefined();

    // Only active page blocks rendered
    expect(screen.getByText('第一章：什么是社交焦虑')).toBeDefined();
    expect(screen.getByText('这是第 1 页的正文内容。')).toBeDefined();
    expect(screen.queryByText('第二章：日常调适视角')).toBeNull();
    expect(screen.queryByText('这是第 2 页的正文内容。')).toBeNull();

    // Strictly read-only MD3: zero native inputs/textarea/select, zero checkboxes
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(container.querySelectorAll('md-checkbox')).toHaveLength(0);

    // Zero calls to AI/turn/report/repractice endpoints
    expect(turnSpy).not.toHaveBeenCalled();
    expect(coachingSpy).not.toHaveBeenCalled();
    expect(reportSpy).not.toHaveBeenCalled();
    expect(repracticeSpy).not.toHaveBeenCalled();

    // Completion button disabled until all pages viewed
    const completeBtn = screen.getByText('我已读完本次材料').closest('md-filled-button');
    expect(completeBtn).not.toBeNull();
    expect(completeBtn?.hasAttribute('disabled')).toBe(true);
  });

  it('toggles font size using an md-icon-button and does not render 人工求助 or 提前结束', () => {
    vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue(readingSessionFixture);
    const { container } = renderWorkspace();

    const heading = screen.getByText('第一章：什么是社交焦虑');
    const bodyParagraph = screen.getByText('这是第 1 页的正文内容。');
    expect(heading.className).toContain('text-xl');
    expect(bodyParagraph.className).toContain('text-base');

    const fontToggle = screen.getByLabelText('切换字号');
    expect(fontToggle.tagName.toLowerCase()).toBe('md-icon-button');
    expect(container.querySelector('md-text-button[aria-label="切换字号"]')).toBeNull();

    fireEvent.click(fontToggle);
    expect(heading.className).toContain('text-2xl');
    expect(bodyParagraph.className).toContain('text-lg');

    fireEvent.click(fontToggle);
    expect(heading.className).toContain('text-xl');
    expect(bodyParagraph.className).toContain('text-base');

    expect(screen.queryByLabelText('人工求助')).toBeNull();
    expect(screen.queryByLabelText('提前结束')).toBeNull();
  });

  it('deduplicates viewedPageNumbers, sends PAGE_VIEW events, and enables completion only when all pages viewed', async () => {
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockImplementation(async (_id, payload) => ({
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        currentPage: payload.pageNumber ?? 1,
        viewedPages: payload.pageNumber === 2 ? [1, 2] : [1],
      },
    }));

    renderWorkspace();

    // Go to page 2
    fireEvent.click(screen.getByText('下一页'));

    await waitFor(() => {
      expect(screen.getByText('第二章：日常调适视角')).toBeDefined();
      expect(screen.getByText('第 2 / 2 页')).toBeDefined();
      expect(screen.queryByText(/（已读/)).toBeNull();
    });

    expect(readingSpy).toHaveBeenCalledWith(
      501,
      expect.objectContaining({
        eventId: expect.any(String),
        eventType: 'PAGE_VIEW',
        pageNumber: 2,
      })
    );

    // Go back to page 1 -> completion button stays enabled because viewed pages are deduplicated
    fireEvent.click(screen.getByText('上一页'));
    await waitFor(() => {
      expect(screen.getByText('第一章：什么是社交焦虑')).toBeDefined();
      expect(screen.getByText('第 1 / 2 页')).toBeDefined();
      expect(screen.queryByText(/（已读/)).toBeNull();
    });

    // Completion button is now enabled
    const completeBtn = screen.getByText('我已读完本次材料').closest('md-filled-button');
    expect(completeBtn?.hasAttribute('disabled')).toBe(false);
  });

  it('opens confirmation dialog on completion, dispatches COMPLETE with confirmed: true, then transitions success -> post_session survey -> onBack', async () => {
    const onBack = vi.fn();
    const allViewedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [1, 2],
        currentPage: 2,
      },
    };
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue({
      ...allViewedSession,
      state: 'COMPLETED',
      readingSession: {
        ...allViewedSession.readingSession!,
        readingConfirmed: true,
        completedAt: '2026-12-23T10:15:00Z',
      },
    });
    const submitAssessmentSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 99,
      timepoint: 'DAY_2',
      scaleCode: 'post_session',
      status: 'COMPLETED',
      totalQuestionsAnswered: 1,
      completedAt: '2026-12-23T10:16:00Z',
    });

    renderWorkspace(allViewedSession, onBack, false);

    fireEvent.click(screen.getByText('我已读完本次材料'));

    const dialog = await screen.findByRole('alertdialog', { name: '确认完成阅读' });
    expect(within(dialog).getByText('确认已完成本次阅读？未满 30 分钟也可以结束。')).toBeDefined();
    fireEvent.click(within(dialog).getByText('确认完成'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({
          eventId: expect.any(String),
          eventType: 'COMPLETE',
          confirmed: true,
        })
      );
      expect(screen.getByText('本次阅读已完成')).toBeDefined();
    });

    // No repractice, no fake turn/report counts
    expect(screen.queryByText(/累计再练/)).toBeNull();
    expect(screen.queryByText(/轮/)).toBeNull();

    fireEvent.click(screen.getByText('继续'));

    await waitFor(() => {
      expect(screen.getByText('1 / 3')).toBeDefined();
    });

    // Step through 3-step optional post-session survey
    fireEvent.click(screen.getByText('下一步'));
    await waitFor(() => {
      expect(screen.getByText('2 / 3')).toBeDefined();
    });
    fireEvent.click(screen.getByText('下一步'));
    await waitFor(() => {
      expect(screen.getByText('3 / 3')).toBeDefined();
    });
    fireEvent.click(screen.getByText('提交并完成'));

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    fireEvent.click(within(skipDialog).getByText('确认跳过'));

    await waitFor(() => {
      expect(submitAssessmentSpy).toHaveBeenCalledWith('DAY_2', 'post_session', expect.any(Object));
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  it('queues PAGE_VIEW events offline and replays them FIFO on reconnect with preserved eventId', async () => {
    Object.defineProperty(navigator, 'onLine', {
      value: false,
      configurable: true,
    });
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue(readingSessionFixture);

    renderWorkspace();

    fireEvent.click(screen.getByText('下一页'));

    await waitFor(() => {
      expect(screen.getByText('第二章：日常调适视角')).toBeDefined();
    });

    // Should not call API while offline; persisted in localStorage
    expect(readingSpy).not.toHaveBeenCalled();
    const rawJournal = localStorage.getItem('trial_reading_journal_501');
    expect(rawJournal).not.toBeNull();
    const parsed = JSON.parse(rawJournal!);
    expect(parsed.pendingEvents.length).toBe(1);
    const queuedEventId = parsed.pendingEvents[0].eventId;
    expect(typeof queuedEventId).toBe('string');
    expect(parsed.viewedPageNumbers).toEqual([1, 2]);

    // Come back online -> replays queued event with exact same eventId
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({
          eventId: queuedEventId,
          eventType: 'PAGE_VIEW',
          pageNumber: 2,
        })
      );
    });
  });

  it('does NOT auto-complete after 30 minutes of visible reading time', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue(readingSessionFixture);

    renderWorkspace();

    act(() => {
      vi.advanceTimersByTime(31 * 60 * 1000);
    });

    expect(screen.getByTestId('active-timer').textContent).toContain('31:00');
    expect(screen.queryByText('本次阅读已完成')).toBeNull();
    const completeCalls = readingSpy.mock.calls.filter(([, payload]) => payload.eventType === 'COMPLETE');
    expect(completeCalls).toHaveLength(0);
  });

  it('handles PAUSE/RESUME with PracticeSessionHeader pill styling and removes 提前结束 button', async () => {
    const onBack = vi.fn();
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockImplementation(async (_id, payload) => {
      if (payload.eventType === 'PAUSE') {
        return { ...readingSessionFixture, state: 'PAUSED' };
      }
      if (payload.eventType === 'RESUME') {
        return { ...readingSessionFixture, state: 'ACTIVE' };
      }
      return readingSessionFixture;
    });

    renderWorkspace(readingSessionFixture, onBack, true);

    expect(screen.queryByLabelText('提前结束')).toBeNull();

    fireEvent.click(screen.getByLabelText('暂停'));
    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'PAUSE' })
      );
      expect(screen.getByLabelText('继续')).toBeDefined();
    });

    const resumeBtn = screen.getByLabelText('继续') as HTMLElement;
    expect(resumeBtn.tagName.toLowerCase()).toBe('md-filled-button');
    expect(resumeBtn.className).toContain('w-full');
    expect(resumeBtn.parentElement?.className).toContain('flex-1');
    expect(resumeBtn.parentElement?.className).toContain('min-w-0');
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-container-shape')).toBe('9999px');
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-container-height')).toBe('36px');
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-container-color')).toBe(
      'var(--md-sys-color-tertiary)'
    );
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-label-text-color')).toBe(
      'var(--md-sys-color-on-tertiary)'
    );
    expect(resumeBtn.style.getPropertyValue('--md-filled-button-icon-color')).toBe(
      'var(--md-sys-color-on-tertiary)'
    );
    const playIcon = resumeBtn.querySelector('md-icon');
    expect(playIcon?.className).toContain('filled');

    fireEvent.click(resumeBtn);
    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'RESUME' })
      );
    });
  });

  it('shows confirmation dialog, awaits PAUSE without calling onSessionUpdated, and closes when back arrow is clicked during an ACTIVE session', async () => {
    const onBack = vi.fn();
    const onSessionUpdated = vi.fn();
    let resolvePause!: (value: TrialPracticeSessionDto) => void;
    const pausePromise = new Promise<TrialPracticeSessionDto>((resolve) => {
      resolvePause = resolve;
    });
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockReturnValue(pausePromise);

    renderWorkspace(readingSessionFixture, onBack, false, onSessionUpdated);

    fireEvent.click(screen.getByLabelText('返回'));
    expect(screen.getByText('暂离本次阅读？')).toBeDefined();
    expect(onBack).not.toHaveBeenCalled();
    expect(readingSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('暂停并返回'));
    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'PAUSE' })
      );
    });
    expect(onBack).not.toHaveBeenCalled();

    await act(async () => {
      resolvePause({
        ...readingSessionFixture,
        state: 'PAUSED',
      });
      await pausePromise;
    });

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onSessionUpdated).not.toHaveBeenCalled();
  });

  it('closes without hanging if PAUSE fails when back arrow confirmation is accepted', async () => {
    const onBack = vi.fn();
    const onSessionUpdated = vi.fn();
    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockRejectedValue(new Error('network error'));

    renderWorkspace(readingSessionFixture, onBack, false, onSessionUpdated);

    fireEvent.click(screen.getByLabelText('返回'));
    fireEvent.click(screen.getByText('暂停并返回'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'PAUSE' })
      );
      expect(onBack).toHaveBeenCalledTimes(1);
    });
    expect(onSessionUpdated).not.toHaveBeenCalled();
  });

  it('resumes ticking the visible timer immediately when reopened in ACTIVE state', () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const resumedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      state: 'ACTIVE',
      activeSeconds: 45,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        visibleSeconds: 45,
        pauseSeconds: 12,
      },
    };

    renderWorkspace(resumedSession);

    expect(screen.getByTestId('active-timer').textContent).toContain('00:45');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:48');
  });

  it('opens reading material instead of jumping to completion screen when reopening a COMPLETED session', () => {
    const onBack = vi.fn();
    const completedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      state: 'COMPLETED',
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [1, 2],
        readingConfirmed: true,
      },
    };

    renderWorkspace(completedSession, onBack);

    expect(screen.getByText('第一章：什么是社交焦虑')).toBeDefined();
    expect(screen.queryByText('本次阅读已完成')).toBeNull();
    expect(screen.getByLabelText('暂停').hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByText('返回训练中心'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('syncs PAGE_VIEW for the initial page on mount when server viewedPages is empty', async () => {
    const emptyViewedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [],
        currentPage: 1,
      },
    };
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue({
      ...emptyViewedSession,
      readingSession: {
        ...emptyViewedSession.readingSession!,
        viewedPages: [1],
      },
    });

    renderWorkspace(emptyViewedSession);

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({
          eventType: 'PAGE_VIEW',
          pageNumber: 1,
        })
      );
    });
  });

  it('does not queue HTTP 409 domain rejections or falsely complete on second submit', async () => {
    const allViewedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [1, 2],
        currentPage: 2,
      },
    };
    const conflictError = new ApiError('TRIAL_READING_PAGES_INCOMPLETE', 409);
    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockRejectedValue(conflictError);

    renderWorkspace(allViewedSession);

    // First submit fails with 409
    fireEvent.click(screen.getByText('我已读完本次材料'));
    const firstDialog = await screen.findByRole('alertdialog', { name: '确认完成阅读' });
    fireEvent.click(within(firstDialog).getByText('确认完成'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('TRIAL_READING_PAGES_INCOMPLETE')).toBeDefined();
      expect(screen.queryByText('本次阅读已完成')).toBeNull();
    });

    // Event must NOT be queued in localStorage as pending offline work
    const journal = JSON.parse(localStorage.getItem('trial_reading_journal_501') || '{}');
    expect(journal.pendingEvents ?? []).toHaveLength(0);

    // Second submit must still call backend and NOT falsely advance to completion screen
    fireEvent.click(screen.getByText('我已读完本次材料'));
    const secondDialog = await screen.findByRole('alertdialog', { name: '确认完成阅读' });
    fireEvent.click(within(secondDialog).getByText('确认完成'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByText('本次阅读已完成')).toBeNull();
    });
  });

  it('drops poisoned 409 events from a pre-populated queue and never falsely completes', async () => {
    const allViewedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [1, 2],
        currentPage: 2,
      },
    };
    localStorage.setItem(
      'trial_reading_journal_501',
      JSON.stringify({
        visibleSec: 0,
        pauseSec: 0,
        waitSec: 0,
        currentPageNumber: 2,
        viewedPageNumbers: [1, 2],
        pendingEvents: [
          {
            eventId: 'stale-complete-1',
            eventType: 'COMPLETE',
            pageNumber: 2,
            confirmed: true,
          },
        ],
      })
    );
    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockRejectedValue(new ApiError('TRIAL_READING_PAGES_INCOMPLETE', 409));

    renderWorkspace(allViewedSession);

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventId: 'stale-complete-1' })
      );
      const journal = JSON.parse(localStorage.getItem('trial_reading_journal_501') || '{}');
      expect(journal.pendingEvents ?? []).toHaveLength(0);
    });
    expect(screen.queryByText('本次阅读已完成')).toBeNull();
  });

  it('auto-retries stalled pending events on reopened ACTIVE sessions and resumes the visible timer', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    localStorage.setItem(
      'trial_reading_journal_501',
      JSON.stringify({
        visibleSec: 30,
        pauseSec: 0,
        waitSec: 0,
        currentPageNumber: 1,
        viewedPageNumbers: [1],
        pendingEvents: [
          {
            eventId: 'transient-ev-1',
            eventType: 'HEARTBEAT',
            pageNumber: 1,
          },
        ],
      })
    );

    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockResolvedValue({
        ...readingSessionFixture,
        activeSeconds: 30,
        readingSession: {
          ...readingSessionFixture.readingSession!,
          visibleSeconds: 30,
        },
      });

    renderWorkspace({
      ...readingSessionFixture,
      activeSeconds: 30,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        visibleSeconds: 30,
      },
    });

    // Flush the initial failed mount attempt so stalledRef becomes true
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(readingSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('active-timer').textContent).toContain('00:30');

    // Advance past the automatic retry interval (10s) so flush retries and succeeds
    await act(async () => {
      vi.advanceTimersByTime(11_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(readingSpy).toHaveBeenCalledTimes(2);

    // Once recovered, visible timer must advance again
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:33');
  });

  it('shows SubmissionBlockingOverlay while COMPLETE is pending, hides it on failure, and retries via error snackbar', async () => {
    const allViewedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [1, 2],
        currentPage: 2,
      },
    };
    let rejectFirst!: (err: Error) => void;
    const firstPromise = new Promise<TrialPracticeSessionDto>((_resolve, reject) => {
      rejectFirst = reject;
    });
    let resolveSecond!: (value: TrialPracticeSessionDto) => void;
    const secondPromise = new Promise<TrialPracticeSessionDto>((resolve) => {
      resolveSecond = resolve;
    });

    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockReturnValueOnce(firstPromise)
      .mockReturnValueOnce(secondPromise);

    renderWorkspace(allViewedSession);

    fireEvent.click(screen.getByText('我已读完本次材料'));
    const dialog = await screen.findByRole('alertdialog', { name: '确认完成阅读' });
    fireEvent.click(within(dialog).getByText('确认完成'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });

    await act(async () => {
      rejectFirst(new ApiError('完成请求暂时失败', 409));
      await firstPromise.catch(() => {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('完成请求暂时失败')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });

    fireEvent.click(screen.getByText('重试'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
      expect(readingSpy).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      resolveSecond({
        ...allViewedSession,
        state: 'COMPLETED',
        readingSession: {
          ...allViewedSession.readingSession!,
          readingConfirmed: true,
          completedAt: '2026-12-23T10:15:00Z',
        },
      });
      await secondPromise;
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('本次阅读已完成')).toBeDefined();
    });
  });

  it('shows SubmissionBlockingOverlay while PAUSE toggle is pending, hides it on failure, and retries via error snackbar', async () => {
    let rejectFirst!: (err: Error) => void;
    const firstPromise = new Promise<TrialPracticeSessionDto>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockReturnValueOnce(firstPromise)
      .mockResolvedValueOnce({ ...readingSessionFixture, state: 'PAUSED' });

    renderWorkspace();

    fireEvent.click(screen.getByLabelText('暂停'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });

    await act(async () => {
      rejectFirst(new ApiError('暂停状态更新失败', 409));
      await firstPromise.catch(() => {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('暂停状态更新失败')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });

    fireEvent.click(screen.getByText('重试'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByLabelText('继续')).toBeDefined();
    });
  });

  it('does not queue duplicate COMPLETE events or falsely succeed when COMPLETE returns HTTP 500 twice before succeeding', async () => {
    const allViewedSession: TrialPracticeSessionDto = {
      ...readingSessionFixture,
      readingSession: {
        ...readingSessionFixture.readingSession!,
        viewedPages: [1, 2],
        currentPage: 2,
      },
    };
    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockRejectedValueOnce(new ApiError('服务暂时不可用', 500))
      .mockRejectedValueOnce(new ApiError('服务仍然不可用', 500))
      .mockResolvedValueOnce({
        ...allViewedSession,
        state: 'COMPLETED',
        readingSession: {
          ...allViewedSession.readingSession!,
          readingConfirmed: true,
          completedAt: '2026-12-23T10:15:00Z',
        },
      });

    renderWorkspace(allViewedSession);

    fireEvent.click(screen.getByText('我已读完本次材料'));
    const dialog = await screen.findByRole('alertdialog', { name: '确认完成阅读' });
    fireEvent.click(within(dialog).getByText('确认完成'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('服务暂时不可用')).toBeDefined();
      expect(screen.queryByText('本次阅读已完成')).toBeNull();
    });

    fireEvent.click(screen.getByText('重试'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('服务仍然不可用')).toBeDefined();
      expect(screen.queryByText('本次阅读已完成')).toBeNull();
    });

    fireEvent.click(screen.getByText('重试'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(3);
      expect(screen.getByText('本次阅读已完成')).toBeDefined();
    });
  });

  it('does NOT show SubmissionBlockingOverlay for background PAGE_VIEW or best-effort pause-and-back', async () => {
    let resolvePageView!: (value: TrialPracticeSessionDto) => void;
    const pageViewPromise = new Promise<TrialPracticeSessionDto>((resolve) => {
      resolvePageView = resolve;
    });
    let resolvePause!: (value: TrialPracticeSessionDto) => void;
    const pausePromise = new Promise<TrialPracticeSessionDto>((resolve) => {
      resolvePause = resolve;
    });
    const onBack = vi.fn();

    vi.spyOn(intakeApi, 'recordReadingEvent')
      .mockReturnValueOnce(pageViewPromise)
      .mockReturnValueOnce(pausePromise);

    renderWorkspace(readingSessionFixture, onBack);

    fireEvent.click(screen.getByText('下一页'));
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();

    await act(async () => {
      resolvePageView({
        ...readingSessionFixture,
        readingSession: {
          ...readingSessionFixture.readingSession!,
          currentPage: 2,
          viewedPages: [1, 2],
        },
      });
      await pageViewPromise;
    });

    fireEvent.click(screen.getByLabelText('返回'));
    fireEvent.click(screen.getByText('暂停并返回'));
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();

    await act(async () => {
      resolvePause({ ...readingSessionFixture, state: 'PAUSED' });
      await pausePromise;
    });

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 409])(
    'does NOT call onBack and surfaces retry snackbar when pause-and-back returns HTTP %i',
    async (status) => {
      const onBack = vi.fn();
      const readingSpy = vi
        .spyOn(intakeApi, 'recordReadingEvent')
        .mockRejectedValueOnce(new ApiError(`暂停失败 ${status}`, status))
        .mockResolvedValueOnce({ ...readingSessionFixture, state: 'PAUSED' });

      renderWorkspace(readingSessionFixture, onBack);

      fireEvent.click(screen.getByLabelText('返回'));
      fireEvent.click(screen.getByText('暂停并返回'));

      await waitFor(() => {
        expect(readingSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByText(`暂停失败 ${status}`)).toBeDefined();
        expect(screen.getByText('重试')).toBeDefined();
      });
      expect(onBack).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText('重试'));

      await waitFor(() => {
        expect(readingSpy).toHaveBeenCalledTimes(2);
        expect(onBack).toHaveBeenCalledTimes(1);
      });
    }
  );

  it('does NOT call onBack when offline queue is non-empty and flush returns HTTP 403', async () => {
    const onBack = vi.fn();
    localStorage.setItem(
      `trial_reading_journal_${readingSessionFixture.id}`,
      JSON.stringify({
        visibleSec: 5,
        pauseSec: 0,
        waitSec: 0,
        currentPageNumber: 1,
        viewedPageNumbers: [1],
        pendingEvents: [
          {
            eventId: 'queued-evt-1',
            eventType: 'PAGE_VIEW',
            pageNumber: 1,
            visibleSec: 5,
            pauseSec: 0,
            waitSec: 0,
            clientEventAt: '2026-12-23T10:00:05Z',
          },
        ],
      })
    );

    const readingSpy = vi
      .spyOn(intakeApi, 'recordReadingEvent')
      .mockRejectedValue(new ApiError('无权访问当前会话', 403));

    renderWorkspace(readingSessionFixture, onBack);

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByLabelText('返回'));
    fireEvent.click(screen.getByText('暂停并返回'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText('无权访问当前会话')).toBeDefined();
    });
    expect(onBack).not.toHaveBeenCalled();
  });
});
