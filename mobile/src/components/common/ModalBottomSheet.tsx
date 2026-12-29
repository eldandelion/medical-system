import React, { useCallback, useEffect, useRef, useState } from 'react';
import { m, AnimatePresence } from 'motion/react';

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

const DISMISS_DISTANCE_PX = 100;
const MIN_VELOCITY_DISTANCE_PX = 24;
const DISMISS_VELOCITY_PX_PER_S = 300;
const ELASTIC_RESISTANCE = 0.15;

/**
 * Shared MD3 Modal Bottom Sheet with spring enter/exit, dimmed scrim,
 * native pointer drag-to-dismiss handle, Escape dismissal, and bottom safe-area spacer.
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
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startTime: number;
    lastY: number;
    lastTime: number;
  } | null>(null);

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

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const now = performance.now();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: now,
      lastY: e.clientY,
      lastTime: now,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const delta = e.clientY - state.startY;
    state.lastY = e.clientY;
    state.lastTime = performance.now();
    setDragY(delta >= 0 ? delta : delta * ELASTIC_RESISTANCE);
  }, []);

  const releaseCaptureIfHeld = useCallback((el: HTMLDivElement, pointerId: number) => {
    if (el.hasPointerCapture?.(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  }, []);

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      dragStateRef.current = null;
      setIsDragging(false);
      setDragY(0);
      releaseCaptureIfHeld(e.currentTarget, e.pointerId);
    },
    [releaseCaptureIfHeld]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const state = dragStateRef.current;
      if (!state || state.pointerId !== e.pointerId) return;
      const elapsedMs = Math.max(1, state.lastTime - state.startTime);
      const offsetY = state.lastY - state.startY;
      const velocityY = (offsetY / elapsedMs) * 1000;
      dragStateRef.current = null;
      setIsDragging(false);
      setDragY(0);
      releaseCaptureIfHeld(e.currentTarget, e.pointerId);
      if (
        offsetY > DISMISS_DISTANCE_PX ||
        (offsetY > MIN_VELOCITY_DISTANCE_PX && velocityY > DISMISS_VELOCITY_PX_PER_S)
      ) {
        onClose();
      }
    },
    [onClose, releaseCaptureIfHeld]
  );

  return (
    <AnimatePresence>
      {open && (
        <>
          <m.div
            key={scrimKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-[var(--md-sys-color-scrim,#000)]/40 backdrop-blur-[1px]"
          />

          <m.div
            key={sheetKey}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{
              type: 'spring',
              damping: 28,
              stiffness: 300,
            }}
            style={
              isDragging
                ? {
                    transform: `translateY(${dragY}px)`,
                    transition: 'none',
                  }
                : undefined
            }
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            className={`fixed inset-x-0 bottom-0 z-50 max-w-md mx-auto rounded-t-[28px] bg-[var(--md-sys-color-surface-container-low)] shadow-2xl border-t border-[var(--md-sys-color-outline-variant)] border-opacity-30 flex flex-col ${maxHeightClassName} overflow-hidden`}
          >
            {/* Top Centered Drag Handle (MD3 Spec: 32px x 4px) */}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishDrag}
              onPointerCancel={handlePointerCancel}
              className="pt-3 pb-1.5 flex justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none select-none"
            >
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
          </m.div>
        </>
      )}
    </AnimatePresence>
  );
};
