import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { DailyShortMeasureSheet } from './DailyShortMeasureSheet';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialDailyLogDto, TrialDailyMeasureDefinitionDto } from '../../api/intakeApi';

describe('DailyShortMeasureSheet', () => {
  const mockDefinition: TrialDailyMeasureDefinitionDto = {
    measureVersion: 'PROTOCOL_20261207_v1',
    guidance: '共4道题，约30秒',
    countingGuidance: '只算今天截至填答时与真人面对面、电话、语音或文字沟通的交往机会。',
    items: [
      {
        id: 'q1',
        scope: '此刻',
        prompt: '今天此时此刻，你的总体心情怎么样？请从 0–10 中选择一个数字。',
        type: 'NRS_0_10',
        min: 0,
        max: 10,
        anchors: ['0=很差', '10=很好'],
      },
      {
        id: 'q2',
        scope: '今天',
        prompt: '今天你是否有与真人交往或开口沟通的机会？',
        type: 'BOOLEAN_CHOICE',
        min: 0,
        max: 1,
        anchors: ['0=无机会', '1=有机会'],
      },
      {
        id: 'q3',
        scope: '今天 · 若有机会',
        prompt: '若有交往机会，你当时最终选择了尝试沟通还是回避？',
        type: 'BOOLEAN_CHOICE',
        min: 0,
        max: 1,
        anchors: ['0=尝试', '1=回避'],
        conditionalOn: 'q2 == true',
      },
      {
        id: 'q4',
        scope: '今天 · 若有机会',
        prompt: '面对该次交往机会时，你的紧张程度是多少（0–10）？',
        type: 'NRS_0_10',
        min: 0,
        max: 10,
        anchors: ['0=无', '10=极强'],
        conditionalOn: 'q2 == true',
      },
    ],
  };

  const makeSavedLog = (overrides: Partial<TrialDailyLogDto> = {}): TrialDailyLogDto => ({
    id: 1,
    studentId: 10,
    trialDay: 2,
    logDate: '2026-12-15',
    trialArm: 'MIST',
    status: 'COMPLETED',
    measureVersion: 'PROTOCOL_20261207_v1',
    q1MoodScore: 6,
    q2HadOpportunity: false,
    q3Avoided: null,
    q4TensionScore: null,
    answeredAt: new Date().toISOString(),
    ...overrides,
  });

  beforeEach(() => {
    vi.spyOn(intakeApi, 'getDailyMeasureDefinition').mockResolvedValue(mockDefinition);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const renderSheet = (props: Partial<React.ComponentProps<typeof DailyShortMeasureSheet>> = {}) =>
    render(
      <SnackbarProvider>
        <DailyShortMeasureSheet
          open={true}
          onClose={vi.fn()}
          {...props}
        />
      </SnackbarProvider>
    );

  const expectFullWidthTrailingButton = (label: string) => {
    const btn = screen.getByText(label);
    const host = btn.closest('md-filled-button');
    expect(host?.className).toContain('w-full');
    expect(host?.className).toContain('h-12');
    expect(host?.hasAttribute('trailing-icon')).toBe(true);
    return btn;
  };

  it('renders as a fullscreen takeover with top progress bar and closes via back arrow on step 1', async () => {
    const onClose = vi.fn();
    renderSheet({ onClose });

    const page = await screen.findByRole('dialog', { name: '每日短测记录' });
    expect(page.tagName.toLowerCase()).toBe('div');
    expect(page.className).toContain('fixed');
    expect(page.className).toContain('inset-0');
    expect(page.className).toContain('z-50');
    expect(document.querySelector('md-dialog')).toBeNull();

    const progress = page.querySelector('md-linear-progress');
    expect(progress).not.toBeNull();
    expect(progress?.getAttribute('value')).toBe('1');
    expect(progress?.getAttribute('max')).toBe('2');

    const backButton = within(page).getByLabelText('返回');
    expect(backButton.tagName.toLowerCase()).toBe('md-icon-button');
    expect(backButton.querySelector('md-icon')?.textContent).toBe('arrow_back');

    fireEvent.click(backButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('walks the 2-step flow when 无机会 is selected, renders chip icons, submits nulls, and shows completion screen', async () => {
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(makeSavedLog({ q1MoodScore: 8, q2HadOpportunity: false }));
    const onSubmitted = vi.fn();
    const onClose = vi.fn();

    renderSheet({ onSubmitted, onClose });

    await waitFor(() => {
      expect(intakeApi.getDailyMeasureDefinition).toHaveBeenCalled();
    });

    // Step 1: Overall mood hero card & slider
    expect(screen.getByText('步骤 1 / 2')).toBeDefined();
    expect(screen.queryByText('2. 当日有无交往机会')).toBeNull();
    const moodSlider = document.querySelector('md-slider[aria-label="总体心情"]') as any;
    expect(moodSlider).not.toBeNull();
    moodSlider.value = 8;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));
    expect(screen.getByText('8')).toBeDefined();

    fireEvent.click(expectFullWidthTrailingButton('下一步'));

    // Step 2: Opportunity chips with icons
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 2')).toBeDefined();
    });
    const noOppChip = document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement;
    const hasOppChip = document.querySelector('md-filter-chip[label="有机会"]') as HTMLElement;
    expect(noOppChip.querySelector('md-icon[slot="icon"]')?.textContent).toBe('event_busy');
    expect(hasOppChip.querySelector('md-icon[slot="icon"]')?.textContent).toBe('groups');

    // Back arrow on step 2 returns to step 1 without closing
    fireEvent.click(screen.getByLabelText('返回'));
    await waitFor(() => {
      expect(screen.getByText('步骤 1 / 2')).toBeDefined();
    });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(expectFullWidthTrailingButton('下一步'));
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 2')).toBeDefined();
    });

    fireEvent.click(document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement);
    expect(screen.queryByText('取消')).toBeNull();
    fireEvent.click(expectFullWidthTrailingButton('提交记录'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: 8,
        q2HadOpportunity: false,
        q3Avoided: null,
        q4TensionScore: null,
      });
    });
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    // Completion screen hides header/progress bar and returns to main screen on CTA click
    await waitFor(() => {
      expect(screen.getByText('今日记录已完成')).toBeDefined();
    });
    expect(document.querySelector('md-linear-progress')).toBeNull();
    fireEvent.click(expectFullWidthTrailingButton('返回首页'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('walks the 4-step flow when 有机会 is selected, renders q3 chip icons, submits all 4 items, and shows completion screen', async () => {
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(
        makeSavedLog({
          q1MoodScore: 6,
          q2HadOpportunity: true,
          q3Avoided: true,
          q4TensionScore: 7,
        })
      );
    const onClose = vi.fn();

    renderSheet({ onClose });

    await waitFor(() => {
      expect(screen.getByText('步骤 1 / 2')).toBeDefined();
    });

    const moodSlider = document.querySelector('md-slider[aria-label="总体心情"]') as any;
    moodSlider.value = 6;
    fireEvent(moodSlider, new Event('change', { bubbles: true, composed: true }));
    fireEvent.click(expectFullWidthTrailingButton('下一步'));

    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 2')).toBeDefined();
    });

    // Selecting 有机会 expands progress bar to 4 steps
    fireEvent.click(document.querySelector('md-filter-chip[label="有机会"]') as HTMLElement);
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 4')).toBeDefined();
    });
    expect(document.querySelector('md-linear-progress')?.getAttribute('max')).toBe('4');

    fireEvent.click(expectFullWidthTrailingButton('下一步'));

    // Step 3: Tried vs avoided chips with icons
    await waitFor(() => {
      expect(screen.getByText('步骤 3 / 4')).toBeDefined();
    });
    const triedChip = document.querySelector('md-filter-chip[label="尝试沟通"]') as HTMLElement;
    const avoidedChip = document.querySelector('md-filter-chip[label="选择了回避"]') as HTMLElement;
    expect(triedChip.querySelector('md-icon[slot="icon"]')?.textContent).toBe('chat');
    expect(avoidedChip.querySelector('md-icon[slot="icon"]')?.textContent).toBe('do_not_disturb_on');

    fireEvent.click(avoidedChip);
    fireEvent.click(expectFullWidthTrailingButton('下一步'));

    // Step 4: Tension slider
    await waitFor(() => {
      expect(screen.getByText('步骤 4 / 4')).toBeDefined();
    });
    expect(screen.getByText('0=无')).toBeDefined();
    expect(screen.getByText('10=极强')).toBeDefined();
    const tensionSlider = document.querySelector('md-slider[aria-label="该次机会紧张程度"]') as any;
    tensionSlider.value = 7;
    fireEvent(tensionSlider, new Event('input', { bubbles: true, composed: true }));

    expect(screen.queryByText('取消')).toBeNull();
    fireEvent.click(expectFullWidthTrailingButton('提交记录'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: 6,
        q2HadOpportunity: true,
        q3Avoided: true,
        q4TensionScore: 7,
      });
    });

    await waitFor(() => {
      expect(screen.getByText('今日记录已完成')).toBeDefined();
    });
    fireEvent.click(expectFullWidthTrailingButton('返回首页'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('clears q3Avoided and q4TensionScore to null when toggling Q2 from 有机会 back to 无机会', async () => {
    const prefilledMeasure = makeSavedLog({
      q1MoodScore: 7,
      q2HadOpportunity: true,
      q3Avoided: true,
      q4TensionScore: 9,
    });
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(
        makeSavedLog({
          q1MoodScore: 7,
          q2HadOpportunity: false,
          q3Avoided: null,
          q4TensionScore: null,
        })
      );

    renderSheet({ measure: prefilledMeasure });

    await waitFor(() => {
      expect(screen.getByText('步骤 1 / 4')).toBeDefined();
    });

    fireEvent.click(expectFullWidthTrailingButton('下一步'));
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 4')).toBeDefined();
    });

    // Toggle Q2 back to 无机会 -> shrinks back to 2 steps and submits cleared nulls
    fireEvent.click(document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement);
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 2')).toBeDefined();
    });

    fireEvent.click(expectFullWidthTrailingButton('提交记录'));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        {
          q1MoodScore: 7,
          q2HadOpportunity: false,
          q3Avoided: null,
          q4TensionScore: null,
        },
        '2026-12-15'
      );
    });
  });

  it('keeps completion screen visible when parent updates measure inside onSubmitted, and resets on reopen', async () => {
    const saved = makeSavedLog({ q1MoodScore: 8, q2HadOpportunity: false });
    vi.spyOn(intakeApi, 'submitDailyMeasureLog').mockResolvedValue(saved);
    const onClose = vi.fn();

    const { rerender } = render(
      <SnackbarProvider>
        <DailyShortMeasureSheet
          open={true}
          measure={null}
          onClose={onClose}
          onSubmitted={(next) => {
            rerender(
              <SnackbarProvider>
                <DailyShortMeasureSheet
                  open={true}
                  measure={next}
                  onClose={onClose}
                />
              </SnackbarProvider>
            );
          }}
        />
      </SnackbarProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('步骤 1 / 2')).toBeDefined();
    });
    fireEvent.click(expectFullWidthTrailingButton('下一步'));
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 2')).toBeDefined();
    });
    fireEvent.click(document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement);
    fireEvent.click(expectFullWidthTrailingButton('提交记录'));

    await waitFor(() => {
      expect(screen.getByText('今日记录已完成')).toBeDefined();
    });

    // Reopen sheet (true -> false -> true) resets back to step 1
    rerender(
      <SnackbarProvider>
        <DailyShortMeasureSheet open={false} measure={saved} onClose={onClose} />
      </SnackbarProvider>
    );
    rerender(
      <SnackbarProvider>
        <DailyShortMeasureSheet open={true} measure={saved} onClose={onClose} />
      </SnackbarProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('步骤 1 / 2')).toBeDefined();
    });
    expect(screen.queryByText('今日记录已完成')).toBeNull();
  });

  it('shows error snackbar and stays on submit step when submission fails', async () => {
    vi.spyOn(intakeApi, 'submitDailyMeasureLog').mockRejectedValue(new Error('保存失败'));

    renderSheet();

    await waitFor(() => {
      expect(screen.getByText('步骤 1 / 2')).toBeDefined();
    });
    fireEvent.click(expectFullWidthTrailingButton('下一步'));
    await waitFor(() => {
      expect(screen.getByText('步骤 2 / 2')).toBeDefined();
    });
    fireEvent.click(document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement);
    fireEvent.click(expectFullWidthTrailingButton('提交记录'));

    await waitFor(() => {
      expect(screen.getByText('保存失败')).toBeDefined();
    });
    expect(screen.queryByText('今日记录已完成')).toBeNull();
    expect(expectFullWidthTrailingButton('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
  });
});
