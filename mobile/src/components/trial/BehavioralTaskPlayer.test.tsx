import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { BehavioralTaskPlayer } from './BehavioralTaskPlayer';
import { intakeApi, type BehavioralTaskDefinitionResponseDto } from '../../api/intakeApi';
import { SnackbarProvider } from '../../contexts/SnackbarContext';

vi.mock('../../api/intakeApi', async () => {
  const actual = await vi.importActual<typeof import('../../api/intakeApi')>('../../api/intakeApi');
  return {
    ...actual,
    intakeApi: {
      ...actual.intakeApi,
      getBehavioralTaskDefinition: vi.fn(),
      submitBehavioralTaskTurn1: vi.fn(),
      submitBehavioralTask: vi.fn(),
    },
  };
});

const baseDefinition: BehavioralTaskDefinitionResponseDto = {
  timepoint: 'BASELINE',
  dayNumber: 1,
  scenarioCode: 'TRANSFER_AB_A',
  title: '社团招新现场主动沟通',
  prompt: '你希望向另一个社团借展示架，用于周五下午的活动。请给对方负责人发一条消息。',
  submitted: false,
  submission: null,
};

const revealedTurn1Response: BehavioralTaskDefinitionResponseDto = {
  ...baseDefinition,
  turn1Submitted: true,
  turn1FixedNpcReply: '我们周五也要用，下午三点前肯定借不了。',
  secondPrompt: '看到这条回复后，你会怎么接着说？',
  turn2ClosingNpcReply: '好，那我们按这个时间衔接。',
};

function inputMdElement(element: Element, value: string) {
  (element as unknown as { value: string }).value = value;
  fireEvent(element, new Event('input', { bubbles: true, composed: true }));
}

function renderPlayer(props?: Partial<React.ComponentProps<typeof BehavioralTaskPlayer>>) {
  return render(
    <SnackbarProvider>
      <BehavioralTaskPlayer timepoint="BASELINE" {...props} />
    </SnackbarProvider>
  );
}

describe('BehavioralTaskPlayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockResolvedValue(baseDefinition);
    vi.mocked(intakeApi.submitBehavioralTaskTurn1).mockResolvedValue({
      ...revealedTurn1Response,
      submission: {
        taskId: 101,
        blindToken: 'BLIND-001',
        timepoint: 'BASELINE',
        scenarioCode: baseDefinition.scenarioCode,
        turn1UserText: '你好，我们周五下午活动想借展示架，方便借吗？',
        turn1NpcReply: revealedTurn1Response.turn1FixedNpcReply ?? '',
        turn2UserText: '',
        turn2NpcReply: '',
        status: 'TURN1_SUBMITTED',
        submittedAt: '',
      },
    });
    vi.mocked(intakeApi.submitBehavioralTask).mockResolvedValue({
      taskId: 101,
      blindToken: 'BLIND-001',
      timepoint: 'BASELINE',
      scenarioCode: baseDefinition.scenarioCode,
      turn1UserText: '你好，我们周五下午活动想借展示架，方便借吗？',
      turn1NpcReply: revealedTurn1Response.turn1FixedNpcReply ?? '',
      turn2UserText: '那我们三点后去借可以吗？',
      turn2NpcReply: revealedTurn1Response.turn2ClosingNpcReply ?? '',
      status: 'SUBMITTED',
      submittedAt: '2026-12-21T12:00:00Z',
    });
  });

  it('shows the simplified overview screen first without chips, card wrappers, border-b header, or dialogue', async () => {
    renderPlayer({ onBack: vi.fn() });

    await waitFor(() => {
      expect(screen.getByText('社团招新现场主动沟通')).toBeDefined();
    });

    expect(screen.queryByText(/第 1 天基线行为迁移任务/)).toBeNull();

    const header = document.querySelector('header');
    expect(header).not.toBeNull();
    expect(header?.className).not.toContain('border-b');
    expect(header?.className).toContain('bg-transparent');

    const topicSection = screen.getByLabelText('本次任务主题');
    expect(topicSection.className).not.toContain('bg-[var(--md-sys-color-surface-container-low)]');
    expect(within(topicSection).queryByText('第 1 天')).toBeNull();
    expect(within(topicSection).queryByText('基线情景任务')).toBeNull();
    const title = within(topicSection).getByText('社团招新现场主动沟通');
    expect(title.className).toContain('text-3xl');
    expect(title.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    expect(within(topicSection).getByText(baseDefinition.prompt)).toBeDefined();

    const guideSection = screen.getByLabelText('任务说明');
    expect(guideSection.className).not.toContain('bg-[var(--md-sys-color-surface-container-low)]');
    expect(within(guideSection).getByText(/共 2 轮文字对话/)).toBeDefined();
    expect(guideSection.querySelectorAll('.material-symbols-outlined').length).toBeGreaterThanOrEqual(3);

    const footer = document.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(within(footer as HTMLElement).getByRole('button', { name: /开始任务/ })).toBeDefined();
    expect(screen.queryByLabelText('第一轮回复')).toBeNull();
    expect(document.querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(screen.queryByText(revealedTurn1Response.turn1FixedNpcReply!)).toBeNull();
    expect(screen.queryByText(revealedTurn1Response.secondPrompt!)).toBeNull();
  });

  it('pins the CTA to the bottom with flex-1 justify-between when embedded without onBack', async () => {
    renderPlayer();

    await waitFor(() => {
      expect(screen.getByText('社团招新现场主动沟通')).toBeDefined();
    });

    const topicSection = screen.getByLabelText('本次任务主题');
    const overviewRoot = topicSection.parentElement?.parentElement;
    expect(overviewRoot?.className).toContain('flex-1');
    expect(overviewRoot?.className).toContain('justify-between');
  });

  it('transitions to chat UI on 开始任务, supports help sheet and back to overview', async () => {
    renderPlayer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));

    await waitFor(() => {
      expect(screen.getByLabelText('第一轮回复')).toBeDefined();
    });
    expect(screen.getByLabelText('第一轮回复').tagName.toLowerCase()).toBe('md-outlined-text-field');
    expect(document.querySelectorAll('input, textarea, select')).toHaveLength(0);
    expect(screen.getByText('社团招新现场主动沟通')).toBeDefined();

    // Open help sheet
    const helpBtn = document.querySelector('md-icon-button[aria-label="帮助"]') as HTMLElement;
    expect(helpBtn).not.toBeNull();
    fireEvent.click(helpBtn);
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: '帮助' })).toBeDefined();
    });
    fireEvent.keyDown(window, { key: 'Escape' });

    // Back returns to overview
    const backBtn = document.querySelector('md-icon-button[aria-label="返回任务说明"]') as HTMLElement;
    expect(backBtn).not.toBeNull();
    fireEvent.click(backBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });
  });

  it('submits turn 1 to server before revealing NPC reply and secondPrompt, then submits turn 2 with no feedback/hints', async () => {
    const onComplete = vi.fn();
    renderPlayer({ onComplete });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));

    // Before Turn 1 submit: NPC reply and secondPrompt are hidden
    expect(screen.queryByText(revealedTurn1Response.turn1FixedNpcReply!)).toBeNull();
    expect(screen.queryByText(revealedTurn1Response.secondPrompt!)).toBeNull();

    // Turn 1
    const turn1Input = screen.getByLabelText('第一轮回复');
    inputMdElement(turn1Input, '你好，我们周五下午活动想借展示架，方便借吗？');
    const sendTurn1Btn = document.querySelector(
      'md-filled-icon-button[aria-label="发送第一轮回复"]'
    ) as HTMLElement;
    expect(sendTurn1Btn).not.toBeNull();
    fireEvent.click(sendTurn1Btn);

    await waitFor(() => {
      expect(intakeApi.submitBehavioralTaskTurn1).toHaveBeenCalledWith('BASELINE', {
        turn1UserText: '你好，我们周五下午活动想借展示架，方便借吗？',
      });
    });

    // Server reply and secondPrompt are revealed ONLY after Turn 1 submit
    await waitFor(() => {
      expect(screen.getByText(revealedTurn1Response.turn1FixedNpcReply!)).toBeDefined();
      expect(screen.getByText(revealedTurn1Response.secondPrompt!)).toBeDefined();
    });
    expect(screen.getByText('你好，我们周五下午活动想借展示架，方便借吗？')).toBeDefined();

    // No hints, examples, or evaluation text shown during Turn 2
    expect(screen.queryByText(/示范/)).toBeNull();
    expect(screen.queryByText(/得分/)).toBeNull();
    expect(screen.queryByText(/评分/)).toBeNull();

    // Turn 2
    const turn2Input = screen.getByLabelText('第二轮回复');
    inputMdElement(turn2Input, '那我们三点后去借可以吗？');
    const submitBtn = document.querySelector(
      'md-filled-icon-button[aria-label="提交任务"]'
    ) as HTMLElement;
    expect(submitBtn).not.toBeNull();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(intakeApi.submitBehavioralTask).toHaveBeenCalledWith(
        'BASELINE',
        '你好，我们周五下午活动想借展示架，方便借吗？',
        '那我们三点后去借可以吗？'
      );
    });

    // Closing reply and completion callout remain visible; onComplete waits for button
    await waitFor(() => {
      expect(screen.getByText(revealedTurn1Response.turn2ClosingNpcReply!)).toBeDefined();
      expect(screen.getByText('情景沟通任务已提交')).toBeDefined();
    });
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /完成任务/ }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /查看记录/ })).toBeDefined();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the second prompt and finishes the borrowing task without an empty closing bubble', async () => {
    const scenarioCode = 'TRANSFER_A_BORROW_STAND';
    const definition = { ...baseDefinition, scenarioCode, title: '借用展示架（情景 A）' };
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockResolvedValueOnce(definition);
    vi.mocked(intakeApi.submitBehavioralTaskTurn1).mockResolvedValueOnce({
      ...definition,
      turn1Submitted: true,
      turn1FixedNpcReply: revealedTurn1Response.turn1FixedNpcReply,
      secondPrompt: revealedTurn1Response.secondPrompt,
      turn2ClosingNpcReply: null,
    });
    vi.mocked(intakeApi.submitBehavioralTask).mockResolvedValueOnce({
      taskId: 101,
      blindToken: 'BLIND-001',
      timepoint: 'BASELINE',
      scenarioCode,
      turn1UserText: '方便借展示架吗？',
      turn1NpcReply: '我们周五也要用，下午三点前肯定借不了。',
      turn2UserText: '那我们三点后去借可以吗？',
      turn2NpcReply: '',
      status: 'SUBMITTED',
      submittedAt: '2026-12-21T12:00:00Z',
    });

    renderPlayer();
    fireEvent.click(await screen.findByRole('button', { name: /开始任务/ }));
    inputMdElement(screen.getByLabelText('第一轮回复'), '方便借展示架吗？');
    fireEvent.click(screen.getByLabelText('发送第一轮回复'));
    const input = await screen.findByLabelText('第二轮回复');
    expect(screen.getByText('我们周五也要用，下午三点前肯定借不了。')).toBeDefined();
    expect(screen.getByText('看到这条回复后，你会怎么接着说？')).toBeDefined();
    const transcript = screen.getByLabelText('对话记录');
    expect(transcript.querySelector('div:empty')).toBeNull();

    inputMdElement(input, '那我们三点后去借可以吗？');
    fireEvent.click(screen.getByLabelText('提交任务'));
    expect(await screen.findByText('情景沟通任务已提交')).toBeDefined();
    expect(screen.getByText('那我们三点后去借可以吗？')).toBeDefined();
    expect(transcript.querySelector('div:empty')).toBeNull();
  });

  it('recovers mid-task state when loaded task has turn1Submitted true', async () => {
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockResolvedValue({
      ...revealedTurn1Response,
      turn1Submitted: true,
      submitted: false,
      submission: {
        taskId: 88,
        blindToken: 'BLIND-088',
        timepoint: 'BASELINE',
        scenarioCode: baseDefinition.scenarioCode,
        turn1UserText: '已保存的第一轮消息',
        turn1NpcReply: revealedTurn1Response.turn1FixedNpcReply ?? '',
        turn2UserText: '',
        turn2NpcReply: '',
        status: 'TURN1_SUBMITTED',
        submittedAt: '',
      },
    });

    renderPlayer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /继续任务/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /继续任务/ }));

    await waitFor(() => {
      expect(screen.getByText('已保存的第一轮消息')).toBeDefined();
      expect(screen.getByText(revealedTurn1Response.turn1FixedNpcReply!)).toBeDefined();
      expect(screen.getByText(revealedTurn1Response.secondPrompt!)).toBeDefined();
      expect(screen.getByLabelText('第二轮回复')).toBeDefined();
    });
    expect(screen.queryByLabelText('第一轮回复')).toBeNull();
  });

  it('shows 查看记录 on overview and read-only transcript in chat when already submitted', async () => {
    const onComplete = vi.fn();
    const onAlreadySubmitted = vi.fn();
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockResolvedValue({
      ...revealedTurn1Response,
      turn1Submitted: true,
      submitted: true,
      submission: {
        taskId: 55,
        blindToken: 'BLIND-055',
        timepoint: 'BASELINE',
        scenarioCode: baseDefinition.scenarioCode,
        turn1UserText: '第一轮已提交内容',
        turn1NpcReply: revealedTurn1Response.turn1FixedNpcReply ?? '',
        turn2UserText: '第二轮已提交内容',
        turn2NpcReply: revealedTurn1Response.turn2ClosingNpcReply ?? '',
        status: 'SUBMITTED',
        submittedAt: '2026-12-21T10:00:00Z',
      },
    });

    renderPlayer({ onComplete, onAlreadySubmitted });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /查看记录/ })).toBeDefined();
    });
    expect(onAlreadySubmitted).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /查看记录/ }));

    await waitFor(() => {
      expect(screen.getByText('第一轮已提交内容')).toBeDefined();
      expect(screen.getByText('第二轮已提交内容')).toBeDefined();
      expect(screen.getByText(revealedTurn1Response.turn2ClosingNpcReply!)).toBeDefined();
    });
    expect(screen.queryByLabelText('第一轮回复')).toBeNull();
    expect(screen.queryByLabelText('第二轮回复')).toBeNull();
  });

  it('renders error state and retries loading definition', async () => {
    vi.mocked(intakeApi.getBehavioralTaskDefinition)
      .mockRejectedValueOnce(new Error('网络错误'))
      .mockResolvedValueOnce(baseDefinition);

    renderPlayer();

    await waitFor(() => {
      expect(screen.getByText('网络错误')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /重新加载/ }));
    await waitFor(() => {
      expect(screen.getByText('社团招新现场主动沟通')).toBeDefined();
    });
  });

  it('keeps overlay header and back button during error and overview when onBack is provided', async () => {
    const onBack = vi.fn();
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockRejectedValueOnce(new Error('网络异常'));

    renderPlayer({ onBack });

    await waitFor(() => {
      expect(screen.getByText('网络异常')).toBeDefined();
    });

    const errorBackBtn = document.querySelector(
      'md-icon-button[aria-label="返回训练中心"]'
    ) as HTMLElement;
    expect(errorBackBtn).not.toBeNull();
    fireEvent.click(errorBackBtn);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('displays ENDPOINT badge in chat and keeps send disabled for empty/whitespace drafts', async () => {
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockResolvedValue({
      ...baseDefinition,
      timepoint: 'ENDPOINT',
      dayNumber: 7,
    });

    renderPlayer({ timepoint: 'ENDPOINT' });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });

    expect(screen.queryByText('终点情景任务')).toBeNull();
    expect(screen.queryByText('第 7 天')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));
    expect(screen.getByText(/终点情景任务/)).toBeDefined();
    expect(screen.getByText(/第 7 天/)).toBeDefined();

    const turn1Input = screen.getByLabelText('第一轮回复');
    inputMdElement(turn1Input, '   ');
    expect(
      document.querySelector('md-filled-icon-button[aria-label="发送第一轮回复"]')
    ).toBeNull();
    expect(
      document.querySelector('md-icon-button[aria-label="发送第一轮回复"][disabled]')
    ).not.toBeNull();
  });

  it('recovers cleanly when submitBehavioralTask fails', async () => {
    vi.mocked(intakeApi.submitBehavioralTask).mockRejectedValueOnce(new Error('提交失败'));

    renderPlayer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));

    inputMdElement(screen.getByLabelText('第一轮回复'), '第一轮内容');
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="发送第一轮回复"]') as HTMLElement
    );

    const turn2Input = await screen.findByLabelText('第二轮回复');
    inputMdElement(turn2Input, '第二轮内容');
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="提交任务"]') as HTMLElement
    );

    await waitFor(() => {
      expect(screen.getByText('提交失败')).toBeDefined();
    });
    expect((screen.getByLabelText('第二轮回复') as unknown as HTMLInputElement).value).toBe(
      '第二轮内容'
    );
  });

  it('shows blocking overlay while Turn 1 submit is pending, undims on reject, and retries via snackbar', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstAttempt = new Promise<BehavioralTaskDefinitionResponseDto>((_resolve, reject) => {
      rejectFirst = reject;
    });
    vi.mocked(intakeApi.submitBehavioralTaskTurn1)
      .mockReturnValueOnce(firstAttempt)
      .mockResolvedValueOnce({
        ...revealedTurn1Response,
        submission: {
          taskId: 101,
          blindToken: 'BLIND-001',
          timepoint: 'BASELINE',
          scenarioCode: baseDefinition.scenarioCode,
          turn1UserText: '第一轮内容',
          turn1NpcReply: revealedTurn1Response.turn1FixedNpcReply ?? '',
          turn2UserText: '',
          turn2NpcReply: '',
          status: 'TURN1_SUBMITTED',
          submittedAt: '',
        },
      });

    renderPlayer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));
    inputMdElement(screen.getByLabelText('第一轮回复'), '第一轮内容');
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="发送第一轮回复"]') as HTMLElement
    );

    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

    rejectFirst(new Error('网络超时'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('网络超时')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => {
      expect(intakeApi.submitBehavioralTaskTurn1).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText('第二轮回复')).toBeDefined();
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });

  it('shows blocking overlay while Turn 2 submit is pending, undims on reject, and retries via snackbar', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstAttempt = new Promise<any>((_resolve, reject) => {
      rejectFirst = reject;
    });
    vi.mocked(intakeApi.submitBehavioralTask)
      .mockReturnValueOnce(firstAttempt)
      .mockResolvedValueOnce({
        taskId: 101,
        blindToken: 'BLIND-001',
        timepoint: 'BASELINE',
        scenarioCode: baseDefinition.scenarioCode,
        turn1UserText: '第一轮内容',
        turn1NpcReply: revealedTurn1Response.turn1FixedNpcReply ?? '',
        turn2UserText: '第二轮内容',
        turn2NpcReply: revealedTurn1Response.turn2ClosingNpcReply ?? '',
        status: 'SUBMITTED',
        submittedAt: '2026-12-21T12:00:00Z',
      });

    renderPlayer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));
    inputMdElement(screen.getByLabelText('第一轮回复'), '第一轮内容');
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="发送第一轮回复"]') as HTMLElement
    );

    const turn2Input = await screen.findByLabelText('第二轮回复');
    inputMdElement(turn2Input, '第二轮内容');
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="提交任务"]') as HTMLElement
    );

    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

    rejectFirst(new Error('服务暂时不可用'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('服务暂时不可用')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => {
      expect(intakeApi.submitBehavioralTask).toHaveBeenCalledTimes(2);
      expect(screen.getByText('情景沟通任务已提交')).toBeDefined();
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });

  it('clamps draft to maxLength 1000 and ignores Enter during IME composition', async () => {
    renderPlayer();
    fireEvent.click(await screen.findByRole('button', { name: /开始任务/ }));

    const field = screen.getByLabelText('第一轮回复') as HTMLElement & { value: string };
    expect(field.tagName.toLowerCase()).toBe('md-outlined-text-field');
    expect(field.getAttribute('maxlength')).toBe('1000');

    inputMdElement(field, 'x'.repeat(1150));
    expect(field.value).toHaveLength(1000);

    const composingEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
    Object.defineProperty(composingEvent, 'isComposing', { value: true });
    fireEvent(field, composingEvent);
    expect(intakeApi.submitBehavioralTaskTurn1).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => {
      expect(intakeApi.submitBehavioralTaskTurn1).toHaveBeenCalledWith('BASELINE', {
        turn1UserText: 'x'.repeat(1000),
      });
    });
  });
});
