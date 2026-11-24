import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge Component', () => {
  it('renders label, default tonal container fill, and status dot without outline border', () => {
    const { container } = render(
      <StatusBadge label="已批准" dotColorClass="bg-[var(--md-sys-color-primary)]" />
    );

    expect(screen.getByText('已批准')).toBeDefined();
    const badge = container.querySelector('span');
    expect(badge?.className).not.toContain('border');
    expect(badge?.className).toContain('bg-[var(--md-sys-color-surface-container-high)]');
    expect(badge?.className).toContain('text-[var(--md-sys-color-on-surface-variant)]');

    const dot = container.querySelector('span > span:first-child');
    expect(dot?.className).toContain('rounded-full');
    expect(dot?.className).toContain('bg-[var(--md-sys-color-primary)]');
  });

  it('supports custom tonal containerClassName and applies shadow when isSelected is true', () => {
    const { container } = render(
      <StatusBadge
        label="待审批"
        containerClassName="bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]"
        dotColorClass="bg-[var(--md-sys-color-tertiary)]"
        isSelected={true}
      />
    );

    const badge = container.querySelector('span');
    expect(badge?.className).toContain('bg-[var(--md-sys-color-tertiary-container)]');
    expect(badge?.className).toContain('shadow-xs');
    expect(badge?.className).not.toContain('border');
  });

  it('includes group variant shadow class for automatic row selection styling', () => {
    const { container } = render(
      <StatusBadge label="已完成" dotColorClass="bg-[var(--md-sys-color-primary)]" />
    );

    const badge = container.querySelector('span');
    expect(badge?.className).toContain('group-[.bg-\\[var\\(--md-sys-color-secondary-container\\)\\]]:shadow-xs');
  });

  it('supports children as content', () => {
    render(
      <StatusBadge dotColorClass="bg-red-500">
        <span>Custom Content</span>
      </StatusBadge>
    );

    expect(screen.getByText('Custom Content')).toBeDefined();
  });

  it('supports title attribute', () => {
    const { container } = render(
      <StatusBadge label="待处理" dotColorClass="bg-yellow-500" title="提示信息" />
    );

    const badge = container.querySelector('span');
    expect(badge?.getAttribute('title')).toBe('提示信息');
  });
});
