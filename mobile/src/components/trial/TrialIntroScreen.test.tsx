import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { TrialIntroScreen } from './TrialIntroScreen';
import type { TrialTimelinePracticeSlotDto } from '../../api/intakeApi';

const baseSlot: TrialTimelinePracticeSlotDto = {
  dayNumber: 2,
  practiceNumber: 1,
  theme: '主动沟通',
  scenarioTitle: '课堂讨论主动加入陌生小组',
  scenarioContext: '下课前的分组讨论刚刚开始，你还不认识同组同学，希望自然地加入对话。',
  fixedChecklist: [
    '先做一次简单的眼神接触或点头示意',
    '用一句简短的开场白表达想加入的意愿',
  ],
  unlocked: true,
  session: null,
};

describe('TrialIntroScreen', () => {
  it('renders simplified overview without chips, card wrappers, border-b header, checkboxes, or native inputs', () => {
    const { container } = render(
      <TrialIntroScreen
        slot={baseSlot}
        onStart={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText('练习前说明')).toBeDefined();

    const header = container.querySelector('header');
    expect(header).not.toBeNull();
    expect(header?.className).not.toContain('border-b');
    expect(header?.className).toContain('bg-transparent');

    const topicSection = screen.getByLabelText('本次练习主题');
    expect(topicSection.className).not.toContain('bg-[var(--md-sys-color-surface-container-low)]');
    expect(within(topicSection).queryByText('第 2 天')).toBeNull();
    expect(within(topicSection).queryByText('主动沟通')).toBeNull();
    const title = within(topicSection).getByText('课堂讨论主动加入陌生小组');
    expect(title.className).toContain('text-3xl');
    expect(title.className).toContain('font-[family-name:var(--md-ref-typeface-brand)]');
    expect(
      within(topicSection).getByText('下课前的分组讨论刚刚开始，你还不认识同组同学，希望自然地加入对话。')
    ).toBeDefined();

    const checklistSection = screen.getByLabelText('固定自我核对清单');
    expect(checklistSection.className).not.toContain('bg-[var(--md-sys-color-surface-container-low)]');
    expect(within(checklistSection).getByText('固定自我核对清单')).toBeDefined();
    expect(within(checklistSection).getByText('先做一次简单的眼神接触或点头示意')).toBeDefined();
    expect(within(checklistSection).getByText('用一句简短的开场白表达想加入的意愿')).toBeDefined();
    expect(checklistSection.querySelectorAll('.material-symbols-outlined').length).toBe(2);

    const footer = container.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(within(footer as HTMLElement).getByText('进入练习')).toBeDefined();

    expect(container.querySelectorAll('md-checkbox').length).toBe(0);
    expect(container.querySelectorAll('input, select, textarea').length).toBe(0);
  });

  it('falls back to slot.session.controlScript when top-level context and checklist are omitted', () => {
    const slotWithScriptFallback: TrialTimelinePracticeSlotDto = {
      dayNumber: 4,
      practiceNumber: 2,
      theme: '表达需要',
      scenarioTitle: '向合租室友明确表达具体需要',
      unlocked: true,
      session: {
        id: 22,
        studyCode: 'STUDY-001',
        trialArm: 'CONTROL',
        trialDay: 4,
        practiceNumber: 2,
        sessionDate: '2026-12-18',
        scenarioTitle: '向合租室友明确表达具体需要',
        state: 'PAUSED',
        transcript: [],
        coachingHistory: [],
        repracticeCount: 0,
        activeSeconds: 45,
        technicalIssueSeconds: 0,
        hadTechnicalIssue: false,
        controlScript: {
          dayNumber: 4,
          practiceNumber: 2,
          theme: '表达需要',
          title: '向合租室友明确表达具体需要',
          scenarioContext: '室友连续几天深夜外放视频，影响你休息。',
          fixedPrompt: '试着用“我”开头表达你的感受和具体请求。',
          npcTurns: [],
          presetReplyOptions: [],
          fixedChecklist: [
            '说明具体发生的事实而非指责',
            '提出清晰可行的协商方案',
          ],
          repracticeSteps: [],
        },
        createdAt: '2026-12-18T10:00:00',
        updatedAt: '2026-12-18T10:05:00',
      },
    };

    render(
      <TrialIntroScreen
        slot={slotWithScriptFallback}
        isResuming
        onStart={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText('室友连续几天深夜外放视频，影响你休息。')).toBeDefined();
    expect(screen.getByText('说明具体发生的事实而非指责')).toBeDefined();
    expect(screen.getByText('提出清晰可行的协商方案')).toBeDefined();
  });

  it('omits the checklist section when no checklist items exist', () => {
    const emptySlot: TrialTimelinePracticeSlotDto = {
      dayNumber: 6,
      practiceNumber: 3,
      theme: '处理分歧',
      scenarioTitle: '与同学礼貌讨论不同意见',
      unlocked: true,
      session: null,
    };

    render(
      <TrialIntroScreen
        slot={emptySlot}
        onStart={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(screen.queryByLabelText('固定自我核对清单')).toBeNull();
  });

  it('calls onBack when clicking arrow_back and calls onStart when clicking 进入练习', () => {
    const onStart = vi.fn();
    const onBack = vi.fn();

    render(
      <TrialIntroScreen
        slot={baseSlot}
        onStart={onStart}
        onBack={onBack}
      />
    );

    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(onBack).toHaveBeenCalledTimes(1);

    const startBtn = screen.getByText('进入练习').closest('md-filled-button');
    expect(startBtn).not.toBeNull();
    fireEvent.click(startBtn as HTMLElement);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('shows 继续练习 label when isResuming is true', () => {
    const onStart = vi.fn();

    render(
      <TrialIntroScreen
        slot={baseSlot}
        isResuming
        onStart={onStart}
        onBack={vi.fn()}
      />
    );

    const resumeBtn = screen.getByText('继续练习').closest('md-filled-button');
    expect(resumeBtn).not.toBeNull();
    expect(screen.queryByText('进入练习')).toBeNull();
    fireEvent.click(resumeBtn as HTMLElement);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('shows 进入中... and disables CTA and back button while starting is true', () => {
    render(
      <TrialIntroScreen
        slot={baseSlot}
        starting
        onStart={vi.fn()}
        onBack={vi.fn()}
      />
    );

    const ctaBtn = screen.getByText('进入中...').closest('md-filled-button');
    expect(ctaBtn).not.toBeNull();
    expect(ctaBtn?.hasAttribute('disabled')).toBe(true);

    const backBtn = screen.getByLabelText('返回训练中心');
    expect(backBtn.hasAttribute('disabled')).toBe(true);
  });

  it('renders reading intro for readingSlot without checklist and with 开始阅读 / 继续阅读 CTA', () => {
    const readingSlot: TrialTimelinePracticeSlotDto = {
      dayNumber: 2,
      practiceNumber: 1,
      theme: '静态阅读',
      scenarioTitle: '第 1 次阅读：认识社交焦虑',
      unlocked: true,
      session: null,
      readingSlot: {
        taskCode: 'READ_D2_P1',
        title: '第 1 次阅读：认识社交焦虑',
        pageNumbers: [1, 2, 3],
        instructions: '请按顺序静心阅读各页内容。',
        plannedMinutes: 30,
        materialVersion: 'STATIC_v1',
        displayNotice: '本材料仅供科普阅读，不构成医疗诊断。',
        activeDialogue: false,
        postForm: 'POST_SESSION',
        pages: [],
      },
    };

    const { rerender } = render(
      <TrialIntroScreen slot={readingSlot} onStart={vi.fn()} onBack={vi.fn()} />
    );

    expect(screen.getByText('阅读前说明')).toBeDefined();
    expect(screen.getByText('本材料仅供科普阅读，不构成医疗诊断。')).toBeDefined();
    expect(screen.getByText(/第 1–3 页/)).toBeDefined();
    expect(screen.getByText(/约 30 分钟/)).toBeDefined();
    expect(screen.queryByLabelText('固定自我核对清单')).toBeNull();
    expect(screen.getByText('开始阅读')).toBeDefined();

    rerender(
      <TrialIntroScreen slot={readingSlot} isResuming onStart={vi.fn()} onBack={vi.fn()} />
    );
    expect(screen.getByText('继续阅读')).toBeDefined();
  });
});
