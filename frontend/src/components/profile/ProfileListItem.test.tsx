import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ProfileListItem } from './ProfileListItem';

afterEach(() => {
  cleanup();
});

describe('ProfileListItem', () => {
  it('applies button semantics, keyboard activation, and interactive classes when onClick is provided', () => {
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
    expect(row.getAttribute('role')).toBe('button');
    expect(row.getAttribute('tabindex')).toBe('0');
    expect(row.className).toContain('cursor-pointer');
    expect(row.className).toContain('hover:bg-[var(--md-sys-color-surface-variant)]');

    fireEvent.click(screen.getByText('姓名'));
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(handleClick).toHaveBeenCalledTimes(3);
  });

  it('omits button semantics, cursor-pointer, and hover classes when onClick is omitted', () => {
    const { container } = render(
      <ProfileListItem
        icon="supervisor_account"
        title="主任辅导员"
        value="王主任"
      />
    );

    expect(screen.getByText('主任辅导员')).toBeDefined();
    expect(screen.getByText('王主任')).toBeDefined();

    const row = container.firstElementChild as HTMLElement;
    expect(row.getAttribute('role')).toBeNull();
    expect(row.getAttribute('tabindex')).toBeNull();
    expect(row.className).not.toContain('cursor-pointer');
    expect(row.className).not.toContain('hover:bg-[var(--md-sys-color-surface-variant)]');

    expect(() => fireEvent.click(row)).not.toThrow();
  });
});
