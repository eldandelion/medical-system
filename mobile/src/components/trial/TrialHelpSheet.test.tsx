import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TrialHelpSheet } from './TrialHelpSheet';

describe('TrialHelpSheet', () => {
  it('does not render content when open is false', () => {
    render(
      <TrialHelpSheet
        open={false}
        onClose={vi.fn()}
        topic={<div>主题内容</div>}
        checklist={<div>核对清单内容</div>}
      />
    );

    expect(screen.queryByText('帮助')).toBeNull();
    expect(screen.queryByText('主题内容')).toBeNull();
  });

  it('renders the help dialog with topic and checklist containers when open', () => {
    render(
      <TrialHelpSheet
        open={true}
        onClose={vi.fn()}
        topic={<div>主题内容</div>}
        checklist={<div>核对清单内容</div>}
      />
    );

    const dialog = screen.getByRole('dialog', { name: '帮助' });
    expect(dialog.tagName.toLowerCase()).toBe('div');
    expect(dialog.className).toContain('fixed');
    expect(dialog.className).toContain('bottom-0');
    expect(dialog.className).toContain('rounded-t-[28px]');
    expect(screen.getByText('帮助')).toBeDefined();
    expect(screen.getByText('主题内容')).toBeDefined();
    expect(screen.getByText('核对清单内容')).toBeDefined();
  });

  it('closes when the backdrop is clicked or Escape is pressed', () => {
    const onClose = vi.fn();
    render(
      <TrialHelpSheet
        open={true}
        onClose={onClose}
        topic={<div>主题内容</div>}
      />
    );

    const scrim = document.querySelector('[aria-hidden="true"]') as HTMLElement;
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
