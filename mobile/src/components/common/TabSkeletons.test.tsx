import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  SkeletonBlock,
  AssessmentsTabSkeleton,
  TrialHubTabSkeleton,
  ReferralsTabSkeleton,
  NotificationsTabSkeleton,
  TeacherDispatchTabSkeleton,
} from './TabSkeletons';

describe('SkeletonBlock', () => {
  it('renders an aria-hidden shimmer element with custom className', () => {
    const { container } = render(<SkeletonBlock className="h-4 w-24 rounded-full" />);
    const block = container.firstElementChild;
    expect(block).not.toBeNull();
    expect(block?.getAttribute('aria-hidden')).toBe('true');
    expect(block?.classList.contains('m3-shimmer')).toBe(true);
    expect(block?.classList.contains('h-4')).toBe(true);
    expect(block?.classList.contains('w-24')).toBe(true);
    expect(block?.classList.contains('rounded-full')).toBe(true);
  });
});

describe('TabSkeletons', () => {
  it('renders AssessmentsTabSkeleton inline (without chrome) with 3 cards', () => {
    const { container } = render(<AssessmentsTabSkeleton includeChrome={false} />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('加载问卷列表中...');
    expect(container.querySelector('md-circular-progress')).toBeNull();
    expect(container.querySelectorAll('[data-testid="assessment-skeleton-card"]')).toHaveLength(3);
    expect(container.querySelector('[data-testid="assessments-skeleton-filter"]')).toBeNull();
    expect(container.querySelector('[data-testid="assessments-skeleton-hero"]')).toBeNull();
    expect(container.querySelectorAll('.m3-shimmer').length).toBeGreaterThan(0);
  });

  it('renders AssessmentsTabSkeleton with chrome and optional hero banner', () => {
    const { container, rerender } = render(
      <AssessmentsTabSkeleton includeChrome showHeroBanner />
    );
    expect(container.querySelector('[data-testid="assessments-skeleton-filter"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="assessments-skeleton-hero"]')).not.toBeNull();

    rerender(<AssessmentsTabSkeleton includeChrome showHeroBanner={false} />);
    expect(container.querySelector('[data-testid="assessments-skeleton-filter"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="assessments-skeleton-hero"]')).toBeNull();
  });

  it('renders TrialHubTabSkeleton with grouped capsule corners and 2px gap', () => {
    const { container } = render(<TrialHubTabSkeleton />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('正在同步 7 天训练日程...');
    expect(container.querySelector('md-circular-progress')).toBeNull();

    const studyCard = container.querySelector('[data-testid="trial-skeleton-study-card"]');
    expect(studyCard?.classList.contains('rounded-[20px]')).toBe(true);

    const groups = container.querySelectorAll('[data-testid="trial-skeleton-day-group"]');
    expect(groups).toHaveLength(2);
    expect(groups[0].classList.contains('gap-[2px]')).toBe(true);
    expect(groups[0].children[0].classList.contains('rounded-t-[20px]')).toBe(true);
    expect(groups[0].children[0].classList.contains('rounded-b-[4px]')).toBe(true);
    expect(groups[0].children[1].classList.contains('rounded-t-[4px]')).toBe(true);
    expect(groups[0].children[1].classList.contains('rounded-b-[20px]')).toBe(true);
  });

  it('renders ReferralsTabSkeleton inline and with chrome', () => {
    const { container, rerender } = render(<ReferralsTabSkeleton includeChrome={false} />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('加载转诊记录中...');
    expect(container.querySelector('md-circular-progress')).toBeNull();
    expect(container.querySelectorAll('[data-testid="referral-skeleton-card"]')).toHaveLength(3);
    expect(container.querySelector('[data-testid="referrals-skeleton-filter"]')).toBeNull();

    rerender(<ReferralsTabSkeleton includeChrome />);
    expect(container.querySelector('[data-testid="referrals-skeleton-filter"]')).not.toBeNull();
  });

  it('renders NotificationsTabSkeleton inline and with chrome', () => {
    const { container, rerender } = render(<NotificationsTabSkeleton includeChrome={false} />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('加载消息通知中...');
    expect(container.querySelector('md-circular-progress')).toBeNull();
    expect(container.querySelectorAll('[data-testid="notification-skeleton-card"]')).toHaveLength(4);
    expect(container.querySelector('[data-testid="notifications-skeleton-bar"]')).toBeNull();

    rerender(<NotificationsTabSkeleton includeChrome />);
    expect(container.querySelector('[data-testid="notifications-skeleton-bar"]')).not.toBeNull();
  });

  it('renders TeacherDispatchTabSkeleton inline and with chrome', () => {
    const { container, rerender } = render(<TeacherDispatchTabSkeleton includeChrome={false} />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('加载中…');
    expect(container.querySelector('md-circular-progress')).toBeNull();
    expect(container.querySelector('[data-testid="dispatch-skeleton-heading"]')).toBeNull();
    expect(container.querySelector('[data-testid="dispatch-skeleton-scale-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="dispatch-skeleton-student-card"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="dispatch-skeleton-submit"]')).not.toBeNull();

    rerender(<TeacherDispatchTabSkeleton includeChrome />);
    expect(container.querySelector('[data-testid="dispatch-skeleton-heading"]')).not.toBeNull();
  });
});
