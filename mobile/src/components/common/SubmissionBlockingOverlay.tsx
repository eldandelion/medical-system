import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface SubmissionBlockingOverlayProps {
  open: boolean;
  label?: string;
}

const DEFAULT_LABEL = '正在提交，请稍候';
const BLOCKED_KEYS = new Set(['Tab', 'Enter', ' ', 'Escape']);

export const SubmissionBlockingOverlay: React.FC<SubmissionBlockingOverlayProps> = ({
  open,
  label = DEFAULT_LABEL,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (BLOCKED_KEYS.has(event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const overlayEl = overlayRef.current;
    const handleTouchStart = (event: TouchEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    overlayEl?.addEventListener('touchstart', handleTouchStart, { passive: false });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      overlayEl?.removeEventListener('touchstart', handleTouchStart);
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const blockPointerEvent = (
    event: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>
  ) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return createPortal(
    <div
      ref={overlayRef}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      data-testid="submission-blocking-overlay"
      className="fixed inset-0 z-[900] bg-[var(--md-sys-color-scrim,#000)]/40 cursor-wait select-none"
      onClick={blockPointerEvent}
      onMouseDown={blockPointerEvent}
      onTouchStart={blockPointerEvent}
    >
      <div
        className="absolute top-0 inset-x-0"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <md-linear-progress
          indeterminate
          aria-hidden="true"
          style={{
            width: '100%',
            '--md-linear-progress-track-height': '4px',
            '--md-linear-progress-active-indicator-height': '4px',
          } as React.CSSProperties}
        />
      </div>
    </div>,
    document.body
  );
};
