import React from 'react';
import '@material/web/iconbutton/icon-button.js';
import { StickyActionFooter } from './StickyActionFooter';

export interface IntroScreenScaffoldProps {
  /** Short header label next to the back button. */
  headerLabel: string;
  backAriaLabel?: string;
  backDisabled?: boolean;
  hideBackButton?: boolean;
  onBack?: () => void;
  /** Optional header trailing slot. */
  headerTrailing?: React.ReactNode;
  /** Optional wrapper around the scrollable body (e.g. motion entrance). */
  children: React.ReactNode;
  /** Footer CTA node rendered inside `StickyActionFooter`. */
  footer?: React.ReactNode;
  /** Main container spacing class (default: `space-y-6`). */
  bodyClassName?: string;
}

/**
 * Shared pre-task / intro screen layout with transparent top bar,
 * scrollable `max-w-md` body, and safe-area pinned bottom CTA footer.
 */
export const IntroScreenScaffold: React.FC<IntroScreenScaffoldProps> = ({
  headerLabel,
  backAriaLabel = '返回',
  backDisabled = false,
  hideBackButton = false,
  onBack,
  headerTrailing,
  children,
  footer,
  bodyClassName = 'space-y-6',
}) => (
  <div className="w-full h-full flex flex-col justify-between overflow-hidden overscroll-contain bg-[var(--md-sys-color-surface)]">
    <header className="shrink-0 w-full bg-transparent">
      <div className="w-full px-4 sm:px-8 py-2.5 flex items-center justify-between min-h-[60px]">
        <div className="flex items-center gap-2 min-w-0">
          {!hideBackButton && onBack && (
            <md-icon-button
              onClick={onBack}
              aria-label={backAriaLabel}
              disabled={backDisabled || undefined}
            >
              <md-icon>arrow_back</md-icon>
            </md-icon-button>
          )}
          <span className="text-sm font-semibold text-[var(--md-sys-color-on-surface-variant)] truncate">
            {headerLabel}
          </span>
        </div>
        {headerTrailing}
      </div>
    </header>

    <main className="flex-1 w-full overflow-y-auto overscroll-contain flex justify-center">
      <div className={`w-full max-w-md p-5 sm:p-6 flex flex-col justify-start ${bodyClassName}`}>
        {children}
      </div>
    </main>

    {footer && <StickyActionFooter>{footer}</StickyActionFooter>}
  </div>
);
