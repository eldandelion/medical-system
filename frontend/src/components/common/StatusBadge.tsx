import * as React from 'react';

export interface StatusBadgeProps {
  children?: React.ReactNode;
  label?: React.ReactNode;
  dotColorClass: string;
  containerClassName?: string;
  className?: string;
  title?: string;
  isSelected?: boolean;
}

const DEFAULT_CONTAINER_CLASS =
  'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]';

export function StatusBadge({
  children,
  label,
  dotColorClass,
  containerClassName = DEFAULT_CONTAINER_CLASS,
  className = '',
  title,
  isSelected,
}: StatusBadgeProps) {
  const content = children ?? label;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium transition-colors ${containerClassName} ${
        isSelected
          ? 'shadow-xs'
          : 'group-[.bg-\\[var\\(--md-sys-color-secondary-container\\)\\]]:shadow-xs'
      } ${className}`}
      title={title}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColorClass}`} aria-hidden="true" />
      <span>{content}</span>
    </span>
  );
}
