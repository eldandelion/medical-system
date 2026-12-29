import React, { useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export interface ModalBottomSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  title: React.ReactNode;
  /** Optional secondary description or legend placed below the title inside the fixed header. */
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
  maxHeightClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  scrimKey?: string;
  sheetKey?: string;
}

/**
 * Shared MD3 Modal Bottom Sheet with spring enter/exit, dimmed scrim,
 * drag-to-dismiss handle, Escape dismissal, and bottom safe-area spacer.
 */
export const ModalBottomSheet: React.FC<ModalBottomSheetProps> = ({
  open,
  onClose,
  ariaLabel,
  title,
  headerExtra,
  children,
  maxHeightClassName = 'max-h-[85dvh]',
  headerClassName = 'px-5',
  bodyClassName = 'p-5',
  scrimKey = 'modal-bottom-sheet-scrim',
  sheetKey = 'modal-bottom-sheet',
}) => {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose]
  );

  useEffect(() => {
    if (!open) return;
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, handleKeyDown]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key={scrimKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-[var(--md-sys-color-scrim,#000)]/40 backdrop-blur-[1px]"
          />

          <motion.div
            key={sheetKey}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{
              type: 'spring',
              damping: 28,
              stiffness: 300,
            }}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={0.15}
            onDragEnd={(_, info) => {
              if (info.offset.y > 100 || info.velocity.y > 300) {
                onClose();
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            className={`fixed inset-x-0 bottom-0 z-50 max-w-md mx-auto rounded-t-[28px] bg-[var(--md-sys-color-surface-container-low)] shadow-2xl border-t border-[var(--md-sys-color-outline-variant)] border-opacity-30 flex flex-col ${maxHeightClassName} overflow-hidden`}
          >
            {/* Top Centered Drag Handle (MD3 Spec: 32px x 4px) */}
            <div className="pt-3 pb-1.5 flex justify-center shrink-0 cursor-grab active:cursor-grabbing">
              <div
                className="w-8 h-1 rounded-full bg-[var(--md-sys-color-outline)] opacity-40"
                aria-hidden="true"
              />
            </div>

            <div className={`${headerClassName} pt-1 pb-2 shrink-0`}>
              <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)] leading-tight">
                {title}
              </h3>
              {headerExtra}
            </div>

            <div className={`${bodyClassName} overflow-y-auto overscroll-contain flex-1`}>
              {children}
            </div>

            <div
              className="shrink-0"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
            />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
