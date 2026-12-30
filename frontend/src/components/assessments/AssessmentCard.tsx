import * as React from 'react';

interface AssessmentCardProps {
  title: string;
  assignedBy: {
    name: string;
    initial: string;
  };
  type: string;
  completionPercentage: number;
  duration: string;
  actionLabel: string;
  onAction?: () => void;
  onMoreClick?: () => void;
}

export function AssessmentCard({
  title,
  assignedBy,
  type,
  completionPercentage,
  duration,
  actionLabel,
  onAction,
  onMoreClick
}: AssessmentCardProps) {
  const showProgress = completionPercentage > 0 && completionPercentage < 100;

  return (
    <div className="rounded-xl border border-[var(--md-sys-color-outline-variant)]/50 bg-transparent p-6 flex flex-col gap-4 relative">
      {/* More Options */}
      <div className="absolute top-5 right-4 text-[var(--md-sys-color-on-surface-variant)]">
        <md-icon-button className="scale-75" aria-label="更多操作" onClick={onMoreClick}>
          <md-icon>more_horiz</md-icon>
        </md-icon-button>
      </div>

      {/* Header: Profile & Name */}
      <div className="flex items-center gap-3 mb-1">
        <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
          {assignedBy.initial}
        </div>
        <span className="text-[14px] font-medium text-[var(--md-sys-color-on-surface)]">{assignedBy.name}</span>
      </div>

      {/* Title & Subtitle */}
      <div>
        <h3 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)]">{title}</h3>
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
          {type} • 已完成 {completionPercentage}% • {duration}
        </p>
      </div>

      {/* Progress Bar */}
      {showProgress && (
        <div
          role="progressbar"
          aria-valuenow={completionPercentage}
          aria-valuemin={0}
          aria-valuemax={100}
          className="w-full h-[6px] bg-[var(--md-sys-color-surface-variant)] rounded-full overflow-hidden mt-1"
        >
          <div
            className="h-full bg-[var(--md-sys-color-primary)] rounded-full transition-all duration-500"
            style={{ width: `${completionPercentage}%` }}
          ></div>
        </div>
      )}

      {/* Action Button */}
      <div className="flex justify-end mt-2">
        <button
          type="button"
          onClick={onAction}
          className="h-[40px] px-6 bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] rounded-full text-sm font-medium hover:opacity-90 transition shadow-sm outline-none cursor-pointer"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
}
