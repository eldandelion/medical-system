import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { OutlinedButton, PrimaryButton, SecondaryButton } from './Buttons';
import { DestructiveButton } from './DestructiveButton';

export interface ConfirmAlertDialogProps {
  open: boolean;
  ariaLabel: string;
  title: string;
  icon: string;
  iconClassName?: string;
  description: string;
  confirmLabel: string;
  confirmIcon?: string;
  confirmVariant?: 'primary' | 'destructive' | 'secondary';
  cancelLabel?: string;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Accessible confirmation `alertdialog` portal with Escape handling,
 * Tab focus trapping, and M3 button variants.
 */
export const ConfirmAlertDialog: React.FC<ConfirmAlertDialogProps> = ({
  open,
  ariaLabel,
  title,
  icon,
  iconClassName = 'text-[var(--md-sys-color-primary)]',
  description,
  confirmLabel,
  confirmIcon,
  confirmVariant = 'secondary',
  cancelLabel = '取消',
  disabled = false,
  onCancel,
  onConfirm,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const descriptionId = useId();
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Material Web hosts only become focusable after custom-element upgrade.
    const focusRaf = requestAnimationFrame(() => {
      dialog?.querySelector<HTMLElement>('md-outlined-button')?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!disabledRef.current) {
          onCancelRef.current();
        }
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button, md-outlined-button, md-filled-button, md-filled-tonal-button, [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialog.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', handleKeyDown, true);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div
        className="absolute inset-0 bg-[var(--md-sys-color-scrim,#000)]/40"
        aria-hidden="true"
        onClick={() => {
          if (!disabled) onCancel();
        }}
      />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-describedby={descriptionId}
        className="relative w-full max-w-sm rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center gap-2 text-base font-bold text-[var(--md-sys-color-on-surface)]">
          <md-icon aria-hidden="true" className={iconClassName}>{icon}</md-icon>
          {title}
        </div>
        <p
          id={descriptionId}
          className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]"
        >
          {description}
        </p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <OutlinedButton
            label={cancelLabel}
            className="h-10 min-h-[40px] px-5 text-sm rounded-full"
            disabled={disabled}
            onClick={onCancel}
          />
          {confirmVariant === 'destructive' ? (
            <DestructiveButton
              label={confirmLabel}
              icon={confirmIcon}
              className="h-10 min-h-[40px] px-5 text-sm rounded-full"
              disabled={disabled}
              onClick={onConfirm}
            />
          ) : confirmVariant === 'primary' ? (
            <PrimaryButton
              label={confirmLabel}
              icon={confirmIcon}
              className="h-10 min-h-[40px] px-5 text-sm rounded-full"
              disabled={disabled}
              onClick={onConfirm}
            />
          ) : (
            <SecondaryButton
              label={confirmLabel}
              icon={confirmIcon}
              className="h-10 min-h-[40px] px-5 text-sm rounded-full"
              disabled={disabled}
              onClick={onConfirm}
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
