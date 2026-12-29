import React from 'react';
import { OutlinedButton, PrimaryButton } from './Buttons';

export interface LoadingStateProps {
  message?: string;
  className?: string;
}

/** Accessible loading indicator with `<md-circular-progress>`. */
export const LoadingState: React.FC<LoadingStateProps> = ({
  message,
  className = 'py-12',
}) => (
  <div
    role="status"
    aria-live="polite"
    className={`flex flex-col items-center justify-center ${className}`}
  >
    <md-circular-progress indeterminate></md-circular-progress>
    {message && (
      <span className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-3">
        {message}
      </span>
    )}
  </div>
);

export interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryVariant?: 'filled' | 'outlined';
  className?: string;
}

/** Accessible error container with optional retry button. */
export const ErrorState: React.FC<ErrorStateProps> = ({
  message,
  onRetry,
  retryLabel = '重新加载',
  retryVariant = 'filled',
  className = 'p-6 text-center rounded-2xl',
}) => (
  <div
    role="alert"
    className={`${className} bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]`}
  >
    <p className="text-sm font-medium">{message}</p>
    {onRetry && (
      <div className="mt-3">
        {retryVariant === 'outlined' ? (
          <OutlinedButton
            label={retryLabel}
            icon="refresh"
            className="min-h-[44px] px-4 text-xs rounded-full"
            onClick={onRetry}
          />
        ) : (
          <PrimaryButton
            label={retryLabel}
            icon="refresh"
            onClick={onRetry}
          />
        )}
      </div>
    )}
  </div>
);

export interface EmptyStateProps {
  icon: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}

/** Centered empty state using `<md-icon>` and muted text. */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  message,
  action,
  className = 'py-12',
}) => (
  <div
    className={`${className} flex flex-col items-center justify-center text-center text-[var(--md-sys-color-on-surface-variant)]`}
  >
    <md-icon
      style={{ '--md-icon-size': '48px', fontSize: '48px', opacity: 0.5 } as React.CSSProperties}
    >
      {icon}
    </md-icon>
    <p className="text-sm mt-3 font-medium">{message}</p>
    {action && <div className="mt-3">{action}</div>}
  </div>
);
