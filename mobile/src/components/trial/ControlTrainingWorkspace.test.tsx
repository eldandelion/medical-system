import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { ControlTrainingWorkspace } from './ControlTrainingWorkspace';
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

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const controlSession: TrialPracticeSessionDto = {
  id: 202,
  studyCode: 'STUDY-002',
  trialArm: 'CONTROL',
  trialDay: 4,
  practiceNumber: 2,
  sessionDate: '2026-12-15',
  scenarioTitle: '向合租室友明确表达具体需要',
  state: 'ACTIVE',
  mistConversationId: null,
  transcript: [],
  coachingHistory: [],
  report: null,
  firstResponse: null,
  promptAdopted: null,
  repracticeCount: 0,
  repracticeOutcome: null,
  activeSeconds: 0,
  technicalIssueSeconds: 0,
  hadTechnicalIssue: false,
  postMood: null,
  postBurden: null,
  lastClientEventAt: null,
  controlScript: {
    dayNumber: 4,
    practiceNumber: 2,
    theme: '表达需要',
    title: '向合租室友明确表达具体需要',
    scenarioContext: '最近两天室友十一点半后仍在客厅通话，你需要冷静表达安静休息的需要。',
    fixedPrompt: '先陈述客观事实与睡眠感受，再给出具体时间建议。',
    npcTurns: [
      {
        turnNumber: 1,
        npcName: '林嘉诚（合租室友）',
        npcText: '不好意思吵到你了，你平时大概几点需要休息？',
      },
    ],
    presetReplyOptions: [
      {
        id: 'd4_opt_1',
        turnNumber: 1,
        label: '客观陈述影响并提出时段',
        text: '最近两天晚上十一点半后客厅还有通话声，我比较浅睡，想跟你商量下休息时间。',
      },
      {
        id: 'd4_opt_2',
        turnNumber: 1,
        label: '温和坚定地说明具体需要',
        text: '这周早课多，希望晚上十一点半以后能保持安静方便入睡。',
      },
    ],
    fixedChecklist: [
      '平稳切入：选择合适时机，以非指责语气开启边界沟通。',
      '清晰提出需要：给出了明确可落地的安静时段与具体做法。',
    ],
    repracticeSteps: [
      {
        step: 1,
        instruction: '把指责句式改写为“事实 + 感受 + 具体请求”三段表达。',
      },
    ],
  },
  createdAt: '2026-12-15T10:00:00Z',
  updatedAt: '2026-12-15T10:00:00Z',
};

describe('ControlTrainingWorkspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const renderWorkspace = (session: TrialPracticeSessionDto = controlSession) =>
    render(
      <SnackbarProvider>
        <ControlTrainingWorkspace
          session={session}
          studentNumber="8209220533"
          onBack={vi.fn()}
        />
      </SnackbarProvider>
    );

  it('selects preset reply chip, populates reflection input, and submits turn', async () => {
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn').mockResolvedValue({
      ...controlSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '最近两天晚上十一点半后客厅还有通话声，我比较浅睡，想跟你商量下休息时间。',
          npcText: '不好意思吵到你了，你平时大概几点需要休息？',
          presetOptionId: 'd4_opt_1',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
    });

    renderWorkspace();

    expect(screen.queryByText('主题：表达需要')).toBeNull();
    expect(screen.queryByText(/最近两天室友十一点半后仍在客厅通话/)).toBeNull();
    fireEvent.click(screen.getByLabelText('帮助'));
    const helpDialog = screen.getByRole('dialog', { name: '帮助' });
    expect(within(helpDialog).getByText('主题：表达需要')).toBeDefined();
    expect(within(helpDialog).getByText(/最近两天室友十一点半后仍在客厅通话/)).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '帮助' })).toBeNull();
    });

    const chipSet = document.querySelector('md-chip-set[aria-label="预设回应选项"]') as HTMLElement;
    expect(chipSet).not.toBeNull();
    expect(chipSet.className).toContain('flex-wrap');
    expect(chipSet.className).not.toContain('flex-nowrap');
    const chipScrollArea = chipSet.parentElement!;
    expect(chipScrollArea.className).toContain('overflow-y-auto');
    expect(chipScrollArea.className).toContain('max-h-20');
    expect(chipScrollArea.className).not.toContain('overflow-x-auto');

    const presetChip = document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!;
    expect(presetChip).not.toBeNull();
    fireEvent.click(presetChip);

    const textField = screen.getByLabelText('您的练习反思') as HTMLInputElement;
    expect(textField.value).toBe('最近两天晚上十一点半后客厅还有通话声，我比较浅睡，想跟你商量下休息时间。');

    fireEvent.click(screen.getByLabelText('提交本轮回应'));

    await waitFor(() => {
      expect(turnSpy).toHaveBeenCalledWith(
        202,
        expect.objectContaining({
          presetOptionId: 'd4_opt_1',
          userText: '最近两天晚上十一点半后客厅还有通话声，我比较浅睡，想跟你商量下休息时间。',
        })
      );
    });
  });

  it('toggles fixed checklist md-checkbox items and syncs checklist + summary + post-session check', async () => {
    const sessionWithTurn: TrialPracticeSessionDto = {
      ...controlSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的，我注意音量。',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
    };

    const coachingSpy = vi.spyOn(intakeApi, 'requestTrialCoaching').mockResolvedValue({
      ...sessionWithTurn,
      coachingHistory: [
        {
          turnNumber: 1,
          checklist: controlSession.controlScript!.fixedChecklist,
          requestedAt: '2026-12-15T10:03:00Z',
        },
      ],
    });
    const reportSpy = vi.spyOn(intakeApi, 'requestTrialReport').mockResolvedValue({
      ...sessionWithTurn,
      state: 'COMPLETED',
      report: { mode: 'CONTROL_SCRIPT_SUMMARY', completedTurns: 1 },
    });

    renderWorkspace(sessionWithTurn);

    expect(screen.queryByText('0 / 2')).toBeNull();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    fireEvent.click(screen.getByLabelText('帮助'));
    const helpDialog = screen.getByRole('dialog', { name: '帮助' });
    expect(within(helpDialog).getByText('0 / 2')).toBeDefined();
    const firstCheckbox = helpDialog.querySelectorAll('md-checkbox')[0];
    fireEvent.click(firstCheckbox.closest('div')!);
    expect(within(helpDialog).getByText('1 / 2')).toBeDefined();

    fireEvent.click(within(helpDialog).getByText('同步核对记录'));
    await waitFor(() => {
      expect(coachingSpy).toHaveBeenCalledTimes(1);
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '帮助' })).toBeNull();
    });

    fireEvent.click(screen.getByText('生成练习小结'));
    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('本次标准化脚本练习已完成')).toBeDefined();
    });
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    fireEvent.click(screen.getByText('填写干预后即时体验评估'));
    const player = screen.getByTestId('mock-questionnaire-player');
    expect(player.textContent).toContain('trial_post_session_check');
    expect(player.textContent).toContain('DAY_4');
  });

  it('renders no manual technical-wait toggle and auto-pauses the timer during an in-flight turn', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
    const deferred = createDeferred<TrialPracticeSessionDto>();
    vi.spyOn(intakeApi, 'submitTrialTurn').mockImplementation(() => deferred.promise);

    renderWorkspace();

    expect(document.querySelector('md-filter-chip[label="技术故障/等待"]')).toBeNull();
    expect(document.querySelector('md-filter-chip[label="结束故障等待"]')).toBeNull();
    expect(screen.getByTestId('active-timer').textContent).toContain('00:00');
    expect(screen.queryByTestId('tech-wait-timer')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:02');

    const presetChip = document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!;
    fireEvent.click(presetChip);
    fireEvent.click(screen.getByLabelText('提交本轮回应'));

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:02');

    await act(async () => {
      deferred.resolve({
        ...controlSession,
        transcript: [
          {
            turnNumber: 1,
            userText: '最近两天晚上十一点半后客厅还有通话声，我比较浅睡，想跟你商量下休息时间。',
            npcText: '不好意思吵到你了，你平时大概几点需要休息？',
            presetOptionId: 'd4_opt_1',
            timestamp: '2026-12-15T10:02:00Z',
          },
        ],
      });
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('active-timer').textContent).toContain('00:04');
  });

  it('opens a help bottom sheet with topic and checklist containers instead of 人工求助', async () => {
    const turnSpy = vi.spyOn(intakeApi, 'submitTrialTurn');
    const helpSpy = vi.spyOn(intakeApi, 'submitTrialHelpRequest');

    renderWorkspace();

    expect(screen.queryByLabelText('人工求助')).toBeNull();
    expect(screen.queryByText('人工求助')).toBeNull();
    const helpButton = screen.getByLabelText('帮助');
    expect(helpButton.tagName.toLowerCase()).toBe('md-outlined-icon-button');
    expect(helpButton.getAttribute('title')).toBe('帮助');
    expect(helpButton.querySelector('md-icon')?.textContent).toBe('help');

    fireEvent.click(helpButton);

    const dialog = screen.getByRole('dialog', { name: '帮助' });
    expect(dialog.tagName.toLowerCase()).toBe('div');
    expect(dialog.className).toContain('fixed');
    expect(dialog.className).toContain('bottom-0');
    expect(dialog.className).toContain('rounded-t-[28px]');
    expect(within(dialog).getByText('主题：表达需要')).toBeDefined();
    expect(within(dialog).getByText('固定自我核对清单')).toBeDefined();
    expect(within(dialog).getByText('0 / 2')).toBeDefined();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '帮助' })).toBeNull();
    });

    expect(helpSpy).not.toHaveBeenCalled();
    expect(turnSpy).not.toHaveBeenCalled();
  });

  it('renders dialogue as a scrollable chat log with date dividers and pins the composer footer below it', () => {
    const dayOne = new Date(2026, 11, 15, 10, 0).toISOString();
    const dayTwo = new Date(2026, 11, 16, 10, 0).toISOString();
    const sessionWithDialogue: TrialPracticeSessionDto = {
      ...controlSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '最近两天晚上十一点半后客厅还有通话声。',
          npcText: '不好意思吵到你了，你平时大概几点需要休息？',
          timestamp: dayOne,
        },
        {
          turnNumber: 2,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的，我会注意。',
          timestamp: dayTwo,
        },
      ],
    };

    renderWorkspace(sessionWithDialogue);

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
    expect(within(main).getByText('希望晚上十一点半以后能保持安静。')).toBeDefined();
    expect(within(main).getByText('12月15日 周二')).toBeDefined();
    expect(within(main).getByText('12月16日 周三')).toBeDefined();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    const textField = screen.getByLabelText('您的练习反思') as HTMLInputElement;
    expect(textField).not.toBeNull();
    expect(textField.tagName.toLowerCase()).toBe('input');
    expect(textField.hasAttribute('placeholder')).toBe(false);
    expect(textField.getAttribute('type')).toBe('text');
    expect(document.querySelector('md-filled-text-field')).toBeNull();
    const inputShell = textField.parentElement!;
    expect(inputShell.className).toContain('h-12');
    expect(inputShell.className).toContain('rounded-[24px]');
    expect(inputShell.className).toContain('bg-[var(--md-sys-color-surface-container-high)]');
    const floatingLabel = inputShell.querySelector('label')!;
    expect(floatingLabel.textContent).toBe('您的练习反思');
    expect(floatingLabel.className).toContain('top-1/2');
    expect(textField.className).toContain('bg-transparent');
    expect(textField.className).toContain('outline-none');
    expect(textField.className).toContain('focus-visible:outline-2');
    expect(textField.className).toContain('focus-visible:outline-[var(--md-sys-color-primary)]');

    expect(main.contains(textField)).toBe(false);
    const footer = textField.closest('footer');
    expect(footer).not.toBeNull();
    expect(footer?.getAttribute('aria-label')).toBe('消息输入');
    expect(footer?.className).toContain('shrink-0');
    expect(footer?.className).not.toContain('border');
    expect(footer?.className).toContain('bg-[var(--md-sys-color-surface)]');
    expect(footer?.parentElement).toBe(main.parentElement?.parentElement);
    expect(footer?.contains(screen.getByLabelText('提交本轮回应'))).toBe(true);
    expect(
      footer?.contains(document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!)
    ).toBe(true);
  });

  it('fits the fullscreen workspace to the visual viewport so the pinned composer rises above the keyboard', () => {
    const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });

    try {
      renderWorkspace();
      const root = screen.getByTestId('training-workspace');
      expect(root.style.height).toBe('800px');
      expect(root.style.transform).toBe('translateY(0px)');

      act(() => {
        vv.height = 470;
        vv.offsetTop = 40;
        vv.dispatchEvent(new Event('resize'));
      });

      expect(root.style.height).toBe('470px');
      expect(root.style.transform).toBe('translateY(40px)');
    } finally {
      Reflect.deleteProperty(window, 'visualViewport');
    }
  });
});
