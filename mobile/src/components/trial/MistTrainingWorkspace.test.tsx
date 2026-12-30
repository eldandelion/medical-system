import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MistTrainingWorkspace } from './MistTrainingWorkspace';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { ApiError, intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';

vi.mock('../../pages/QuestionnairePlayerPage', () => ({
  QuestionnairePlayerPage: (props: {
    scaleCode: string;
    trialTimepoint?: string;
    disableExit?: boolean;
    alwaysShowIntro?: boolean;
    onClose: (completed: boolean) => void;
  }) => (
    <div
      data-testid="mock-questionnaire-player"
      data-disable-exit={String(Boolean(props.disableExit))}
      data-always-show-intro={String(Boolean(props.alwaysShowIntro))}
    >
      <span>{props.scaleCode}</span>
      <span>{props.trialTimepoint}</span>
      <button onClick={() => props.onClose(false)}>未完成关闭</button>
      <button onClick={() => props.onClose(true)}>完成评估</button>
    </div>
  ),
}));

function changeInput(element: Element, value: string) {
  (element as unknown as { value: string }).value = value;
  fireEvent(element, new Event('input', { bubbles: true, composed: true }));
}

function inputMdElement(element: Element, value: string) {
  (element as unknown as { value: string }).value = value;
  fireEvent(element, new Event('input', { bubbles: true, composed: true }));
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

  const renderWorkspace = (
    session: TrialPracticeSessionDto = baseSession,
    onBack: () => void = vi.fn(),
    initialPostCheckCompleted?: boolean,
    fixedChecklist?: string[]
  ) =>
    render(
      <SnackbarProvider>
        <MistTrainingWorkspace
          session={session}
          studentNumber="8209220532"
          onBack={onBack}
          initialPostCheckCompleted={initialPostCheckCompleted}
          fixedChecklist={fixedChecklist}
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

    const textField = screen.getByLabelText('您的练习反思') as HTMLElement & { value: string };
    expect(textField.value ?? textField.getAttribute('value')).toBe(
      '我对活动流程梳理挺感兴趣的，可以先帮忙整理大纲吗？'
    );

    // User edits the pre-filled sentence before sending
    changeInput(textField, '我对活动流程梳理挺感兴趣的，我先记一下大纲可以吗？');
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

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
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

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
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

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    await act(async () => {
      deferred.reject(new TypeError('Failed to fetch'));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText(/发送失败：.*网络/)).toBeDefined();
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

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    expect(screen.getByText('AI 角色正在思考回复...')).toBeDefined();

    await act(async () => {
      rejectFirst(new Error('MIST timeout'));
    });

    await waitFor(() => {
      expect(
        screen.getByText(
          /发送失败：发送状态暂时无法确认。你的消息已保留，可以重试，也可以暂停后再回来。/
        )
      ).toBeDefined();
    });
    expect(screen.queryByText(/MIST timeout/)).toBeNull();
    // QA-12: inline failedTurn card announces error accessibly without an overlapping fixed bottom snackbar
    expect(screen.queryByTestId('snackbar')).toBeNull();
    expect(screen.getByRole('alert')).toBeDefined();

    fireEvent.click(screen.getByText('重试发送'));

    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledTimes(2);
    });
    const firstKey = turnSpy.mock.calls[0][1].idempotencyKey;
    const secondKey = turnSpy.mock.calls[1][1].idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });

  it('opens a help bottom sheet with topic and checklist instead of 人工求助 without calling APIs', async () => {
    const sessionWithChecklist: TrialPracticeSessionDto = {
      ...baseSession,
      coachingHistory: [
        {
          turnNumber: 1,
          checklist: ['先礼貌问候', '说明来意'],
          requestedAt: '2026-12-15T10:01:00Z',
        },
      ],
    };
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn');
    const helpSpy = vi.spyOn(intakeApi, 'submitTrialHelpRequest');

    renderWorkspace(sessionWithChecklist);

    expect(screen.queryByLabelText('人工求助')).toBeNull();
    expect(screen.queryByText('人工求助')).toBeNull();
    const helpButton = screen.getByLabelText('帮助');
    expect(helpButton.tagName.toLowerCase()).toBe('md-icon-button');
    expect(helpButton.getAttribute('title')).toBe('帮助');
    expect(helpButton.querySelector('md-icon')?.textContent).toBe('help');

    fireEvent.click(helpButton);

    const dialog = screen.getByRole('dialog', { name: '帮助' });
    expect(dialog.tagName.toLowerCase()).toBe('div');
    expect(dialog.className).toContain('fixed');
    expect(dialog.className).toContain('bottom-0');
    expect(dialog.className).toContain('rounded-t-[28px]');
    expect(within(dialog).getByText('当前主题')).toBeDefined();
    expect(within(dialog).getByText('课堂讨论主动加入陌生小组')).toBeDefined();
    expect(within(dialog).getByText('先礼貌问候')).toBeDefined();
    expect(within(dialog).getByText('说明来意')).toBeDefined();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '帮助' })).toBeNull();
    });

    expect(helpSpy).not.toHaveBeenCalled();
    expect(turnSpy).not.toHaveBeenCalled();
  });

  it('runs unified post-session flow (success -> next_step -> re-practice with rootSessionId -> success -> next_step -> TrialPostSessionSurveyScreen -> onBack)', async () => {
    const onBack = vi.fn();
    const coachedSession: TrialPracticeSessionDto = {
      ...baseSession,
      attemptNumber: 1,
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
    const reportedSession: TrialPracticeSessionDto = {
      ...coachedSession,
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
    const repracticedSession: TrialPracticeSessionDto = {
      ...reportedSession,
      repracticeCount: 1,
      repracticeOutcome: 'COMPLETED',
    };
    const nextSession: TrialPracticeSessionDto = {
      ...baseSession,
      id: 102,
      rootSessionId: 101,
      attemptNumber: 2,
      state: 'ACTIVE',
      mistConversationId: 'conv-2',
      transcript: [],
      coachingHistory: [],
      report: null,
      firstResponse: null,
      promptAdopted: false,
      repracticeCount: 0,
      repracticeOutcome: null,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
      postMood: null,
      postBurden: null,
    };
    const secondReported: TrialPracticeSessionDto = {
      ...nextSession,
      state: 'COMPLETED',
      transcript: [
        {
          turnNumber: 1,
          userText: '重新打个招呼',
          npcText: '你好，欢迎加入！',
          timestamp: '2026-12-15T10:10:00Z',
        },
      ],
      report: { items: [{ strengths_01: '再次表现出色' }] },
    };

    const reportSpy = vi
      .spyOn(intakeApi, 'requestTrialReport')
      .mockResolvedValueOnce(reportedSession)
      .mockResolvedValueOnce(secondReported);
    const submitAssessmentSpy = vi
      .spyOn(intakeApi, 'submitTrialAssessment')
      .mockResolvedValue({} as never);
    const stateSpy = vi.spyOn(intakeApi, 'updateTrialSessionState');
    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue(repracticedSession);
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockResolvedValue(nextSession);
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn').mockResolvedValue({
      ...nextSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '重新打个招呼',
          npcText: '你好，欢迎加入！',
          timestamp: '2026-12-15T10:10:00Z',
        },
      ],
    });

    renderWorkspace(coachedSession, onBack);

    // Chat phase (even with hasDialogue): rating, re-practice & standalone report button must NOT render
    expect(screen.queryByLabelText('练习后心情评分')).toBeNull();
    expect(screen.queryByLabelText('主观心理负担')).toBeNull();
    expect(screen.queryByLabelText('此刻心情评分')).toBeNull();
    expect(screen.queryByText('难点巩固再练')).toBeNull();
    expect(screen.queryByText('针对难点再练一次')).toBeNull();
    expect(screen.queryByText('生成复盘报告')).toBeNull();

    // Coaching cue panel must sit inline inside the dialogue section with uniform flex gap-3 spacing
    const dialogueSection = screen.getByLabelText('情景对话记录');
    const coachingSection = screen.getByLabelText('策略辅导建议');
    expect(dialogueSection.contains(coachingSection)).toBe(true);
    expect(dialogueSection.className).toContain('flex-col');
    expect(dialogueSection.className).toContain('gap-3');
    expect(dialogueSection.querySelector('div.h-0')).toBeNull();

    // Adopt example chip to verify promptAdopted & inputText reset later
    fireEvent.click(document.querySelector('md-assist-chip[label="填入可编辑示例句"]')!);
    const adoptedField = screen.getByLabelText('您的练习反思') as HTMLElement & { value: string };
    expect(adoptedField.value ?? adoptedField.getAttribute('value')).toBe(
      '我对活动流程梳理挺感兴趣的，可以先帮忙整理大纲吗？'
    );

    // End session via header 结束 button -> triggers requestTrialReport without postMood/postBurden
    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );

    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledTimes(1);
    });
    expect(reportSpy.mock.calls[0][0]).toBe(101);
    expect(reportSpy.mock.calls[0][1]?.postMood).toBeUndefined();
    expect(reportSpy.mock.calls[0][1]?.postBurden).toBeUndefined();

    // Phase: success (header, composer & 返回训练中心 hidden, MistReportCard + 继续 visible, attempt badge removed)
    await waitFor(() => {
      expect(screen.getByText('开场礼貌自然')).toBeDefined();
    });
    expect(screen.queryByText('第 1 次尝试')).toBeNull();
    expect(document.querySelector('header')).toBeNull();
    expect(screen.queryByLabelText('发送')).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(screen.getByText('意图表达清晰')).toBeDefined();
    expect(screen.getByText('主动推进协作')).toBeDefined();
    expect(screen.getByText('非暴力沟通与情绪控制')).toBeDefined();
    expect(screen.getByText('8 / 10')).toBeDefined();
    expect(screen.getByText('事实引用与逻辑说服')).toBeDefined();
    expect(screen.getByText('关系维护与面子给与')).toBeDefined();
    expect(screen.getByText('解决方案的可执行性')).toBeDefined();
    expect(screen.queryByLabelText('此刻心情评分')).toBeNull();
    expect(screen.queryByText('难点巩固再练')).toBeNull();

    // Advance from success -> next_step (choose re-practice OR skip straight to self-assessment)
    fireEvent.click(screen.getByText('继续'));

    await waitFor(() => {
      expect(screen.getByText('难点巩固再练')).toBeDefined();
    });
    expect(screen.getByText('已再练 0 次')).toBeDefined();
    const noteField = document.querySelector('md-outlined-text-field')!;
    expect(noteField).not.toBeNull();
    expect(screen.getByText('针对难点再练一次')).toBeDefined();
    expect(screen.getByText('跳过再练，进入自评')).toBeDefined();
    expect(screen.queryByLabelText('此刻心情评分')).toBeNull();

    // Enter note and trigger re-practice -> recordTrialRepractice THEN startTrialSession(forceNew: true, rootSessionId: 101)
    inputMdElement(noteField, '下次我会先肯定对方分工');
    fireEvent.click(screen.getByText('针对难点再练一次'));

    await waitFor(() => {
      expect(repracticeSpy).toHaveBeenCalledWith(
        101,
        'COMPLETED',
        expect.objectContaining({
          note: '下次我会先肯定对方分工',
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(startSpy).toHaveBeenCalledWith(2, 1, { forceNew: true, rootSessionId: 101 });
    });

    // Returned to chat phase with fresh session 102
    await waitFor(() => {
      expect(document.querySelector('header')).not.toBeNull();
      expect(screen.getByLabelText('发送')).toBeDefined();
    });
    expect(screen.getByText(/请像在真实生活场景中一样/)).toBeDefined();
    expect(screen.queryByLabelText('策略辅导建议')).toBeNull();
    expect(screen.getByTestId('active-timer').textContent).toContain('00:00');

    // Verify promptAdopted & inputText were reset on new session turn
    const freshInput = screen.getByLabelText('您的练习反思') as HTMLElement & { value: string };
    expect(freshInput.value ?? freshInput.getAttribute('value')).toBe('');
    changeInput(freshInput, '重新打个招呼');
    fireEvent.click(screen.getByLabelText('发送'));
    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledWith(
        102,
        expect.objectContaining({
          userText: '重新打个招呼',
          promptAdopted: false,
        })
      );
    });

    // End attempt 2 -> success -> next_step (完成练习，进入自评) -> TrialPostSessionSurveyScreen -> onBack
    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );
    await waitFor(() => {
      expect(screen.getByText('再次表现出色')).toBeDefined();
    });
    expect(screen.queryByText('第 2 次尝试')).toBeNull();

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('难点巩固再练')).toBeDefined();
    });
    expect(screen.getByText('完成练习，进入自评')).toBeDefined();
    fireEvent.click(screen.getByText('完成练习，进入自评'));

    // Phase: unified post_session (TrialPostSessionSurveyScreen)
    expect(screen.getByText('活动后感受记录')).toBeDefined();
    expect(screen.getByLabelText('返回训练中心')).toBeDefined();
    expect(screen.getByText('未选择')).toBeDefined();
    expect(screen.queryByLabelText('练习后心情评分')).toBeNull();
    expect(screen.queryByLabelText('主观心理负担')).toBeNull();
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
    expect(screen.queryByText('trial_post_session_check')).toBeNull();

    // Select mood (0–10) -> step 2 burden (0–10, unselected) -> step 3 difficulty -> submit
    inputMdElement(document.querySelector('md-slider[aria-label="此刻心情评分"]')!, '8');
    expect(screen.getByText('8')).toBeDefined();
    fireEvent.click(screen.getByText('下一步'));

    await waitFor(() => {
      expect(screen.getByText('这次活动给您带来的负担有多重？')).toBeDefined();
    });
    expect(screen.getByText('未选择')).toBeDefined();
    inputMdElement(document.querySelector('md-slider[aria-label="活动负担评分"]')!, '1');
    expect(screen.getByText('1')).toBeDefined();
    fireEvent.click(screen.getByText('下一步'));

    await waitFor(() => {
      expect(screen.getByLabelText('遇到的困难')).toBeDefined();
    });
    fireEvent.click(screen.getByLabelText('紧张或受挫'));
    fireEvent.click(screen.getByText('提交并完成'));

    await waitFor(() => {
      expect(submitAssessmentSpy).toHaveBeenCalledWith('DAY_2', 'post_session', {
        mood_now: 8,
        burden: 1,
        difficulty: ['紧张或受挫'],
      });
      expect(onBack).toHaveBeenCalledTimes(1);
    });
    expect(stateSpy).not.toHaveBeenCalled();
  });

  it('allows skipping all items in unified post-session survey via confirmation dialog and calls onBack', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };
    const onBack = vi.fn();
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({} as never);

    renderWorkspace(completedSession, onBack);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('跳过再练，进入自评')).toBeDefined();
    });
    fireEvent.click(screen.getByText('跳过再练，进入自评'));

    // Step 1: mood unselected (no pre-filled 6)
    expect(screen.getByText('活动后感受记录')).toBeDefined();
    expect(screen.getByText('未选择')).toBeDefined();
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
    fireEvent.click(screen.getByText('下一步'));

    // Step 2: burden unselected (no pre-filled 2)
    await waitFor(() => {
      expect(screen.getByText('这次活动给您带来的负担有多重？')).toBeDefined();
    });
    expect(screen.getByText('未选择')).toBeDefined();
    fireEvent.click(screen.getByText('下一步'));

    // Step 3: difficulty empty -> submit opens skip confirmation
    await waitFor(() => {
      expect(screen.getByLabelText('遇到的困难')).toBeDefined();
    });
    fireEvent.click(screen.getByText('提交并完成'));

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    fireEvent.click(within(skipDialog).getByText('确认跳过'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('DAY_2', 'post_session', {});
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  it('returns to training center when clicking back/exit on the unified post-session survey', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };
    const onBack = vi.fn();

    renderWorkspace(completedSession, onBack);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('跳过再练，进入自评')).toBeDefined();
    });
    fireEvent.click(screen.getByText('跳过再练，进入自评'));

    expect(screen.getByText('活动后感受记录')).toBeDefined();
    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('returns to training center directly from next_step when self-assessment is already complete', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      postMood: 7,
      postBurden: 2,
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };
    const onBack = vi.fn();

    renderWorkspace(completedSession, onBack, true);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('返回训练中心')).toBeDefined();
    });
    fireEvent.click(screen.getByText('返回训练中心'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('opens unified post-session survey even when legacy postMood/postBurden exist on session if postCheckCompleted is false', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      postMood: 7,
      postBurden: 2,
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };

    renderWorkspace(completedSession, vi.fn(), false);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('跳过再练，进入自评')).toBeDefined();
    });
    fireEvent.click(screen.getByText('跳过再练，进入自评'));
    await waitFor(() => {
      expect(screen.getByText('活动后感受记录')).toBeDefined();
    });
    expect(screen.getByText('未选择')).toBeDefined();
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
  });

  it('keeps user on unified post-session survey and shows error snackbar with retry when submission fails', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };
    const onBack = vi.fn();
    const failDeferred = createDeferred<never>();
    const okDeferred = createDeferred<never>();
    const submitSpy = vi
      .spyOn(intakeApi, 'submitTrialAssessment')
      .mockReturnValueOnce(failDeferred.promise)
      .mockReturnValueOnce(okDeferred.promise);

    renderWorkspace(completedSession, onBack);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('跳过再练，进入自评')).toBeDefined();
    });
    fireEvent.click(screen.getByText('跳过再练，进入自评'));

    inputMdElement(document.querySelector('md-slider[aria-label="此刻心情评分"]')!, '7');
    fireEvent.click(screen.getByText('下一步'));
    await waitFor(() => {
      expect(screen.getByText('这次活动给您带来的负担有多重？')).toBeDefined();
    });
    inputMdElement(document.querySelector('md-slider[aria-label="活动负担评分"]')!, '3');
    fireEvent.click(screen.getByText('下一步'));
    await waitFor(() => {
      expect(screen.getByLabelText('遇到的困难')).toBeDefined();
    });
    fireEvent.click(screen.getByLabelText('没有'));
    fireEvent.click(screen.getByText('提交并完成'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    await act(async () => {
      failDeferred.reject(new Error('提交感受记录失败'));
      await failDeferred.promise.catch(() => {});
    });
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('提交感受记录失败')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });
    expect(onBack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    await act(async () => {
      okDeferred.resolve({} as never);
      await okDeferred.promise;
    });
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  it('stays on next_step and does not double-record repractice when startTrialSession fails then retries', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };
    const nextSession: TrialPracticeSessionDto = {
      ...baseSession,
      id: 102,
      state: 'ACTIVE',
      transcript: [],
      coachingHistory: [],
      report: null,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
    };

    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue({ ...completedSession, repracticeCount: 1 });
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockRejectedValueOnce(new Error('开启新练习失败'))
      .mockResolvedValueOnce(nextSession);

    renderWorkspace(completedSession, vi.fn(), true);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('难点巩固再练')).toBeDefined();
    });

    fireEvent.click(screen.getByText('针对难点再练一次'));

    await waitFor(() => {
      expect(screen.getByText('开启新练习失败')).toBeDefined();
    });
    expect(repracticeSpy).toHaveBeenCalledTimes(1);
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('难点巩固再练')).toBeDefined();
    expect(screen.getByText('已再练 1 次')).toBeDefined();
    expect(
      document.querySelector('md-outlined-text-field')?.hasAttribute('disabled')
    ).toBe(true);

    // Retry should NOT double-call recordTrialRepractice
    fireEvent.click(screen.getByText('针对难点再练一次'));

    await waitFor(() => {
      expect(document.querySelector('header')).not.toBeNull();
    });
    expect(repracticeSpy).toHaveBeenCalledTimes(1);
    expect(startSpy).toHaveBeenCalledTimes(2);
    expect(startSpy).toHaveBeenNthCalledWith(1, 2, 1, { forceNew: true, rootSessionId: 101 });
    expect(startSpy).toHaveBeenNthCalledWith(2, 2, 1, { forceNew: true, rootSessionId: 101 });
  });

  it('initializes phase to success when mounted with COMPLETED session and report', () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [{ strengths_01: '开场礼貌自然' }],
      },
    };

    renderWorkspace(completedSession);

    expect(document.querySelector('header')).toBeNull();
    expect(screen.queryByLabelText('发送')).toBeNull();
    expect(screen.getByText('开场礼貌自然')).toBeDefined();
    expect(screen.getByText('继续')).toBeDefined();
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
    expect(header.className).not.toContain('px-4');
    expect(header.className).not.toContain('py-3');
    const linearProgress = header.querySelector('md-linear-progress')!;
    expect(linearProgress).not.toBeNull();
    expect(header.firstElementChild).toBe(linearProgress);
    expect(linearProgress.getAttribute('max')).toBe('5');
    expect(linearProgress.getAttribute('value')).toBe('1');

    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();
    const activeTimer = screen.getByTestId('active-timer');
    expect(activeTimer.className).not.toContain('bg-[var(--md-sys-color-primary-container)]');
    expect(activeTimer.className).not.toContain('rounded-full');
    expect(activeTimer.className).toContain('text-sm');
    expect(activeTimer.className).toContain('text-[var(--md-sys-color-on-surface-variant)]');
    expect(activeTimer.textContent).not.toContain('练习');
    const timerRow = activeTimer.parentElement!;
    const stopBtn = screen.getByLabelText('结束');
    const pauseBtn = screen.getByLabelText('暂停');
    expect(timerRow.contains(stopBtn)).toBe(true);
    expect(timerRow.contains(pauseBtn)).toBe(true);
    expect(pauseBtn.tagName.toLowerCase()).toBe('md-filled-tonal-button');
    expect(stopBtn.compareDocumentPosition(pauseBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pauseBtn.compareDocumentPosition(activeTimer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('跳过')).toBeNull();
    expect(screen.queryByText('中止')).toBeNull();

    const main = screen.getByRole('main');
    expect(main.className).toContain('overflow-y-auto');
    expect(main.className).toContain('pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)]');
    expect(main.className).toContain('scroll-pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)]');
    expect(within(main).getByText('你好，请问这组还方便加人吗？')).toBeDefined();
    expect(within(main).getByText('太好了，那我们先从分工开始吧。')).toBeDefined();
    expect(within(main).getByText('12月15日 周二')).toBeDefined();
    expect(within(main).getByText('12月16日 周三')).toBeDefined();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    const textField = screen.getByLabelText('您的练习反思') as HTMLElement & { value: string };
    expect(textField).not.toBeNull();
    expect(textField.tagName.toLowerCase()).toBe('md-outlined-text-field');
    expect(textField.getAttribute('placeholder')).toBe('您的练习反思');
    expect(textField.getAttribute('maxlength')).toBe('1000');
    expect(textField.style.getPropertyValue('--md-outlined-text-field-container-shape')).toBe(
      '9999px'
    );
    expect(document.querySelector('md-filled-text-field')).toBeNull();
    expect(document.querySelectorAll('input, textarea, select')).toHaveLength(0);
    const inputShell = textField.parentElement!;
    expect(inputShell.className).toContain('rounded-full');
    expect(inputShell.className).toContain('bg-[var(--md-sys-color-surface)]');
    expect(inputShell.querySelector('label')).toBeNull();

    expect(main.contains(textField)).toBe(false);
    const footer = textField.closest('footer');
    expect(footer).not.toBeNull();
    expect(footer?.getAttribute('aria-label')).toBe('消息输入');
    expect(footer?.className).toContain('absolute');
    expect(footer?.className).toContain('bottom-0');
    expect(footer?.className).toContain('pointer-events-none');
    expect(footer?.className).not.toContain('border');
    expect(footer?.className).not.toContain('bg-[var(--md-sys-color-surface)]');
    // Floating inside the rounded sheet alongside <main>
    expect(footer?.parentElement).toBe(main.parentElement);

    const outerPill = inputShell.parentElement!;
    expect(outerPill.className).toContain('bg-[var(--md-sys-color-primary-container)]');
    expect(outerPill.className).toContain('rounded-full');
    expect(outerPill.className).toContain('shadow-md');
    expect(outerPill.className).toContain('pointer-events-auto');

    const coachingBtn = screen.getByLabelText('获取策略建议');
    const sendBtn = screen.getByLabelText('发送');
    expect(coachingBtn.tagName.toLowerCase()).toBe('md-icon-button');
    expect(sendBtn.tagName.toLowerCase()).toBe('md-icon-button');
    expect(outerPill.contains(coachingBtn)).toBe(true);
    expect(outerPill.contains(sendBtn)).toBe(true);
    expect(coachingBtn.compareDocumentPosition(inputShell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(inputShell.compareDocumentPosition(sendBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders flush top linear progress bar with value 0 before any user message and reflects coaching stage after', () => {
    const emptySession: TrialPracticeSessionDto = {
      ...baseSession,
      transcript: [],
      coachingHistory: [],
    };
    const { unmount } = renderWorkspace(emptySession);

    expect(screen.queryByText('阶段进度')).toBeNull();
    expect(document.querySelector('[data-stage]')).toBeNull();

    const header = document.querySelector('header')!;
    const progress = header.querySelector('md-linear-progress')!;
    expect(progress).not.toBeNull();
    expect(header.firstElementChild).toBe(progress);
    expect(progress.getAttribute('aria-label')).toBe('训练阶段进度');
    expect(progress.getAttribute('max')).toBe('5');
    expect(progress.getAttribute('value')).toBe('0');
    unmount();

    // With user message and coaching stage 3
    const stage3Session: TrialPracticeSessionDto = {
      ...baseSession,
      coachingHistory: [
        {
          turnNumber: 1,
          currentStage: 3,
          checklist: [],
          requestedAt: '2026-12-15T10:01:00Z',
        },
      ],
    };
    renderWorkspace(stage3Session);
    expect(document.querySelector('header md-linear-progress')?.getAttribute('value')).toBe('3');
  });

  it('advances md-linear-progress from 0 to 1 after sending the first user message', async () => {
    const emptySession: TrialPracticeSessionDto = {
      ...baseSession,
      transcript: [],
      coachingHistory: [],
    };
    vi.spyOn(intakeApi, 'submitTrialTurn').mockResolvedValueOnce({
      ...emptySession,
      transcript: [
        {
          turnNumber: 1,
          userText: '你好，请问这组还方便加人吗？',
          npcText: '你好！欢迎加入。',
          timestamp: '2026-12-15T10:00:00Z',
        },
      ],
    });

    renderWorkspace(emptySession);

    const progress = screen.getByLabelText('训练阶段进度');
    expect(progress.tagName.toLowerCase()).toBe('md-linear-progress');
    expect(progress.getAttribute('value')).toBe('0');

    changeInput(screen.getByLabelText('您的练习反思'), '你好，请问这组还方便加人吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(progress.getAttribute('value')).toBe('1');
    });
  });

  it('renders paused header control as stretched tertiary pill md-filled-button', () => {
    renderWorkspace({ ...baseSession, state: 'PAUSED' });

    const resumeBtn = screen.getByLabelText('继续');
    expect(resumeBtn.tagName.toLowerCase()).toBe('md-filled-button');
    expect(resumeBtn.getAttribute('title')).toBe('继续');
    const style = (resumeBtn as HTMLElement).style;
    expect(style.getPropertyValue('--md-filled-button-container-color')).toBe(
      'var(--md-sys-color-tertiary)'
    );
    expect(style.getPropertyValue('--md-filled-button-label-text-color')).toBe(
      'var(--md-sys-color-on-tertiary)'
    );
    expect(style.getPropertyValue('--md-filled-button-container-shape')).toBe('9999px');
  });

  it('renders filled circular tertiary send button only when enabled', () => {
    renderWorkspace();

    const disabledSendButton = screen.getByLabelText('发送') as HTMLElement;
    expect(disabledSendButton.tagName.toLowerCase()).toBe('md-icon-button');
    expect(disabledSendButton.hasAttribute('disabled')).toBe(true);
    expect(disabledSendButton.style.getPropertyValue('--md-icon-button-icon-color')).toBe(
      'var(--md-sys-color-on-primary-container)'
    );
    expect(document.querySelector('md-filled-icon-button')).toBeNull();

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');

    const enabledSendButton = screen.getByLabelText('发送') as HTMLElement;
    expect(enabledSendButton.tagName.toLowerCase()).toBe('md-filled-icon-button');
    expect(enabledSendButton.hasAttribute('disabled')).toBe(false);
    expect(enabledSendButton.style.getPropertyValue('--md-filled-icon-button-container-width')).toBe(
      '44px'
    );
    expect(
      enabledSendButton.style.getPropertyValue('--md-filled-icon-button-container-height')
    ).toBe('44px');
    expect(enabledSendButton.style.getPropertyValue('--md-filled-icon-button-icon-size')).toBe(
      '22px'
    );
    expect(enabledSendButton.style.getPropertyValue('--md-filled-icon-button-container-color')).toBe(
      'var(--md-sys-color-tertiary)'
    );
    expect(enabledSendButton.style.getPropertyValue('--md-filled-icon-button-icon-color')).toBe(
      'var(--md-sys-color-on-tertiary)'
    );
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
    const scrollToBottomBtn = screen.getByLabelText('滚动到最新消息');
    expect(scrollToBottomBtn).toBeDefined();
    expect(scrollToBottomBtn.parentElement?.className).toContain(
      'bottom-[calc(env(safe-area-inset-bottom,0px)+6rem)]'
    );

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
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

  it('pauses session with timers before calling onBack when confirming 暂离本次练习', async () => {
    const onBack = vi.fn();
    const pausedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'PAUSED',
    };
    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValue(pausedSession);

    renderWorkspace(baseSession, onBack);

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    const dialog = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    fireEvent.click(within(dialog).getByText('暂停并返回'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenCalledWith(
        101,
        expect.objectContaining({
          action: 'PAUSE',
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  it('shows error snackbar and stays in workspace when PAUSE fails on 暂离本次练习', async () => {
    const onBack = vi.fn();
    vi.spyOn(intakeApi, 'updateTrialSessionState').mockRejectedValue(
      new Error('暂停失败，请重试')
    );

    renderWorkspace(baseSession, onBack);

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    const dialog = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    fireEvent.click(within(dialog).getByText('暂停并返回'));

    await waitFor(() => {
      expect(screen.getByText('暂停失败，请重试')).toBeDefined();
    });
    expect(onBack).not.toHaveBeenCalled();
    expect(document.querySelector('header')).not.toBeNull();
  });

  it('transitions through success -> next_step -> repractice when ending empty session (ABANDON)', async () => {
    const emptySession: TrialPracticeSessionDto = {
      ...baseSession,
      transcript: [],
      coachingHistory: [],
      report: null,
    };
    const abandonedSession: TrialPracticeSessionDto = {
      ...emptySession,
      state: 'ABANDONED',
      report: null,
    };
    const repracticedSession: TrialPracticeSessionDto = {
      ...abandonedSession,
      repracticeCount: 1,
    };
    const nextSession: TrialPracticeSessionDto = {
      ...baseSession,
      id: 103,
      rootSessionId: 101,
      attemptNumber: 2,
      state: 'ACTIVE',
      transcript: [],
      coachingHistory: [],
      report: null,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
      postMood: null,
      postBurden: null,
    };

    const reportSpy = vi.spyOn(intakeApi, 'requestTrialReport');
    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValueOnce(abandonedSession);
    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue(repracticedSession);
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockResolvedValue(nextSession);

    renderWorkspace(emptySession);

    fireEvent.click(screen.getByLabelText('结束'));
    const dialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    fireEvent.click(within(dialog).getByText('确认结束'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenNthCalledWith(
        1,
        101,
        expect.objectContaining({
          action: 'ABANDON',
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(screen.getByText('本次练习已结束')).toBeDefined();
    });
    expect(reportSpy).not.toHaveBeenCalled();
    expect(
      screen.getByText('本次练习共记录 0 轮对话。请点击下方按钮继续记录练习后感受。')
    ).toBeDefined();
    expect(document.querySelector('header')).toBeNull();

    // Advance from success -> next_step
    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('难点巩固再练')).toBeDefined();
    });

    // Re-practice from ABANDONED session
    fireEvent.click(screen.getByText('针对难点再练一次'));

    await waitFor(() => {
      expect(repracticeSpy).toHaveBeenCalledWith(
        101,
        'COMPLETED',
        expect.objectContaining({
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(startSpy).toHaveBeenCalledWith(2, 1, { forceNew: true, rootSessionId: 101 });
      expect(document.querySelector('header')).not.toBeNull();
    });
  });

  it('shows progress status and disables composer controls while generating review report after 结束', async () => {
    let resolveReport!: (value: TrialPracticeSessionDto) => void;
    const reportPromise = new Promise<TrialPracticeSessionDto>((resolve) => {
      resolveReport = resolve;
    });
    vi.spyOn(intakeApi, 'requestTrialReport').mockReturnValue(reportPromise);

    renderWorkspace(baseSession);

    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );

    await waitFor(() => {
      expect(screen.getByText('正在生成复盘报告...')).toBeDefined();
    });
    expect((screen.getByLabelText('您的练习反思') as HTMLElement).hasAttribute('disabled')).toBe(
      true
    );
    expect(screen.getByLabelText('发送').hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('获取策略建议').hasAttribute('disabled')).toBe(true);

    resolveReport({
      ...baseSession,
      state: 'COMPLETED',
      report: { items: [{ strengths_01: '开场礼貌自然' }] },
    });

    await waitFor(() => {
      expect(screen.getByText('继续')).toBeDefined();
    });
  });

  it('keeps each coaching cue container anchored after the turn where it was called and renders new containers inline', async () => {
    const multiTurnSession: TrialPracticeSessionDto = {
      ...baseSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '第一轮用户发言',
          npcText: '第一轮角色回复',
          timestamp: '2026-12-15T10:00:00Z',
        },
        {
          turnNumber: 2,
          userText: '第二轮用户发言',
          npcText: '第二轮角色回复',
          timestamp: '2026-12-15T10:01:00Z',
        },
      ],
      coachingHistory: [
        {
          turnNumber: 1,
          currentStage: 1,
          score: 5,
          strategyName: '第一轮策略',
          exampleSentence: '第一轮示例句',
          checklist: [],
          requestedAt: '2026-12-15T10:00:30Z',
        },
        {
          turnNumber: 2,
          currentStage: 2,
          score: 3,
          strategyName: '第二轮策略',
          exampleSentence: '第二轮示例句',
          checklist: [],
          requestedAt: '2026-12-15T10:01:30Z',
        },
      ],
    };

    const extraCueSession: TrialPracticeSessionDto = {
      ...multiTurnSession,
      coachingHistory: [
        ...multiTurnSession.coachingHistory,
        {
          turnNumber: 2,
          currentStage: 2,
          score: 2,
          strategyName: '第二轮追加策略',
          exampleSentence: '第二轮追加示例句',
          checklist: [],
          requestedAt: '2026-12-15T10:01:45Z',
        },
      ],
    };

    vi.spyOn(intakeApi, 'requestTrialCoaching').mockResolvedValueOnce(extraCueSession);

    renderWorkspace(multiTurnSession);

    const turn1Npc = screen.getByText('第一轮角色回复');
    const cue1 = screen.getByText('第一轮策略');
    const turn2User = screen.getByText('第二轮用户发言');
    const cue2 = screen.getByText('第二轮策略');

    // Verify inline DOM order: turn 1 -> cue 1 -> turn 2 -> cue 2
    expect(turn1Npc.compareDocumentPosition(cue1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cue1.compareDocumentPosition(turn2User) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(turn2User.compareDocumentPosition(cue2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Request another coaching cue on turn 2 -> adds a 3rd container without replacing earlier ones
    fireEvent.click(screen.getByLabelText('获取策略建议'));
    await waitFor(() => {
      expect(screen.getByText('第二轮追加策略')).toBeDefined();
    });
    expect(screen.getByText('第一轮策略')).toBeDefined();
    expect(screen.getByText('第二轮策略')).toBeDefined();
    expect(screen.getAllByLabelText('策略辅导建议')).toHaveLength(3);

    // Clicking the chip on cue 1 populates cue 1's example sentence
    const chips = document.querySelectorAll('md-assist-chip[label="填入可编辑示例句"]');
    expect(chips).toHaveLength(3);
    fireEvent.click(chips[0]);
    const cue1Field = screen.getByLabelText('您的练习反思') as HTMLElement & { value: string };
    expect(cue1Field.value ?? cue1Field.getAttribute('value')).toBe('第一轮示例句');
  });

  it('renders the paused banner after the dialogue section in DOM order', () => {
    renderWorkspace({ ...baseSession, state: 'PAUSED' });

    const dialogueSection = screen.getByLabelText('情景对话记录');
    const banner = screen.getByText('当前练习已暂停，点击上方“继续”可恢复对话。');

    expect(
      dialogueSection.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING
    ).not.toBe(0);
  });

  it('does NOT show SubmissionBlockingOverlay during sendingTurn or loadingCoaching', async () => {
    const turnDeferred = createDeferred<TrialPracticeSessionDto>();
    const coachingDeferred = createDeferred<TrialPracticeSessionDto>();
    vi.spyOn(intakeApi, 'submitTrialTurn').mockReturnValue(turnDeferred.promise);
    vi.spyOn(intakeApi, 'requestTrialCoaching').mockReturnValue(coachingDeferred.promise);

    renderWorkspace();

    // Turn pending
    changeInput(screen.getByLabelText('您的练习反思'), '测试消息');
    fireEvent.click(screen.getByLabelText('发送'));
    expect(screen.getByText('AI 角色正在思考回复...')).toBeDefined();
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();

    await act(async () => {
      turnDeferred.resolve({
        ...baseSession,
        transcript: [
          ...baseSession.transcript,
          {
            turnNumber: 2,
            userText: '测试消息',
            npcText: '收到！',
            timestamp: '2026-12-15T10:02:00Z',
          },
        ],
      });
    });

    // Coaching pending
    fireEvent.click(screen.getByLabelText('获取策略建议'));
    await waitFor(() => {
      expect(screen.getByLabelText('生成建议中')).toBeDefined();
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();

    await act(async () => {
      coachingDeferred.resolve(baseSession);
    });
  });

  it('shows SubmissionBlockingOverlay while requestTrialReport is pending, hides on failure, and retries preserving idempotencyKey', async () => {
    const firstDeferred = createDeferred<TrialPracticeSessionDto>();
    const secondDeferred = createDeferred<TrialPracticeSessionDto>();
    const reportSpy = vi
      .spyOn(intakeApi, 'requestTrialReport')
      .mockReturnValueOnce(firstDeferred.promise)
      .mockReturnValueOnce(secondDeferred.promise);

    renderWorkspace(baseSession);

    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });

    await act(async () => {
      firstDeferred.reject(new Error('报告生成超时'));
      await firstDeferred.promise.catch(() => {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('报告生成超时')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });

    fireEvent.click(screen.getByText('重试'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
      expect(reportSpy).toHaveBeenCalledTimes(2);
    });

    const firstKey = reportSpy.mock.calls[0][1]?.idempotencyKey;
    const secondKey = reportSpy.mock.calls[1][1]?.idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);

    await act(async () => {
      secondDeferred.resolve({
        ...baseSession,
        state: 'COMPLETED',
        report: { items: [{ strengths_01: '开场礼貌自然' }] },
      });
      await secondDeferred.promise;
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('开场礼貌自然')).toBeDefined();
    });
  });

  it('shows SubmissionBlockingOverlay for repractice, hides on failure, and retries without double-recording repractice', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: { items: [{ strengths_01: '开场礼貌自然' }] },
    };
    const nextSession: TrialPracticeSessionDto = {
      ...baseSession,
      id: 109,
      state: 'ACTIVE',
      transcript: [],
      coachingHistory: [],
      report: null,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
    };
    const startFailDeferred = createDeferred<TrialPracticeSessionDto>();
    const startOkDeferred = createDeferred<TrialPracticeSessionDto>();

    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue({ ...completedSession, repracticeCount: 1 });
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockReturnValueOnce(startFailDeferred.promise)
      .mockReturnValueOnce(startOkDeferred.promise);

    renderWorkspace(completedSession, vi.fn(), true);

    fireEvent.click(screen.getByText('继续'));
    await waitFor(() => {
      expect(screen.getByText('难点巩固再练')).toBeDefined();
    });

    fireEvent.click(screen.getByText('针对难点再练一次'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });

    await act(async () => {
      startFailDeferred.reject(new Error('创建再练失败'));
      await startFailDeferred.promise.catch(() => {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('创建再练失败')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
      expect(startSpy).toHaveBeenCalledTimes(2);
    });
    expect(repracticeSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      startOkDeferred.resolve(nextSession);
      await startOkDeferred.promise;
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(document.querySelector('header')).not.toBeNull();
    });
  });

  it('shows SubmissionBlockingOverlay for state action PAUSE, hides on failure, and retries preserving action argument', async () => {
    const pauseFailDeferred = createDeferred<TrialPracticeSessionDto>();
    const pauseOkDeferred = createDeferred<TrialPracticeSessionDto>();

    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockReturnValueOnce(pauseFailDeferred.promise)
      .mockReturnValueOnce(pauseOkDeferred.promise);

    renderWorkspace(baseSession);

    fireEvent.click(screen.getByLabelText('暂停'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    await act(async () => {
      pauseFailDeferred.reject(new Error('暂停状态失败'));
      await pauseFailDeferred.promise.catch(() => {});
    });
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('暂停状态失败')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });
    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
      expect(stateSpy).toHaveBeenNthCalledWith(
        2,
        101,
        expect.objectContaining({ action: 'PAUSE' })
      );
    });
    await act(async () => {
      pauseOkDeferred.resolve({ ...baseSession, state: 'PAUSED' });
      await pauseOkDeferred.promise;
    });
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByLabelText('继续')).toBeDefined();
    });
  });

  it('shows SubmissionBlockingOverlay for pause-and-back, hides on failure, and retries via snackbar', async () => {
    const onBack = vi.fn();
    const firstDeferred = createDeferred<TrialPracticeSessionDto>();
    const secondDeferred = createDeferred<TrialPracticeSessionDto>();

    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockReturnValueOnce(firstDeferred.promise)
      .mockReturnValueOnce(secondDeferred.promise);

    renderWorkspace(baseSession, onBack);

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    const dialog = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    fireEvent.click(within(dialog).getByText('暂停并返回'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });

    await act(async () => {
      firstDeferred.reject(new Error('暂离暂停失败'));
      await firstDeferred.promise.catch(() => {});
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('暂离暂停失败')).toBeDefined();
      expect(screen.getByText('重试')).toBeDefined();
    });
    expect(onBack).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
      expect(stateSpy).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      secondDeferred.resolve({ ...baseSession, state: 'PAUSED' });
      await secondDeferred.promise;
    });

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  it('reuses failedTurn idempotencyKey when clicking main Send button with the same retained text', async () => {
    const turnSpy = vi
      .spyOn(intakeApi, 'submitTrialTurn')
      .mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))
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

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(screen.getAllByText(/发送状态暂时无法确认/).length).toBeGreaterThan(0);
    });

    // Click main Send button instead of inline retry button
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledTimes(2);
    });
    const firstKey = turnSpy.mock.calls[0][1].idempotencyKey;
    const secondKey = turnSpy.mock.calls[1][1].idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });

  it('shows friendly classified messages for conflict and upstream errors without leaking raw machine codes', async () => {
    const turnSpy = vi
      .spyOn(intakeApi, 'submitTrialTurn')
      .mockRejectedValueOnce(new ApiError('conversation_conflict', 409))
      .mockRejectedValueOnce(new ApiError('invalid_model_output', 502));

    renderWorkspace();

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '我想了解一下分工');
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(screen.getByText(/发送失败：.*处理|稍后/)).toBeDefined();
    });
    expect(screen.queryByText(/conversation_conflict/)).toBeNull();

    // Retry and hit upstream invalid_model_output
    fireEvent.click(screen.getByText('重试发送'));

    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/发送失败：/)).toBeDefined();
    });
    expect(screen.queryByText(/invalid_model_output/)).toBeNull();
  });

  it('shows 暂停并返回 and 人工求助 actions after 2 consecutive failures and wires them to pause flow and help sheet', async () => {
    const onBack = vi.fn();
    vi.spyOn(intakeApi, 'submitTrialTurn')
      .mockRejectedValueOnce(new ApiError('model_unavailable', 503))
      .mockRejectedValueOnce(new ApiError('model_unavailable', 503));
    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValueOnce({ ...baseSession, state: 'PAUSED' });

    renderWorkspace(baseSession, onBack);

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, '可以加我一个吗？');
    fireEvent.click(screen.getByLabelText('发送'));

    // First failure: repeated-failure actions should not appear yet
    await waitFor(() => {
      expect(screen.getByText('重试发送')).toBeDefined();
    });
    expect(screen.queryByText('暂停并返回')).toBeNull();
    expect(screen.queryByText('人工求助')).toBeNull();

    // Second consecutive failure: 暂停并返回 and 人工求助 appear
    fireEvent.click(screen.getByText('重试发送'));
    await waitFor(() => {
      expect(screen.getByText('暂停并返回')).toBeDefined();
      expect(screen.getByText('人工求助')).toBeDefined();
    });

    // Clicking 人工求助 opens the help sheet dialog
    fireEvent.click(screen.getByText('人工求助'));
    expect(screen.getByRole('dialog', { name: '帮助' })).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '帮助' })).toBeNull();
    });

    // Clicking 暂停并返回 pauses the session and calls onBack
    fireEvent.click(screen.getByText('暂停并返回'));
    await waitFor(() => {
      expect(stateSpy).toHaveBeenCalledWith(
        101,
        expect.objectContaining({ action: 'PAUSE' })
      );
      expect(onBack).toHaveBeenCalledTimes(1);
    });
  });

  it('emits structured non-PII diagnostic logs on send failure without student message text', async () => {
    const secretStudentText = '这是一段私密的学生对话内容_DO_NOT_LOG_12345';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(intakeApi, 'submitTrialTurn').mockRejectedValueOnce(
      new ApiError('invalid_model_output', 502)
    );

    renderWorkspace();

    const textField = screen.getByLabelText('您的练习反思');
    changeInput(textField, secretStudentText);
    fireEvent.click(screen.getByLabelText('发送'));

    await waitFor(() => {
      expect(screen.getByText(/发送失败：/)).toBeDefined();
    });

    const allCalls = [...warnSpy.mock.calls, ...errorSpy.mock.calls];
    expect(allCalls.length).toBeGreaterThan(0);

    const payload = allCalls
      .flat()
      .find(
        (arg): arg is Record<string, unknown> =>
          typeof arg === 'object' && arg !== null && 'errorCategory' in arg
      );
    expect(payload).toBeDefined();
    expect(payload).toMatchObject({
      trialDay: 2,
      sessionId: 101,
      turnNumber: 2,
      errorCategory: 'upstream',
      retryCount: 0,
      outcome: 'failed',
    });
    expect(typeof payload?.latencyMs).toBe('number');

    const serialized = JSON.stringify(allCalls);
    expect(serialized).not.toContain(secretStudentText);
  });

  it('shows success snackbar and renders report card when requestTrialReport returns wrapped { items: [...] } report', async () => {
    const reportedSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: {
        items: [
          { strengths_01: '表达清晰自然' },
          {
            dimension: '事实引用与逻辑说服',
            justification: '能够围绕共同目标沟通',
            suggestion: '可补充具体时间节点',
            score: 8,
          },
        ],
      },
    };
    vi.spyOn(intakeApi, 'requestTrialReport').mockResolvedValueOnce(reportedSession);

    renderWorkspace();

    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );

    await waitFor(() => {
      expect(screen.getByText('已生成复盘报告')).toBeDefined();
    });
    expect(screen.getByText('表达清晰自然')).toBeDefined();
    expect(screen.getByText('事实引用与逻辑说服')).toBeDefined();
  });

  it('shows warning snackbar instead of success message when requestTrialReport returns null or empty report', async () => {
    const nullReportSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: null,
    };
    vi.spyOn(intakeApi, 'requestTrialReport').mockResolvedValueOnce(nullReportSession);

    const { unmount } = renderWorkspace();

    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );

    await waitFor(() => {
      expect(
        screen.getByText('本次对话暂未生成可展示的复盘报告，你可以稍后重试或继续。')
      ).toBeDefined();
    });
    expect(screen.queryByText('已生成复盘报告')).toBeNull();
    unmount();

    const emptyWrappedReportSession: TrialPracticeSessionDto = {
      ...baseSession,
      state: 'COMPLETED',
      report: { items: [] },
    };
    vi.spyOn(intakeApi, 'requestTrialReport').mockResolvedValueOnce(emptyWrappedReportSession);

    renderWorkspace();

    fireEvent.click(screen.getByLabelText('结束'));
    fireEvent.click(
      within(screen.getByRole('alertdialog', { name: '结束本次练习' })).getByText('确认结束')
    );

    await waitFor(() => {
      expect(
        screen.getByText('本次对话暂未生成可展示的复盘报告，你可以稍后重试或继续。')
      ).toBeDefined();
    });
    expect(screen.queryByText('已生成复盘报告')).toBeNull();
  });

  describe('QA-13 dismissible strategy hint card', () => {
    const hintText = '不知道下一句怎么说？点击输入框左侧的灯泡图标，可以查看沟通思路和示例。';

    it('does not render the hint card before the first AI reply', () => {
      renderWorkspace({ ...baseSession, transcript: [] });

      expect(screen.queryByText(hintText)).toBeNull();
      expect(screen.queryByLabelText('策略提示')).toBeNull();
    });

    it('renders the hint card after the first turn with a lightbulb icon without auto-opening coaching and keeps composer lightbulb text-free', () => {
      renderWorkspace({ ...baseSession, state: 'ACTIVE' });

      const dialogueSection = screen.getByLabelText('情景对话记录');
      const hintCard = within(dialogueSection).getByLabelText('策略提示');
      expect(within(hintCard).getByText(hintText)).toBeDefined();

      const icons = hintCard.querySelectorAll('md-icon');
      expect(icons.length).toBeGreaterThanOrEqual(2);
      expect(icons[0].textContent?.trim()).toBe('lightbulb');

      // Does not auto-open coaching panel
      expect(screen.queryByLabelText('策略辅导建议')).toBeNull();

      // Composer lightbulb button remains unchanged without visible text next to it
      const composerLightbulb = screen.getByLabelText('获取策略建议');
      expect(composerLightbulb.tagName.toLowerCase()).toBe('md-icon-button');
      expect(composerLightbulb.textContent?.trim()).toBe('lightbulb');
      expect(composerLightbulb.parentElement?.textContent?.trim()).not.toContain('策略建议');
    });

    it('hides the hint card on dismiss and persists dismissal in localStorage across remounts', () => {
      const { unmount } = renderWorkspace({ ...baseSession, state: 'ACTIVE' });

      expect(screen.getByLabelText('策略提示')).toBeDefined();
      fireEvent.click(screen.getByLabelText('关闭策略提示'));

      expect(screen.queryByLabelText('策略提示')).toBeNull();
      expect(localStorage.getItem(`mist_strategy_tip_dismissed:${baseSession.studyCode}`)).toBe(
        '1'
      );

      unmount();

      renderWorkspace({ ...baseSession, state: 'ACTIVE' });
      expect(screen.queryByLabelText('策略提示')).toBeNull();
      expect(screen.queryByText(hintText)).toBeNull();
    });

    it('does not render the hint card when session is COMPLETED or SKIPPED', () => {
      const { unmount } = renderWorkspace({
        ...baseSession,
        state: 'COMPLETED',
        report: { items: [{ strengths_01: '表达清晰' }] },
      });
      expect(screen.queryByLabelText('策略提示')).toBeNull();
      expect(screen.queryByText(hintText)).toBeNull();
      unmount();

      renderWorkspace({
        ...baseSession,
        state: 'SKIPPED',
      });
      expect(screen.queryByLabelText('策略提示')).toBeNull();
      expect(screen.queryByText(hintText)).toBeNull();
    });
  });

  describe('QA-10 help sheet checklist fallback and update indicator', () => {
    it('falls back to fixedChecklist in Help sheet when coachingHistory is empty or latest checklist is empty', async () => {
      const fallbackChecklist = ['先礼貌打招呼', '说明想加入的意愿'];
      const { unmount } = renderWorkspace(baseSession, vi.fn(), false, fallbackChecklist);

      fireEvent.click(screen.getByLabelText('帮助'));
      let dialog = screen.getByRole('dialog', { name: '帮助' });
      expect(within(dialog).getByText('先礼貌打招呼')).toBeDefined();
      expect(within(dialog).getByText('说明想加入的意愿')).toBeDefined();
      unmount();

      const emptyChecklistSession: TrialPracticeSessionDto = {
        ...baseSession,
        coachingHistory: [
          {
            turnNumber: 1,
            strategyName: '温和开场',
            checklist: [],
            requestedAt: '2026-12-15T10:01:00Z',
          },
        ],
      };
      renderWorkspace(emptyChecklistSession, vi.fn(), false, fallbackChecklist);

      fireEvent.click(screen.getByLabelText('帮助'));
      dialog = screen.getByRole('dialog', { name: '帮助' });
      expect(within(dialog).getByText('先礼貌打招呼')).toBeDefined();
      expect(within(dialog).getByText('说明想加入的意愿')).toBeDefined();
    });

    it('shows red dot indicator on Help button and inline update banner below strategy hint card when coaching returns a new checklist, and clears both on 查看清单', async () => {
      const fallbackChecklist = ['先礼貌打招呼'];
      const updatedChecklist = ['承接对方话题', '明确提出分工建议'];
      const coachedSession: TrialPracticeSessionDto = {
        ...baseSession,
        coachingHistory: [
          {
            turnNumber: 1,
            strategyName: '具体承接法',
            checklist: updatedChecklist,
            requestedAt: '2026-12-15T10:01:00Z',
          },
        ],
      };
      vi.spyOn(intakeApi, 'requestTrialCoaching').mockResolvedValueOnce(coachedSession);

      renderWorkspace(baseSession, vi.fn(), false, fallbackChecklist);

      // Initially no update indicator or banner
      expect(screen.getByLabelText('帮助').getAttribute('aria-label')).toBe('帮助');
      expect(screen.queryByRole('status', { name: '核对清单已更新' })).toBeNull();

      fireEvent.click(screen.getByLabelText('获取策略建议'));

      await waitFor(() => {
        expect(screen.getByLabelText('帮助，有核对清单更新')).toBeDefined();
      });

      const helpButton = screen.getByLabelText('帮助，有核对清单更新');
      expect(helpButton.getAttribute('title')).toBe('帮助，有核对清单更新');
      const dot = helpButton.parentElement?.querySelector('span[aria-hidden="true"]');
      expect(dot).not.toBeNull();
      expect(dot?.className).toContain('bg-[var(--md-sys-color-error)]');

      const dialogueSection = screen.getByLabelText('情景对话记录');
      const hintCard = within(dialogueSection).getByLabelText('策略提示');
      const banner = within(dialogueSection).getByRole('status', { name: '核对清单已更新' });
      expect(within(banner).getByText('核对清单已更新')).toBeDefined();
      expect(
        hintCard.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      const viewChecklistBtn = within(banner).getByText('查看清单');
      expect(viewChecklistBtn.closest('md-text-button')).not.toBeNull();
      fireEvent.click(viewChecklistBtn);

      const dialog = await screen.findByRole('dialog', { name: '帮助' });
      expect(within(dialog).getByText('承接对方话题')).toBeDefined();
      expect(within(dialog).getByText('明确提出分工建议')).toBeDefined();

      // Both red dot and banner cleared
      expect(screen.queryByRole('status', { name: '核对清单已更新' })).toBeNull();
      expect(within(document.querySelector('header')!).getByLabelText('帮助')).toBeDefined();
      expect(screen.queryByLabelText('帮助，有核对清单更新')).toBeNull();
    });

    it('clears red dot and banner when clicking top-bar Help button directly', async () => {
      const coachedSession: TrialPracticeSessionDto = {
        ...baseSession,
        coachingHistory: [
          {
            turnNumber: 1,
            checklist: ['新的核对项'],
            requestedAt: '2026-12-15T10:01:00Z',
          },
        ],
      };
      vi.spyOn(intakeApi, 'requestTrialCoaching').mockResolvedValueOnce(coachedSession);

      renderWorkspace(baseSession);
      fireEvent.click(screen.getByLabelText('获取策略建议'));

      const helpButton = await screen.findByLabelText('帮助，有核对清单更新');
      expect(screen.getByRole('status', { name: '核对清单已更新' })).toBeDefined();

      fireEvent.click(helpButton);

      const dialog = await screen.findByRole('dialog', { name: '帮助' });
      expect(within(dialog).getByText('新的核对项')).toBeDefined();
      expect(screen.queryByRole('status', { name: '核对清单已更新' })).toBeNull();
      expect(within(document.querySelector('header')!).getByLabelText('帮助')).toBeDefined();
    });

    it('does not show red dot or banner when coaching returns an identical or empty checklist', async () => {
      const sameChecklist = ['先礼貌打招呼', '说明来意'];
      const coachingSpy = vi
        .spyOn(intakeApi, 'requestTrialCoaching')
        .mockResolvedValueOnce({
          ...baseSession,
          coachingHistory: [
            {
              turnNumber: 1,
              checklist: sameChecklist,
              requestedAt: '2026-12-15T10:01:00Z',
            },
          ],
        })
        .mockResolvedValueOnce({
          ...baseSession,
          coachingHistory: [
            {
              turnNumber: 1,
              checklist: [],
              requestedAt: '2026-12-15T10:02:00Z',
            },
          ],
        });

      renderWorkspace(baseSession, vi.fn(), false, sameChecklist);

      fireEvent.click(screen.getByLabelText('获取策略建议'));
      await waitFor(() => expect(coachingSpy).toHaveBeenCalledTimes(1));
      expect(screen.queryByLabelText('帮助，有核对清单更新')).toBeNull();
      expect(screen.queryByRole('status', { name: '核对清单已更新' })).toBeNull();

      fireEvent.click(screen.getByLabelText('获取策略建议'));
      await waitFor(() => expect(coachingSpy).toHaveBeenCalledTimes(2));
      expect(screen.queryByLabelText('帮助，有核对清单更新')).toBeNull();
      expect(screen.queryByRole('status', { name: '核对清单已更新' })).toBeNull();
    });
  });

  it('clamps chat input to maxLength 1000 and ignores Enter during IME composition', async () => {
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn').mockResolvedValue({
      ...baseSession,
      transcript: [
        ...baseSession.transcript,
        {
          turnNumber: 2,
          userText: 'a'.repeat(1000),
          npcText: '收到！',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
    });

    const { container } = renderWorkspace();
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);

    const textField = screen.getByLabelText('您的练习反思') as HTMLElement & { value: string };
    changeInput(textField, 'a'.repeat(1200));
    expect(textField.value).toHaveLength(1000);

    // Enter while composing must NOT submit
    const composingEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    Object.defineProperty(composingEvent, 'isComposing', { value: true });
    fireEvent(textField, composingEvent);
    expect(turnSpy).not.toHaveBeenCalled();

    // Non-composing Enter submits clamped 1000-char text
    fireEvent.keyDown(textField, { key: 'Enter' });
    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledTimes(1);
    });
    expect(turnSpy.mock.calls[0][1].userText).toHaveLength(1000);
  });
});
