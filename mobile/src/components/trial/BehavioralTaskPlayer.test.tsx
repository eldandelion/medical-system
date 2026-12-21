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
      submitBehavioralTask: vi.fn(),
    },
  };
});

const baseDefinition: BehavioralTaskDefinitionResponseDto = {
  timepoint: 'BASELINE',
  dayNumber: 1,
  scenarioCode: 'TRANSFER_BASELINE_CLUB_INQUIRY',
  title: '社团招新现场主动沟通',
  prompt: '在热闹的社团招新现场，你想了解活动时间并表达报名意愿。',
  turn1FixedNpcReply: '你好！我们每周三晚上七点有见面会，你最感兴趣哪类活动呢？',
  turn2ClosingNpcReply: '太好了，那我先把你的联系方式记下来，周三见！',
  rubric: {
    totalMax: 4,
    criteria: [
      { id: 'c1', name: '主动清晰表达来意与自身需要', description: 'desc', maxScore: 2, levels: [] },
      { id: 'c2', name: '平等从容语气与正向互动推进', description: 'desc', maxScore: 2, levels: [] },
    ],
  },
  submitted: false,
  submission: null,
};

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
    vi.mocked(intakeApi.submitBehavioralTask).mockResolvedValue({
      taskId: 101,
      blindToken: 'BLIND-001',
      timepoint: 'BASELINE',
      scenarioCode: baseDefinition.scenarioCode,
      turn1UserText: '你好，我想了解一下这个社团平时什么时候活动。',
      turn1NpcReply: baseDefinition.turn1FixedNpcReply,
      turn2UserText: '我对口语交流小组很感兴趣，方便加我报名吗？',
      turn2NpcReply: baseDefinition.turn2ClosingNpcReply,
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
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText(baseDefinition.turn1FixedNpcReply)).toBeNull();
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
      expect(screen.getByRole('textbox', { name: '第一轮回复' })).toBeDefined();
    });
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

  it('completes the 2-turn chat, shows closing NPC reply and callout, then fires onComplete on 完成任务', async () => {
    const onComplete = vi.fn();
    renderPlayer({ onComplete });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /开始任务/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /开始任务/ }));

    // Turn 1
    const turn1Input = screen.getByRole('textbox', { name: '第一轮回复' });
    fireEvent.change(turn1Input, {
      target: { value: '你好，我想了解一下这个社团平时什么时候活动。' },
    });
    const sendTurn1Btn = document.querySelector(
      'md-filled-icon-button[aria-label="发送第一轮回复"]'
    ) as HTMLElement;
    expect(sendTurn1Btn).not.toBeNull();
    fireEvent.click(sendTurn1Btn);

    await waitFor(() => {
      expect(screen.getByText(baseDefinition.turn1FixedNpcReply)).toBeDefined();
    });
    expect(screen.getByText('你好，我想了解一下这个社团平时什么时候活动。')).toBeDefined();

    // Turn 2
    const turn2Input = screen.getByRole('textbox', { name: '第二轮回复' });
    fireEvent.change(turn2Input, {
      target: { value: '我对口语交流小组很感兴趣，方便加我报名吗？' },
    });
    const submitBtn = document.querySelector(
      'md-filled-icon-button[aria-label="提交任务"]'
    ) as HTMLElement;
    expect(submitBtn).not.toBeNull();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(intakeApi.submitBehavioralTask).toHaveBeenCalledWith(
        'BASELINE',
        '你好，我想了解一下这个社团平时什么时候活动。',
        '我对口语交流小组很感兴趣，方便加我报名吗？'
      );
    });

    // Closing reply and completion callout remain visible; onComplete waits for button
    expect(screen.getByText(baseDefinition.turn2ClosingNpcReply)).toBeDefined();
    expect(screen.getByText('情景沟通任务已提交')).toBeDefined();
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /完成任务/ }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /查看记录/ })).toBeDefined();
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows 查看记录 on overview and read-only transcript in chat when already submitted', async () => {
    vi.mocked(intakeApi.getBehavioralTaskDefinition).mockResolvedValue({
      ...baseDefinition,
      submitted: true,
      submission: {
        taskId: 55,
        blindToken: 'BLIND-055',
        timepoint: 'BASELINE',
        scenarioCode: baseDefinition.scenarioCode,
        turn1UserText: '第一轮已提交内容',
        turn1NpcReply: baseDefinition.turn1FixedNpcReply,
        turn2UserText: '第二轮已提交内容',
        turn2NpcReply: baseDefinition.turn2ClosingNpcReply,
        status: 'SUBMITTED',
        submittedAt: '2026-12-21T10:00:00Z',
      },
    });

    renderPlayer();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /查看记录/ })).toBeDefined();
    });
    fireEvent.click(screen.getByRole('button', { name: /查看记录/ }));

    await waitFor(() => {
      expect(screen.getByText('第一轮已提交内容')).toBeDefined();
      expect(screen.getByText('第二轮已提交内容')).toBeDefined();
      expect(screen.getByText(baseDefinition.turn2ClosingNpcReply)).toBeDefined();
    });
    expect(screen.queryByRole('textbox')).toBeNull();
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

    const turn1Input = screen.getByRole('textbox', { name: '第一轮回复' });
    fireEvent.change(turn1Input, { target: { value: '   ' } });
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

    fireEvent.change(screen.getByRole('textbox', { name: '第一轮回复' }), {
      target: { value: '第一轮内容' },
    });
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="发送第一轮回复"]') as HTMLElement
    );

    const turn2Input = await screen.findByRole('textbox', { name: '第二轮回复' });
    fireEvent.change(turn2Input, { target: { value: '第二轮内容' } });
    fireEvent.click(
      document.querySelector('md-filled-icon-button[aria-label="提交任务"]') as HTMLElement
    );

    await waitFor(() => {
      expect(screen.getByText('提交失败')).toBeDefined();
    });
    expect((screen.getByRole('textbox', { name: '第二轮回复' }) as HTMLInputElement).value).toBe(
      '第二轮内容'
    );
  });
});
