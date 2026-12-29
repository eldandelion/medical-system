import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GroupedInfoList } from './GroupedInfoList';

describe('GroupedInfoList copy icon sizing', () => {
  it('renders copy icon at 20px (not 14px) in horizontal layout', () => {
    render(
      <GroupedInfoList
        layout="horizontal"
        items={[
          {
            label: '电话',
            value: '13800138000',
            copyable: true,
          },
        ]}
      />,
    );

    const button = screen.getByRole('button', { name: '复制电话' });
    const icon = button.querySelector('.material-symbols-outlined');
    expect(icon).not.toBeNull();
    expect(icon?.textContent?.trim()).toBe('content_copy');
    expect(icon?.classList.contains('text-[14px]')).toBe(false);
    expect(icon?.classList.contains('text-[20px]')).toBe(true);
    expect(button.classList.contains('w-8')).toBe(true);
    expect(button.classList.contains('h-8')).toBe(true);
  });

  it('renders copy icon at 20px (not 14px) in stacked layout', () => {
    render(
      <GroupedInfoList
        layout="stacked"
        items={[
          {
            label: '邮箱',
            value: 'test@example.edu',
            copyable: true,
          },
        ]}
      />,
    );

    const button = screen.getByRole('button', { name: '复制邮箱' });
    const icon = button.querySelector('.material-symbols-outlined');
    expect(icon).not.toBeNull();
    expect(icon?.textContent?.trim()).toBe('content_copy');
    expect(icon?.classList.contains('text-[14px]')).toBe(false);
    expect(icon?.classList.contains('text-[20px]')).toBe(true);
    expect(button.classList.contains('w-8')).toBe(true);
    expect(button.classList.contains('h-8')).toBe(true);
  });
});
