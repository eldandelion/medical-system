import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  MistReportCard,
  parseMistReport,
  resolvePostSessionNextPhase,
  TrialNextStepScreen,
  TrialPostBurdenScreen,
  TrialPostMoodScreen,
  TrialPostSessionSurveyScreen,
  TrialSessionPhase,
  TrialSuccessScreen,
} from './TrialPostSessionFlow';
import { intakeApi } from '../../api/intakeApi';
import { SnackbarProvider } from '../../contexts/SnackbarContext';

describe('resolvePostSessionNextPhase', () => {
  it('returns post_mood when postMood is null or undefined', () => {
    expect(resolvePostSessionNextPhase({ postMood: null, postBurden: null }, false)).toBe('post_mood');
    expect(resolvePostSessionNextPhase({ postMood: undefined, postBurden: 2 }, true)).toBe('post_mood');
  });

  it('returns post_burden when postMood is set but postBurden is missing', () => {
    expect(resolvePostSessionNextPhase({ postMood: 0, postBurden: null }, false)).toBe('post_burden');
    expect(resolvePostSessionNextPhase({ postMood: 6, postBurden: undefined }, true)).toBe('post_burden');
  });

  it('returns post_check when mood and burden are set but postCheckCompleted is false', () => {
    expect(resolvePostSessionNextPhase({ postMood: 5, postBurden: 2 }, false)).toBe('post_check');
  });

  it('returns null when mood, burden, and postCheckCompleted are all complete', () => {
    expect(resolvePostSessionNextPhase({ postMood: 0, postBurden: 1 }, true)).toBeNull();
  });
});

describe('parseMistReport', () => {
  it('returns null for null, undefined, or primitive values', () => {
    expect(parseMistReport(null)).toBeNull();
    expect(parseMistReport(undefined)).toBeNull();
    expect(parseMistReport('invalid')).toBeNull();
    expect(parseMistReport(42)).toBeNull();
  });

  it('parses array-shaped report items with strengths_01..03 and dimensions', () => {
    const parsed = parseMistReport([
      {
        strengths_01: '开场礼貌自然',
        strengths_02: '  能表达具体需求  ',
        strengths_03: '',
      },
      {
        dimension: '非暴力沟通与情绪控制',
        score: 8,
        justification: '语气平和',
        suggestion: '继续保持',
      },
      {
        dimension: '解决方案的可执行性',
        score: '7',
      },
    ]);

    expect(parsed).toEqual({
      strengths: ['开场礼貌自然', '能表达具体需求'],
      dimensions: [
        {
          dimension: '非暴力沟通与情绪控制',
          score: 8,
          justification: '语气平和',
          suggestion: '继续保持',
        },
        {
          dimension: '解决方案的可执行性',
          score: 7,
          justification: undefined,
          suggestion: undefined,
        },
      ],
    });
  });

  it('parses { items: [...] } report shape with separate strengths and dimension objects', () => {
    const parsed = parseMistReport({
      items: [
        { strengths_01: '主动确认时间', strengths_02: '语气友好' },
        {
          dimension: '清晰表达',
          justification: '目标说明清楚',
          suggestion: '可补充下一步约定',
          score: 9,
        },
      ],
    });

    expect(parsed).toEqual({
      strengths: ['主动确认时间', '语气友好'],
      dimensions: [
        {
          dimension: '清晰表达',
          score: 9,
          justification: '目标说明清楚',
          suggestion: '可补充下一步约定',
        },
      ],
    });
  });

  it('returns null for empty wrapped items array, empty object, or whitespace-only summary', () => {
    expect(parseMistReport({ items: [] })).toBeNull();
    expect(parseMistReport({})).toBeNull();
    expect(parseMistReport({ summary: '   ' })).toBeNull();
  });

  it('parses { items: [...] } report shape', () => {
    const parsed = parseMistReport({
      items: [
        { strengths_01: '主动确认时间', dimension: '清晰表达', score: 9 },
      ],
    });

    expect(parsed).toEqual({
      strengths: ['主动确认时间'],
      dimensions: [
        {
          dimension: '清晰表达',
          score: 9,
          justification: undefined,
          suggestion: undefined,
        },
      ],
    });
  });

  it('parses object-shaped report with summary, overall_score, strengths, and dimensions', () => {
    const parsed = parseMistReport({
      summary: '整体沟通清晰且有礼貌',
      overall_score: 86,
      strengths_01: '先肯定对方感受',
      strengths: ['提出可执行方案'],
      dimensions: [
        {
          dimension: '倾听与共情',
          score: 9,
          justification: '复述准确',
          suggestion: '可补充时间约定',
        },
      ],
    });

    expect(parsed).toEqual({
      strengths: ['先肯定对方感受', '提出可执行方案'],
      dimensions: [
        {
          dimension: '倾听与共情',
          score: 9,
          justification: '复述准确',
          suggestion: '可补充时间约定',
        },
      ],
      summary: '整体沟通清晰且有礼貌',
      overallScore: 86,
    });
  });

  it('guards NaN/non-finite scores and clamps out-of-range scores to 0..10', () => {
    const parsed = parseMistReport({
      dimensions: [
        { dimension: '非有限数', score: 'not-a-number' },
        { dimension: '无穷大', score: Infinity },
        { dimension: '负分', score: -4 },
        { dimension: '超上限', score: 25 },
      ],
    });

    expect(parsed?.dimensions).toEqual([
      { dimension: '非有限数', score: 0, justification: undefined, suggestion: undefined },
      { dimension: '无穷大', score: 0, justification: undefined, suggestion: undefined },
      { dimension: '负分', score: 0, justification: undefined, suggestion: undefined },
      { dimension: '超上限', score: 10, justification: undefined, suggestion: undefined },
    ]);
  });
});

describe('MistReportCard', () => {
  it('renders report header, overall score, summary, strengths, and dimension scores with MD3 progress', () => {
    const { container } = render(
      <MistReportCard
        report={{
          overallScore: 88,
          summary: '整体表现稳定，共情表达自然。',
          strengths: ['开场语气友好', '重点诉求明确'],
          dimensions: [
            {
              dimension: '共情回应',
              score: 8,
              justification: '能及时承接对方情绪',
              suggestion: '可以再具体确认期望时间',
            },
          ],
        }}
      />
    );

    expect(screen.getByText('练习复盘报告')).toBeDefined();
    expect(screen.getByText('综合 88 分')).toBeDefined();
    expect(screen.getByText('整体表现稳定，共情表达自然。')).toBeDefined();
    expect(screen.getByText('本次表现亮点')).toBeDefined();
    expect(screen.getByText('开场语气友好')).toBeDefined();
    expect(screen.getByText('重点诉求明确')).toBeDefined();
    expect(screen.getByText('四维能力评估（0–10 分）')).toBeDefined();
    expect(screen.getByText('共情回应')).toBeDefined();
    expect(screen.getByText('8 / 10')).toBeDefined();
    expect(screen.getByText('评价：能及时承接对方情绪')).toBeDefined();
    expect(screen.getByText('建议：可以再具体确认期望时间')).toBeDefined();

    const progress = container.querySelector('md-linear-progress');
    expect(progress).not.toBeNull();
    expect(progress?.getAttribute('value')).toBe('8');
    expect(progress?.getAttribute('max')).toBe('10');
    expect(container.querySelectorAll('[class*="border"], [class*="divide-"]')).toHaveLength(0);
  });

  it('omits optional sections when strengths, dimensions, summary, and overallScore are absent', () => {
    const { container } = render(
      <MistReportCard report={{ strengths: [], dimensions: [] }} />
    );

    expect(screen.getByText('练习复盘报告')).toBeDefined();
    expect(screen.queryByText(/综合 .* 分/)).toBeNull();
    expect(screen.queryByText('本次表现亮点')).toBeNull();
    expect(screen.queryByText('四维能力评估（0–10 分）')).toBeNull();
    expect(container.querySelector('md-linear-progress')).toBeNull();
  });

  it('renders dimensions with duplicate names without React duplicate key warnings', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(
        <MistReportCard
          report={{
            strengths: [],
            dimensions: [
              { dimension: '共情回应', score: 7 },
              { dimension: '共情回应', score: 9 },
            ],
          }}
        />
      );
      expect(screen.getAllByText('共情回应')).toHaveLength(2);
      const duplicateKeyWarnings = errorSpy.mock.calls.filter((call) =>
        call.some((arg) => typeof arg === 'string' && arg.includes('same key'))
      );
      expect(duplicateKeyWarnings).toHaveLength(0);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('TrialSuccessScreen', () => {
  it('centers the hero vertically when no children are provided and triggers onContinue', () => {
    const onContinue = vi.fn();
    const phases: TrialSessionPhase[] = [
      'chat',
      'success',
      'post_mood',
      'post_burden',
      'post_check',
      'next_step',
    ];
    expect(phases).toHaveLength(6);

    const { container } = render(
      <TrialSuccessScreen
        title="练习已完成！"
        subtitle="第 2 天 MIST 对话练习"
        description="您已完成本轮沟通训练。"
        continueLabel="查看复盘与继续"
        onContinue={onContinue}
      />
    );

    const icon = container.querySelector('md-icon');
    expect(icon?.textContent?.trim()).toBe('task_alt');
    expect(icon?.parentElement?.className).not.toContain('animate-bounce');
    expect(screen.getByRole('heading', { level: 2, name: '练习已完成！' })).toBeDefined();
    expect(screen.getByText('第 2 天 MIST 对话练习')).toBeDefined();
    expect(screen.getByText('您已完成本轮沟通训练。')).toBeDefined();

    const centerWrapper = screen.getByRole('heading', { level: 2 }).parentElement!;
    expect(centerWrapper.className).toContain('my-auto');
    const scrollArea = centerWrapper.parentElement!;
    expect(scrollArea.className).toContain('overflow-y-auto');
    expect(scrollArea.className).not.toContain('justify-center');

    const continueBtn = screen.getByText('查看复盘与继续');
    expect(continueBtn.closest('md-filled-button')?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(continueBtn);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('centers children vertically and uses default continue label with trailing arrow icon', () => {
    const onContinue = vi.fn();
    render(
      <TrialSuccessScreen title="练习已完成！" onContinue={onContinue}>
        <MistReportCard
          report={{
            overallScore: 90,
            strengths: ['条理清晰'],
            dimensions: [],
          }}
        />
      </TrialSuccessScreen>
    );

    const centerWrapper = screen.getByRole('heading', { level: 2 }).parentElement!;
    expect(centerWrapper.className).toContain('my-auto');
    const scrollArea = centerWrapper.parentElement!;
    expect(scrollArea.className).toContain('overflow-y-auto');
    expect(scrollArea.className).not.toContain('justify-center');
    expect(screen.getByText('练习复盘报告')).toBeDefined();
    expect(screen.getByText('条理清晰')).toBeDefined();

    const continueBtn = screen.getByText('继续');
    expect(continueBtn.closest('md-filled-button')?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(continueBtn);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('does not render attempt label even when attemptNumber is provided', () => {
    const { rerender } = render(
      <TrialSuccessScreen title="练习已完成！" attemptNumber={2} onContinue={vi.fn()} />
    );
    expect(screen.queryByText(/第 .* 次尝试/)).toBeNull();

    rerender(
      <TrialSuccessScreen title="练习已完成！" attemptNumber={1} onContinue={vi.fn()} />
    );
    expect(screen.queryByText(/第 .* 次尝试/)).toBeNull();

    rerender(
      <TrialSuccessScreen title="练习已完成！" onContinue={vi.fn()} />
    );
    expect(screen.queryByText(/第 .* 次尝试/)).toBeNull();
  });
});

describe('TrialPostMoodScreen', () => {
  it('renders only the mood metric without header or exit button when onCancel is omitted', () => {
    const onPostMoodChange = vi.fn();
    const onSaveAndContinue = vi.fn();

    const { container } = render(
      <TrialPostMoodScreen
        trialDay={4}
        postMood={7}
        onPostMoodChange={onPostMoodChange}
        onSaveAndContinue={onSaveAndContinue}
      />
    );

    expect(screen.getByRole('heading', { level: 2, name: '记录练习后感受' })).toBeDefined();
    expect(screen.getByText(/第 4 天/)).toBeDefined();
    expect(screen.getByText('练习后心情评分（0–10）')).toBeDefined();
    const scoreValueEl = screen.getByText('7');
    expect(scoreValueEl.className).toContain('text-5xl');
    expect(scoreValueEl.className).toContain('text-[var(--md-sys-color-tertiary)]');
    expect(screen.getByText('/ 10 分')).toBeDefined();
    expect(screen.getByText('0 = 很差')).toBeDefined();
    expect(screen.getByText('10 = 很好')).toBeDefined();

    // Must NOT render burden metric, post-check trigger, header, or back button
    expect(screen.queryByText(/主观心理负担/)).toBeNull();
    expect(screen.queryByText(/填写干预后即时体验评估/)).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);

    const slider = container.querySelector('md-slider') as (HTMLElement & { value?: number }) | null;
    expect(slider).not.toBeNull();
    expect(slider?.parentElement?.className).toContain('bg-transparent');
    expect(slider?.getAttribute('aria-label')).toBe('练习后心情评分');
    expect(slider?.getAttribute('min')).toBe('0');
    expect(slider?.getAttribute('max')).toBe('10');
    expect(slider?.getAttribute('step')).toBe('1');
    expect(slider?.getAttribute('value')).toBe('7');
    expect(slider?.hasAttribute('labeled')).toBe(true);
    expect(slider?.hasAttribute('ticks')).toBe(true);

    slider!.value = 9;
    fireEvent(slider!, new Event('input', { bubbles: true, composed: true }));
    expect(onPostMoodChange).toHaveBeenLastCalledWith(9);

    slider!.value = 3;
    fireEvent(slider!, new Event('change', { bubbles: true, composed: true }));
    expect(onPostMoodChange).toHaveBeenLastCalledWith(3);

    const saveBtn = screen.getByText('保存并继续');
    expect(saveBtn.closest('md-filled-button')?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(saveBtn);
    expect(onSaveAndContinue).toHaveBeenCalledTimes(1);
  });

  it('disables the save button and shows saving text when saving is true', () => {
    render(
      <TrialPostMoodScreen
        trialDay={2}
        postMood={5}
        onPostMoodChange={vi.fn()}
        saving={true}
        onSaveAndContinue={vi.fn()}
      />
    );

    const saveBtn = screen.getByText('保存中...').closest('md-filled-button');
    expect(saveBtn).not.toBeNull();
    expect(saveBtn?.hasAttribute('disabled')).toBe(true);
  });

  it('renders an arrow_back header button when onCancel is provided and disables it while saving', () => {
    const onCancel = vi.fn();
    const { container, rerender } = render(
      <TrialPostMoodScreen
        trialDay={2}
        postMood={5}
        onPostMoodChange={vi.fn()}
        onSaveAndContinue={vi.fn()}
        onCancel={onCancel}
      />
    );

    expect(container.querySelector('header')).not.toBeNull();
    const backBtn = screen.getByLabelText('返回训练中心').closest('md-icon-button');
    expect(backBtn).not.toBeNull();
    expect(backBtn?.textContent?.trim()).toBe('arrow_back');
    expect(backBtn?.hasAttribute('disabled')).toBe(false);
    fireEvent.click(backBtn!);
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <TrialPostMoodScreen
        trialDay={2}
        postMood={5}
        onPostMoodChange={vi.fn()}
        saving={true}
        onSaveAndContinue={vi.fn()}
        onCancel={onCancel}
      />
    );
    expect(
      screen.getByLabelText('返回训练中心').closest('md-icon-button')?.hasAttribute('disabled')
    ).toBe(true);
  });
});

describe('TrialPostBurdenScreen', () => {
  it('renders only the burden metric without header or exit button when onCancel is omitted', () => {
    const onPostBurdenChange = vi.fn();
    const onSaveAndContinue = vi.fn();

    const { container } = render(
      <TrialPostBurdenScreen
        trialDay={4}
        postBurden={2}
        onPostBurdenChange={onPostBurdenChange}
        onSaveAndContinue={onSaveAndContinue}
      />
    );

    expect(screen.getByRole('heading', { level: 2, name: '记录练习后感受' })).toBeDefined();
    expect(screen.getByText(/第 4 天/)).toBeDefined();
    expect(screen.getByText('主观心理负担（1–5）')).toBeDefined();
    const scoreValueEl = screen.getByText('2');
    expect(scoreValueEl.className).toContain('text-5xl');
    expect(scoreValueEl.className).toContain('text-[var(--md-sys-color-tertiary)]');
    expect(screen.getByText('/ 5 分')).toBeDefined();
    expect(screen.getByText('1 = 几乎无负担')).toBeDefined();
    expect(screen.getByText('5 = 负担很重')).toBeDefined();

    // Must NOT render mood metric, post-check trigger, header, or back button
    expect(screen.queryByText(/练习后心情评分/)).toBeNull();
    expect(screen.queryByText(/填写干预后即时体验评估/)).toBeNull();
    expect(screen.queryByText('返回训练中心')).toBeNull();
    expect(container.querySelector('header')).toBeNull();
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);

    const slider = container.querySelector('md-slider') as (HTMLElement & { value?: number }) | null;
    expect(slider).not.toBeNull();
    expect(slider?.parentElement?.className).toContain('bg-transparent');
    expect(slider?.getAttribute('aria-label')).toBe('主观心理负担');
    expect(slider?.getAttribute('min')).toBe('1');
    expect(slider?.getAttribute('max')).toBe('5');
    expect(slider?.getAttribute('step')).toBe('1');
    expect(slider?.getAttribute('value')).toBe('2');
    expect(slider?.hasAttribute('labeled')).toBe(true);
    expect(slider?.hasAttribute('ticks')).toBe(true);

    slider!.value = 4;
    fireEvent(slider!, new Event('input', { bubbles: true, composed: true }));
    expect(onPostBurdenChange).toHaveBeenLastCalledWith(4);

    slider!.value = 1;
    fireEvent(slider!, new Event('change', { bubbles: true, composed: true }));
    expect(onPostBurdenChange).toHaveBeenLastCalledWith(1);

    const saveBtn = screen.getByText('保存并继续');
    expect(saveBtn.closest('md-filled-button')?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(saveBtn);
    expect(onSaveAndContinue).toHaveBeenCalledTimes(1);
  });

  it('disables the save button and shows saving text when saving is true', () => {
    render(
      <TrialPostBurdenScreen
        trialDay={2}
        postBurden={3}
        onPostBurdenChange={vi.fn()}
        saving={true}
        onSaveAndContinue={vi.fn()}
      />
    );

    const saveBtn = screen.getByText('保存中...').closest('md-filled-button');
    expect(saveBtn).not.toBeNull();
    expect(saveBtn?.hasAttribute('disabled')).toBe(true);
  });

  it('renders an arrow_back header button when onCancel is provided and disables it while saving', () => {
    const onCancel = vi.fn();
    const { container, rerender } = render(
      <TrialPostBurdenScreen
        trialDay={2}
        postBurden={3}
        onPostBurdenChange={vi.fn()}
        onSaveAndContinue={vi.fn()}
        onCancel={onCancel}
      />
    );

    expect(container.querySelector('header')).not.toBeNull();
    const backBtn = screen.getByLabelText('返回训练中心').closest('md-icon-button');
    expect(backBtn).not.toBeNull();
    expect(backBtn?.textContent?.trim()).toBe('arrow_back');
    expect(backBtn?.hasAttribute('disabled')).toBe(false);
    fireEvent.click(backBtn!);
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <TrialPostBurdenScreen
        trialDay={2}
        postBurden={3}
        onPostBurdenChange={vi.fn()}
        saving={true}
        onSaveAndContinue={vi.fn()}
        onCancel={onCancel}
      />
    );
    expect(
      screen.getByLabelText('返回训练中心').closest('md-icon-button')?.hasAttribute('disabled')
    ).toBe(true);
  });
});

describe('TrialNextStepScreen', () => {
  it('renders steps, MD3 textarea without native form elements, and triggers actions', () => {
    const onRepracticeNoteChange = vi.fn();
    const onRepractice = vi.fn();
    const onFinish = vi.fn();

    const { container } = render(
      <TrialNextStepScreen
        title="难点巩固再练"
        description="可以针对薄弱环节再练一次，或返回训练中心。"
        ariaLabel="下一步行动"
        repracticeCount={2}
        repracticeSteps={[
          { step: 1, instruction: '深呼吸并回顾刚才的目标句型' },
          { step: 2, instruction: '用平和的语气再次表达具体诉求' },
        ]}
        repracticeNote="先肯定对方再说明需求"
        noteLabel="再练一句试试（可选记录）"
        notePlaceholder="试着根据复盘建议重新组织一句话..."
        onRepracticeNoteChange={onRepracticeNoteChange}
        onRepractice={onRepractice}
        onFinish={onFinish}
      />
    );

    expect(screen.getByLabelText('下一步行动')).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: '难点巩固再练' })).toBeDefined();
    expect(screen.getByText('已再练 2 次')).toBeDefined();
    expect(screen.getByText('可以针对薄弱环节再练一次，或返回训练中心。')).toBeDefined();
    expect(screen.getByText('第 1 步：深呼吸并回顾刚才的目标句型')).toBeDefined();
    expect(screen.getByText('第 2 步：用平和的语气再次表达具体诉求')).toBeDefined();
    expect(screen.getByText('第 1 步：深呼吸并回顾刚才的目标句型').className).toContain('text-xs!');
    expect(screen.getByText('第 1 步：深呼吸并回顾刚才的目标句型').className).toContain('leading-relaxed!');
    expect(screen.getByText('第 1 步：深呼吸并回顾刚才的目标句型').className).toContain('font-normal!');
    expect(container.querySelector('ol')).toBeNull();
    expect(container.querySelectorAll('.grouped-info-row')).toHaveLength(2);

    // Strict MD3 rule: zero native input/textarea/select elements
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);

    const mdTextField = container.querySelector('md-outlined-text-field');
    expect(mdTextField).not.toBeNull();
    expect(mdTextField?.getAttribute('type')).toBe('textarea');
    expect(mdTextField?.getAttribute('rows')).toBe('2');
    expect(mdTextField?.getAttribute('label')).toBe('再练一句试试（可选记录）');
    expect(mdTextField?.getAttribute('placeholder')).toBe('试着根据复盘建议重新组织一句话...');

    (mdTextField as unknown as { value: string }).value = '换一种更温和的说法';
    fireEvent(mdTextField!, new Event('input', { bubbles: true, composed: true }));
    expect(onRepracticeNoteChange).toHaveBeenCalledWith('换一种更温和的说法');

    fireEvent.click(screen.getByText('针对难点再练一次'));
    expect(onRepractice).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('跳过再练，进入自评'));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('shows dynamic finish button label based on attemptNumber and selfAssessmentCompleted', () => {
    const onFinish = vi.fn();
    const { rerender } = render(
      <TrialNextStepScreen
        title="难点巩固再练"
        repracticeCount={0}
        repracticeNote=""
        noteLabel="再练笔记"
        notePlaceholder="记录你的想法"
        onRepracticeNoteChange={vi.fn()}
        onRepractice={vi.fn()}
        onFinish={onFinish}
      />
    );
    expect(screen.getByText('跳过再练，进入自评')).toBeDefined();

    rerender(
      <TrialNextStepScreen
        title="难点巩固再练"
        attemptNumber={2}
        repracticeCount={1}
        repracticeNote=""
        noteLabel="再练笔记"
        notePlaceholder="记录你的想法"
        onRepracticeNoteChange={vi.fn()}
        onRepractice={vi.fn()}
        onFinish={onFinish}
      />
    );
    expect(screen.getByText('完成练习，进入自评')).toBeDefined();

    rerender(
      <TrialNextStepScreen
        title="难点巩固再练"
        attemptNumber={2}
        selfAssessmentCompleted={true}
        repracticeCount={1}
        repracticeNote=""
        noteLabel="再练笔记"
        notePlaceholder="记录你的想法"
        onRepracticeNoteChange={vi.fn()}
        onRepractice={vi.fn()}
        onFinish={onFinish}
      />
    );
    const finishBtn = screen.getByText('返回训练中心');
    expect(finishBtn).toBeDefined();
    fireEvent.click(finishBtn);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('disables text field and both action buttons while repracticing is true', () => {
    const { container } = render(
      <TrialNextStepScreen
        title="难点巩固再练"
        repracticeCount={0}
        repracticeNote=""
        noteLabel="再练笔记"
        notePlaceholder="记录你的想法"
        repracticing={true}
        onRepracticeNoteChange={vi.fn()}
        onRepractice={vi.fn()}
        onFinish={vi.fn()}
      />
    );

    const mdTextField = container.querySelector('md-outlined-text-field');
    expect(mdTextField?.hasAttribute('disabled')).toBe(true);

    const repracticeBtn = screen.getByText('准备新练习...').closest('md-filled-tonal-button');
    expect(repracticeBtn?.hasAttribute('disabled')).toBe(true);

    const finishBtn = screen.getByText('跳过再练，进入自评').closest('md-outlined-button');
    expect(finishBtn?.hasAttribute('disabled')).toBe(true);
  });

  it('sets maxLength=1000 on note field and honors noteDisabled independently of action buttons', () => {
    const { container } = render(
      <TrialNextStepScreen
        title="难点巩固再练"
        repracticeCount={1}
        repracticeNote="已提交的笔记"
        noteLabel="再练笔记"
        notePlaceholder="记录你的想法"
        noteDisabled={true}
        onRepracticeNoteChange={vi.fn()}
        onRepractice={vi.fn()}
        onFinish={vi.fn()}
      />
    );

    const mdTextField = container.querySelector('md-outlined-text-field') as
      | (HTMLElement & { maxLength?: number })
      | null;
    expect(mdTextField).not.toBeNull();
    expect(mdTextField?.maxLength === 1000 || mdTextField?.getAttribute('maxlength') === '1000').toBe(
      true
    );
    expect(mdTextField?.hasAttribute('disabled')).toBe(true);

    const repracticeBtn = screen.getByText('针对难点再练一次').closest('md-filled-tonal-button');
    expect(repracticeBtn?.hasAttribute('disabled')).toBe(false);

    const finishBtn = screen.getByText('跳过再练，进入自评').closest('md-outlined-button');
    expect(finishBtn?.hasAttribute('disabled')).toBe(false);
  });
});

describe('TrialPostSessionSurveyScreen', () => {
  it('renders a 3-step one-metric-per-screen flow, preserves values on back, enforces 没有 mutual exclusivity, and submits full payload once', async () => {
    const onComplete = vi.fn();
    const onCancel = vi.fn();
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 42,
      timepoint: 'DAY_2',
      scaleCode: 'post_session',
      status: 'COMPLETED',
      totalQuestionsAnswered: 4,
      completedAt: '2026-12-23T12:00:00Z',
    });

    const { container } = render(
      <SnackbarProvider>
        <TrialPostSessionSurveyScreen trialDay={2} onComplete={onComplete} onCancel={onCancel} />
      </SnackbarProvider>
    );

    // Zero native inputs/textarea/select
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);

    // --- Step 1: mood_now only ---
    expect(screen.getByText('1 / 3')).toBeDefined();
    expect(screen.getByText('未选择')).toBeDefined();
    expect(container.querySelector('md-slider[aria-label="此刻心情评分"]')).not.toBeNull();
    expect(container.querySelector('md-slider[aria-label="活动负担评分"]')).toBeNull();
    expect(container.querySelector('md-chip-set')).toBeNull();
    expect(screen.queryByText('提交并完成')).toBeNull();

    // Back button on step 1 calls onCancel
    fireEvent.click(screen.getByLabelText('返回训练中心'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Interact with mood_now slider (0-10) and verify opacity + 清除
    const moodSlider = container.querySelector('md-slider[aria-label="此刻心情评分"]') as unknown as HTMLElement & { value: number };
    expect(moodSlider.style.opacity).toBe('0.55');
    moodSlider.value = 7;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    expect(screen.getByText('7')).toBeDefined();
    expect(moodSlider.style.opacity).toBe('1');

    // Clear resets mood_now to 未选择
    fireEvent.click(screen.getByText('清除'));
    expect(screen.getByText('未选择')).toBeDefined();
    expect(moodSlider.style.opacity).toBe('0.55');

    // Re-select mood_now = 7 and advance to Step 2
    moodSlider.value = 7;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    fireEvent.click(screen.getByText('下一步'));

    // --- Step 2: burden only ---
    expect(screen.getByText('2 / 3')).toBeDefined();
    expect(screen.getByText('未选择')).toBeDefined();
    expect(container.querySelector('md-slider[aria-label="活动负担评分"]')).not.toBeNull();
    expect(container.querySelector('md-slider[aria-label="此刻心情评分"]')).toBeNull();
    expect(container.querySelector('md-chip-set')).toBeNull();

    // Back to Step 1 preserves mood_now = 7
    fireEvent.click(screen.getByLabelText('上一步'));
    expect(screen.getByText('1 / 3')).toBeDefined();
    expect(screen.getByText('7')).toBeDefined();
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Return to Step 2, select burden = 3, advance to Step 3
    fireEvent.click(screen.getByText('下一步'));
    const burdenSlider = container.querySelector('md-slider[aria-label="活动负担评分"]') as unknown as HTMLElement & { value: number };
    expect(burdenSlider.style.opacity).toBe('0.55');
    burdenSlider.value = 3;
    fireEvent(burdenSlider, new Event('input', { bubbles: true, composed: true }));
    expect(screen.getByText('3')).toBeDefined();
    expect(burdenSlider.style.opacity).toBe('1');

    fireEvent.click(screen.getByText('下一步'));

    // --- Step 3: difficulty only ---
    expect(screen.getByText('3 / 3')).toBeDefined();
    expect(container.querySelector('md-slider')).toBeNull();
    expect(container.querySelector('md-chip-set')).not.toBeNull();
    expect(container.querySelector('md-outlined-text-field[label="其他困难说明"]')).not.toBeNull();

    // Select a non-"没有" option, then "其他"
    const tenseChip = container.querySelector('md-filter-chip[label="紧张或受挫"]')!;
    const noneChip = container.querySelector('md-filter-chip[label="没有"]')!;
    const otherChip = container.querySelector('md-filter-chip[label="其他"]')!;

    fireEvent.click(tenseChip);
    expect(tenseChip.hasAttribute('selected')).toBe(true);
    expect(noneChip.hasAttribute('selected')).toBe(false);

    fireEvent.click(otherChip);
    expect(otherChip.hasAttribute('selected')).toBe(true);
    expect(container.querySelector('md-outlined-text-field[label="其他困难说明"]')).not.toBeNull();

    // Selecting "没有" clears all other options and keeps difficulty_other available
    fireEvent.click(noneChip);
    expect(noneChip.hasAttribute('selected')).toBe(true);
    expect(tenseChip.hasAttribute('selected')).toBe(false);
    expect(otherChip.hasAttribute('selected')).toBe(false);
    expect(container.querySelector('md-outlined-text-field[label="其他困难说明"]')).not.toBeNull();

    // Selecting another option clears "没有"
    fireEvent.click(otherChip);
    expect(noneChip.hasAttribute('selected')).toBe(false);
    expect(otherChip.hasAttribute('selected')).toBe(true);

    const otherField = container.querySelector('md-outlined-text-field[label="其他困难说明"]') as HTMLInputElement;
    otherField.value = '网络偶尔慢';
    fireEvent(otherField, new Event('input', { bubbles: true, composed: true }));

    // Back to Step 2 preserves burden = 3, then forward preserves difficulty_other
    fireEvent.click(screen.getByLabelText('上一步'));
    expect(screen.getByText('2 / 3')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();
    fireEvent.click(screen.getByText('下一步'));
    expect(screen.getByText('3 / 3')).toBeDefined();

    // Submit once
    const submitBtn = screen.getByText('提交并完成');
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(submitSpy).toHaveBeenCalledWith('DAY_2', 'post_session', {
      mood_now: 7,
      burden: 3,
      difficulty: ['其他'],
      difficulty_other: '网络偶尔慢',
    });

    await screen.findByText('提交并完成');
    expect(onComplete).toHaveBeenCalledTimes(1);
    submitSpy.mockRestore();
  });

  it('allows skipping all 3 optional steps after confirming skip dialog and submits empty answers object', async () => {
    const onComplete = vi.fn();
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 43,
      timepoint: 'DAY_4',
      scaleCode: 'post_session',
      status: 'SKIPPED',
      totalQuestionsAnswered: 0,
      completedAt: '2026-12-23T12:00:00Z',
    });

    render(
      <SnackbarProvider>
        <TrialPostSessionSurveyScreen trialDay={4} onComplete={onComplete} />
      </SnackbarProvider>
    );

    expect(screen.getByText('1 / 3')).toBeDefined();
    fireEvent.click(screen.getByText('下一步'));

    expect(screen.getByText('2 / 3')).toBeDefined();
    fireEvent.click(screen.getByText('下一步'));

    expect(screen.getByText('3 / 3')).toBeDefined();
    fireEvent.click(screen.getByText('提交并完成'));

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    expect(submitSpy).not.toHaveBeenCalled();
    fireEvent.click(skipDialog.querySelector('md-filled-tonal-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('DAY_4', 'post_session', {});
    });
    await waitFor(() => {
      expect(screen.getByText('已记录为跳过')).toBeDefined();
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    submitSpy.mockRestore();
  });

  it('submits optional text alone after reminding about all three structured items', async () => {
    const submit = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 46,
      timepoint: 'DAY_2',
      scaleCode: 'post_session',
      status: 'COMPLETED',
      totalQuestionsAnswered: 1,
      completedAt: '2026-12-23T12:00:00Z',
    });
    const { container } = render(
      <SnackbarProvider>
        <TrialPostSessionSurveyScreen trialDay={2} onComplete={vi.fn()} />
      </SnackbarProvider>
    );
    fireEvent.click(screen.getByText('下一步'));
    fireEvent.click(screen.getByText('下一步'));
    const field = container.querySelector('md-outlined-text-field[label="其他困难说明"]') as HTMLInputElement;
    field.value = '难以集中注意力';
    fireEvent.input(field);
    fireEvent.click(screen.getByText('提交并完成'));
    const dialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(dialog.textContent).toContain('还有 3 道题尚未作答');
    fireEvent.click(dialog.querySelector('md-filled-button')!);
    await waitFor(() => expect(submit).toHaveBeenCalledWith('DAY_2', 'post_session', {
      difficulty_other: '难以集中注意力',
    }));
    submit.mockRestore();
  });

  it('shows partial reminder dialog when some POST_SESSION items are unanswered and submits on confirm', async () => {
    const onComplete = vi.fn();
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 45,
      timepoint: 'DAY_2',
      scaleCode: 'post_session',
      status: 'COMPLETED',
      totalQuestionsAnswered: 1,
      completedAt: '2026-12-23T12:00:00Z',
    });

    const { container } = render(
      <SnackbarProvider>
        <TrialPostSessionSurveyScreen trialDay={2} onComplete={onComplete} />
      </SnackbarProvider>
    );

    // Answer only mood_now = 6
    const moodSlider = container.querySelector('md-slider[aria-label="此刻心情评分"]') as unknown as HTMLElement & { value: number };
    moodSlider.value = 6;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));

    fireEvent.click(screen.getByText('下一步'));
    fireEvent.click(screen.getByText('下一步'));
    fireEvent.click(screen.getByText('提交并完成'));

    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(partialDialog.textContent).toContain('还有 2 道题尚未作答');
    expect(submitSpy).not.toHaveBeenCalled();

    // Returning closes dialog without submitting
    fireEvent.click(partialDialog.querySelector('md-outlined-button')!);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(submitSpy).not.toHaveBeenCalled();

    // Retry submit and confirm
    fireEvent.click(screen.getByText('提交并完成'));
    const partialDialog2 = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    fireEvent.click(partialDialog2.querySelector('md-filled-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('DAY_2', 'post_session', { mood_now: 6 });
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    submitSpy.mockRestore();
  });

  it('shows blocking overlay while pending, undims on reject with retry snackbar, and retries to completion', async () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    const first = createDeferred<Awaited<ReturnType<typeof intakeApi.submitTrialAssessment>>>();
    const second = createDeferred<Awaited<ReturnType<typeof intakeApi.submitTrialAssessment>>>();
    const submitSpy = vi
      .spyOn(intakeApi, 'submitTrialAssessment')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const onComplete = vi.fn();

    render(
      <SnackbarProvider>
        <TrialPostSessionSurveyScreen trialDay={2} onComplete={onComplete} />
      </SnackbarProvider>
    );

    fireEvent.click(screen.getByText('下一步'));
    fireEvent.click(screen.getByText('下一步'));
    fireEvent.click(screen.getByText('提交并完成'));

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    fireEvent.click(skipDialog.querySelector('md-filled-tonal-button')!);

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    expect(submitSpy).toHaveBeenCalledTimes(1);

    first.reject(new Error('网络异常'));
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(screen.getByText('网络异常')).toBeDefined();

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    expect(submitSpy).toHaveBeenCalledTimes(2);

    second.resolve({
      success: true,
      assignmentId: 44,
      timepoint: 'DAY_2',
      scaleCode: 'post_session',
      status: 'COMPLETED',
      totalQuestionsAnswered: 0,
      completedAt: '2026-12-23T12:00:00Z',
    });
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    submitSpy.mockRestore();
  });
});
