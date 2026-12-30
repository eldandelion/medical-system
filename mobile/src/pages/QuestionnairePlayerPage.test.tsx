import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QuestionnairePlayerPage } from './QuestionnairePlayerPage';
import { intakeApi } from '../api/intakeApi';
import { SnackbarProvider } from '../contexts/SnackbarContext';

describe('QuestionnairePlayerPage', () => {
  const mockScaleDetail = {
    code: 'phq_9',
    title: 'PHQ-9 抑郁健康问卷',
    subtitle: '情绪评估',
    description: '评估过去两周内的心理健康状况',
    instructions: '请仔细阅读每一项，按实际感受如实作答。',
    estimatedMinutes: 2,
    introItems: [
      {
        icon: 'assignment',
        title: '评估内容',
        description: '本评估共包含 2 道题目，预计用时约 2 分钟。',
      },
      {
        icon: 'volunteer_activism',
        title: '客观作答',
        description: '所有问题的答案没有对错之分，请放心填写。',
      },
      {
        icon: 'lock',
        title: '隐私保密',
        description: '您的个人信息及答题数据将被严格加密保密。',
      },
    ],
    questions: [
      {
        id: 'phq9_1',
        text: '1. 做事提不起劲或没有兴趣',
        orderNum: 1,
        type: 'single_choice',
        options: [
          { value: 0, label: '完全不会' },
          { value: 1, label: '好几天' },
          { value: 2, label: '一半以上天数' },
          { value: 3, label: '几乎每天' },
        ],
      },
      {
        id: 'phq9_2',
        text: '2. 感到心情低落、沮丧或绝望',
        orderNum: 2,
        type: 'single_choice',
        options: [
          { value: 0, label: '完全不会' },
          { value: 1, label: '好几天' },
          { value: 2, label: '一半以上天数' },
          { value: 3, label: '几乎每天' },
        ],
      },
    ],
  };

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockScaleDetail);
    vi.spyOn(intakeApi, 'getDraft').mockResolvedValue(null);
    vi.spyOn(intakeApi, 'saveDraft').mockResolvedValue();
    vi.spyOn(intakeApi, 'deleteDraft').mockResolvedValue();
    vi.spyOn(intakeApi, 'submitScale').mockResolvedValue({
      scaleCode: 'phq_9',
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows introductory page for first-time session, then transitions to questions on "开始作答"', async () => {
    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    // Wait for scale to load intro view
    await waitFor(() => {
      expect(screen.getByText('问卷前指导')).toBeDefined();
    });

    expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
    expect(screen.getByText('评估内容')).toBeDefined();
    expect(screen.getByText('客观作答')).toBeDefined();
    expect(screen.getByText('隐私保密')).toBeDefined();

    // Click "开始作答"
    const startBtn = screen.getByText('开始作答');
    fireEvent.click(startBtn);

    // Now question 1 should be visible
    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });
    expect(screen.getByText('第 1 / 2 题')).toBeDefined();
  });

  it('bypasses intro page and resumes directly at question when saved draft exists', async () => {
    // Pre-seed draft with question 1 answered
    localStorage.setItem('intake_draft_8209220532_phq_9', JSON.stringify({ phq9_1: 1 }));

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    // Should resume directly at unanswered question 2
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });
    expect(screen.getByText('第 2 / 2 题')).toBeDefined();
  });

  it('allows opening instructions from header three-dot menu and returning to question', async () => {
    // Pre-seed draft to start in questionnaire
    localStorage.setItem('intake_draft_8209220532_phq_9', JSON.stringify({ phq9_1: 1 }));

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });

    // Click three-dot menu button in header
    const moreBtn = screen.getByLabelText('更多选项');
    fireEvent.click(moreBtn);

    // Click "关于测评" menu item
    const aboutMenuItem = screen.getByText('关于测评');
    fireEvent.click(aboutMenuItem);

    // Intro scaffold is visible with "继续作答"
    await waitFor(() => {
      expect(screen.getByText('问卷前指导')).toBeDefined();
    });
    const continueBtn = screen.getByText('继续作答 (已完成 1/2 题)');
    fireEvent.click(continueBtn);

    // Returned to question 2
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });
  });

  it('loads scale questions, auto-advances after 200ms on option select, and completes survey', async () => {
    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    // Intro screen first
    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    // Wait for question 1 to load
    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });

    expect(screen.getByText('第 1 / 2 题')).toBeDefined();

    // Click option "好几天" on Question 1
    const option1 = screen.getByText('好几天');
    fireEvent.click(option1);

    // Wait 250ms for the 200ms auto-advance to trigger
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    }, { timeout: 1000 });

    expect(screen.getByText('第 2 / 2 题')).toBeDefined();

    // Click "上一题" to verify back navigation works
    const prevBtn = screen.getByText('上一题');
    fireEvent.click(prevBtn);

    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });

    // Return to Question 2 via "下一题"
    const nextBtn = screen.getByText('下一题');
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });

    // Select option for Question 2 (last question: should NOT auto-advance past end, but enable finish)
    const option2 = screen.getByText('完全不会');
    fireEvent.click(option2);

    // Finish button should be enabled
    const finishBtn = await screen.findByText('完成并提交');
    expect(finishBtn).toBeDefined();

    fireEvent.click(finishBtn);

    // Outro screen
    await waitFor(() => {
      expect(screen.getByText('作答已提交！')).toBeDefined();
    });
    const backListBtn = screen.getByText('返回测评列表').closest('md-filled-button');
    expect(backListBtn).not.toBeNull();
    expect(backListBtn?.hasAttribute('trailing-icon')).toBe(false);
    expect(backListBtn?.querySelector('md-icon')?.textContent?.trim()).toBe('arrow_back');
  });

  it('opens exit confirmation dialog multiple times without getting stuck', async () => {
    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    // Advance past intro
    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });

    // Answer Question 1 so answeredCount > 0
    fireEvent.click(screen.getByText('好几天'));

    const dialogEl = document.querySelector('md-dialog') as any;
    if (!dialogEl.show) dialogEl.show = vi.fn();
    if (!dialogEl.close) dialogEl.close = vi.fn();
    const showSpy = vi.spyOn(dialogEl, 'show');
    const closeSpy = vi.spyOn(dialogEl, 'close');

    // 1st click on exit button
    const backBtn = screen.getByLabelText('退出');
    fireEvent.click(backBtn);
    await waitFor(() => {
      expect(showSpy).toHaveBeenCalledTimes(1);
    });

    // Click "继续作答"
    const continueBtn = screen.getByText('继续作答');
    fireEvent.click(continueBtn);
    expect(closeSpy).toHaveBeenCalledTimes(1);

    // 2nd click on exit button - verify it opens again!
    fireEvent.click(backBtn);
    await waitFor(() => {
      expect(showSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('locks body scroll on mount and restores original overflow on unmount', async () => {
    document.body.style.overflow = 'visible';
    const handleClose = vi.fn();
    const { unmount } = render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    // Should be locked while mounted
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');

    // On unmount, should restore
    unmount();
    expect(document.body.style.overflow).toBe('visible');
  });

  it('opens question grid bottom sheet when clicking counter pill and jumps to selected question', async () => {
    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={handleClose}
      />
    );

    // Advance past intro
    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });

    // Find and click the counter pill button
    const counterBtn = screen.getByLabelText('查看题目列表并快速跳转');
    expect(counterBtn).toBeDefined();
    fireEvent.click(counterBtn);

    // Sheet should be open
    expect(screen.getByText('题目列表')).toBeDefined();

    // Click on question 2 button
    const q2Btn = screen.getByLabelText(/跳转至第 2 题/);
    fireEvent.click(q2Btn);

    // Sheet should auto-close and player should now be on question 2
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });
    expect(screen.getByText('第 2 / 2 题')).toBeDefined();
  });

  it('displays category in top bar subtitle and updates dynamically across sections', async () => {
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue({
      ...mockScaleDetail,
      questions: [
        {
          ...mockScaleDetail.questions[0],
          sectionCode: 'phq_9',
          sectionTitle: 'PHQ-9 抑郁症筛查',
        },
        {
          ...mockScaleDetail.questions[1],
          sectionCode: 'gad_7',
          sectionTitle: 'GAD-7 焦虑症筛查',
        },
      ],
    });

    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    // Question 1: top bar subtitle shows PHQ-9 section
    await waitFor(() => {
      expect(screen.getByText('PHQ-9 抑郁症筛查')).toBeDefined();
    });
    // Category pill icon is no longer rendered above the question
    expect(screen.queryByText('category')).toBeNull();

    // Select option and advance to Question 2
    fireEvent.click(screen.getByText('好几天'));
    const nextBtn = screen.getByText('下一题');
    fireEvent.click(nextBtn);

    // Question 2: top bar subtitle dynamically updates to GAD-7 section
    await waitFor(() => {
      expect(screen.getByText('GAD-7 焦虑症筛查')).toBeDefined();
    });
  });

  it('hydrates server draft, skips intro, and positions at first unanswered question', async () => {
    vi.spyOn(intakeApi, 'getDraft').mockResolvedValue({
      scaleCode: 'phq_9',
      answers: { phq9_1: 1 },
      updatedAt: Date.now(),
    });

    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    // Should skip intro and directly show question 2 (first unanswered)
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });

    expect(screen.queryByText('问卷前指导')).toBeNull();
  });

  it('shows Material Design dialog instead of browser alert when submitting with unanswered questions', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockScaleDetail);

    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    // Currently on Question 1 (unanswered). Open Question Grid Sheet to jump to Question 2 (last question)
    const counterBtn = await screen.findByLabelText('查看题目列表并快速跳转');
    fireEvent.click(counterBtn);

    // In sheet, click question 2 button to jump to Question 2
    const q2Btn = await screen.findByLabelText(/跳转至第 2 题/);
    fireEvent.click(q2Btn);

    // Now on Question 2 (last question), answer Question 2
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });
    fireEvent.click(screen.getByText('好几天'));

    // Question 2 is answered, so "完成并提交" is enabled, but Question 1 is unanswered
    const submitBtn = await screen.findByText('完成并提交');
    fireEvent.click(submitBtn);

    // Material Design dialog shows up
    await waitFor(() => {
      expect(screen.getByText('还有题目尚未作答')).toBeDefined();
    });
    expect(alertSpy).not.toHaveBeenCalled();

    // Click 前往作答 button in the dialog
    fireEvent.click(screen.getByText('前往作答'));

    // Jumps back to unanswered Question 1
    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });
    alertSpy.mockRestore();
  });

  it('renders slider seek bar with min/max labels, score display card, and records score', async () => {
    const mockSliderScale = {
      code: 'slider_test',
      title: '健康评估',
      subtitle: '生理状况',
      description: '评估疼痛及社会经济地位',
      instructions: '按实际情况作答',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'G27',
          text: 'G27. 请问你现在存在身体某部位的疼痛吗？（0为无痛，10为剧痛）',
          orderNum: 1,
          type: 'slider',
          min: 0,
          max: 10,
          step: 1,
          minLabel: '0分 无痛',
          maxLabel: '10分 剧痛',
          options: [],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockSliderScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="slider_test"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText(/G27. 请问你现在存在身体某部位的疼痛吗/)).toBeDefined();
    });

    // Check boundary labels and score display
    expect(screen.getByText('0分 无痛')).toBeDefined();
    expect(screen.getByText('10分 剧痛')).toBeDefined();
    expect(screen.getByText('当前选择分值')).toBeDefined();
    expect(screen.getByText('/ 10 分')).toBeDefined();

    // Find md-slider and simulate slider input
    const slider = document.querySelector('md-slider');
    expect(slider).toBeDefined();
    if (slider) {
      (slider as any).value = 7;
      fireEvent(slider, new Event('input', { bubbles: true, composed: true }));
    }

    // After setting slider score to 7, score display updates to 7
    await waitFor(() => {
      expect(screen.getByText('7')).toBeDefined();
    });

    // Verify "完成并提交" is enabled
    const submitBtn = await screen.findByText('完成并提交');
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
  });

  it('renders number input field with unit badge, min, max, and handles digit entry', async () => {
    const mockNumberScale = {
      code: 'number_test',
      title: '生活习惯评估',
      subtitle: '运动时间',
      description: '评估运动时长',
      instructions: '按实际情况作答',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'G24_1',
          text: 'G24.1 最近一个星期，你锻炼的时间总共大约多少小时？',
          orderNum: 1,
          type: 'number',
          min: 0,
          max: 100,
          step: 0.5,
          unit: '小时',
          placeholder: '例如：3.5',
          options: [],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockNumberScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="number_test"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText(/G24.1 最近一个星期/)).toBeDefined();
    });

    // Verify unit badge is rendered
    expect(screen.getByText('小时')).toBeDefined();

    // Find md-outlined-text-field and enter number
    const numField = document.querySelector('md-outlined-text-field[type="number"]');
    expect(numField).toBeDefined();
    if (numField) {
      (numField as any).value = '4.5';
      fireEvent(numField, new Event('input', { bubbles: true, composed: true }));
    }

    // Submit button should become enabled
    const submitBtn = await screen.findByText('完成并提交');
    await waitFor(() => {
      expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    });
  });

  it('renders date question with 3-column inputs and enables submission upon valid birth date', async () => {
    const mockDateScale = {
      code: 'date_test',
      title: '基本信息调查',
      subtitle: '人口学资料',
      description: '出生日期评估',
      instructions: '按实际情况作答',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'G2',
          field: 'birthday',
          text: 'G2. 出生日期：',
          orderNum: 1,
          type: 'date',
          icon: 'cake',
          options: [],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockDateScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="date_test"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('G2. 出生日期：')).toBeDefined();
    });

    const select = document.querySelector('md-outlined-select[label="月"]') as HTMLElement;
    const dayInput = document.querySelector('md-outlined-text-field[label="日"]') as HTMLElement;
    const yearInput = document.querySelector('md-outlined-text-field[label="年"]') as HTMLElement;

    expect(select).toBeDefined();
    expect(dayInput).toBeDefined();
    expect(yearInput).toBeDefined();

    const submitBtn = await screen.findByText('完成并提交');
    // Initially disabled
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    // Enter valid date: 2006-05-18
    (select as any).value = '5';
    fireEvent(select, new Event('change', { bubbles: true, cancelable: true }));

    (dayInput as any).value = '18';
    fireEvent(dayInput, new Event('input', { bubbles: true, cancelable: true }));

    (yearInput as any).value = '2006';
    fireEvent(yearInput, new Event('input', { bubbles: true, cancelable: true }));

    // Now submit button is enabled
    await waitFor(() => {
      expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    });
  });

  it('renders single-choice option with hasTextInput, expands text field, and suppresses auto-advance', async () => {
    const mockTextInputScale = {
      code: 'text_input_test',
      title: '医疗求助调查',
      subtitle: '既往史',
      description: '调查就诊及咨询情况',
      instructions: '按实际情况作答',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'ghq_22',
          text: '22. 过去任何时候您服过抗精神病药或抗抑郁药吗？',
          orderNum: 1,
          type: 'single_choice',
          options: [
            { value: 0, label: '否' },
            {
              value: 1,
              label: '是',
              hasTextInput: true,
              textInputPlaceholder: '请具体描述服用的药物名称或类型...',
              textInputLabel: '药物名称',
            },
          ],
        },
        {
          id: 'ghq_23',
          text: '23. 后续问题',
          orderNum: 2,
          type: 'single_choice',
          options: [
            { value: 0, label: '否' },
            { value: 1, label: '是' },
          ],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockTextInputScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="text_input_test"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('22. 过去任何时候您服过抗精神病药或抗抑郁药吗？')).toBeDefined();
    });

    // Click option "是" (which has hasTextInput: true)
    fireEvent.click(screen.getByText('是'));

    // Verify inline text input field expands
    await waitFor(() => {
      const inlineField = document.querySelector('md-outlined-text-field[label="药物名称"]');
      expect(inlineField).toBeDefined();
    });

    // Wait 300ms to ensure auto-advance is suppressed and does not advance to Q2 automatically
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.getByText('22. 过去任何时候您服过抗精神病药或抗抑郁药吗？')).toBeDefined();

    // Type into the text field
    const inlineField = document.querySelector('md-outlined-text-field[label="药物名称"]');
    if (inlineField) {
      (inlineField as any).value = '氟西汀';
      fireEvent(inlineField, new Event('input', { bubbles: true, composed: true }));
    }

    // Now manually click "下一题"
    const nextBtn = screen.getByText('下一题');
    fireEvent.click(nextBtn);

    // Transitions to Question 2
    await waitFor(() => {
      expect(screen.getByText('23. 后续问题')).toBeDefined();
    });
  });

  it('renders multiple-choice question with checkboxes and allows multi-selection', async () => {
    const mockMultiScale = {
      code: 'multi_test',
      title: '锻炼调查',
      subtitle: '生活习惯',
      description: '锻炼方式调查',
      instructions: '按实际情况作答',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'G23',
          text: 'G23. 你主要的锻炼方式是？（可多选）',
          orderNum: 1,
          type: 'multiple_choice',
          options: [
            { value: 'running', label: '跑步' },
            { value: 'swimming', label: '游泳' },
            { value: 'walking', label: '走路 / 散步' },
          ],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockMultiScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="multi_test"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('G23. 你主要的锻炼方式是？（可多选）')).toBeDefined();
    });

    // Click "跑步" and "游泳"
    fireEvent.click(screen.getByText('跑步'));
    fireEvent.click(screen.getByText('游泳'));

    // Checkboxes should exist and submit button should be enabled
    const checkboxes = document.querySelectorAll('md-checkbox');
    expect(checkboxes.length).toBe(3);

    const submitBtn = await screen.findByText('完成并提交');
    await waitFor(() => {
      expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    });
  });

  it('supports noPrefill slider showing 未选择, 清除 button, and partial optional submit for BASE7', async () => {
    const base7Scale = {
      code: 'trial_baseline_covariates',
      title: '基线背景与协变量',
      subtitle: 'BASE7',
      description: '基线协变量',
      instructions: '您可以跳过不愿回答的问题。',
      estimatedMinutes: 2,
      noPrefill: true,
      questions: [
        {
          id: 'distress',
          field: 'distress',
          text: '过去一周，社交紧张带给您的困扰有多大？',
          orderNum: 1,
          type: 'slider',
          required: false,
          min: 0,
          max: 10,
          step: 1,
          minLabel: '毫无困扰',
          maxLabel: '非常困扰',
          options: [],
        },
        {
          id: 'preference',
          field: 'preference',
          text: '在互动对话和阅读材料这两种学习方式中，您更愿意尝试哪一种？',
          orderNum: 2,
          type: 'single_choice',
          required: false,
          options: [
            { value: '互动对话', label: '互动对话' },
            { value: '阅读材料', label: '阅读材料' },
            { value: '无偏好', label: '无偏好' },
            { value: '不确定', label: '不确定' },
          ],
        },
        {
          id: 'current_help',
          field: 'current_help',
          text: '您目前正在接受哪些帮助？（可多选）',
          orderNum: 3,
          type: 'multiple_choice',
          required: false,
          options: [
            { value: '一般心理咨询', label: '一般心理咨询' },
            { value: '心理治疗', label: '心理治疗' },
            { value: '相关药物治疗', label: '相关药物治疗' },
            { value: '其他', label: '其他' },
            { value: '没有', label: '没有' },
            { value: '不愿回答', label: '不愿回答' },
          ],
          exclusiveOptions: ['没有', '不愿回答'],
        },
      ],
    };

    const submitSpy = vi.spyOn(intakeApi, 'submitScale').mockResolvedValue({
      scaleCode: 'trial_baseline_covariates',
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
    });
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(base7Scale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="trial_baseline_covariates"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('过去一周，社交紧张带给您的困扰有多大？')).toBeDefined();
    });

    // Untouched noPrefill slider MUST show "未选择" and NOT default to 0 or 5
    expect(screen.getByText('未选择')).toBeDefined();

    // User can set slider value then clear it back to "未选择"
    const slider = document.querySelector('md-slider') as HTMLElement;
    expect(slider).toBeDefined();
    (slider as any).value = 6;
    fireEvent(slider, new Event('input', { bubbles: true, composed: true }));

    await waitFor(() => {
      expect(screen.getByText('6')).toBeDefined();
    });

    const clearBtn = screen.getByRole('button', { name: /清除/ });
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(screen.getByText('未选择')).toBeDefined();
    });

    // Advance without answering optional slider
    fireEvent.click(screen.getByText('下一题'));

    // Single-choice optional can also be cleared
    await waitFor(() => {
      expect(screen.getByText('互动对话')).toBeDefined();
    });
    fireEvent.click(screen.getByText('互动对话'));
    const clearSingleBtn = await screen.findByRole('button', { name: /清除选择/ });
    fireEvent.click(clearSingleBtn);

    // Advance to exclusive multi-select question
    fireEvent.click(screen.getByText('下一题'));
    await waitFor(() => {
      expect(screen.getByText('一般心理咨询')).toBeDefined();
    });

    // Select non-exclusive options
    fireEvent.click(screen.getByText('一般心理咨询'));
    fireEvent.click(screen.getByText('心理治疗'));

    // Selecting exclusive option "没有" clears non-exclusive options
    fireEvent.click(screen.getByText('没有'));

    // Selecting non-exclusive option "其他" clears "没有"
    fireEvent.click(screen.getByText('其他'));

    // Submit should be enabled even though slider and preference were omitted/cleared
    const submitBtn = await screen.findByText('完成并提交');
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    fireEvent.click(submitBtn);

    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(partialDialog.textContent).toContain('还有 2 道题尚未作答');
    fireEvent.click(partialDialog.querySelector('md-filled-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });
    const submittedAnswers = submitSpy.mock.calls[0][1];
    expect(submittedAnswers.distress).toBeUndefined();
    expect(submittedAnswers.preference).toBeUndefined();
    expect(submittedAnswers.current_help).toEqual(['其他']);
  });

  it('supports matrix_single 3 rows and optional multiline comment for EXIT', async () => {
    const exitScale = {
      code: 'trial_endpoint_feedback',
      title: '第7天学习体验与同期帮助',
      subtitle: 'EXIT',
      description: '学习体验',
      instructions: '第 4 题可以留空。',
      estimatedMinutes: 2,
      noPrefill: true,
      questions: [
        {
          id: 'support_change',
          field: 'support_change',
          text: '与研究开始时相比，以下帮助或治疗有何变化？请分别选择。',
          orderNum: 1,
          type: 'matrix_single',
          required: false,
          matrixRows: [
            { key: 'counsel', label: '一般心理咨询' },
            { key: 'therapy', label: '心理治疗' },
            { key: 'medicine', label: '相关用药' },
          ],
          options: [
            { value: '未用', label: '未用' },
            { value: '继续且未变', label: '继续且未变' },
            { value: '新增或改变', label: '新增或改变' },
            { value: '停止', label: '停止' },
            { value: '不愿回答', label: '不愿回答' },
          ],
        },
        {
          id: 'comment',
          field: 'comment',
          text: '这次学习中，哪些环节对您有帮助，哪些环节让您感到不适？您希望我们怎样改进？（选填，请勿填写姓名）',
          orderNum: 2,
          type: 'text',
          multiline: true,
          required: false,
          options: [],
        },
      ],
    };

    const submitSpy = vi.spyOn(intakeApi, 'submitScale').mockResolvedValue({
      scaleCode: 'trial_endpoint_feedback',
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
    });
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(exitScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="trial_endpoint_feedback"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await screen.findByText('一般心理咨询');
    expect(screen.queryByText('心理治疗')).toBeNull();
    expect(screen.getByText('第 1 / 4 题')).toBeDefined();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    const stop = screen.getByRole('radio', { name: '停止' });
    expect(stop.querySelector('md-ripple')).not.toBeNull();
    fireEvent.click(stop);
    fireEvent.keyDown(stop, { key: 'ArrowDown' });
    expect(screen.getByRole('radio', { name: '不愿回答' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: '未用' }));
    expect(screen.getByRole('radio', { name: '停止' }).getAttribute('aria-checked')).toBe('false');

    fireEvent.click(screen.getByText('下一题'));
    await screen.findByText('心理治疗');
    fireEvent.click(screen.getByRole('radio', { name: '新增或改变' }));
    fireEvent.click(screen.getByText('上一题'));
    await screen.findByText('一般心理咨询');
    expect(screen.getByRole('radio', { name: '未用' }).getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByLabelText('查看题目列表并快速跳转'));
    fireEvent.click(await screen.findByLabelText(/跳转至第 3 题（选填）/));
    await screen.findByText('相关用药');
    fireEvent.click(screen.getByRole('radio', { name: '未用' }));
    fireEvent.click(screen.getByText('清除'));
    expect(screen.getByRole('radio', { name: '未用' }).getAttribute('aria-checked')).toBe('false');

    // Advance to optional multiline comment
    fireEvent.click(screen.getByText('下一题'));
    await waitFor(() => {
      const textarea = document.querySelector('md-outlined-text-field[type="textarea"]');
      expect(textarea).not.toBeNull();
    });

    // Leave comment blank and submit
    const submitBtn = await screen.findByText('完成并提交');
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
    fireEvent.click(submitBtn);

    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(partialDialog.textContent).toContain('还有 1 道题尚未作答');
    fireEvent.click(partialDialog.querySelector('md-filled-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });
    expect(submitSpy.mock.calls[0][1].support_change).toEqual({
      counsel: '未用',
      therapy: '新增或改变',
    });
  });

  it('renders relevant icons in input fields such as phone icon for phone number field', async () => {
    const mockDemographicsScale = {
      code: 'demographics_survey',
      title: '个人基本信息核对',
      subtitle: '基本信息',
      description: '基本信息核对',
      instructions: '请如实填写',
      estimatedMinutes: 2,
      questions: [
        {
          id: 'demo_phone',
          text: '2. 联系电话：',
          orderNum: 1,
          type: 'text',
          icon: 'phone',
          placeholder: '11位手机号码',
          options: [],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockDemographicsScale as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="demographics_survey"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('2. 联系电话：')).toBeDefined();
    });

    // Check that leading icon has "phone"
    const textField = document.querySelector('md-outlined-text-field');
    expect(textField).toBeDefined();
    const leadingIcon = textField?.querySelector('md-icon[slot="leading-icon"]');
    expect(leadingIcon?.textContent).toBe('phone');
  });

  it('renders a separate choice button for question G17a instead of forcing user to input 0', async () => {
    const mockScaleWithG17a = {
      code: 'demographics_survey',
      title: '个人基本信息核对',
      subtitle: '基本信息',
      description: '基本信息核对',
      instructions: '请如实填写',
      estimatedMinutes: 2,
      questions: [
        {
          id: 'G17a',
          text: 'G17a. 你从多少岁开始每星期喝酒的？',
          orderNum: 1,
          type: 'number',
          icon: 'liquor',
          min: 0,
          max: 80,
          step: 1,
          unit: '岁',
          placeholder: '例如：16',
          zeroOptionLabel: '从未喝过酒',
          options: [],
        },
      ],
    };

    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(mockScaleWithG17a as any);

    render(
      <QuestionnairePlayerPage
        scaleCode="demographics_survey"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('G17a. 你从多少岁开始每星期喝酒的？')).toBeDefined();
    });

    // Check that separate button with "从未喝过酒" is displayed without outline, circle, icon, or subtitle, but with radio button
    const zeroOptionBtn = screen.getByTestId('zero-option-button');
    expect(zeroOptionBtn).toBeDefined();
    expect(screen.getByText('从未喝过酒')).toBeDefined();
    expect(screen.queryByText('若从未尝试过，点击此处可直接选择')).toBeNull();
    expect(zeroOptionBtn.querySelector('md-icon')).toBeNull();
    expect(zeroOptionBtn.querySelector('.rounded-full')).toBeNull();
    expect(zeroOptionBtn.closest('div')?.className).not.toContain('border');

    // Radio button is present to visually confirm selection, initially not checked
    const radio = zeroOptionBtn.querySelector('md-radio');
    expect(radio).toBeDefined();
    expect(radio?.getAttribute('checked')).toBeNull();
    expect(zeroOptionBtn.getAttribute('aria-pressed')).toBe('false');

    // Click "从未喝过酒"
    fireEvent.click(zeroOptionBtn);

    // Now radio should be checked and answer recorded as 0
    await waitFor(() => {
      expect(radio?.getAttribute('checked')).toBe('');
      expect(zeroOptionBtn.getAttribute('aria-pressed')).toBe('true');
    });

    // Outlined text field should show placeholder indicating zero option is selected
    const textField = document.querySelector('md-outlined-text-field');
    expect(textField?.getAttribute('placeholder')).toContain('从未喝过酒');
    expect(textField?.getAttribute('value')).toBe('');

    // If user enters an age, zero option button and radio should be deselected
    if (textField) {
      (textField as any).value = '18';
      fireEvent(textField, new Event('input', { bubbles: true, composed: true }));
    }

    await waitFor(() => {
      expect(radio?.getAttribute('checked')).toBeNull();
      expect(zeroOptionBtn.getAttribute('aria-pressed')).toBe('false');
    });

    // Tapping the zero button again selects 0 and deselects the text field value
    fireEvent.click(zeroOptionBtn);
    await waitFor(() => {
      expect(radio?.getAttribute('checked')).toBe('');
      expect(zeroOptionBtn.getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('validates numeric bounds and displays error text when input is out of range', async () => {
    const numericScale = {
      code: 'demo_num',
      title: '数值测试',
      description: '测试数值边界',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'G2',
          text: '您的实际年龄',
          orderNum: 1,
          type: 'number',
          min: 10,
          max: 100,
          unit: '岁',
          options: [],
        },
      ],
    };
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(numericScale);

    render(
      <QuestionnairePlayerPage
        scaleCode="demo_num"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    // Dismiss intro page if shown
    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('您的实际年龄')).toBeDefined();
    });

    const textField = document.querySelector('md-outlined-text-field')!;
    expect(textField).toBeDefined();

    // Input out-of-range value (5 < 10)
    (textField as any).value = '5';
    fireEvent(textField, new Event('input', { bubbles: true, composed: true }));

    await waitFor(() => {
      expect(textField.getAttribute('error-text')).toBe('输入数值不能小于 10');
    });

    // Next button / submit button should be disabled
    const submitBtn = screen.getByText('完成并提交');
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    // Input valid value (18)
    (textField as any).value = '18';
    fireEvent(textField, new Event('input', { bubbles: true, composed: true }));

    await waitFor(() => {
      expect(textField.getAttribute('error-text')).toBeNull();
    });
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
  });

  it('validates demographic National ID checksum and displays error on invalid check code', async () => {
    const idCardScale = {
      code: 'demo_id',
      title: '身份信息',
      description: '测试身份证核验',
      estimatedMinutes: 1,
      questions: [
        {
          id: 'demo_id_card',
          field: 'id_card',
          text: '请输入18位二代身份证号码',
          orderNum: 1,
          type: 'text',
          options: [],
        },
      ],
    };
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(idCardScale);

    render(
      <QuestionnairePlayerPage
        scaleCode="demo_id"
        studentNumber="8209220532"
        onClose={vi.fn()}
      />
    );

    // Dismiss intro page if shown
    await waitFor(() => {
      expect(screen.getByText('开始作答')).toBeDefined();
    });
    fireEvent.click(screen.getByText('开始作答'));

    await waitFor(() => {
      expect(screen.getByText('请输入18位二代身份证号码')).toBeDefined();
    });

    const textField = document.querySelector('md-outlined-text-field')!;

    // Input ID with invalid check code (79 instead of 75)
    (textField as any).value = '110101199003072379';
    fireEvent(textField, new Event('input', { bubbles: true, composed: true }));

    await waitFor(() => {
      expect(textField.getAttribute('error-text')).toContain('身份证校验码错误');
    });

    const submitBtn = screen.getByText('完成并提交');
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(true);

    // Input valid ID card (75)
    (textField as any).value = '110101199003072375';
    fireEvent(textField, new Event('input', { bubbles: true, composed: true }));

    await waitFor(() => {
      expect(textField.getAttribute('error-text')).toBeNull();
    });
    expect(submitBtn.closest('md-filled-button')?.hasAttribute('disabled')).toBe(false);
  });

  it('hides back/exit buttons on loading, intro, and question screens when disableExit is true and still completes via 完成并继续', async () => {
    let resolveScale: (value: typeof mockScaleDetail) => void;
    const scalePromise = new Promise<typeof mockScaleDetail>((resolve) => {
      resolveScale = resolve;
    });
    vi.spyOn(intakeApi, 'getScaleDetail').mockReturnValue(scalePromise);
    vi.spyOn(intakeApi, 'prepareTrialAssessment').mockResolvedValue({
      assignmentId: 1,
      batteryCode: 'phq_9',
      trialTimepoint: 'POST_SESSION',
      status: 'PENDING',
    } as any);
    vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      scaleCode: 'phq_9',
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
    } as any);

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        trialTimepoint="POST_SESSION"
        disableExit={true}
        onClose={handleClose}
      />
    );

    // Loading screen: no back button
    expect(screen.getByText('正在加载测评...')).toBeDefined();
    expect(screen.queryByLabelText('返回测评列表')).toBeNull();
    expect(screen.queryByLabelText('退出')).toBeNull();

    // Resolve scale -> intro screen
    resolveScale!(mockScaleDetail);
    await waitFor(() => {
      expect(screen.getByText('问卷前指导')).toBeDefined();
    });
    expect(screen.queryByLabelText('返回测评列表')).toBeNull();
    expect(screen.queryByLabelText('退出')).toBeNull();
    const introHeaderInner = document.querySelector('header > div');
    expect(introHeaderInner?.className).toContain('min-h-[60px]');

    // Start questionnaire -> question screen
    fireEvent.click(screen.getByText('开始作答'));
    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });
    expect(screen.queryByLabelText('退出')).toBeNull();
    expect(screen.queryByLabelText('返回测评列表')).toBeNull();

    // Answer both questions and submit
    fireEvent.click(screen.getByText('好几天'));
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    }, { timeout: 1000 });
    fireEvent.click(screen.getByText('完全不会'));

    const submitBtn = await screen.findByText('完成并提交');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('作答已提交！')).toBeDefined();
    });
    const completedCenterWrapper = screen.getByRole('heading', { level: 2, name: '作答已提交！' }).parentElement!;
    expect(completedCenterWrapper.className).toContain('my-auto');
    const completedScrollArea = completedCenterWrapper.parentElement!;
    expect(completedScrollArea.className).toContain('overflow-y-auto');
    expect(completedScrollArea.className).not.toContain('justify-center');
    const completedIconCircle = completedCenterWrapper.querySelector('md-icon')?.parentElement;
    expect(completedIconCircle?.className).toContain('shrink-0');
    const finishBtn = screen.getByText('完成并继续');
    const finishMdBtn = finishBtn.closest('md-filled-button');
    expect(finishMdBtn?.hasAttribute('trailing-icon')).toBe(true);
    expect(finishMdBtn?.querySelector('md-icon')?.textContent?.trim()).toBe('arrow_forward');
    expect(finishMdBtn?.parentElement?.className).toContain('shrink-0');
    fireEvent.click(finishBtn);
    expect(handleClose).toHaveBeenCalledWith(true);
  });

  it('always shows intro scaffold with 继续作答 when alwaysShowIntro is true even with existing draft', async () => {
    localStorage.setItem('intake_draft_8209220532_phq_9', JSON.stringify({ phq9_1: 1 }));

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        alwaysShowIntro={true}
        onClose={handleClose}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('问卷前指导')).toBeDefined();
    });

    const continueBtn = screen.getByText('继续作答 (已完成 1/2 题)');
    expect(continueBtn).toBeDefined();
    fireEvent.click(continueBtn);

    // Resumes at first unanswered question 2
    await waitFor(() => {
      expect(screen.getByText('2. 感到心情低落、沮丧或绝望')).toBeDefined();
    });
  });

  it('shows 重新加载 retry button and hides exit button when disableExit is true and loading fails', async () => {
    const getScaleSpy = vi
      .spyOn(intakeApi, 'getScaleDetail')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(mockScaleDetail);

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        disableExit={true}
        onClose={handleClose}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Network error')).toBeDefined();
    });

    // No exit/back buttons
    expect(screen.queryByLabelText('返回测评列表')).toBeNull();
    expect(screen.queryByText('返回测评列表')).toBeNull();

    // Retry button is shown and reloads the scale
    const retryBtn = screen.getByText('重新加载');
    expect(retryBtn).toBeDefined();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('问卷前指导')).toBeDefined();
    });
    expect(getScaleSpy).toHaveBeenCalledTimes(2);
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('shows 继续 button invoking onClose(true) when disableExit is true and error is SCALE_ALREADY_COMPLETED', async () => {
    vi.spyOn(intakeApi, 'prepareTrialAssessment').mockRejectedValue(
      new Error('SCALE_ALREADY_COMPLETED')
    );

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        trialTimepoint="POST_SESSION"
        disableExit={true}
        onClose={handleClose}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('SCALE_ALREADY_COMPLETED')).toBeDefined();
    });

    // No exit/back buttons
    expect(screen.queryByLabelText('返回测评列表')).toBeNull();
    expect(screen.queryByText('返回测评列表')).toBeNull();

    // Continue button invokes onClose(true)
    const continueBtn = screen.getByText('继续');
    expect(continueBtn).toBeDefined();
    fireEvent.click(continueBtn);
    expect(handleClose).toHaveBeenCalledWith(true);
  });

  it('shows completed overview page and lets user proceed when trial assessment returns SCALE_ALREADY_COMPLETED', async () => {
    vi.spyOn(intakeApi, 'prepareTrialAssessment').mockRejectedValue(
      new Error('SCALE_ALREADY_COMPLETED')
    );
    const detailSpy = vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue({
      ...mockScaleDetail,
      code: 'lsas_sr',
      title: 'LSAS-SR 社交焦虑量表',
    });

    const handleClose = vi.fn();
    render(
      <QuestionnairePlayerPage
        scaleCode="lsas_sr"
        studentNumber="8209220532"
        trialTimepoint="BASELINE"
        onClose={handleClose}
      />
    );

    await waitFor(() => {
      expect(detailSpy).toHaveBeenCalledWith('lsas_sr');
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'LSAS-SR 社交焦虑量表' })).toBeDefined();
    });

    expect(screen.queryByText('问卷加载失败')).toBeNull();
    expect(screen.queryByText('SCALE_ALREADY_COMPLETED')).toBeNull();
    expect(screen.getByText('已完成')).toBeDefined();

    const continueBtn = screen.getByText('继续下一步');
    fireEvent.click(continueBtn);
    expect(handleClose).toHaveBeenCalledWith(true);
  });

  it('deduplicates concurrent in-flight prepareTrialAssessment calls across StrictMode double-mount and allows a fresh call after settlement', async () => {
    let resolveFirst!: () => void;
    const firstPromise = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const prepareSpy = vi
      .spyOn(intakeApi, 'prepareTrialAssessment')
      .mockReturnValueOnce(firstPromise as Promise<any>)
      .mockResolvedValueOnce({} as any);

    const handleClose = vi.fn();
    const { unmount } = render(
      <StrictMode>
        <QuestionnairePlayerPage
          scaleCode="phq_9"
          studentNumber="8209220532"
          trialTimepoint="PRE_SESSION"
          onClose={handleClose}
        />
      </StrictMode>
    );

    // While the first request is in flight, StrictMode double-mount must only invoke prepare once
    await waitFor(() => {
      expect(prepareSpy).toHaveBeenCalledTimes(1);
    });
    expect(prepareSpy).toHaveBeenCalledWith('PRE_SESSION', 'phq_9');

    // Settle the in-flight request so the map entry is cleaned up via .finally(...)
    resolveFirst();
    await waitFor(() => {
      expect(screen.getByText('问卷前指导')).toBeDefined();
    });
    expect(prepareSpy).toHaveBeenCalledTimes(1);

    // Unmount and remount after settlement: must trigger a fresh prepare request
    unmount();
    render(
      <QuestionnairePlayerPage
        scaleCode="phq_9"
        studentNumber="8209220532"
        trialTimepoint="PRE_SESSION"
        onClose={handleClose}
      />
    );

    await waitFor(() => {
      expect(prepareSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('shows blocking overlay while submitting, undims on reject with error snackbar, and retries successfully', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstSubmit = new Promise<any>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const submitSpy = vi
      .spyOn(intakeApi, 'submitScale')
      .mockReturnValueOnce(firstSubmit)
      .mockResolvedValueOnce({
        scaleCode: 'phq_9',
        status: 'COMPLETED',
        completedAt: new Date().toISOString(),
      });

    localStorage.setItem('intake_draft_8209220532_phq_9', JSON.stringify({ phq9_1: 1, phq9_2: 0 }));

    render(
      <SnackbarProvider>
        <QuestionnairePlayerPage
          scaleCode="phq_9"
          studentNumber="8209220532"
          onClose={vi.fn()}
        />
      </SnackbarProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('1. 做事提不起劲或没有兴趣')).toBeDefined();
    });

    // Jump to last question to trigger submit button
    fireEvent.click(screen.getByLabelText('查看题目列表并快速跳转'));
    fireEvent.click(await screen.findByLabelText(/跳转至第 2 题/));
    const submitBtn = await screen.findByText('完成并提交');
    fireEvent.click(submitBtn);

    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

    rejectFirst(new Error('提交网络异常'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('提交网络异常')).toBeDefined();
    });

    const snackbar = screen.getByTestId('snackbar');
    expect(snackbar.className).toContain('bg-[var(--md-sys-color-error-container)]');

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText('作答已提交！')).toBeDefined();
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });
});

describe('QuestionnairePlayerPage skip flow for BASE7 and EXIT', () => {
  const exitScaleDetail = {
    code: 'trial_endpoint_feedback',
    title: '7 天训练体验与反馈问卷',
    subtitle: '终点评估',
    description: '反馈问卷',
    instructions: '请按实际感受填写，可跳过。',
    estimatedMinutes: 2,
    noPrefill: true,
    questions: [
      {
        id: 'acceptability',
        text: '1. 可接受度',
        orderNum: 1,
        type: 'slider',
        min: 0,
        max: 10,
        step: 1,
        options: [],
        required: false,
      },
      {
        id: 'other_tool',
        text: '2. 是否使用其他工具',
        orderNum: 2,
        type: 'single_choice',
        options: [
          { value: 'yes', label: '是' },
          { value: 'no', label: '否' },
        ],
        required: false,
      },
      {
        id: 'support_change',
        text: '3. 支持变化',
        orderNum: 3,
        type: 'matrix_single',
        options: [
          { value: 'same', label: '无变化' },
          { value: 'more', label: '增加' },
        ],
        matrixRows: [
          { key: 'counsel', label: '心理咨询' },
          { key: 'therapy', label: '心理治疗' },
          { key: 'medicine', label: '药物治疗' },
        ],
        required: false,
      },
      {
        id: 'comment',
        text: '4. 其他补充意见',
        orderNum: 4,
        type: 'text',
        multiline: true,
        options: [],
        required: false,
      },
    ],
  };

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(intakeApi, 'getDraft').mockResolvedValue(null);
    vi.spyOn(intakeApi, 'saveDraft').mockResolvedValue();
    vi.spyOn(intakeApi, 'deleteDraft').mockResolvedValue();
    vi.spyOn(intakeApi, 'prepareTrialAssessment').mockResolvedValue({
      assignmentId: 101,
      timepoint: 'ENDPOINT',
      scaleCode: 'trial_endpoint_feedback',
      status: 'NOT_STARTED',
      assessment: {} as any,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows skipping entire EXIT questionnaire with confirmation dialog and shows 已记录为跳过 snackbar', async () => {
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(exitScaleDetail);
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 101,
      timepoint: 'ENDPOINT',
      scaleCode: 'trial_endpoint_feedback',
      status: 'SKIPPED',
      totalQuestionsAnswered: 0,
      completedAt: '2026-12-24T00:00:00Z',
    });

    render(
      <SnackbarProvider>
        <QuestionnairePlayerPage
          scaleCode="trial_endpoint_feedback"
          studentNumber="8209220532"
          trialTimepoint="ENDPOINT"
          onClose={vi.fn()}
        />
      </SnackbarProvider>
    );

    fireEvent.click(await screen.findByText('开始作答'));
    await screen.findByText('1. 可接受度');

    // Next is enabled even when unanswered
    for (let i = 0; i < 5; i++) {
      const nextBtn = screen.getByText('下一题').closest('md-filled-button');
      expect(nextBtn?.hasAttribute('disabled')).toBe(false);
      fireEvent.click(screen.getByText('下一题'));
    }

    await screen.findByText('4. 其他补充意见');
    const submitBtn = screen.getByText('完成并提交').closest('md-filled-button');
    expect(submitBtn?.hasAttribute('disabled')).toBe(false);
    fireEvent.click(screen.getByText('完成并提交'));

    const skipDialog = await screen.findByRole('alertdialog', { name: '跳过整份问卷？' });
    expect(submitSpy).not.toHaveBeenCalled();
    fireEvent.click(skipDialog.querySelector('md-filled-tonal-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('ENDPOINT', 'trial_endpoint_feedback', {});
    });
    await waitFor(() => {
      expect(screen.getByText('已记录为跳过')).toBeDefined();
    });
  });

  it('treats EXIT with only non-blank comment as partial (not skip) and jumps to first unanswered on 返回填写', async () => {
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(exitScaleDetail);
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 101,
      timepoint: 'ENDPOINT',
      scaleCode: 'trial_endpoint_feedback',
      status: 'COMPLETED',
      totalQuestionsAnswered: 1,
      completedAt: '2026-12-24T00:00:00Z',
    });

    localStorage.setItem(
      'intake_draft_8209220532_trial_endpoint_feedback_ENDPOINT',
      JSON.stringify({ comment: '很有帮助' })
    );

    render(
      <SnackbarProvider>
        <QuestionnairePlayerPage
          scaleCode="trial_endpoint_feedback"
          studentNumber="8209220532"
          trialTimepoint="ENDPOINT"
          onClose={vi.fn()}
        />
      </SnackbarProvider>
    );

    await screen.findByText('1. 可接受度');
    await screen.findByText('1. 可接受度');
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('下一题'));
    await screen.findByText('4. 其他补充意见');

    fireEvent.click(screen.getByText('完成并提交'));
    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(partialDialog.textContent).toContain('还有 3 道题尚未作答');

    // 返回填写 jumps to first unanswered structured question (index 0)
    fireEvent.click(partialDialog.querySelector('md-outlined-button')!);
    await screen.findByText('1. 可接受度');

    // Navigate back to submit and confirm
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('下一题'));
    fireEvent.click(screen.getByText('完成并提交'));

    const partialDialog2 = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    fireEvent.click(partialDialog2.querySelector('md-filled-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('ENDPOINT', 'trial_endpoint_feedback', {
        comment: '很有帮助',
      });
    });
  });

  it('treats support_change matrix with fewer than 3 rows as unanswered on EXIT', async () => {
    vi.spyOn(intakeApi, 'getScaleDetail').mockResolvedValue(exitScaleDetail);
    const submitSpy = vi.spyOn(intakeApi, 'submitTrialAssessment').mockResolvedValue({
      success: true,
      assignmentId: 101,
      timepoint: 'ENDPOINT',
      scaleCode: 'trial_endpoint_feedback',
      status: 'COMPLETED',
      totalQuestionsAnswered: 3,
      completedAt: '2026-12-24T00:00:00Z',
    });

    localStorage.setItem(
      'intake_draft_8209220532_trial_endpoint_feedback_ENDPOINT',
      JSON.stringify({
        acceptability: 8,
        other_tool: 'no',
        support_change: { counsel: 'same', therapy: 'more' },
      })
    );

    render(
      <SnackbarProvider>
        <QuestionnairePlayerPage
          scaleCode="trial_endpoint_feedback"
          studentNumber="8209220532"
          trialTimepoint="ENDPOINT"
          onClose={vi.fn()}
        />
      </SnackbarProvider>
    );

    await screen.findByText('1. 可接受度');
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('下一题'));
    await screen.findByText('4. 其他补充意见');
    fireEvent.click(screen.getByText('完成并提交'));

    const partialDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    expect(partialDialog.textContent).toContain('还有 1 道题尚未作答');
    fireEvent.click(await screen.findByText('返回填写'));
    await screen.findByText('药物治疗');
    fireEvent.click(screen.getByText('下一题'));
    await screen.findByText('4. 其他补充意见');
    fireEvent.click(screen.getByText('完成并提交'));
    const confirmDialog = await screen.findByRole('alertdialog', { name: '还有题目未作答' });
    fireEvent.click(confirmDialog.querySelector('md-filled-button')!);

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('ENDPOINT', 'trial_endpoint_feedback', {
        acceptability: 8,
        other_tool: 'no',
        support_change: { counsel: 'same', therapy: 'more' },
      });
    });
  });
});
