import React from 'react';
import { getGroupedItemCornerRadius } from '../../utils/groupedListRadius';

export interface SkeletonBlockProps {
  className?: string;
}

/** Accessible decorative shimmer bone styled via `.m3-shimmer` in `index.css`. */
export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({ className = '' }) => (
  <div aria-hidden="true" className={`m3-shimmer ${className}`} />
);

interface TabSkeletonProps {
  includeChrome?: boolean;
}

export interface AssessmentsTabSkeletonProps extends TabSkeletonProps {
  showHeroBanner?: boolean;
}

/** Tailored shimmer skeleton matching `AssessmentsPage` and `AssessmentCard` layout. */
export const AssessmentsTabSkeleton: React.FC<AssessmentsTabSkeletonProps> = ({
  includeChrome = false,
  showHeroBanner = true,
}) => (
  <div role="status" aria-live="polite" className="space-y-4">
    <span className="sr-only">加载问卷列表中...</span>

    {includeChrome && (
      <div
        aria-hidden="true"
        data-testid="assessments-skeleton-filter"
        className="-mx-4 sm:-mx-5 px-4 sm:px-5 pt-5 sm:pt-6 pb-3 flex justify-start"
      >
        <SkeletonBlock className="h-10 w-56 rounded-full" />
      </div>
    )}

    {includeChrome && showHeroBanner && (
      <div
        aria-hidden="true"
        data-testid="assessments-skeleton-hero"
        className="rounded-2xl p-4 sm:p-5 bg-[var(--md-sys-color-surface-container-low)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="space-y-2 flex-1">
          <SkeletonBlock className="h-6 w-36 rounded-md" />
          <SkeletonBlock className="h-3.5 w-52 max-w-full rounded-md" />
        </div>
        <SkeletonBlock className="h-11 w-24 rounded-full shrink-0" />
      </div>
    )}

    <div aria-hidden="true" className="space-y-3.5">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          data-testid="assessment-skeleton-card"
          className="rounded-2xl bg-[var(--md-sys-color-surface-container-low)] p-5 flex flex-col gap-3.5"
        >
          <div className="flex items-center justify-between gap-3">
            <SkeletonBlock className="h-5 w-16 rounded-full" />
            <SkeletonBlock className="h-3.5 w-20 rounded-md" />
          </div>

          <div className="space-y-2">
            <SkeletonBlock className="h-5 w-3/4 rounded-md" />
            <SkeletonBlock className="h-3.5 w-full rounded-md" />
            <SkeletonBlock className="h-3.5 w-2/3 rounded-md" />
          </div>

          {index === 1 && <SkeletonBlock className="h-1.5 w-full rounded-full" />}

          <div className="flex justify-end pt-1">
            <SkeletonBlock className="h-11 w-28 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

/** Tailored shimmer skeleton matching `TrialHubPage` hero, study capsule, and 7-day grouped timeline. */
export const TrialHubTabSkeleton: React.FC = () => (
  <div role="status" aria-live="polite" className="space-y-4">
    <span className="sr-only">正在同步 7 天训练日程...</span>

    <div
      aria-hidden="true"
      className="rounded-2xl p-4 sm:p-5 bg-[var(--md-sys-color-surface-container-low)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="space-y-2 flex-1">
        <SkeletonBlock className="h-7 w-40 rounded-md" />
        <SkeletonBlock className="h-3.5 w-52 max-w-full rounded-md" />
      </div>
      <SkeletonBlock className="h-10 w-24 rounded-full shrink-0" />
    </div>

    <div
      aria-hidden="true"
      data-testid="trial-skeleton-study-card"
      className="rounded-[20px] px-4 py-3.5 min-h-[56px] bg-[var(--md-sys-color-surface-container-low)] flex items-center gap-4"
    >
      <SkeletonBlock className="h-[22px] w-[22px] rounded-full shrink-0" />
      <div className="flex-1 space-y-1.5">
        <SkeletonBlock className="h-4 w-28 rounded-md" />
        <SkeletonBlock className="h-3 w-44 max-w-full rounded-md" />
      </div>
    </div>

    <div aria-hidden="true" className="space-y-6 pt-1">
      <div className="px-1 flex items-center justify-between">
        <SkeletonBlock className="h-8 w-36 rounded-md" />
        <SkeletonBlock className="h-3.5 w-14 rounded-md" />
      </div>

      {[0, 1].map((dayIndex) => (
        <div key={dayIndex} className="space-y-1.5">
          <div className="px-1 flex items-center gap-2">
            <SkeletonBlock className="h-1.5 w-1.5 rounded-full" />
            <SkeletonBlock className="h-3.5 w-24 rounded-md" />
          </div>

          <div
            data-testid="trial-skeleton-day-group"
            className="flex flex-col gap-[2px] w-full"
          >
            {[0, 1].map((rowIndex) => (
              <div
                key={rowIndex}
                className={`px-4 py-3.5 min-h-[56px] bg-[var(--md-sys-color-surface-container-low)] flex items-center gap-4 ${getGroupedItemCornerRadius(
                  rowIndex,
                  2
                )}`}
              >
                <SkeletonBlock className="h-[22px] w-[22px] rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5 min-w-0">
                  <SkeletonBlock className="h-4 w-3/5 rounded-md" />
                  <SkeletonBlock className="h-3 w-2/5 rounded-md" />
                </div>
                <SkeletonBlock className="h-10 w-16 rounded-full shrink-0" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);

/** Tailored shimmer skeleton matching `ReferralsPage` and `ReferralCard` layout. */
export const ReferralsTabSkeleton: React.FC<TabSkeletonProps> = ({
  includeChrome = false,
}) => (
  <div role="status" aria-live="polite" className="space-y-4">
    <span className="sr-only">加载转诊记录中...</span>

    {includeChrome && (
      <div
        aria-hidden="true"
        data-testid="referrals-skeleton-filter"
        className="-mx-4 sm:-mx-5 px-4 sm:px-5 pt-5 sm:pt-6 pb-3 flex justify-start"
      >
        <SkeletonBlock className="h-10 w-56 rounded-full" />
      </div>
    )}

    <div aria-hidden="true" className="space-y-3.5">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          data-testid="referral-skeleton-card"
          className="rounded-2xl bg-[var(--md-sys-color-surface-container-low)] p-4"
        >
          <div className="flex items-center gap-2">
            <SkeletonBlock className="size-[18px] rounded-full shrink-0" />
            <SkeletonBlock className="h-3 w-28 rounded-md" />
            <SkeletonBlock className="h-3 w-16 rounded-md" />
          </div>

          <div className="mt-4 space-y-2">
            <SkeletonBlock className="h-5 w-2/3 rounded-md" />
            <SkeletonBlock className="h-3.5 w-full rounded-md" />
            <SkeletonBlock className="h-3.5 w-4/5 rounded-md" />
          </div>

          <div className="mt-4 flex items-center gap-1.5">
            <SkeletonBlock className="h-6 w-14 rounded-md" />
            <SkeletonBlock className="h-6 w-16 rounded-md" />
            <SkeletonBlock className="h-6 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

/** Tailored shimmer skeleton matching `NotificationsPage` summary bar and cards. */
export const NotificationsTabSkeleton: React.FC<TabSkeletonProps> = ({
  includeChrome = false,
}) => (
  <div role="status" aria-live="polite" className="space-y-4">
    <span className="sr-only">加载消息通知中...</span>

    {includeChrome && (
      <div
        aria-hidden="true"
        data-testid="notifications-skeleton-bar"
        className="flex items-center justify-between gap-3 px-1"
      >
        <SkeletonBlock className="h-3.5 w-24 rounded-md" />
        <SkeletonBlock className="h-11 w-24 rounded-full shrink-0" />
      </div>
    )}

    <div aria-hidden="true" className="space-y-3">
      {[0, 1, 2, 3].map((index) => (
        <div
          key={index}
          data-testid="notification-skeleton-card"
          className="rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] p-4"
        >
          <div className="flex items-start gap-3">
            <SkeletonBlock className="h-[22px] w-[22px] rounded-full shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SkeletonBlock className="h-3.5 w-16 rounded-md" />
                  {index === 0 && <SkeletonBlock className="h-4 w-10 rounded-full" />}
                </div>
                <SkeletonBlock className="h-3 w-12 rounded-md shrink-0" />
              </div>
              <SkeletonBlock className="h-3.5 w-full rounded-md" />
              <SkeletonBlock className="h-3.5 w-3/4 rounded-md" />
            </div>
          </div>

          {index === 0 && (
            <div className="mt-3 pl-[34px] flex justify-end">
              <SkeletonBlock className="h-11 w-24 rounded-full" />
            </div>
          )}
        </div>
      ))}
    </div>
  </div>
);

/** Tailored shimmer skeleton matching `TeacherDispatchPage` selector cards and submit button. */
export const TeacherDispatchTabSkeleton: React.FC<TabSkeletonProps> = ({
  includeChrome = false,
}) => (
  <div role="status" aria-live="polite" className="flex flex-col gap-3">
    <span className="sr-only">加载中…</span>

    {includeChrome && (
      <div aria-hidden="true" data-testid="dispatch-skeleton-heading">
        <SkeletonBlock className="h-7 w-24 rounded-md" />
      </div>
    )}

    <div
      aria-hidden="true"
      data-testid="dispatch-skeleton-scale-card"
      className="rounded-2xl bg-[var(--md-sys-color-surface-container)] p-4 flex flex-col gap-3"
    >
      <SkeletonBlock className="h-4 w-24 rounded-md" />
      {[0, 1].map((index) => (
        <div key={index} className="min-h-[44px] py-2 px-1 flex items-center gap-3">
          <SkeletonBlock className="h-5 w-5 rounded-full shrink-0" />
          <SkeletonBlock className="h-4 w-2/3 rounded-md" />
        </div>
      ))}
      <SkeletonBlock className="h-[56px] w-full rounded-[4px]" />
    </div>

    <div
      aria-hidden="true"
      data-testid="dispatch-skeleton-student-card"
      className="rounded-2xl bg-[var(--md-sys-color-surface-container)] p-4 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <SkeletonBlock className="h-4 w-24 rounded-md" />
        <SkeletonBlock className="h-8 w-16 rounded-full" />
      </div>
      <SkeletonBlock className="h-[56px] w-full rounded-[4px]" />
      {[0, 1, 2].map((index) => (
        <div key={index} className="min-h-[44px] py-2 px-1 flex items-center gap-3">
          <SkeletonBlock className="h-[18px] w-[18px] rounded-[4px] shrink-0" />
          <div className="flex-1 space-y-1">
            <SkeletonBlock className="h-4 w-1/3 rounded-md" />
            <SkeletonBlock className="h-3 w-1/2 rounded-md" />
          </div>
        </div>
      ))}
    </div>

    <div aria-hidden="true" data-testid="dispatch-skeleton-submit" className="mt-1">
      <SkeletonBlock className="h-12 w-full rounded-full" />
    </div>
  </div>
);
