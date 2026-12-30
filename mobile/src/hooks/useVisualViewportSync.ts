import React, { useEffect } from 'react';

/**
 * Keeps a fixed full-screen container fitted to the visual viewport so
 * bottom-pinned UI (the chat composer) rises above the virtual keyboard on
 * mobile browsers, where the layout viewport stays full-height while the
 * visual viewport shrinks.
 */
export function useVisualViewportSync<T extends HTMLElement>(
  containerRef: React.RefObject<T | null>
): void {
  useEffect(() => {
    const el = containerRef.current;
    const viewport = typeof window === 'undefined' ? null : window.visualViewport;
    if (!el || !viewport) return;

    const sync = () => {
      el.style.height = `${viewport.height}px`;
      el.style.bottom = 'auto';
      el.style.transform = `translateY(${viewport.offsetTop}px)`;
    };

    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      el.style.height = '';
      el.style.bottom = '';
      el.style.transform = '';
    };
  }, [containerRef]);
}
