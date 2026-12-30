import React, { useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { useFocusTrap } from './useFocusTrap';

interface TrapHarnessProps {
  active?: boolean;
  onEscape?: () => void;
  disableEscape?: boolean;
  initialFocusSelector?: string;
  children?: React.ReactNode;
}

const h = React.createElement;

const TrapHarness: React.FC<TrapHarnessProps> = ({
  active = true,
  onEscape,
  disableEscape,
  initialFocusSelector,
  children,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, { active, onEscape, disableEscape, initialFocusSelector });
  return h('div', { ref }, children);
};

describe('useFocusTrap', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('wraps Tab from last focusable to first and Shift+Tab from first to last', () => {
    const { getByText } = render(
      h(
        TrapHarness,
        { active: true },
        h('button', null, 'First'),
        h('button', null, 'Middle'),
        h('button', null, 'Last')
      )
    );

    const first = getByText('First');
    const last = getByText('Last');

    expect(document.activeElement).toBe(first);

    last.focus();
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    window.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    first.focus();
    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shiftTabEvent);
    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it('sends Escape only to the topmost trap in nested traps', () => {
    const outerEscape = vi.fn();
    const innerEscape = vi.fn();

    render(h(TrapHarness, { active: true, onEscape: outerEscape }, h('button', null, 'Outer')));
    render(h(TrapHarness, { active: true, onEscape: innerEscape }, h('button', null, 'Inner')));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(innerEscape).toHaveBeenCalledTimes(1);
    expect(outerEscape).not.toHaveBeenCalled();
  });

  it('only restores focus on cleanup when unmounting the topmost trap with a connected element', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Trigger';
    document.body.appendChild(trigger);
    trigger.focus();

    const triggerFocusSpy = vi.spyOn(trigger, 'focus');

    const outer = render(
      h(TrapHarness, { active: true }, h('button', null, 'OuterBtn'))
    );
    const outerBtn = outer.getByText('OuterBtn');
    outerBtn.focus();

    const inner = render(
      h(TrapHarness, { active: true }, h('button', null, 'InnerBtn'))
    );
    const innerBtn = inner.getByText('InnerBtn');
    expect(document.activeElement).toBe(innerBtn);

    // Unmount outer out-of-order while inner is still topmost: must NOT steal focus back to trigger
    outer.unmount();
    expect(triggerFocusSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(innerBtn);

    // Unmount inner (topmost) after outerBtn was detached: must not attempt to focus disconnected node
    const outerBtnFocusSpy = vi.spyOn(outerBtn, 'focus');
    inner.unmount();
    expect(outerBtnFocusSpy).not.toHaveBeenCalled();
  });

  it('restores focus to a still-connected trigger when topmost trap unmounts in LIFO order', () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Trigger';
    document.body.appendChild(trigger);
    trigger.focus();

    const outer = render(
      h(TrapHarness, { active: true }, h('button', null, 'OuterBtn'))
    );
    const outerBtn = outer.getByText('OuterBtn');
    outerBtn.focus();

    const inner = render(
      h(TrapHarness, { active: true }, h('button', null, 'InnerBtn'))
    );
    const innerBtn = inner.getByText('InnerBtn');
    expect(document.activeElement).toBe(innerBtn);

    inner.unmount();
    expect(document.activeElement).toBe(outerBtn);

    outer.unmount();
    expect(document.activeElement).toBe(trigger);
  });

  it('yields focus and Escape handling while an md-dialog[open] is present', () => {
    const onEscape = vi.fn();
    const outsideBtn = document.createElement('button');
    document.body.appendChild(outsideBtn);
    outsideBtn.focus();

    const openDialog = document.createElement('md-dialog');
    openDialog.setAttribute('open', '');
    document.body.appendChild(openDialog);

    render(
      h(TrapHarness, { active: true, onEscape }, h('button', null, 'InsideBtn'))
    );

    // Initial focus should not move inside the trap while md-dialog[open] exists
    expect(document.activeElement).toBe(outsideBtn);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEscape).not.toHaveBeenCalled();

    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    window.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(false);
  });

  it('does not call onEscape when disableEscape is true', () => {
    const onEscape = vi.fn();
    render(
      h(
        TrapHarness,
        { active: true, disableEscape: true, onEscape },
        h('button', null, 'Action')
      )
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEscape).not.toHaveBeenCalled();
  });

  it('filters out tabindex="-1", aria-hidden="true", hidden, and inert nodes', () => {
    const { getByText } = render(
      h(
        TrapHarness,
        { active: true },
        h('button', { tabIndex: -1 }, 'NegativeTab'),
        h('button', { 'aria-hidden': 'true' }, 'AriaHidden'),
        h('button', { hidden: true }, 'HiddenBtn'),
        h('div', { hidden: true }, h('button', null, 'InsideHidden')),
        h('div', { inert: true }, h('button', null, 'InsideInert')),
        h('button', null, 'ValidFirst'),
        h('button', null, 'ValidLast')
      )
    );

    const validFirst = getByText('ValidFirst');
    const validLast = getByText('ValidLast');

    expect(document.activeElement).toBe(validFirst);

    act(() => {
      validLast.focus();
    });
    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    window.dispatchEvent(tabEvent);
    expect(document.activeElement).toBe(validFirst);

    const shiftTabEvent = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(shiftTabEvent);
    expect(document.activeElement).toBe(validLast);
  });
});
