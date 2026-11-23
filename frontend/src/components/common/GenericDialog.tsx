import * as React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';

interface GenericDialogProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
  maxWidth?: string;
  isLoading?: boolean;
  headerRight?: React.ReactNode;
}

export function GenericDialog({
  open,
  onClose,
  title,
  children,
  actions,
  maxWidth = '560px',
  isLoading,
  headerRight
}: GenericDialogProps) {
  const titleId = React.useId();
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    const focusTimer = window.setTimeout(() => {
      if (!container) return;
      const focusables = container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), md-filled-button:not([disabled]), md-filled-tonal-button:not([disabled]), md-outlined-button:not([disabled]), md-text-button:not([disabled])'
      );
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !containerRef.current) return;
      const focusables = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), md-filled-button:not([disabled]), md-filled-tonal-button:not([disabled]), md-outlined-button:not([disabled]), md-text-button:not([disabled])'
        )
      );
      if (focusables.length === 0) {
        e.preventDefault();
        containerRef.current.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === containerRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  const dialogContent = (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-6 generic-dialog-overlay" role="presentation">
          {/* Scrim/Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          {/* Dialog Container */}
          <motion.div
            ref={containerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            style={{ maxWidth }}
            className="relative w-full bg-[var(--md-sys-color-surface-container-high)] rounded-[28px] shadow-2xl overflow-hidden flex flex-col generic-dialog-container outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Headline */}
            <div className="px-8 pt-8 pb-4 relative flex items-center justify-between gap-4">
              <h2 id={titleId} className="text-[var(--md-sys-color-on-surface)] text-[24px] leading-[32px] font-normal flex-1">
                {title}
              </h2>
              {headerRight && (
                <div className="shrink-0 -mr-2 -my-2 flex items-center">
                  {headerRight}
                </div>
              )}
              {isLoading && (
                <div className="absolute bottom-0 left-0 right-0 h-1">
                  {/* @ts-ignore */}
                  <md-linear-progress indeterminate className="w-full"></md-linear-progress>
                </div>
              )}
            </div>

            {/* Content */}
            <div className={`px-8 flex flex-col gap-3 overflow-y-auto custom-scrollbar max-h-[70vh] ${actions ? 'pb-4' : 'pb-8'}`}>
              {children}
            </div>

            {/* Actions */}
            {actions && (
              <div className="px-8 pt-4 pb-8 flex justify-end gap-3 bg-transparent shrink-0">
                {actions}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return createPortal(dialogContent, document.body);
}
