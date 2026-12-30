import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { DailyShortMeasureSheet } from './DailyShortMeasureSheet';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { ApiError, intakeApi, TrialDailyLogDto, TrialDailyMeasureDefinitionDto } from '../../api/intakeApi';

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
    expect(host?.className).toContain('h-11');
    expect(host?.hasAttribute('trailing-icon')).toBe(label === '下一题');
    fireEvent.click(btn);
  };

  const waitForStep = async (stepNumber: number, heading: string) => {
    await screen.findByText(`步骤 ${stepNumber} / 5`);
    await screen.findByRole('heading', { name: heading });
  };

  const clickOption = async (label: string) => {
    const row = await screen.findByRole('radio', { name: label });
    expect(row.classList.contains('grouped-info-row')).toBe(true);
    expect(row.querySelector('md-ripple')).not.toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(document.querySelector('md-filter-chip')).toBeNull();
    expect(screen.queryByText(/当前选择/)).toBeNull();
    const selected = row.getAttribute('aria-checked') === 'true';
    fireEvent.click(row);
    expect(row.getAttribute('aria-checked')).toBe(String(!selected));
  };

  const setTextFieldValue = async (selector: string, value: string) => {
    const field = await waitFor(() => {
      const el = document.querySelector(selector) as (HTMLElement & { value: string }) | null;
      expect(el).not.toBeNull();
      return el!;
    });
    field.value = value;
    fireEvent(field, new Event('input', { bubbles: true, composed: true }));
    fireEvent(field, new Event('change', { bubbles: true, composed: true }));
    return field;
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

    expect(within(page).getByText('上一题').closest('md-text-button')?.hasAttribute('disabled')).toBe(true);
    clickPrimary('下一题');
    await waitForStep(2, '提不起劲或没兴趣');
    await clickOption('有时');
    clickPrimary('下一题');
    await waitForStep(3, '低落、沮丧或绝望');
    expect(screen.queryByText(/当前选择/)).toBeNull();
    fireEvent.click(screen.getByText('上一题'));
    await waitForStep(2, '提不起劲或没兴趣');
    expect(screen.getByRole('radio', { name: '有时' }).getAttribute('aria-checked')).toBe('true');
    expect(onClose).not.toHaveBeenCalled();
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
    await waitForStep(1, '此时此刻的心情');
    expect(screen.getByText('未选择')).toBeDefined();
    clickPrimary('下一题');

    // Step 2: interest_low = 0 (从不)
    await waitForStep(2, '提不起劲或没兴趣');
    await clickOption('从不');
    clickPrimary('下一题');

    // Step 3: mood_low = 2 (有时)
    await waitForStep(3, '低落、沮丧或绝望');
    await clickOption('有时');
    clickPrimary('下一题');

    // Step 4: participated = 2, shows verbatim instruction
    await waitForStep(4, '实际参与交流次数');
    expect(screen.getByText(DAILY5_INSTRUCTIONS)).toBeDefined();
    expect(document.querySelector('input, textarea, select')).toBeNull();
    await setTextFieldValue('md-outlined-text-field[data-field="participated"]', '2');
    clickPrimary('下一题');

    // Step 5: avoided = 1, derived preview shows 2 and 33.33%
    await waitForStep(5, '因焦虑放弃交流次数');
    expect(screen.getByText(DAILY5_INSTRUCTIONS)).toBeDefined();
    await setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '1');

    await waitFor(() => {
      expect(screen.getByTestId('daily-preview-symptom').textContent).toContain('2');
      expect(screen.getByTestId('daily-preview-avoidance').textContent).toContain('33.33%');
    });

    clickPrimary('提交记录');

    // mood_now is untouched -> partial reminder dialog appears (1 unanswered)
    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(within(partialDialog).getByText(/还有 1 道题尚未作答/)).toBeDefined();
    fireEvent.click(within(partialDialog).getByText('仍然提交'));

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
    await waitForStep(1, '此时此刻的心情');
    clickPrimary('下一题');

    // Step 2: leave interest_low blank (null)
    await waitForStep(2, '提不起劲或没兴趣');
    clickPrimary('下一题');

    // Step 3: mood_low = 0 (从不)
    await waitForStep(3, '低落、沮丧或绝望');
    await clickOption('从不');
    clickPrimary('下一题');

    // Step 4: participated = 0
    await waitForStep(4, '实际参与交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="participated"]', '0');
    clickPrimary('下一题');

    // Step 5: avoided = 0
    await waitForStep(5, '因焦虑放弃交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '0');

    await waitFor(() => {
      expect(screen.getByTestId('daily-preview-symptom').textContent).toContain('缺失');
      expect(screen.getByTestId('daily-preview-avoidance').textContent).toContain('不适用');
    });

    clickPrimary('提交记录');
    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(within(partialDialog).getByText(/还有 2 道题尚未作答/)).toBeDefined();
    fireEvent.click(within(partialDialog).getByText('仍然提交'));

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
    await waitForStep(1, '此时此刻的心情');
    clickPrimary('下一题');

    // Step 2: interest_low = 4 (总是)
    await waitForStep(2, '提不起劲或没兴趣');
    await clickOption('总是');
    clickPrimary('下一题');

    // Step 3: mood_low = 4 (总是)
    await waitForStep(3, '低落、沮丧或绝望');
    await clickOption('总是');
    clickPrimary('下一题');

    // Step 4: participated blank (null)
    await waitForStep(4, '实际参与交流次数');
    clickPrimary('下一题');

    // Step 5: avoided = 1
    await waitForStep(5, '因焦虑放弃交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '1');

    await waitFor(() => {
      expect(screen.getByTestId('daily-preview-symptom').textContent).toContain('8');
      expect(screen.getByTestId('daily-preview-avoidance').textContent).toContain('缺失');
    });

    clickPrimary('提交记录');
    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(within(partialDialog).getByText(/还有 2 道题尚未作答/)).toBeDefined();
    fireEvent.click(within(partialDialog).getByText('仍然提交'));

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
    await waitForStep(1, '此时此刻的心情');
    clickPrimary('下一题');
    await waitForStep(2, '提不起劲或没兴趣');
    clickPrimary('下一题');
    await waitForStep(3, '低落、沮丧或绝望');
    clickPrimary('下一题');

    // Step 4: participated validation
    await waitForStep(4, '实际参与交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="participated"]', '-1');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('下一题').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    await setTextFieldValue('md-outlined-text-field[data-field="participated"]', '1.5');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('下一题').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    // Clearing to blank makes it valid again
    await setTextFieldValue('md-outlined-text-field[data-field="participated"]', '');
    await waitFor(() => {
      expect(screen.queryByText(/请输入非负整数/)).toBeNull();
    });
    expect(screen.getByText('下一题').closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    clickPrimary('下一题');

    // Step 5: avoided validation
    await waitForStep(5, '因焦虑放弃交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '-1');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    await setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '1.5');
    await waitFor(() => {
      expect(screen.getByText(/请输入非负整数/)).toBeDefined();
    });
    expect(screen.getByText('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);
  });

  it('sends null when clearing previously saved mood, list, and count values', async () => {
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
    await waitForStep(1, '此时此刻的心情');
    expect(screen.getByText('7')).toBeDefined();

    // Clear mood slider via 清除 button
    fireEvent.click(screen.getByText('清除'));
    await waitFor(() => expect(screen.getByText('未选择')).toBeDefined());
    clickPrimary('下一题');

    // Step 2: deselect previously selected option (经常 = 3)
    await waitForStep(2, '提不起劲或没兴趣');
    await clickOption('经常');
    clickPrimary('下一题');

    // Step 3: deselect previously selected option (有时 = 2)
    await waitForStep(3, '低落、沮丧或绝望');
    await clickOption('有时');
    clickPrimary('下一题');

    // Step 4: clear participated
    await waitForStep(4, '实际参与交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="participated"]', '');
    clickPrimary('下一题');

    // Step 5: clear avoided
    await waitForStep(5, '因焦虑放弃交流次数');
    await setTextFieldValue('md-outlined-text-field[data-field="avoided"]', '');
    clickPrimary('提交记录');

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    fireEvent.click(within(skipDialog).getByText('确认跳过'));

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
    await waitForStep(1, '此时此刻的心情');
    clickPrimary('下一题');
    await waitForStep(2, '提不起劲或没兴趣');
    clickPrimary('下一题');
    await waitForStep(3, '低落、沮丧或绝望');
    clickPrimary('下一题');
    await waitForStep(4, '实际参与交流次数');
    clickPrimary('下一题');
    await waitForStep(5, '因焦虑放弃交流次数');
    clickPrimary('提交记录');

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    fireEvent.click(within(skipDialog).getByText('确认跳过'));

    await waitFor(() => {
      expect(screen.getByText('保存失败')).toBeDefined();
    });
    expect(screen.queryByText('今日记录已完成')).toBeNull();
    expect(screen.getByText('提交记录').closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
  });

  it('shows 已记录为跳过 on completion screen when backend returns status SKIPPED', async () => {
    vi.spyOn(intakeApi, 'submitDailyMeasureLog').mockResolvedValue(
      makeSavedLog({
        status: 'SKIPPED',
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

    renderSheet();
    await waitForStep(1, '此时此刻的心情');
    clickPrimary('下一题');
    await waitForStep(2, '提不起劲或没兴趣');
    clickPrimary('下一题');
    await waitForStep(3, '低落、沮丧或绝望');
    clickPrimary('下一题');
    await waitForStep(4, '实际参与交流次数');
    clickPrimary('下一题');
    await waitForStep(5, '因焦虑放弃交流次数');
    clickPrimary('提交记录');

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    expect(within(skipDialog).getByText(/记录为“已跳过”，而非“已完成”/)).toBeDefined();
    fireEvent.click(within(skipDialog).getByText('确认跳过'));

    await waitFor(() => {
      expect(screen.getByText('已记录为跳过')).toBeDefined();
    });
    expect(screen.queryByText('今日记录已完成')).toBeNull();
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

    const first = createDeferred<TrialDailyLogDto>();
    const second = createDeferred<TrialDailyLogDto>();
    const submitSpy = vi
      .spyOn(intakeApi, 'submitDailyMeasureLog')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const onSubmitted = vi.fn();

    renderSheet({ onSubmitted });
    await waitForStep(1, '此时此刻的心情');
    clickPrimary('下一题');
    await waitForStep(2, '提不起劲或没兴趣');
    clickPrimary('下一题');
    await waitForStep(3, '低落、沮丧或绝望');
    clickPrimary('下一题');
    await waitForStep(4, '实际参与交流次数');
    clickPrimary('下一题');
    await waitForStep(5, '因焦虑放弃交流次数');
    clickPrimary('提交记录');

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    fireEvent.click(within(skipDialog).getByText('确认跳过'));

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    expect(submitSpy).toHaveBeenCalledTimes(1);

    first.reject(new Error('保存失败'));
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(screen.getByText('保存失败')).toBeDefined();
    expect(screen.queryByText('今日记录已完成')).toBeNull();

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    expect(submitSpy).toHaveBeenCalledTimes(2);

    second.resolve(makeSavedLog());
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(screen.getByText('今日记录已完成')).toBeDefined();
  });

  it.each([401, 403])(
    'surfaces error state and snackbar instead of hardcoded schema when definition load returns HTTP %i',
    async (status) => {
      vi.spyOn(intakeApi, 'getDailyMeasureDefinition').mockRejectedValue(
        new ApiError(`无权访问 ${status}`, status)
      );

      renderSheet();

      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert.textContent).toContain(`无权访问 ${status}`);
      });
      expect(screen.queryByRole('heading', { name: '此时此刻的心情' })).toBeNull();
    }
  );
});
