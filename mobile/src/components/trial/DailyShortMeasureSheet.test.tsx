import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { DailyShortMeasureSheet } from './DailyShortMeasureSheet';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialDailyLogDto, TrialDailyMeasureDefinitionDto } from '../../api/intakeApi';

const DAILY5_INSTRUCTIONS =
  '请回想今天截至填答时的感受，以及和他人面对面、通过电话、语音或文字交流的情况。一次连续交流只算一次。即使开始时紧张，只要最终参与了交流，就只计入参与次数。只有因焦虑完全放弃的交流才计入回避次数。模拟对话、阅读和填写问卷不计入。没有发生请填 0，记不清时可以留空。';

describe('DailyShortMeasureSheet (DAILY5)', () => {
  const mockDefinition: TrialDailyMeasureDefinitionDto = {
    measureVersion: 'DAILY5_1.6.3-review',
    guidance: '共5道题，约1分钟',
    countingGuidance: DAILY5_INSTRUCTIONS,
    items: [
      {
        id: 'mood_now',
        scope: '此刻',
        prompt: '此时此刻，你的心情怎么样？',
        type: 'scale',
        min: 0,
        max: 10,
        step: 1,
        anchors: ['很差', '很好'],
      },
      {
        id: 'interest_low',
        scope: '今天',
        prompt: '今天做事情时，你是否感到提不起劲或没有兴趣？',
        type: 'single',
        min: 0,
        max: 4,
        anchors: ['从不', '总是'],
        options: ['从不', '很少', '有时', '经常', '总是'],
        values: [0, 1, 2, 3, 4],
      },
      {
        id: 'mood_low',
        scope: '今天',
        prompt: '今天你是否感到心情低落、沮丧或绝望？',
        type: 'single',
        min: 0,
        max: 4,
        anchors: ['从不', '总是'],
        options: ['从不', '很少', '有时', '经常', '总是'],
        values: [0, 1, 2, 3, 4],
      },
      {
        id: 'participated',
        scope: '今天',
        prompt: '今天你实际参与了多少次与他人的社交互动？',
        type: 'integer',
        min: 0,
        step: 1,
        anchors: [],
      },
      {
        id: 'avoided',
        scope: '今天',
        prompt: '今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？',
        type: 'integer',
        min: 0,
        step: 1,
        anchors: [],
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
    measureVersion: 'DAILY5_1.6.3-review',
    q1MoodScore: null,
    moodNow: null,
    interestLow: 0,
    moodLow: 2,
    participated: 2,
    avoided: 1,
    symptomScore: 2,
    avoidancePercent: 33.33,
    avoidanceReason: 'COMPUTED',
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

  const clickPrimary = (label: string) => {
    const btn = screen.getByText(label);
    const host = btn.closest('md-filled-button');
    expect(host?.className).toContain('w-full');
    expect(host?.className).toContain('h-12');
    expect(host?.hasAttribute('trailing-icon')).toBe(true);
    fireEvent.click(btn);
  };

  const setTextFieldValue = (selector: string, value: string) => {
    const field = document.querySelector(selector) as (HTMLElement & { value: string }) | null;
    expect(field).not.toBeNull();
    field!.value = value;
    fireEvent(field!, new Event('input', { bubbles: true, composed: true }));
    fireEvent(field!, new Event('change', { bubbles: true, composed: true }));
    return field!;
  };

  it('renders fixed 5-step fullscreen MD3 flow with zero native form controls and copy 共5道题，约1分钟', async () => {
    const onClose = vi.fn();
    renderSheet({ onClose });

    const page = await screen.findByRole('dialog', { name: '每日短测记录' });
    expect(page.tagName.toLowerCase()).toBe('div');
    expect(document.querySelector('md-dialog')).toBeNull();
    expect(page.querySelector('input, textarea, select')).toBeNull();

    const progress = page.querySelector('md-linear-progress');
    expect(progress).not.toBeNull();
    expect(progress?.getAttribute('value')).toBe('1');
    expect(progress?.getAttribute('max')).toBe('5');

    expect(within(page).getByText('步骤 1 / 5')).toBeDefined();
    expect(within(page).getByText(/共5道题，约1分钟/)).toBeDefined();
    expect(within(page).getByText('未选择')).toBeDefined();
    expect(within(page).getByText('很差')).toBeDefined();
    expect(within(page).getByText('很好')).toBeDefined();

    fireEvent.click(within(page).getByLabelText('返回'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('submits null for untouched mood slider (never coercing to 5) and computes sum=2, avoidance=33.33% for 0,2,2,1', async () => {
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(
        makeSavedLog({
          q1MoodScore: null,
          moodNow: null,
          interestLow: 0,
          moodLow: 2,
          participated: 2,
          avoided: 1,
          symptomScore: 2,
          avoidancePercent: 33.33,
          avoidanceReason: 'COMPUTED',
        })
      );
    const onSubmitted = vi.fn();
    const onClose = vi.fn();

    renderSheet({ onSubmitted, onClose });

    await waitFor(() => {
      expect(intakeApi.getDailyMeasureDefinition).toHaveBeenCalled();
    });

    // Step 1: mood_now untouched -> displays 未选择
    expect(screen.getByText('未选择')).toBeDefined();
    clickPrimary('下一步');

    // Step 2: interest_low = 0 (从不)
    await waitFor(() => expect(screen.getByText('步骤 2 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="从不"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 3: mood_low = 2 (有时)
    await waitFor(() => expect(screen.getByText('步骤 3 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="有时"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 4: participated = 2, shows verbatim instruction
    await waitFor(() => expect(screen.getByText('步骤 4 / 5')).toBeDefined());
    expect(screen.getByText(DAILY5_INSTRUCTIONS)).toBeDefined();
    expect(document.querySelector('input, textarea, select')).toBeNull();
    setTextFieldValue('md-outlined-text-field[data-field="participated"]', '2');
    clickPrimary('下一步');

    // Step 5: avoided = 1, derived preview shows 2 and 33.33%
    await waitFor(() => expect(screen.getByText('步骤 5 / 5')).toBeDefined());
    expect(screen.getByText(DAILY5_INSTRUCTIONS)).toBeDefined();
    setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '1');

    await waitFor(() => {
      expect(screen.getByTestId('daily-preview-symptom').textContent).toContain('2');
      expect(screen.getByTestId('daily-preview-avoidance').textContent).toContain('33.33%');
    });

    clickPrimary('提交记录');

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: null,
        moodNow: null,
        interestLow: 0,
        moodLow: 2,
        participated: 2,
        avoided: 1,
      });
    });
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByText('今日记录已完成')).toBeDefined());
  });

  it('shows 缺失 for sum and 不适用 for avoidance when input is null,0,0,0', async () => {
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(
        makeSavedLog({
          q1MoodScore: null,
          moodNow: null,
          interestLow: null,
          moodLow: 0,
          participated: 0,
          avoided: 0,
          symptomScore: null,
          avoidancePercent: null,
          avoidanceReason: 'NO_OPPORTUNITY',
        })
      );

    renderSheet();
    await waitFor(() => expect(screen.getByText('步骤 1 / 5')).toBeDefined());
    clickPrimary('下一步');

    // Step 2: leave interest_low blank (null)
    await waitFor(() => expect(screen.getByText('步骤 2 / 5')).toBeDefined());
    clickPrimary('下一步');

    // Step 3: mood_low = 0 (从不)
    await waitFor(() => expect(screen.getByText('步骤 3 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="从不"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 4: participated = 0
    await waitFor(() => expect(screen.getByText('步骤 4 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="participated"]', '0');
    clickPrimary('下一步');

    // Step 5: avoided = 0
    await waitFor(() => expect(screen.getByText('步骤 5 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '0');

    await waitFor(() => {
      expect(screen.getByTestId('daily-preview-symptom').textContent).toContain('缺失');
      expect(screen.getByTestId('daily-preview-avoidance').textContent).toContain('不适用');
    });

    clickPrimary('提交记录');
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: null,
        moodNow: null,
        interestLow: null,
        moodLow: 0,
        participated: 0,
        avoided: 0,
      });
    });
  });

  it('shows sum=8 and 缺失 for avoidance when input is 4,4,null,1', async () => {
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(
        makeSavedLog({
          interestLow: 4,
          moodLow: 4,
          participated: null,
          avoided: 1,
          symptomScore: 8,
          avoidancePercent: null,
          avoidanceReason: 'MISSING',
        })
      );

    renderSheet();
    await waitFor(() => expect(screen.getByText('步骤 1 / 5')).toBeDefined());
    clickPrimary('下一步');

    // Step 2: interest_low = 4 (总是)
    await waitFor(() => expect(screen.getByText('步骤 2 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="总是"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 3: mood_low = 4 (总是)
    await waitFor(() => expect(screen.getByText('步骤 3 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="总是"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 4: participated blank (null)
    await waitFor(() => expect(screen.getByText('步骤 4 / 5')).toBeDefined());
    clickPrimary('下一步');

    // Step 5: avoided = 1
    await waitFor(() => expect(screen.getByText('步骤 5 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '1');

    await waitFor(() => {
      expect(screen.getByTestId('daily-preview-symptom').textContent).toContain('8');
      expect(screen.getByTestId('daily-preview-avoidance').textContent).toContain('缺失');
    });

    clickPrimary('提交记录');
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith({
        q1MoodScore: null,
        moodNow: null,
        interestLow: 4,
        moodLow: 4,
        participated: null,
        avoided: 1,
      });
    });
  });

  it('rejects negative (-1) and decimal (1.5) counts client-side with inline error', async () => {
    renderSheet();
    await waitFor(() => expect(screen.getByText('步骤 1 / 5')).toBeDefined());
    clickPrimary('下一步');
    await waitFor(() => expect(screen.getByText('步骤 2 / 5')).toBeDefined());
    clickPrimary('下一步');
    await waitFor(() => expect(screen.getByText('步骤 3 / 5')).toBeDefined());
    clickPrimary('下一步');

    // Step 4: participated validation
    await waitFor(() => expect(screen.getByText('步骤 4 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="participated"]', '-1');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('下一步').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    setTextFieldValue('md-outlined-text-field[data-field="participated"]', '1.5');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('下一步').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    // Clearing to blank makes it valid again
    setTextFieldValue('md-outlined-text-field[data-field="participated"]', '');
    await waitFor(() => {
      expect(screen.queryByText(/请输入非负整数/)).toBeNull();
    });
    expect(screen.getByText('下一步').closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    clickPrimary('下一步');

    // Step 5: avoided validation
    await waitFor(() => expect(screen.getByText('步骤 5 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '-1');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '1.5');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);
  });

  it('sends null when clearing previously saved mood, chip, and count values', async () => {
    const saved = makeSavedLog({
      q1MoodScore: 7,
      moodNow: 7,
      interestLow: 3,
      moodLow: 2,
      participated: 4,
      avoided: 1,
    });
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockResolvedValue(
        makeSavedLog({
          q1MoodScore: null,
          moodNow: null,
          interestLow: null,
          moodLow: null,
          participated: null,
          avoided: null,
          symptomScore: null,
          avoidancePercent: null,
          avoidanceReason: 'MISSING',
        })
      );

    renderSheet({ measure: saved });
    await waitFor(() => expect(screen.getByText('步骤 1 / 5')).toBeDefined());
    expect(screen.getByText('7')).toBeDefined();

    // Clear mood slider via 清除 button
    fireEvent.click(screen.getByText('清除'));
    await waitFor(() => expect(screen.getByText('未选择')).toBeDefined());
    clickPrimary('下一步');

    // Step 2: deselect previously selected chip (经常 = 3)
    await waitFor(() => expect(screen.getByText('步骤 2 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="经常"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 3: deselect previously selected chip (有时 = 2)
    await waitFor(() => expect(screen.getByText('步骤 3 / 5')).toBeDefined());
    fireEvent.click(document.querySelector('md-filter-chip[label="有时"]') as HTMLElement);
    clickPrimary('下一步');

    // Step 4: clear participated
    await waitFor(() => expect(screen.getByText('步骤 4 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="participated"]', '');
    clickPrimary('下一步');

    // Step 5: clear avoided
    await waitFor(() => expect(screen.getByText('步骤 5 / 5')).toBeDefined());
    setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '');
    clickPrimary('提交记录');

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        {
          q1MoodScore: null,
          moodNow: null,
          interestLow: null,
          moodLow: null,
          participated: null,
          avoided: null,
        },
        '2026-12-15'
      );
    });
  });

  it('shows error snackbar and stays on submit step when submission fails', async () => {
    vi.spyOn(intakeApi, 'submitDailyMeasureLog').mockRejectedValue(new Error('保存失败'));

    renderSheet();
    await waitFor(() => expect(screen.getByText('步骤 1 / 5')).toBeDefined());
    clickPrimary('下一步');
    await waitFor(() => expect(screen.getByText('步骤 2 / 5')).toBeDefined());
    clickPrimary('下一步');
    await waitFor(() => expect(screen.getByText('步骤 3 / 5')).toBeDefined());
    clickPrimary('下一步');
    await waitFor(() => expect(screen.getByText('步骤 4 / 5')).toBeDefined());
    clickPrimary('下一步');
    await waitFor(() => expect(screen.getByText('步骤 5 / 5')).toBeDefined());
    clickPrimary('提交记录');

    await waitFor(() => {
      expect(screen.getByText('保存失败')).toBeDefined();
    });
    expect(screen.queryByText('今日记录已完成')).toBeNull();
    expect(screen.getByText('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
  });
});
