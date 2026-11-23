import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ProfileListItem } from './ProfileListItem';

afterEach(() => {
  cleanup();
});

describe('ProfileListItem', () => {
  it('applies interactive hover and cursor-pointer classes when onClick is provided', () => {
    const handleClick = vi.fn();
    const { container } = render(
      <ProfileListItem
        icon="badge"
        title="姓名"
        value="张伟"
        onClick={handleClick}
      />
    );

    const row = container.firstElementChild as HTMLElement;
    expect(row.className).toContain('cursor-pointer');
    expect(row.className).toContain('hover:bg-[var(--md-sys-color-surface-variant)]');

    fireEvent.click(screen.getByText('姓名'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('does not apply cursor-pointer or hover surface classes when onClick is omitted', () => {
    const { container } = render(
      <ProfileListItem
        icon="supervisor_account"
        title="主任辅导员"
        value="王主任 · 13800138003"
      />
    );

    expect(screen.getByText('主任辅导员')).toBeDefined();
    expect(screen.getByText('王主任 · 13800138003')).toBeDefined();

    const row = container.firstElementChild as HTMLElement;
    expect(row.className).not.toContain('cursor-pointer');
    expect(row.className).not.toContain('hover:bg-[var(--md-sys-color-surface-variant)]');

    expect(() => fireEvent.click(row)).not.toThrow();
  });
});
