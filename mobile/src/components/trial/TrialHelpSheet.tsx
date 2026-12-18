import React, { useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export interface TrialHelpSheetProps {
  open: boolean;
  onClose: () => void;
  topic?: React.ReactNode;
  checklist?: React.ReactNode;
}

export const TrialHelpSheet: React.FC<TrialHelpSheetProps> = ({
  open,
  onClose,
  topic,
  checklist,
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
            key="help-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-[var(--md-sys-color-scrim,#000)]/40 backdrop-blur-[1px]"
          />

          <motion.div
            key="help-sheet"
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
            aria-label="帮助"
            className="fixed inset-x-0 bottom-0 z-50 max-w-md mx-auto rounded-t-[28px] bg-[var(--md-sys-color-surface-container-low)] shadow-2xl border-t border-[var(--md-sys-color-outline-variant)] border-opacity-30 flex flex-col max-h-[85%] overflow-hidden"
          >
            <div className="pt-3 pb-1.5 flex justify-center shrink-0 cursor-grab active:cursor-grabbing">
              <div
                className="w-8 h-1 rounded-full bg-[var(--md-sys-color-outline)] opacity-40"
                aria-hidden="true"
              />
            </div>

            <div className="px-5 pt-1 pb-2 shrink-0">
              <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)] leading-tight">
                帮助
              </h3>
            </div>

            <div className="p-5 pt-2 overflow-y-auto overscroll-contain flex-1 space-y-4">
              {topic}
              {checklist}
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
