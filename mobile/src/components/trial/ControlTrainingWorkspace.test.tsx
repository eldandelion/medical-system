import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { ControlTrainingWorkspace } from './ControlTrainingWorkspace';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';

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
    initialPostCheckCompleted = false
  ) =>
    render(
      <SnackbarProvider>
        <ControlTrainingWorkspace
          session={session}
          studentNumber="8209220533"
          onBack={onBack}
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

    // Progress indicator
    expect(screen.getByText('第 1 / 2 页（已读 1 / 2 页）')).toBeDefined();
    const progress = container.querySelector('md-linear-progress');
    expect(progress).not.toBeNull();
    expect(progress?.getAttribute('value')).toBe('1');
    expect(progress?.getAttribute('max')).toBe('2');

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

  it('toggles font size between 标准 and 较大 and opens TrialHelpModal from 人工求助', async () => {
    vi.spyOn(intakeApi, 'recordReadingEvent').mockResolvedValue(readingSessionFixture);
    renderWorkspace();

    const bodyParagraph = screen.getByText('这是第 1 页的正文内容。');
    expect(bodyParagraph.className).toContain('text-base');

    const fontToggle = screen.getByText('标准');
    fireEvent.click(fontToggle);
    expect(screen.getByText('较大')).toBeDefined();
    expect(bodyParagraph.className).toContain('text-lg');

    fireEvent.click(screen.getByLabelText('人工求助'));
    expect(await screen.findByRole('dialog', { name: '人工求助' })).toBeDefined();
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
      expect(screen.getByText('第 2 / 2 页（已读 2 / 2 页）')).toBeDefined();
    });

    expect(readingSpy).toHaveBeenCalledWith(
      501,
      expect.objectContaining({
        eventId: expect.any(String),
        eventType: 'PAGE_VIEW',
        pageNumber: 2,
      })
    );

    // Go back to page 1 -> viewed count stays deduplicated at 2 / 2
    fireEvent.click(screen.getByText('上一页'));
    await waitFor(() => {
      expect(screen.getByText('第一章：什么是社交焦虑')).toBeDefined();
      expect(screen.getByText('第 1 / 2 页（已读 2 / 2 页）')).toBeDefined();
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
      expect(screen.getByText('活动后感受记录')).toBeDefined();
    });

    // Submit optional post-session survey
    fireEvent.click(screen.getByText('提交并完成'));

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

  it('handles PAUSE/RESUME and EARLY_END confirmation dialog', async () => {
    const onBack = vi.fn();
    const readingSpy = vi.spyOn(intakeApi, 'recordReadingEvent').mockImplementation(async (_id, payload) => {
      if (payload.eventType === 'PAUSE') {
        return { ...readingSessionFixture, state: 'PAUSED' };
      }
      if (payload.eventType === 'RESUME') {
        return { ...readingSessionFixture, state: 'ACTIVE' };
      }
      if (payload.eventType === 'EARLY_END') {
        return { ...readingSessionFixture, state: 'ABANDONED' };
      }
      return readingSessionFixture;
    });

    renderWorkspace(readingSessionFixture, onBack, true);

    fireEvent.click(screen.getByLabelText('暂停'));
    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'PAUSE' })
      );
      expect(screen.getByLabelText('继续')).toBeDefined();
    });

    fireEvent.click(screen.getByLabelText('继续'));
    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'RESUME' })
      );
    });

    fireEvent.click(screen.getByLabelText('提前结束'));
    const dialog = await screen.findByRole('alertdialog', { name: '提前结束本次阅读' });
    fireEvent.click(within(dialog).getByText('确认结束'));

    await waitFor(() => {
      expect(readingSpy).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ eventType: 'EARLY_END' })
      );
      expect(screen.getByText('本次阅读已提前结束')).toBeDefined();
    });
  });
});
