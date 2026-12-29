import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

export const FULL_SCREEN_SLIDE_MOTION = {
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 28 },
  transition: { duration: 0.25, ease: [0.32, 0.72, 0, 1] as const },
};

export interface FullScreenShellProps {
  open: boolean;
  onClose?: () => void;
  ariaLabel?: string;
  role?: 'dialog' | 'region';
  ariaModal?: boolean;
  /** Set `false` to disable Escape key dismissal (e.g. while submitting). */
  closeOnEscape?: boolean;
  zIndexClassName?: string;
  className?: string;
  portal?: boolean;
  children: React.ReactNode;
}

/**
 * Shared full-screen mobile modal/overlay shell with portal mounting,
 * slide-up motion, surface background, and optional Escape dismissal.
 */
export const FullScreenShell: React.FC<FullScreenShellProps> = ({
  open,
  onClose,
  ariaLabel,
  role = 'dialog',
  ariaModal = true,
  closeOnEscape = true,
  zIndexClassName = 'z-50',
  className = '',
  portal = true,
  children,
}) => {
  useEffect(() => {
    if (!open || !closeOnEscape || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, closeOnEscape, onClose]);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          role={role}
          aria-modal={role === 'dialog' ? ariaModal : undefined}
          aria-label={ariaLabel}
          initial={FULL_SCREEN_SLIDE_MOTION.initial}
          animate={FULL_SCREEN_SLIDE_MOTION.animate}
          exit={FULL_SCREEN_SLIDE_MOTION.exit}
          transition={FULL_SCREEN_SLIDE_MOTION.transition}
          className={`fixed inset-0 ${zIndexClassName} bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden overscroll-contain ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (portal && typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};
