import React from 'react';

export type StatusBadgeTone =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'error'
  | 'surface'
  | 'muted';

export type StatusBadgeSize = 'sm' | 'md';

const TONE_CLASSES: Record<StatusBadgeTone, string> = {
  primary:
    'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]',
  secondary:
    'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]',
  tertiary:
    'bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]',
  error:
    'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]',
  surface:
    'bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]',
  muted:
    'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]',
};

const SIZE_CLASSES: Record<StatusBadgeSize, string> = {
  sm: 'px-2 py-0.5 text-[11px] leading-tight gap-1',
  md: 'px-2.5 py-0.5 text-xs leading-tight gap-1',
};

export interface StatusBadgeProps {
  children: React.ReactNode;
  tone?: StatusBadgeTone;
  size?: StatusBadgeSize;
  icon?: string;
  iconSize?: number;
  className?: string;
  title?: string;
  ariaLabel?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Shared M3 pill/badge primitive for statuses, categories, and short metadata labels.
 * Renders a `<button type="button">` when `onClick` is supplied, otherwise a `<span>`.
 */
export const StatusBadge: React.FC<StatusBadgeProps> = ({
  children,
  tone = 'secondary',
  size = 'sm',
  icon,
  iconSize = 14,
  className = '',
  title,
  ariaLabel,
  onClick,
}) => {
  const classes = `inline-flex items-center rounded-full font-semibold whitespace-nowrap shrink-0 ${TONE_CLASSES[tone]} ${SIZE_CLASSES[size]} ${className}`;
  const iconNode = icon ? (
    <md-icon
      aria-hidden="true"
      style={
        {
          '--md-icon-size': `${iconSize}px`,
          fontSize: `${iconSize}px`,
          width: `${iconSize}px`,
          height: `${iconSize}px`,
        } as React.CSSProperties
      }
    >
      {icon}
    </md-icon>
  ) : null;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={ariaLabel}
        className={`${classes} cursor-pointer transition-opacity hover:opacity-90`}
      >
        {iconNode}
        {children}
      </button>
    );
  }

  return (
    <span className={classes} title={title}>
      {iconNode}
      {children}
    </span>
  );
};
