import React from 'react';
import { PrimaryButton, OutlinedButton } from '../common/Buttons';
import { ScaleSummaryDto } from '../../api/intakeApi';
import { calculateScaleProgress } from '../../utils/progressUtils';

const TRIAL_TIMEPOINT_LABELS: Record<string, string> = {
  BASELINE: '基线',
  ENDPOINT: '终点',
  DAY_2: '第 2 天',
  DAY_4: '第 4 天',
  DAY_6: '第 6 天',
};

export const formatTrialTimepointLabel = (timepoint?: string | null): string | null =>
  timepoint ? (TRIAL_TIMEPOINT_LABELS[timepoint] ?? null) : null;

interface AssessmentCardProps {
  scale: ScaleSummaryDto;
  onStart: (code: string) => void;
  onView?: (code: string, timepoint?: string | null) => void;
}

export const AssessmentCard: React.FC<AssessmentCardProps> = ({
  scale,
  onStart,
  onView,
}) => {
  const isCompleted = scale.status === 'COMPLETED';
  const isInProgress = scale.status === 'IN_PROGRESS';
  const isDemographic = scale.code === 'demographics_survey';
  const isUnified = scale.code === 'comprehensive_student_intake_survey';
  const isEndpointFeedback = scale.code === 'trial_endpoint_feedback';
  const countLabel = isEndpointFeedback
    ? '4 组问题，共 6 步'
    : `${scale.questionCount} 题`;
  const timepointLabel = formatTrialTimepointLabel(scale.trialTimepoint);

  const { percentage, clampedAnswered, total } = calculateScaleProgress(
    scale.answeredCount,
    scale.questionCount
  );
  const showProgress = isInProgress && clampedAnswered > 0;

  return (
    <div
      className={`rounded-2xl bg-[var(--md-sys-color-surface-container-low)] transition-all duration-200 p-5 flex flex-col gap-3.5 ${
        isCompleted
          ? 'opacity-80'
          : 'hover:bg-[var(--md-sys-color-surface-container)]'
      }`}
    >
      {/* Header chips */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
              isUnified || isDemographic
                ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                : 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
            }`}
          >
            {isUnified ? '综合心身普查' : isDemographic ? '必填档案' : '心理测评'}
          </span>
          {timepointLabel && (
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
              {timepointLabel}
            </span>
          )}
        </div>

        <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
          约 {scale.estimatedMinutes} 分钟 • {countLabel}
        </span>
      </div>

      {/* Title & Description */}
      <div>
        <h3 className="text-base font-semibold text-[var(--md-sys-color-on-surface)] leading-snug">
          {scale.title}
        </h3>
        <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] line-clamp-2 mt-1 leading-relaxed">
          {scale.description}
        </p>
      </div>

      {/* Progress Bar */}
      {showProgress && (
        <div
          className="w-full flex flex-col gap-1.5 mt-1"
          role="progressbar"
          aria-valuenow={percentage}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${scale.title}作答进度`}
        >
          <md-linear-progress
            value={clampedAnswered}
            max={total || 1}
            style={{
              width: '100%',
              '--md-linear-progress-track-height': '6px',
              '--md-linear-progress-active-indicator-height': '6px',
              '--md-linear-progress-track-shape': '9999px',
              '--md-linear-progress-active-indicator-color': 'var(--md-sys-color-primary)',
              '--md-linear-progress-track-color': 'var(--md-sys-color-surface-container-highest)',
              display: 'block',
            } as React.CSSProperties}
          />
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[var(--md-sys-color-primary)]">
              {percentage}%
            </span>
            <span className="text-[var(--md-sys-color-on-surface-variant)]">
              {clampedAnswered} / {total} 题
            </span>
          </div>
        </div>
      )}

      {/* Action Area */}
      <div className="w-full flex justify-end pt-1">
        {scale.status === 'SKIPPED' ? (
          <span className="text-sm text-[var(--md-sys-color-on-surface-variant)]">已跳过</span>
        ) : isCompleted ? (
          <OutlinedButton
            label="查看已提交"
            className="min-h-[44px] px-4 text-xs font-medium"
            onClick={() =>
              scale.trialTimepoint
                ? onView?.(scale.code, scale.trialTimepoint)
                : onView?.(scale.code)
            }
          />
        ) : (
          <PrimaryButton
            label={
              isInProgress
                ? isUnified || isDemographic
                  ? '继续填报'
                  : '继续测评'
                : isUnified || isDemographic
                  ? '开始填报'
                  : '开始测评'
            }
            className="min-h-[44px] px-5 text-sm font-medium"
            onClick={() => onStart(scale.code)}
          />
        )}
      </div>
    </div>
  );
};
