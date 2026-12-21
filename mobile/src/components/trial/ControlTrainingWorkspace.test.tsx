import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { ControlTrainingWorkspace } from './ControlTrainingWorkspace';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';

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

  const renderWorkspace = (
    session: TrialPracticeSessionDto = controlSession,
    onBack: () => void = vi.fn(),
    initialPostCheckCompleted?: boolean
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
    expect(chipSet.className).toContain('flex-nowrap');
    expect(chipSet.className).toContain('w-max');
    expect(chipSet.className).not.toContain('flex-wrap');
    const chipScrollArea = chipSet.parentElement!;
    expect(chipScrollArea.className).toContain('overflow-x-auto');
    expect(chipScrollArea.className).toContain('overflow-y-hidden');
    expect(chipScrollArea.className).not.toContain('overflow-y-auto');
    expect(chipScrollArea.className).not.toContain('max-h-20');

    const presetChip = document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!;
    expect(presetChip).not.toBeNull();
    expect(presetChip.getAttribute('class')).toContain('shrink-0');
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

  it('walks through sequential post-session flow and resets state on re-practice new session', async () => {
    const onBack = vi.fn();
    const sessionWithTurn: TrialPracticeSessionDto = {
      ...controlSession,
      activeSeconds: 45,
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
    const endedSession: TrialPracticeSessionDto = {
      ...sessionWithTurn,
      state: 'ABANDONED',
    };
    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValueOnce(endedSession)
      .mockResolvedValueOnce({
        ...endedSession,
        postMood: 8,
      })
      .mockResolvedValueOnce({
        ...endedSession,
        postMood: 8,
        postBurden: 3,
      });
    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue({
        ...endedSession,
        postMood: 8,
        postBurden: 3,
        repracticeCount: 1,
      });
    const newSession: TrialPracticeSessionDto = {
      ...controlSession,
      id: 303,
      state: 'ACTIVE',
      transcript: [],
      coachingHistory: [],
      report: null,
      repracticeCount: 0,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
      postMood: null,
      postBurden: null,
    };
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockResolvedValue(newSession);

    renderWorkspace(sessionWithTurn, onBack);

    // Chat phase: neither re-practice steps nor post-session rating section renders
    expect(screen.queryByText('0 / 2')).toBeNull();
    expect(screen.queryByText('巩固再练步骤')).toBeNull();
    expect(screen.queryByLabelText('难点再练步骤')).toBeNull();
    expect(screen.queryByLabelText('练习后心情评分')).toBeNull();
    expect(screen.queryByLabelText('主观心理负担')).toBeNull();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    // Dirty checkedItems via help dialog and sync checklist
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

    // Dirty selectedPresetId & reflectionText before finishing
    const presetChip = document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!;
    fireEvent.click(presetChip);
    expect((screen.getByLabelText('您的练习反思') as HTMLInputElement).value).not.toBe('');

    // Phase 1 -> 2: Summary button is removed; user advances only via 结束 button + confirm dialog
    expect(screen.queryByText('生成练习小结')).toBeNull();
    fireEvent.click(screen.getByLabelText('结束'));
    const endDialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    fireEvent.click(within(endDialog).getByText('确认结束'));
    await waitFor(() => {
      expect(stateSpy).toHaveBeenCalledWith(
        202,
        expect.objectContaining({ action: 'ABANDON' })
      );
      expect(screen.getByText('本次练习已结束')).toBeDefined();
    });

    // Success screen: chat header, composer & 返回训练中心 hidden
    expect(document.querySelector('header')).toBeNull();
    expect(document.querySelector('footer[aria-label="消息输入"]')).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(screen.getByText('本次练习已提前结束，共记录 1 轮书面练习回应，累计再练 0 次。')).toBeDefined();
    expect(screen.getByText('继续')).toBeDefined();
    expect(screen.queryByLabelText('练习后心情评分')).toBeNull();
    expect(screen.queryByText('巩固再练步骤')).toBeNull();

    // Phase: success -> post_mood (no header / no back / no burden slider)
    fireEvent.click(screen.getByText('继续'));
    expect(document.querySelector('header')).toBeNull();
    expect(screen.queryByLabelText('返回训练中心')).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(screen.getByText('记录练习后感受')).toBeDefined();
    expect(screen.getByLabelText('练习后心情评分')).toBeDefined();
    expect(screen.queryByLabelText('主观心理负担')).toBeNull();
    expect(screen.queryByText('巩固再练步骤')).toBeNull();

    // Adjust mood and save -> post_burden
    const moodSlider = document.querySelector('md-slider[aria-label="练习后心情评分"]') as unknown as { value: number } & Element;
    moodSlider.value = 8;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(stateSpy).toHaveBeenNthCalledWith(
        2,
        202,
        expect.objectContaining({
          action: 'ABANDON',
          postMood: 8,
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(stateSpy.mock.calls[1][1].postBurden).toBeUndefined();
      expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    });

    // Phase: post_burden (no header / no back / no mood slider)
    expect(document.querySelector('header')).toBeNull();
    expect(screen.queryByLabelText('返回训练中心')).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(screen.queryByLabelText('练习后心情评分')).toBeNull();

    const burdenSlider = document.querySelector('md-slider[aria-label="主观心理负担"]') as unknown as { value: number } & Element;
    burdenSlider.value = 3;
    fireEvent(burdenSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('保存并继续'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenNthCalledWith(
        3,
        202,
        expect.objectContaining({
          action: 'ABANDON',
          postBurden: 3,
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(stateSpy.mock.calls[2][1].postMood).toBeUndefined();
      expect(screen.getByTestId('mock-questionnaire-player')).toBeDefined();
    });

    // Phase: post_check with disableExit and alwaysShowIntro enabled
    const player = screen.getByTestId('mock-questionnaire-player');
    expect(player.textContent).toContain('trial_post_session_check');
    expect(player.textContent).toContain('DAY_4');
    expect(player.getAttribute('data-disable-exit')).toBe('true');
    expect(player.getAttribute('data-always-show-intro')).toBe('true');

    // Non-completion close stays on post_check
    fireEvent.click(within(player).getByText('未完成关闭'));
    expect(screen.getByTestId('mock-questionnaire-player')).toBeDefined();

    // Completing post_check advances to next_step
    fireEvent.click(within(player).getByText('完成评估'));
    await waitFor(() => {
      expect(screen.getByText('巩固再练步骤')).toBeDefined();
    });

    expect(screen.getByText(/把指责句式改写为“事实 \+ 感受 \+ 具体请求”三段表达。/)).toBeDefined();
    const noteField = document.querySelector(
      'md-outlined-text-field[label="再练巩固记录（可选）"]'
    ) as HTMLInputElement;
    expect(noteField).not.toBeNull();
    expect(screen.getByText('针对难点再练一次')).toBeDefined();
    expect(screen.getByText('返回训练中心')).toBeDefined();

    // Returning to center invokes onBack
    fireEvent.click(screen.getByText('返回训练中心'));
    expect(onBack).toHaveBeenCalledTimes(1);

    // Re-practice: record repractice, start new session with forceNew: true, and reset workspace
    (noteField as unknown as { value: string }).value = '试着先陈述客观事实';
    fireEvent(noteField, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('针对难点再练一次'));

    await waitFor(() => {
      expect(repracticeSpy).toHaveBeenCalledWith(
        202,
        'COMPLETED',
        expect.objectContaining({
          note: '试着先陈述客观事实',
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(startSpy).toHaveBeenCalledWith(4, 2, { forceNew: true });
      expect(screen.getByLabelText('您的练习反思')).toBeDefined();
    });

    // Verify clean new session state in chat phase
    expect(screen.queryByText('希望晚上十一点半以后能保持安静。')).toBeNull();
    expect((screen.getByLabelText('您的练习反思') as HTMLInputElement).value).toBe('');
    const resetChip = document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]');
    expect(resetChip?.hasAttribute('selected')).toBe(false);
    expect(screen.getByTestId('active-timer').textContent).toContain('00:00');

    // Verify checkedItems cleared
    fireEvent.click(screen.getByLabelText('帮助'));
    const resetHelpDialog = screen.getByRole('dialog', { name: '帮助' });
    expect(within(resetHelpDialog).getByText('0 / 2')).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '帮助' })).toBeNull();
    });

    // Walk new session to post_mood -> post_burden -> next_step (postCheckCompleted preserved, skipping post_check!)
    vi.spyOn(intakeApi, 'submitTrialTurn').mockResolvedValue({
      ...newSession,
      transcript: [
        {
          turnNumber: 1,
          userText: '新一轮表达',
          npcText: '收到，谢谢你明确沟通。',
          timestamp: '2026-12-15T10:10:00Z',
        },
      ],
    });
    const newEndedSession: TrialPracticeSessionDto = {
      ...newSession,
      state: 'ABANDONED',
      transcript: [
        {
          turnNumber: 1,
          userText: '新一轮表达',
          npcText: '收到，谢谢你明确沟通。',
          timestamp: '2026-12-15T10:10:00Z',
        },
      ],
    };
    stateSpy
      .mockResolvedValueOnce(newEndedSession)
      .mockResolvedValueOnce({ ...newEndedSession, postMood: 6 })
      .mockResolvedValueOnce({ ...newEndedSession, postMood: 6, postBurden: 2 });

    fireEvent.change(screen.getByLabelText('您的练习反思'), { target: { value: '新一轮表达' } });
    fireEvent.click(screen.getByLabelText('提交本轮回应'));
    await waitFor(() => {
      expect(screen.getByText('新一轮表达')).toBeDefined();
    });
    expect(screen.queryByText('生成练习小结')).toBeNull();
    fireEvent.click(screen.getByLabelText('结束'));
    const nextEndDialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    fireEvent.click(within(nextEndDialog).getByText('确认结束'));
    await waitFor(() => {
      expect(screen.getByText('继续')).toBeDefined();
    });
    fireEvent.click(screen.getByText('继续'));
    expect(screen.getByLabelText('练习后心情评分')).toBeDefined();
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    });
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(screen.getByText('巩固再练步骤')).toBeDefined();
    });
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
    const resetNoteField = document.querySelector(
      'md-outlined-text-field[label="再练巩固记录（可选）"]'
    );
    expect(resetNoteField?.getAttribute('value')).toBe('');
  });

  it('skips post_check straight to next_step when initialPostCheckCompleted is true', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...controlSession,
      state: 'COMPLETED',
      transcript: [
        {
          turnNumber: 1,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的。',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
      report: { mode: 'CONTROL_SCRIPT_SUMMARY', completedTurns: 1 },
    };
    vi.spyOn(intakeApi, 'updateTrialSessionState').mockResolvedValue(completedSession);

    renderWorkspace(completedSession, vi.fn(), true);

    fireEvent.click(screen.getByText('继续'));
    expect(screen.getByLabelText('练习后心情评分')).toBeDefined();
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    });
    fireEvent.click(screen.getByText('保存并继续'));

    await waitFor(() => {
      expect(screen.getByText('巩固再练步骤')).toBeDefined();
    });
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
  });

  it('stays on post_mood screen and shows error snackbar without 返回训练中心 when saving mood fails', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...controlSession,
      state: 'COMPLETED',
      transcript: [
        {
          turnNumber: 1,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的。',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
      report: { mode: 'CONTROL_SCRIPT_SUMMARY', completedTurns: 1 },
    };
    vi.spyOn(intakeApi, 'updateTrialSessionState').mockRejectedValue(
      new Error('保存失败，请稍后重试')
    );

    renderWorkspace(completedSession);

    fireEvent.click(screen.getByText('继续'));
    expect(screen.getByLabelText('练习后心情评分')).toBeDefined();

    fireEvent.click(screen.getByText('保存并继续'));

    await waitFor(() => {
      expect(screen.getByText('保存失败，请稍后重试')).toBeDefined();
    });
    expect(screen.getByLabelText('练习后心情评分')).toBeDefined();
    expect(screen.queryByLabelText('主观心理负担')).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(screen.queryByLabelText('返回训练中心')).toBeNull();
  });

  it('stays on post_burden screen and shows error snackbar without 返回训练中心 when saving burden fails', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...controlSession,
      state: 'COMPLETED',
      transcript: [
        {
          turnNumber: 1,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的。',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
      report: { mode: 'CONTROL_SCRIPT_SUMMARY', completedTurns: 1 },
    };
    vi.spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValueOnce({ ...completedSession, postMood: 6 })
      .mockRejectedValueOnce(new Error('保存负担失败，请重试'));

    renderWorkspace(completedSession);

    fireEvent.click(screen.getByText('继续'));
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    });

    fireEvent.click(screen.getByText('保存并继续'));

    await waitFor(() => {
      expect(screen.getByText('保存负担失败，请重试')).toBeDefined();
    });
    expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    expect(screen.queryByTestId('mock-questionnaire-player')).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(screen.queryByLabelText('返回训练中心')).toBeNull();
  });

  it('does not double-record repractice if recordTrialRepractice succeeds but startTrialSession fails', async () => {
    const completedSession: TrialPracticeSessionDto = {
      ...controlSession,
      state: 'COMPLETED',
      transcript: [
        {
          turnNumber: 1,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的。',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
      report: { mode: 'CONTROL_SCRIPT_SUMMARY', completedTurns: 1 },
    };
    vi.spyOn(intakeApi, 'updateTrialSessionState').mockResolvedValue(completedSession);
    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue({ ...completedSession, repracticeCount: 1 });
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockRejectedValueOnce(new Error('开启新练习失败'))
      .mockResolvedValueOnce({
        ...controlSession,
        id: 304,
        state: 'ACTIVE',
        transcript: [],
        activeSeconds: 0,
      });

    renderWorkspace(completedSession, vi.fn(), true);

    fireEvent.click(screen.getByText('继续'));
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    });
    fireEvent.click(screen.getByText('保存并继续'));
    await waitFor(() => {
      expect(screen.getByText('巩固再练步骤')).toBeDefined();
    });

    fireEvent.click(screen.getByText('针对难点再练一次'));
    await waitFor(() => {
      expect(screen.getByText('开启新练习失败')).toBeDefined();
    });
    expect(repracticeSpy).toHaveBeenCalledTimes(1);
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('巩固再练步骤')).toBeDefined();
    expect(
      document.querySelector('md-outlined-text-field')?.hasAttribute('disabled')
    ).toBe(true);

    // Retry should only call startTrialSession
    fireEvent.click(screen.getByText('针对难点再练一次'));
    await waitFor(() => {
      expect(startSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('您的练习反思')).toBeDefined();
    });
    expect(repracticeSpy).toHaveBeenCalledTimes(1);
  });

  it('initializes phase to success when mounted with COMPLETED session state', () => {
    const completedSession: TrialPracticeSessionDto = {
      ...controlSession,
      state: 'COMPLETED',
      repracticeCount: 2,
      transcript: [
        {
          turnNumber: 1,
          userText: '希望晚上十一点半以后能保持安静。',
          npcText: '好的。',
          timestamp: '2026-12-15T10:02:00Z',
        },
      ],
      report: { mode: 'CONTROL_SCRIPT_SUMMARY', completedTurns: 1 },
    };

    renderWorkspace(completedSession);

    expect(screen.getByText('本次标准化脚本练习已完成')).toBeDefined();
    expect(screen.getByText('您已完成 1 轮书面练习回应，累计再练 2 次。')).toBeDefined();
    expect(screen.getByText('继续')).toBeDefined();
    expect(document.querySelector('header')).toBeNull();
    expect(document.querySelector('footer[aria-label="消息输入"]')).toBeNull();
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
    expect(helpButton.tagName.toLowerCase()).toBe('md-icon-button');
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
    expect(activeTimer.textContent).not.toContain('练习');
    const timerRow = activeTimer.parentElement!;
    expect(timerRow.contains(screen.getByLabelText('暂停'))).toBe(true);
    expect(screen.queryByText('跳过')).toBeNull();
    expect(screen.queryByText('中止')).toBeNull();
    expect(timerRow.contains(screen.getByLabelText('结束'))).toBe(true);

    const main = screen.getByRole('main');
    expect(main.className).toContain('overflow-y-auto');
    expect(within(main).getByText('希望晚上十一点半以后能保持安静。')).toBeDefined();
    expect(within(main).getByText('12月15日 周二')).toBeDefined();
    expect(within(main).getByText('12月16日 周三')).toBeDefined();
    expect(document.querySelectorAll('main [class*="border"], main [class*="divide-"]')).toHaveLength(0);

    const textField = screen.getByLabelText('您的练习反思') as HTMLInputElement;
    expect(textField).not.toBeNull();
    expect(textField.tagName.toLowerCase()).toBe('input');
    expect(textField.getAttribute('placeholder')).toBe('您的练习反思');
    expect(textField.getAttribute('type')).toBe('text');
    expect(document.querySelector('md-filled-text-field')).toBeNull();
    const inputShell = textField.parentElement!;
    expect(inputShell.className).toContain('h-12');
    expect(inputShell.className).toContain('rounded-[24px]');
    expect(inputShell.className).toContain('bg-[var(--md-sys-color-surface-container-high)]');
    expect(inputShell.querySelector('label')).toBeNull();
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
    expect(footer?.parentElement).toBe(main.parentElement?.parentElement?.parentElement);
    expect(footer?.contains(screen.getByLabelText('提交本轮回应'))).toBe(true);
    expect(
      footer?.contains(document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!)
    ).toBe(true);
  });

  it('applies tertiary color variables to send button only when enabled', () => {
    renderWorkspace();

    const sendButton = screen.getByLabelText('提交本轮回应') as HTMLElement;
    expect(sendButton.hasAttribute('disabled')).toBe(true);
    expect(sendButton.style.getPropertyValue('--md-filled-icon-button-container-color')).toBe('');
    expect(sendButton.style.getPropertyValue('--md-filled-icon-button-icon-color')).toBe('');

    const presetChip = document.querySelector('md-filter-chip[label="客观陈述影响并提出时段"]')!;
    fireEvent.click(presetChip);

    expect(sendButton.hasAttribute('disabled')).toBe(false);
    expect(sendButton.style.getPropertyValue('--md-filled-icon-button-container-color')).toBe(
      'var(--md-sys-color-tertiary)'
    );
    expect(sendButton.style.getPropertyValue('--md-filled-icon-button-icon-color')).toBe(
      'var(--md-sys-color-on-tertiary)'
    );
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

  it('pauses session with timers before calling onBack when confirming 暂离本次练习', async () => {
    const onBack = vi.fn();
    const pausedSession: TrialPracticeSessionDto = {
      ...controlSession,
      state: 'PAUSED',
    };
    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValue(pausedSession);

    renderWorkspace(controlSession, onBack);

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    const dialog = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    fireEvent.click(within(dialog).getByText('暂停并返回'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenCalledWith(
        202,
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

    renderWorkspace(controlSession, onBack);

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    const dialog = screen.getByRole('alertdialog', { name: '暂离本次练习' });
    fireEvent.click(within(dialog).getByText('暂停并返回'));

    await waitFor(() => {
      expect(screen.getByText('暂停失败，请重试')).toBeDefined();
    });
    expect(onBack).not.toHaveBeenCalled();
    expect(document.querySelector('header')).not.toBeNull();
  });

  it('transitions through success -> post_mood -> post_burden -> post_check -> next_step -> repractice when ending session (ABANDON)', async () => {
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
    const abandonedSession: TrialPracticeSessionDto = {
      ...sessionWithTurn,
      state: 'ABANDONED',
      report: null,
    };
    const moodSavedSession: TrialPracticeSessionDto = {
      ...abandonedSession,
      postMood: 7,
    };
    const burdenSavedSession: TrialPracticeSessionDto = {
      ...moodSavedSession,
      postBurden: 3,
    };
    const repracticedSession: TrialPracticeSessionDto = {
      ...burdenSavedSession,
      repracticeCount: 1,
    };
    const nextSession: TrialPracticeSessionDto = {
      ...controlSession,
      id: 305,
      state: 'ACTIVE',
      transcript: [],
      coachingHistory: [],
      report: null,
      repracticeCount: 0,
      activeSeconds: 0,
      technicalIssueSeconds: 0,
      postMood: null,
      postBurden: null,
    };

    const stateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockResolvedValueOnce(abandonedSession)
      .mockResolvedValueOnce(moodSavedSession)
      .mockResolvedValueOnce(burdenSavedSession);
    const repracticeSpy = vi
      .spyOn(intakeApi, 'recordTrialRepractice')
      .mockResolvedValue(repracticedSession);
    const startSpy = vi
      .spyOn(intakeApi, 'startTrialSession')
      .mockResolvedValue(nextSession);

    renderWorkspace(sessionWithTurn);

    fireEvent.click(screen.getByLabelText('结束'));
    const dialog = screen.getByRole('alertdialog', { name: '结束本次练习' });
    fireEvent.click(within(dialog).getByText('确认结束'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenNthCalledWith(
        1,
        202,
        expect.objectContaining({
          action: 'ABANDON',
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(screen.getByText('本次练习已结束')).toBeDefined();
    });
    expect(
      screen.getByText('本次练习已提前结束，共记录 1 轮书面练习回应，累计再练 0 次。')
    ).toBeDefined();
    expect(document.querySelector('header')).toBeNull();

    // Advance to post_mood
    fireEvent.click(screen.getByText('继续'));
    expect(screen.getByText('记录练习后感受')).toBeDefined();
    expect(screen.getByLabelText('练习后心情评分')).toBeDefined();
    expect(screen.queryByLabelText('主观心理负担')).toBeNull();

    const moodSlider = document.querySelector('md-slider[aria-label="练习后心情评分"]') as unknown as { value: number } & Element;
    moodSlider.value = 7;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('保存并继续'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenNthCalledWith(
        2,
        202,
        expect.objectContaining({
          action: 'ABANDON',
          postMood: 7,
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(screen.getByLabelText('主观心理负担')).toBeDefined();
    });

    const burdenSlider = document.querySelector('md-slider[aria-label="主观心理负担"]') as unknown as { value: number } & Element;
    burdenSlider.value = 3;
    fireEvent(burdenSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('保存并继续'));

    await waitFor(() => {
      expect(stateSpy).toHaveBeenNthCalledWith(
        3,
        202,
        expect.objectContaining({
          action: 'ABANDON',
          postBurden: 3,
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(screen.getByTestId('mock-questionnaire-player')).toBeDefined();
    });

    fireEvent.click(screen.getByText('完成评估'));
    await waitFor(() => {
      expect(screen.getByText('巩固再练步骤')).toBeDefined();
    });

    // Re-practice from ABANDONED session
    fireEvent.click(screen.getByText('针对难点再练一次'));

    await waitFor(() => {
      expect(repracticeSpy).toHaveBeenCalledWith(
        202,
        'COMPLETED',
        expect.objectContaining({
          activeSeconds: expect.any(Number),
          technicalIssueSeconds: expect.any(Number),
          clientEventAt: expect.any(String),
        })
      );
      expect(startSpy).toHaveBeenCalledWith(4, 2, { forceNew: true });
      expect(screen.getByLabelText('您的练习反思')).toBeDefined();
    });
  });
});
