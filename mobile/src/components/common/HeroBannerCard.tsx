import React from 'react';

export interface HeroBannerCardProps {
  ariaLabel: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  headingAs?: 'h3' | 'h4';
  titleClassName?: string;
  action?: React.ReactNode;
  actionClassName?: string;
  className?: string;
}

/**
 * Prominent secondary-container hero banner card with M3 level-1 elevation.
 * Used for featured entry points (e.g., 7-day trial banner, daily short measure).
 */
export const HeroBannerCard: React.FC<HeroBannerCardProps> = ({
  ariaLabel,
  title,
  subtitle,
  headingAs = 'h3',
  titleClassName = 'text-balance text-2xl leading-8 font-normal text-[var(--md-sys-color-on-surface)]',
  action,
  actionClassName = 'flex justify-end shrink-0',
  className = '',
}) => {
  const Heading = headingAs;

  return (
    <section
      aria-label={ariaLabel}
      className={`relative rounded-2xl p-4 sm:p-5 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
    >
      <md-elevation style={{ '--md-elevation-level': '1' } as React.CSSProperties} />
      <div className="min-w-0">
        <Heading className={titleClassName}>{title}</Heading>
        {subtitle && (
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-secondary-container)]/80 mt-0.5 flex items-center gap-1.5">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className={actionClassName}>{action}</div>}
    </section>
  );
};
