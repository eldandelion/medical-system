import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
    expect(button.getAttribute('style') ?? '').toContain(
      '--md-filled-tonal-icon-button-icon-size: 20px',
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
    expect(button.getAttribute('style') ?? '').toContain(
      '--md-filled-tonal-icon-button-icon-size: 20px',
    );
  });

  it('stops click propagation when copy button is clicked inside a clickable row', () => {
    const onRowClick = vi.fn();
    const onCopyResult = vi.fn();

    render(
      <GroupedInfoList
        layout="stacked"
        onCopyResult={onCopyResult}
        items={[
          {
            label: '学号',
            value: '8209220532',
            copyable: true,
            onClick: onRowClick,
          },
        ]}
      />,
    );

    const button = screen.getByLabelText('复制学号');
    fireEvent.click(button);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('adds button keyboard semantics on clickable non-option rows and ignores nested button keydown', () => {
    const onRowClick = vi.fn();
    const onCopyResult = vi.fn();

    render(
      <GroupedInfoList
        layout="stacked"
        onCopyResult={onCopyResult}
        items={[
          {
            label: '学号',
            value: '8209220532',
            copyable: true,
            onClick: onRowClick,
          },
        ]}
      />,
    );

    const row = document.querySelector('.grouped-info-row') as HTMLElement;
    expect(row.getAttribute('role')).toBe('button');
    expect(row.getAttribute('tabindex')).toBe('0');

    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(onRowClick).toHaveBeenCalledTimes(2);

    const copyBtn = screen.getByLabelText('复制学号');
    fireEvent.keyDown(copyBtn, { key: 'Enter' });
    fireEvent.keyDown(copyBtn, { key: ' ' });
    expect(onRowClick).toHaveBeenCalledTimes(2);
  });
});
