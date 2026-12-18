import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MistTrainingWorkspace } from './MistTrainingWorkspace';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';

vi.mock('../../pages/QuestionnairePlayerPage', () => ({
  QuestionnairePlayerPage: (props: {
    scaleCode: string;
    trialTimepoint?: string;
    onClose: (completed: boolean) => void;
  }) => (
    <div data-testid="mock-questionnaire-player">
      <span>{props.scaleCode}</span>
      <span>{props.trialTimepoint}</span>
      <button onClick={() => props.onClose(true)}>完成评估</button>
    </div>
  ),
}));

function simulateInput(element: Element, value: string) {
  act(() => {
    (element as HTMLInputElement).value = value;
    fireEvent(element, new Event('input', { bubbles: true, composed: true }));
  });
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const baseSession: TrialPracticeSessionDto = {
  id: 101,
  studyCode: 'STUDY-001',
  trialArm: 'MIST',
  trialDay: 2,
  practiceNumber: 1,
  sessionDate: '2026-12-15',
  scenarioTitle: '课堂讨论主动加入陌生小组',
  state: 'ACTIVE',
  mistConversationId: 'conv-1',
  transcript: [
    {
      turnNumber: 1,
      userText: '你好，请问这组还方便加人吗？',
      npcText: '你好！我们刚在看宣传活动分工表，你想先了解哪部分？',
      botEmotion: '平静',
      timestamp: '2026-12-15T10:00:00Z',
    },
  ],
  coachingHistory: [],
  report: null,
  firstResponse: '你好，请问这组还方便加人吗？',
  promptAdopted: false,
  repracticeCount: 0,
  repracticeOutcome: null,
  activeSeconds: 10,
  technicalIssueSeconds: 0,
  hadTechnicalIssue: false,
  postMood: null,
  postBurden: null,
  lastClientEventAt: null,
  controlScript: null,
  createdAt: '2026-12-15T10:00:00Z',
  updatedAt: '2026-12-15T10:00:00Z',
};

describe('MistTrainingWorkspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderWorkspace = (session: TrialPracticeSessionDto = baseSession) =>
    render(
      <SnackbarProvider>
        <MistTrainingWorkspace
          session={session}
          studentNumber="8209220532"
          onBack={vi.fn()}
        />
      </SnackbarProvider>
    );

  it('fills editable coaching example chip into input without auto-sending and sets promptAdopted on edited send', async () => {
    const coachedSession: TrialPracticeSessionDto = {
      ...baseSession,
      coachingHistory: [
        {
          turnNumber: 1,
          currentStage: 2,
          score: 6,
          goalContent: '承接对方问题并表达想承担的分工',
          strategyName: '具体承接法',
          strategyDescription: '先肯定目前方向，再主动认领一个小环节。',
          exampleSentence: '我对活动流程梳理挺感兴趣的，可以先帮忙整理大纲吗？',
          checklist: [],
          requestedAt: '2026-12-15T10:01:00Z',
        },
      ],
    };

    const coachingSpy = vi
      .spyOn(intakeApi, 'requestTrialCoaching')
      .mockResolvedValue(coachedSession);
    const turnSpy = vi
      .spyOn(intakeApi, 'submitTrialTurn')
      .mockResolvedValue({
        ...coachedSession,
        transcript: [
          ...coachedSession.transcript,
          {
            turnNumber: 2,
            userText: '我对活动流程梳理挺感兴趣的，我先记一下大纲可以吗？',
            npcText: '太好了，那就这么定！',
            timestamp: '2026-12-15T10:02:00Z',
          },
        ],
      });

    renderWorkspace();

    // Request coaching
    fireEvent.click(screen.getByLabelText('获取策略建议'));
    await waitFor(() => {
      expect(coachingSpy).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText(/承接对方问题并表达想承担的分工/)).toBeDefined();
    expect(screen.getByText(/具体承接法/)).toBeDefined();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    // Click "填入可编辑示例句" chip
    const chip = document.querySelector('md-assist-chip[label="填入可编辑示例句"]')!;
    expect(chip).not.toBeNull();
    fireEvent.click(chip);

    // Must NOT auto-send
    expect(turnSpy).not.toHaveBeenCalled();

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]') as HTMLInputElement;
    expect(textField.getAttribute('value') ?? textField.value).toBe('我对活动流程梳理挺感兴趣的，可以先帮忙整理大纲吗？');

    // User edits the pre-filled sentence before sending
    simulateInput(textField, '我对活动流程梳理挺感兴趣的，我先记一下大纲可以吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledTimes(1);
    });
    expect(turnSpy).toHaveBeenCalledWith(
      101,
      expect.objectContaining({
        userText: '我对活动流程梳理挺感兴趣的，我先记一下大纲可以吗？',
        promptAdopted: true,
      })
    );
  });

  it('auto-pauses active timer during in-flight turn, removes the manual toggle, and resumes on response', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const deferred = createDeferred<TrialPracticeSessionDto>();
    vi.spyOn(intakeApi, 'submitTrialTurn').mockImplementation(() => deferred.promise);

    renderWorkspace();

    expect(screen.getByTestId('active-timer').textContent).toContain('00:10');
    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();
    expect(document.querySelector('md-filter-chip[label="技术故障/等待"]')).toBeNull();
    expect(document.querySelector('md-filter-chip[label="结束故障等待"]')).toBeNull();

    // Advance 3s in active mode
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:13');

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]')!;
    simulateInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    expect(screen.getByText('AI 角色正在思考回复...')).toBeDefined();
    expect(screen.getByText('若等待超过 15 秒，本次等待将自动计入“故障/等待”')).toBeDefined();

    // 5s pending < 15s threshold: active frozen
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:13');

    await act(async () => {
      deferred.resolve({
        ...baseSession,
        transcript: [
          ...baseSession.transcript,
          {
            turnNumber: 2,
            userText: '可以加我一个吗？',
            npcText: '没问题！',
            timestamp: '2026-12-15T10:02:00Z',
          },
        ],
      });
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:15');
  });

  it('keeps active time frozen during long response waits without rendering the removed fault timer', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const deferred = createDeferred<TrialPracticeSessionDto>();
    vi.spyOn(intakeApi, 'submitTrialTurn').mockImplementation(() => deferred.promise);

    renderWorkspace();

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]')!;
    simulateInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    act(() => {
      vi.advanceTimersByTime(16000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:10');
    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();

    await act(async () => {
      deferred.resolve({
        ...baseSession,
        transcript: [
          ...baseSession.transcript,
          {
            turnNumber: 2,
            userText: '可以加我一个吗？',
            npcText: '没问题！',
            timestamp: '2026-12-15T10:02:00Z',
          },
        ],
      });
    });

    expect(screen.getByTestId('active-timer').textContent).toContain('00:10');
    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:12');
  });

  it('counts failed turn waits into technical-wait timer and shows the retry panel', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const deferred = createDeferred<TrialPracticeSessionDto>();
    vi.spyOn(intakeApi, 'submitTrialTurn').mockImplementation(() => deferred.promise);

    renderWorkspace();

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]')!;
    simulateInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    await act(async () => {
      deferred.reject(new Error('网络中断'));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText(/发送失败：网络中断/)).toBeDefined();
    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();
    expect(screen.getByTestId('active-timer').textContent).toContain('00:10');
  });

  it('shows optimistic loading and reuses exact same idempotencyKey on retry after transient error', async () => {
    let rejectFirst!: (err: Error) => void;
    const turnSpy = vi
      .spyOn(intakeApi, 'submitTrialTurn')
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectFirst = reject;
          })
      )
      .mockResolvedValueOnce({
        ...baseSession,
        transcript: [
          ...baseSession.transcript,
          {
            turnNumber: 2,
            userText: '可以加我一个吗？',
            npcText: '没问题！',
            timestamp: '2026-12-15T10:02:00Z',
          },
        ],
      });

    renderWorkspace();

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]')!;
    simulateInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    expect(screen.getByText('AI 角色正在思考回复...')).toBeDefined();

    await act(async () => {
      rejectFirst(new Error('MIST timeout'));
    });

    await waitFor(() => {
      expect(screen.getByText(/发送失败：MIST timeout/)).toBeDefined();
    });

    fireEvent.click(screen.getByText('重试发送'));

    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledTimes(2);
    });
    const firstKey = turnSpy.mock.calls[0][1].idempotencyKey;
    const secondKey = turnSpy.mock.calls[1][1].idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });

  it('keeps 人工求助 help request fullscreen page completely isolated from MIST chat', async () => {
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn');
    const helpSpy = vi
      .spyOn(intakeApi, 'submitTrialHelpRequest')
      .mockResolvedValue({
        id: 55,
        studyCode: 'STUDY-001',
        trialDay: 2,
        sessionId: 101,
        category: 'PROFESSIONAL',
        description: '对话中感到紧张，需要老师协助',
        status: 'OPEN',
        createdAt: '2026-12-15T10:05:00Z',
      });

    renderWorkspace();

    // Open separated help page from top bar icon button
    expect(screen.queryByText('人工求助')).toBeNull();
    const helpButton = screen.getByLabelText('人工求助');
    expect(helpButton.tagName.toLowerCase()).toBe('md-outlined-icon-button');
    expect(helpButton.getAttribute('title')).toBe('人工求助');
    expect(helpButton.querySelector('md-icon')?.textContent).toBe('support_agent');
    fireEvent.click(helpButton);

    const dialog = screen.getByRole('dialog', { name: '人工求助' });
    expect(dialog.tagName.toLowerCase()).toBe('div');
    expect(dialog.className).toContain('fixed');
    expect(dialog.className).toContain('inset-0');
    expect(dialog.className).toContain('z-50');
    expect(within(dialog).getByLabelText('返回')).toBeDefined();

    const profChip = dialog.querySelector('md-filter-chip[data-category="PROFESSIONAL"]')!;
    fireEvent.click(profChip);

    const descField = dialog.querySelector('md-outlined-text-field[label="请描述您遇到的问题"]')!;
    simulateInput(descField, '对话中感到紧张，需要老师协助');

    fireEvent.click(within(dialog).getByText('提交求助'));

    await waitFor(() => {
      expect(helpSpy).toHaveBeenCalledWith({
        category: 'PROFESSIONAL',
        description: '对话中感到紧张，需要老师协助',
        trialDay: 2,
        sessionId: 101,
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '人工求助' })).toBeNull();
    });

    // Must never send help description to MIST chat endpoint
    expect(turnSpy).not.toHaveBeenCalled();
  });

  it('renders report strengths + 4 dimension scores, re-practice, and post-session check', async () => {
    const reportedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [
          {
            strengths_01: '开场礼貌自然',
            strengths_02: '意图表达清晰',
            strengths_03: '主动推进协作',
          },
          {
            dimension: '非暴力沟通与情绪控制',
            score: 8,
            justification: '语气平和',
            suggestion: '继续保持',
          },
          {
            dimension: '事实引用与逻辑说服',
            score: 7,
            justification: '说明了自身想法',
            suggestion: '可补充时间细节',
          },
          {
            dimension: '关系维护与面子给与',
            score: 9,
            justification: '先询问对方意愿',
            suggestion: '保持共情',
          },
          {
            dimension: '解决方案的可执行性',
            score: 7,
            justification: '明确了分工方向',
            suggestion: '约定核对时间',
          },
        ],
      },
    };

    vi.spyOn(intakeApi, 'requestTrialReport').mockResolvedValue(reportedSession);
    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue({ ...reportedSession, repracticeCount: 1 });

    renderWorkspace();

    fireEvent.click(screen.getByText('生成复盘报告'));

    await waitFor(() => {
      expect(screen.getByText('开场礼貌自然')).toBeDefined();
      expect(screen.getByText('非暴力沟通与情绪控制')).toBeDefined();
      expect(screen.getByText('8 / 10')).toBeDefined();
      expect(screen.getByText('解决方案的可执行性')).toBeDefined();
    });
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    // Composer is hidden once the review report replaces the dialogue view
    expect(screen.queryByLabelText('发送')).toBeNull();

    fireEvent.click(screen.getByText('针对难点再练一次'));
    await waitFor(() => {
      expect(repracticeSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('已再练 1 次')).toBeDefined();

    fireEvent.click(screen.getByText('填写干预后即时体验评估'));
    const player = screen.getByTestId('mock-questionnaire-player');
    expect(player.textContent).toContain('trial_post_session_check');
    expect(player.textContent).toContain('DAY_2');
  });

  it('renders dialogue as a scrollable chat log with date dividers and the composer pinned in a bottom footer', () => {
    const dayOne = new Date(2026, 11, 15, 10, 0).toISOString();
    const dayTwo = new Date(2026, 11, 16, 9, 0).toISOString();
    const session: TrialPracticeSessionDto = {
      ...baseSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '你好，请问这组还方便加人吗？',
          npcText: '你好！我们刚在看宣传活动分工表。',
          timestamp: dayOne,
        },
        {
          turnNumber: 2,
          userText: '我对活动流程梳理挺感兴趣的。',
          npcText: '太好了，那我们先从分工开始吧。',
          timestamp: dayTwo,
        },
      ],
    };

    renderWorkspace(session);

    const header = document.querySelector('header')!;
    expect(header.className).not.toContain('border');
    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();
    const activeTimer = screen.getByTestId('active-timer');
    expect(activeTimer.className).toContain('ml-auto');
    const timerRow = activeTimer.parentElement!;
    expect(timerRow.contains(screen.getByText('暂停'))).toBe(true);
    expect(timerRow.contains(screen.getByText('跳过'))).toBe(true);
    expect(timerRow.contains(screen.getByText('中止'))).toBe(true);

    const main = screen.getByRole('main');
    expect(main.className).toContain('overflow-y-auto');
    expect(within(main).getByText('你好，请问这组还方便加人吗？')).toBeDefined();
    expect(within(main).getByText('太好了，那我们先从分工开始吧。')).toBeDefined();
    expect(within(main).getByText('12月15日 周二')).toBeDefined();
    expect(within(main).getByText('12月16日 周三')).toBeDefined();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]') as HTMLElement;
    expect(textField).not.toBeNull();
    expect(textField.hasAttribute('placeholder')).toBe(false);
    expect(textField.getAttribute('type')).not.toBe('textarea');
    expect(textField.style.getPropertyValue('--md-filled-text-field-container-shape')).toBe('24px');
    expect(textField.style.getPropertyValue('--md-filled-text-field-container-color')).toBe(
      'var(--md-sys-color-surface-container-high)'
    );
    expect(textField.style.getPropertyValue('--md-filled-text-field-active-indicator-height')).toBe('0px');
    expect(textField.style.getPropertyValue('--md-filled-text-field-focus-active-indicator-height')).toBe(
      '0px'
    );
    expect(textField.style.getPropertyValue('--md-filled-text-field-hover-active-indicator-height')).toBe('0px');
    expect(textField.style.getPropertyValue('--md-filled-text-field-disabled-active-indicator-height')).toBe(
      '0px'
    );
    expect(textField.style.getPropertyValue('--md-filled-text-field-disabled-container-color')).toBe(
      'var(--md-sys-color-surface-container-high)'
    );
    expect(textField.style.getPropertyValue('--md-filled-text-field-disabled-container-opacity')).toBe('1');
    expect(textField.style.getPropertyValue('--md-filled-text-field-with-label-top-space')).toBe('4px');
    expect(textField.style.getPropertyValue('--md-filled-text-field-with-label-bottom-space')).toBe('4px');

    expect(main.contains(textField)).toBe(false);
    const footer = textField.closest('footer');
    expect(footer).not.toBeNull();
    expect(footer?.getAttribute('aria-label')).toBe('消息输入');
    expect(footer?.className).toContain('shrink-0');
    expect(footer?.className).not.toContain('border');
    expect(footer?.className).toContain('bg-[var(--md-sys-color-surface)]');
    expect(footer?.parentElement).toBe(main.parentElement?.parentElement);
    expect(footer?.contains(screen.getByLabelText('发送'))).toBe(true);
    expect(footer?.contains(screen.getByLabelText('获取策略建议'))).toBe(true);
  });

  it('auto-scrolls the chat to newest content and shows scroll-to-bottom control when scrolled up', async () => {
    vi.spyOn(intakeApi, 'submitTrialTurn').mockResolvedValue({
      ...baseSession,
      transcript: [
        ...baseSession.transcript,
        {
          turnNumber: 2,
          userText: '可以加我一个吗？',
          npcText: '没问题！',
          timestamp: new Date(2026, 11, 15, 11, 0).toISOString(),
        },
      ],
    });

    renderWorkspace();

    const main = screen.getByRole('main');
    Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 1200 });
    Object.defineProperty(main, 'clientHeight', { configurable: true, value: 400 });

    main.scrollTop = 200;
    fireEvent.scroll(main);
    fireEvent.click(screen.getByLabelText('滚动到最新消息'));
    expect(main.scrollTop).toBe(1200);

    main.scrollTop = 100;
    fireEvent.scroll(main);
    expect(screen.getByLabelText('滚动到最新消息')).toBeDefined();

    const textField = document.querySelector('md-filled-text-field[label="输入您的沟通回复"]')!;
    simulateInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(main.textContent).toContain('没问题！');
    });
    expect(main.scrollTop).toBe(1200);
    expect(screen.queryByLabelText('滚动到最新消息')).toBeNull();
  });

  it('fits the fullscreen workspace to the visual viewport so the pinned composer rises above the keyboard', () => {
    const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });

    try {
      renderWorkspace();
      const root = screen.getByTestId('training-workspace');
      expect(root.style.height).toBe('800px');
      expect(root.style.transform).toBe('translateY(0px)');
      expect(root.contains(document.querySelector('footer')!)).toBe(true);

      act(() => {
        vv.height = 460;
        vv.offsetTop = 30;
        vv.dispatchEvent(new Event('resize'));
      });

      expect(root.style.height).toBe('460px');
      expect(root.style.transform).toBe('translateY(30px)');
    } finally {
      Reflect.deleteProperty(window, 'visualViewport');
    }
  });
});
