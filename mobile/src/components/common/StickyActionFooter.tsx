import React from 'react';

export interface StickyActionFooterProps {
  children: React.ReactNode;
  /** Extra spacing below the safe-area inset in px (default: 16). */
  bottomOffsetPx?: number;
  className?: string;
  innerClassName?: string;
}

/**
 * Shared safe-area-aware bottom action footer for full-screen mobile flows.
 */
export const StickyActionFooter: React.FC<StickyActionFooterProps> = ({
  children,
  bottomOffsetPx = 16,
  className = 'shrink-0 w-full bg-[var(--md-sys-color-surface)] p-4 sm:p-5 flex justify-center',
  innerClassName = 'w-full max-w-md',
}) => (
  <footer
    className={className}
    style={{ paddingBottom: `calc(env(safe-area-inset-bottom, 0px) + ${bottomOffsetPx}px)` }}
  >
    <div className={innerClassName}>{children}</div>
  </footer>
);
