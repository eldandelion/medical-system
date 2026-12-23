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

  it('renders as a fullscreen takeover page instead of a dialog window and closes via the back arrow', async () => {
    const onClose = vi.fn();
    renderSheet({ onClose });

    const page = await screen.findByRole('dialog', { name: '每日短测记录' });
    expect(page.tagName.toLowerCase()).toBe('div');
    expect(page.className).toContain('fixed');
    expect(page.className).toContain('inset-0');
    expect(page.className).toContain('z-50');
    expect(page.className).not.toContain('space-y-4');
    expect(document.querySelector('md-dialog')).toBeNull();

    const backButton = within(page).getByLabelText('返回');
    expect(backButton.tagName.toLowerCase()).toBe('md-icon-button');
    expect(backButton.querySelector('md-icon')?.textContent).toBe('arrow_back');

    fireEvent.click(backButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides conditional Q3/Q4 when 无机会 is selected and submits null for q3Avoided & q4TensionScore', async () => {
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(makeSavedLog({ q1MoodScore: 8, q2HadOpportunity: false }));
    const onSubmitted = vi.fn();

    renderSheet({ onSubmitted });

    await waitFor(() => {
      expect(intakeApi.getDailyMeasureDefinition).toHaveBeenCalled();
    });

    // Q3 and Q4 are not visible initially
    expect(screen.queryByText('3. 尝试或回避')).toBeNull();
    expect(screen.queryByText('4. 该次机会紧张程度')).toBeNull();

    // Update Q1 mood slider
    const moodSlider = document.querySelector('md-slider[aria-label="总体心情"]') as any;
    expect(moodSlider).not.toBeNull();
    moodSlider.value = 8;
    fireEvent(moodSlider, new Event('input', { bubbles: true, composed: true }));

    // Select "无机会"
    const noOppChip = document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement;
    expect(noOppChip).not.toBeNull();
    fireEvent.click(noOppChip);

    expect(screen.queryByText('3. 尝试或回避')).toBeNull();
    expect(screen.queryByText('4. 该次机会紧张程度')).toBeNull();

    expect(screen.queryByText('取消')).toBeNull();
    const submitBtn = screen.getByText('提交记录');
    const submitHost = submitBtn.closest('md-filled-button');
    expect(submitHost?.className).toContain('w-full');
    expect(submitHost?.className).toContain('h-12');
    expect(submitHost?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: 8,
        q2HadOpportunity: false,
        q3Avoided: null,
        q4TensionScore: null,
      });
    });
    expect(onSubmitted).toHaveBeenCalled();
  });

  it('reveals Q3 and Q4 when 有机会 is selected and submits all 4 items', async () => {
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

    renderSheet();

    await waitFor(() => {
      expect(screen.getByText('1. 总体心情')).toBeDefined();
    });

    // Click "有机会"
    const hasOppChip = document.querySelector('md-filter-chip[label="有机会"]') as HTMLElement;
    fireEvent.click(hasOppChip);

    // Q3 & Q4 appear
    expect(screen.getByText('3. 尝试或回避')).toBeDefined();
    expect(screen.getByText('4. 该次机会紧张程度')).toBeDefined();
    expect(screen.getByText('0=无')).toBeDefined();
    expect(screen.getByText('10=极强')).toBeDefined();

    // Select "选择了回避"
    const avoidedChip = document.querySelector('md-filter-chip[label="选择了回避"]') as HTMLElement;
    fireEvent.click(avoidedChip);

    // Adjust Q1 and Q4 sliders
    const moodSlider = document.querySelector('md-slider[aria-label="总体心情"]') as any;
    moodSlider.value = 6;
    fireEvent(moodSlider, new Event('change', { bubbles: true, composed: true }));

    const tensionSlider = document.querySelector('md-slider[aria-label="该次机会紧张程度"]') as any;
    tensionSlider.value = 7;
    fireEvent(tensionSlider, new Event('input', { bubbles: true, composed: true }));

    expect(screen.queryByText('取消')).toBeNull();
    const submitBtn = screen.getByText('提交记录');
    const submitHost = submitBtn.closest('md-filled-button');
    expect(submitHost?.className).toContain('w-full');
    expect(submitHost?.className).toContain('h-12');
    expect(submitHost?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: 6,
        q2HadOpportunity: true,
        q3Avoided: true,
        q4TensionScore: 7,
      });
    });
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

    // Pre-filled Q3/Q4 should be visible
    await waitFor(() => {
      expect(screen.getByText('3. 尝试或回避')).toBeDefined();
      expect(screen.getByText('4. 该次机会紧张程度')).toBeDefined();
    });

    // Toggle Q2 back to "无机会"
    const noOppChip = document.querySelector('md-filter-chip[label="无机会"]') as HTMLElement;
    fireEvent.click(noOppChip);

    // Conditional Q3/Q4 should immediately hide
    expect(screen.queryByText('3. 尝试或回避')).toBeNull();
    expect(screen.queryByText('4. 该次机会紧张程度')).toBeNull();

    // Submit and verify q3Avoided and q4TensionScore are cleared to null
    expect(screen.queryByText('取消')).toBeNull();
    const submitBtn = screen.getByText('提交记录');
    const submitHost = submitBtn.closest('md-filled-button');
    expect(submitHost?.className).toContain('w-full');
    expect(submitHost?.className).toContain('h-12');
    expect(submitHost?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(submitBtn);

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
});
