import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SubmissionBlockingOverlay } from './SubmissionBlockingOverlay';

describe('SubmissionBlockingOverlay', () => {
  it('renders nothing when open is false', () => {
    const { container } = render(<SubmissionBlockingOverlay open={false} />);
    expect(container.innerHTML).toBe('');
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });

  it('renders in document.body portal when open is true with accessible attributes and progress bar', () => {
    const { container } = render(<SubmissionBlockingOverlay open={true} label="正在提交测评" />);

    const overlay = screen.getByTestId('submission-blocking-overlay');
    expect(overlay).toBeDefined();
    expect(container.contains(overlay)).toBe(false);
    expect(document.body.contains(overlay)).toBe(true);

    expect(overlay.getAttribute('role')).toBe('status');
    expect(overlay.getAttribute('aria-live')).toBe('polite');
    expect(overlay.getAttribute('aria-busy')).toBe('true');
    expect(overlay.getAttribute('aria-label')).toBe('正在提交测评');

    const progress = overlay.querySelector('md-linear-progress');
    expect(progress).not.toBeNull();
    expect(progress?.hasAttribute('indeterminate')).toBe(true);
    expect(progress?.getAttribute('aria-hidden')).toBe('true');
  });

  it('blocks pointer events on the overlay', () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick} onMouseDown={parentClick} onTouchStart={parentClick}>
        <SubmissionBlockingOverlay open={true} />
      </div>
    );

    const overlay = screen.getByTestId('submission-blocking-overlay');

    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    overlay.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);

    const mouseDownEvent = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    overlay.dispatchEvent(mouseDownEvent);
    expect(mouseDownEvent.defaultPrevented).toBe(true);

    const touchStartEvent = new Event('touchstart', { bubbles: true, cancelable: true });
    overlay.dispatchEvent(touchStartEvent);
    expect(touchStartEvent.defaultPrevented).toBe(true);

    expect(parentClick).not.toHaveBeenCalled();
  });

  it('blurs active element on open and blocks Tab, Enter, Space, and Escape while open, then allows them after closing', () => {
    const buttonClick = vi.fn();
    const { rerender } = render(
      <div>
        <button type="button" onClick={buttonClick}>
          Focus Target
        </button>
        <SubmissionBlockingOverlay open={false} />
      </div>
    );

    const target = screen.getByRole('button', { name: 'Focus Target' });
    target.focus();
    expect(document.activeElement).toBe(target);

    rerender(
      <div>
        <button type="button" onClick={buttonClick}>
          Focus Target
        </button>
        <SubmissionBlockingOverlay open={true} />
      </div>
    );

    expect(document.activeElement).not.toBe(target);

    const blockedKeys = ['Tab', 'Enter', ' ', 'Escape'];
    for (const key of blockedKeys) {
      const listener = vi.fn();
      window.addEventListener('keydown', listener);
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(listener).not.toHaveBeenCalled();
      window.removeEventListener('keydown', listener);
    }

    // Other keys are not blocked
    const aListener = vi.fn();
    window.addEventListener('keydown', aListener);
    const aEvent = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    window.dispatchEvent(aEvent);
    expect(aEvent.defaultPrevented).toBe(false);
    expect(aListener).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', aListener);

    // Close overlay and verify blocked keys work again
    rerender(
      <div>
        <button type="button" onClick={buttonClick}>
          Focus Target
        </button>
        <SubmissionBlockingOverlay open={false} />
      </div>
    );

    for (const key of blockedKeys) {
      const listener = vi.fn();
      window.addEventListener('keydown', listener);
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(listener).toHaveBeenCalledTimes(1);
      window.removeEventListener('keydown', listener);
    }

    fireEvent.click(target);
    expect(buttonClick).toHaveBeenCalledTimes(1);
  });
});
