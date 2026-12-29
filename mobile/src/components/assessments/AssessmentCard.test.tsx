import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AssessmentCard } from './AssessmentCard';
import { ScaleSummaryDto } from '../../api/intakeApi';

describe('AssessmentCard', () => {
  const mockUncompletedScale: ScaleSummaryDto = {
    code: 'phq_9',
    title: 'PHQ-9 抑郁健康问卷',
    subtitle: '情绪评估',
    description: '评估过去两周内的心理健康状况与日常情绪体验',
    questionCount: 9,
    estimatedMinutes: 2,
    status: 'NOT_STARTED',
    answeredCount: 0,
    completionPercentage: 0,
  };

  const mockCompletedScale: ScaleSummaryDto = {
    code: 'demographics_survey',
    title: '个人基本信息核对',
    subtitle: '新生入学档案',
    description: '身份证号、民族、专业与紧急联系人',
    questionCount: 8,
    estimatedMinutes: 3,
    status: 'COMPLETED',
    answeredCount: 8,
    completionPercentage: 100,
  };

  it('renders uncompleted scale with start button, correct labels, and no progress bar', () => {
    const handleStart = vi.fn();
    render(<AssessmentCard scale={mockUncompletedScale} onStart={handleStart} />);

    expect(screen.getByText('PHQ-9 抑郁健康问卷')).toBeDefined();
    expect(screen.queryByText('情绪评估')).toBeNull();
    expect(screen.getByText(/约 2 分钟 • 9 题/)).toBeDefined();
    expect(screen.queryByRole('progressbar')).toBeNull();

    const startBtn = screen.getByText('开始测评');
    expect(startBtn).toBeDefined();

    fireEvent.click(startBtn);
    expect(handleStart).toHaveBeenCalledWith('phq_9');
  });

  it('renders completed scale with view button and without progress bar', () => {
    const handleView = vi.fn();
    render(<AssessmentCard scale={mockCompletedScale} onStart={vi.fn()} onView={handleView} />);

    expect(screen.getByText('个人基本信息核对')).toBeDefined();
    expect(screen.queryByText('已完成')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();

    const viewBtn = screen.getByText('查看已提交');
    expect(viewBtn).toBeDefined();

    fireEvent.click(viewBtn);
    expect(handleView).toHaveBeenCalledWith('demographics_survey');
  });

  it('renders in-progress scale with progress bar and summary when answeredCount > 0', () => {
    const mockInProgressScale: ScaleSummaryDto = {
      code: 'phq_9',
      title: 'PHQ-9 抑郁健康问卷',
      description: '评估过去两周内的心理健康状况与日常情绪体验',
      questionCount: 9,
      estimatedMinutes: 2,
      status: 'IN_PROGRESS',
      answeredCount: 3,
      completionPercentage: 33,
    };

    const handleStart = vi.fn();
    render(<AssessmentCard scale={mockInProgressScale} onStart={handleStart} />);

    expect(screen.queryByText('进行中')).toBeNull();
    expect(screen.queryByText('作答进度')).toBeNull();
    expect(screen.getByText('33%')).toBeDefined();
    expect(screen.getByText('3 / 9 题')).toBeDefined();

    const progressBar = screen.getByRole('progressbar');
    expect(progressBar).toBeDefined();
    expect(progressBar.getAttribute('aria-valuenow')).toBe('33');
    expect(progressBar.getAttribute('aria-valuemin')).toBe('0');
    expect(progressBar.getAttribute('aria-valuemax')).toBe('100');

    const progressElement = progressBar.querySelector('md-linear-progress');
    expect(progressElement).not.toBeNull();
    expect(progressElement?.getAttribute('value')).toBe('3');
    expect(progressElement?.getAttribute('max')).toBe('9');

    const resumeBtn = screen.getByText('继续测评');
    expect(resumeBtn).toBeDefined();

    fireEvent.click(resumeBtn);
    expect(handleStart).toHaveBeenCalledWith('phq_9');
  });

  it('suppresses progress bar when in-progress scale has 0 answered questions', () => {
    const mockEmptyProgressScale: ScaleSummaryDto = {
      code: 'phq_9',
      title: 'PHQ-9 抑郁健康问卷',
      description: '评估过去两周内的心理健康状况与日常情绪体验',
      questionCount: 9,
      estimatedMinutes: 2,
      status: 'IN_PROGRESS',
      answeredCount: 0,
      completionPercentage: 0,
    };

    render(<AssessmentCard scale={mockEmptyProgressScale} onStart={vi.fn()} />);

    expect(screen.queryByText('进行中')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('作答进度')).toBeNull();
    expect(screen.getByText('继续测评')).toBeDefined();
  });

  it('handles boundary edge cases cleanly and clamps answeredCount', () => {
    // answeredCount exceeds questionCount (e.g. 12 / 9)
    const mockOverflowScale: ScaleSummaryDto = {
      code: 'phq_9',
      title: 'PHQ-9 抑郁健康问卷',
      description: 'Test description',
      questionCount: 9,
      estimatedMinutes: 2,
      status: 'IN_PROGRESS',
      answeredCount: 12,
    };

    render(<AssessmentCard scale={mockOverflowScale} onStart={vi.fn()} />);

    expect(screen.getByText('100%')).toBeDefined();
    expect(screen.getByText('9 / 9 题')).toBeDefined();
    const progressBar = screen.getByRole('progressbar');
    expect(progressBar.getAttribute('aria-valuenow')).toBe('100');
  });

  it('displays grouped step count badge for trial_endpoint_feedback instead of 4 题 (QA-16)', () => {
    const exitScale: ScaleSummaryDto = {
      code: 'trial_endpoint_feedback',
      title: '第7天学习体验与同期帮助',
      description: '请回顾过去七天的学习经历。本问卷共 4 组问题，分 6 步呈现；最后一步意见反馈选填。',
      questionCount: 4,
      estimatedMinutes: 3,
      status: 'NOT_STARTED',
      answeredCount: 0,
      completionPercentage: 0,
    };

    render(<AssessmentCard scale={exitScale} onStart={vi.fn()} />);

    expect(screen.getByText(/约 3 分钟 • 4 组问题，共 6 步/)).toBeDefined();
    expect(screen.queryByText(/• 4 题/)).toBeNull();
  });

  it('hides BASELINE and ENDPOINT pills while forwarding timepoint to onView (QA-17)', () => {
    const handleView = vi.fn();
    const baselineScale: ScaleSummaryDto = {
      code: 'lsas_sr',
      title: 'LSAS-SR 社交焦虑量表',
      description: '社交焦虑评估',
      questionCount: 48,
      estimatedMinutes: 8,
      status: 'COMPLETED',
      answeredCount: 48,
      completionPercentage: 100,
      trialTimepoint: 'BASELINE',
    };

    const { rerender } = render(
      <AssessmentCard scale={baselineScale} onStart={vi.fn()} onView={handleView} />
    );

    expect(screen.queryByText('基线')).toBeNull();
    const categoryLabel = screen.getByText('心理测评');
    expect(categoryLabel.className).not.toContain('rounded-full');
    expect(categoryLabel.className).not.toContain('bg-[');
    fireEvent.click(screen.getByText('查看已提交'));
    expect(handleView).toHaveBeenCalledWith('lsas_sr', 'BASELINE');

    rerender(
      <AssessmentCard
        scale={{ ...baselineScale, trialTimepoint: 'ENDPOINT' }}
        onStart={vi.fn()}
        onView={handleView}
      />
    );
    expect(screen.queryByText('终点')).toBeNull();
  });
});
