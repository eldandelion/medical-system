import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { MdDialog } from '@material/web/dialog/dialog';
import { setCenteredDialogAnimation } from '../../utils/dialogAnimation';

const DEFAULT_DIALOG_STYLE: React.CSSProperties = {
  maxWidth: 'min(420px, calc(100vw - 32px))',
  minWidth: '300px',
  '--md-dialog-container-shape': 'var(--md-sys-shape-corner-extra-large, 28px)',
} as React.CSSProperties;

export interface AppDialogProps {
  /** Whether the dialog is open (imperative mode). When omitted, control via `dialogRef`. */
  open?: boolean;
  /** Optional ref callback or ref object for callers that manage `.show()` / `.close()` imperatively. */
  dialogRef?: React.Ref<MdDialog>;
  /** Called when the dialog emits its native `closed` event. */
  onClose?: () => void;
  /** Dialog headline rendered inside `slot="headline"` with standard M3 padding. */
  headline: React.ReactNode;
  /** Dialog body rendered inside `slot="content"` with standard M3 padding. */
  children: React.ReactNode;
  /** Action buttons rendered inside `slot="actions"` with standard M3 padding. */
  actions: React.ReactNode;
  ariaLabel?: string;
  contentClassName?: string;
  actionsClassName?: string;
  style?: React.CSSProperties;
  /** Render via portal into `document.body` (default: `true`). */
  portal?: boolean;
}

/**
 * Shared MD3 `<md-dialog>` wrapper.
 * Applies centered scale animation, explicit slot paddings (required under
 * Tailwind 4 `all: revert-layer` isolation), portal mounting, and `closed` sync.
 */
export const AppDialog: React.FC<AppDialogProps> = ({
  open,
  dialogRef,
  onClose,
  headline,
  children,
  actions,
  ariaLabel,
  contentClassName = 'text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]',
  actionsClassName = 'flex items-center justify-end gap-3',
  style,
  portal = true,
}) => {
  const internalRef = useRef<MdDialog | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setRef = useCallback(
    (node: MdDialog | null) => {
      internalRef.current = node;
      if (node) {
        setCenteredDialogAnimation(node);
      }
      if (typeof dialogRef === 'function') {
        dialogRef(node);
      } else if (dialogRef && 'current' in dialogRef) {
        (dialogRef as React.MutableRefObject<MdDialog | null>).current = node;
      }
    },
    [dialogRef]
  );

  useEffect(() => {
    if (open === undefined) return;
    const dialog = internalRef.current;
    if (!dialog) return;

    const handleClosed = () => {
      onCloseRef.current?.();
    };
    dialog.addEventListener('closed', handleClosed);

    try {
      if (open) {
        if (!dialog.hasAttribute('open')) {
          dialog.setAttribute('open', '');
        }
        if (!dialog.open) {
          dialog.show?.();
        }
      } else {
        if (dialog.hasAttribute('open')) {
          dialog.removeAttribute('open');
        }
        if (dialog.open) {
          dialog.close?.();
        }
      }
    } catch {
      // Ignore duplicate show/close errors in jsdom environments
    }

    return () => {
      dialog.removeEventListener('closed', handleClosed);
    };
  }, [open]);

  const dialogNode = (
    <md-dialog
      ref={setRef}
      open={open ? true : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      style={{ ...DEFAULT_DIALOG_STYLE, ...style }}
    >
      <div
        slot="headline"
        className="px-6 pt-6 pb-2 text-xl font-bold text-[var(--md-sys-color-on-surface)]"
      >
        {headline}
      </div>
      <div slot="content" className={`px-6 py-2 ${contentClassName}`}>
        {children}
      </div>
      <div slot="actions" className={`px-6 pb-6 pt-3 ${actionsClassName}`}>
        {actions}
      </div>
    </md-dialog>
  );

  if (portal && typeof document !== 'undefined') {
    return createPortal(dialogNode, document.body);
  }
  return dialogNode;
};
