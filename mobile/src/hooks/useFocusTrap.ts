import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'md-outlined-button:not([disabled])',
  'md-filled-button:not([disabled])',
  'md-filled-tonal-button:not([disabled])',
  'md-text-button:not([disabled])',
  'md-icon-button:not([disabled])',
  'md-filled-icon-button:not([disabled])',
  'md-filled-tonal-icon-button:not([disabled])',
  'md-outlined-text-field:not([disabled])',
  'md-filled-text-field:not([disabled])',
  'md-checkbox:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const activeTrapStack: symbol[] = [];

export interface UseFocusTrapOptions {
  active: boolean;
  onEscape?: () => void;
  disableEscape?: boolean;
  initialFocusSelector?: string;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.getAttribute('tabindex') !== '-1' &&
      !el.hidden &&
      el.getAttribute('aria-hidden') !== 'true' &&
      !el.closest('[hidden], [inert]')
  );
}

/**
 * Traps keyboard Tab focus inside a dialog/sheet container, handles Escape
 * dismissal via a module-level active-trap stack (topmost wins), yields
 * whenever an `<md-dialog open>` is present, and restores focus on cleanup.
 */
export function useFocusTrap<T extends HTMLElement>(
  containerRef: RefObject<T | null>,
  { active, onEscape, disableEscape = false, initialFocusSelector }: UseFocusTrapOptions,
): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  const disableEscapeRef = useRef(disableEscape);
  disableEscapeRef.current = disableEscape;
  const initialFocusSelectorRef = useRef(initialFocusSelector);
  initialFocusSelectorRef.current = initialFocusSelector;

  useEffect(() => {
    if (!active) return;
    const trapId = Symbol('focus-trap');
    activeTrapStack.push(trapId);
    const previouslyFocused = document.activeElement as HTMLElement | null;

    // Material Web hosts only become focusable after custom-element upgrade.
    const focusRaf = requestAnimationFrame(() => {
      if (activeTrapStack[activeTrapStack.length - 1] !== trapId) return;
      if (document.querySelector('md-dialog[open]')) return;
      const container = containerRef.current;
      if (!container) return;
      const selector = initialFocusSelectorRef.current;
      const focusables = getFocusableElements(container);
      const explicitTarget = selector ? container.querySelector<HTMLElement>(selector) : null;
      const target =
        explicitTarget && focusables.includes(explicitTarget)
          ? explicitTarget
          : focusables[0] ?? null;
      target?.focus?.();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeTrapStack[activeTrapStack.length - 1] !== trapId) return;
      if (document.querySelector('md-dialog[open]')) return;

      if (e.key === 'Escape') {
        if (!disableEscapeRef.current && onEscapeRef.current) {
          e.stopPropagation();
          onEscapeRef.current();
        }
        return;
      }

      const container = containerRef.current;
      if (e.key !== 'Tab' || !container) return;
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const activeEl = document.activeElement;
      if (e.shiftKey && (activeEl === first || !container.contains(activeEl))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (activeEl === last || !container.contains(activeEl))) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', handleKeyDown, true);
      const idx = activeTrapStack.lastIndexOf(trapId);
      const wasTopmost = idx === activeTrapStack.length - 1;
      if (idx !== -1) {
        activeTrapStack.splice(idx, 1);
      }
      if (wasTopmost && previouslyFocused?.isConnected) {
        previouslyFocused.focus?.();
      }
    };
  }, [active, containerRef]);
}
