import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GroupedInfoList } from './GroupedInfoList';

describe('GroupedInfoList copy icon button', () => {
  it('renders md-filled-tonal-icon-button with content_copy icon in horizontal layout', () => {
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

    const button = screen.getByLabelText('复制电话');
    expect(button.tagName.toLowerCase()).toBe('md-filled-tonal-icon-button');
    const icon = button.querySelector('md-icon');
    expect(icon).not.toBeNull();
    expect(icon?.textContent?.trim()).toBe('content_copy');
    expect(button.getAttribute('style') ?? '').toContain(
      '--md-filled-tonal-icon-button-container-color',
    );
  });

  it('renders md-filled-tonal-icon-button with content_copy icon in stacked layout', () => {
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

    const button = screen.getByLabelText('复制邮箱');
    expect(button.tagName.toLowerCase()).toBe('md-filled-tonal-icon-button');
    const icon = button.querySelector('md-icon');
    expect(icon).not.toBeNull();
    expect(icon?.textContent?.trim()).toBe('content_copy');
    expect(button.getAttribute('style') ?? '').toContain(
      '--md-filled-tonal-icon-button-container-color',
    );
  });
});
