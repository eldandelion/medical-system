import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MdDialog } from '@material/web/dialog/dialog';
import { GroupedInfoList } from '../common/GroupedInfoList';
import { OutlinedButton } from '../common/Buttons';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { setCenteredDialogAnimation } from '../../utils/dialogAnimation';
import {
  buildStaffContactItems,
  normalizeStaffContact,
  StaffContactValue,
} from '../../utils/staffContact';

export interface StaffContactDialogProps {
  open: boolean;
  title: string;
  contact?: StaffContactValue | null;
  onClose: () => void;
}

/** Mobile MD3 dialog displaying counselor or assigned teacher contact details with copy actions. */
export const StaffContactDialog: React.FC<StaffContactDialogProps> = ({
  open,
  title,
  contact,
  onClose,
}) => {
  const { showSnackbar } = useSnackbar();
  const [copyFeedback, setCopyFeedback] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);
  const dialogRef = useRef<MdDialog | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setDialogRef = useCallback((node: MdDialog | null) => {
    dialogRef.current = node;
    if (node) {
      setCenteredDialogAnimation(node);
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;

    setCopyFeedback(null);
    const handleClosed = () => {
      onCloseRef.current();
    };
    dialog.addEventListener('closed', handleClosed);
    try {
      if (!dialog.open) {
        dialog.show?.();
      }
    } catch {
      // Ignore duplicate show() in test environments
    }

    return () => {
      dialog.removeEventListener('closed', handleClosed);
      try {
        if (dialog.open) {
          dialog.close?.();
        }
      } catch {
        // Ignore close errors during unmount
      }
    };
  }, [open]);

  useEffect(() => {
    if (!copyFeedback) return;
    const timer = window.setTimeout(() => setCopyFeedback(null), 3000);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  const handleCopyResult = useCallback(
    (ok: boolean) => {
      const message = ok ? '已复制到剪贴板' : '复制失败，请长按或手动选择复制';
      setCopyFeedback({ message, isError: !ok });
      showSnackbar({
        message,
        variant: ok ? 'default' : 'error',
        icon: ok ? 'check_circle' : 'error',
      });
    },
    [showSnackbar]
  );

  if (!open || typeof document === 'undefined') return null;

  const normalized = normalizeStaffContact(contact);

  return createPortal(
    <md-dialog
      ref={setDialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        maxWidth: 'min(420px, calc(100vw - 32px))',
        minWidth: '300px',
        '--md-dialog-container-shape': '28px',
      } as React.CSSProperties}
    >
      <div
        slot="headline"
        className="px-6 pt-6 pb-2 text-xl font-bold text-[var(--md-sys-color-on-surface)]"
      >
        {title}
      </div>

      <div slot="content" className="px-6 py-2 space-y-3">
        {normalized ? (
          <GroupedInfoList
            items={buildStaffContactItems(normalized)}
            fallbackText="暂无"
            onCopyResult={handleCopyResult}
          />
        ) : (
          <div className="p-4 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] text-sm text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
            <div className="font-medium text-[var(--md-sys-color-on-surface)] mb-1">
              {`暂未分配${title}`}
            </div>
            <p>{`目前尚未为您分配${title}，如有需要请联系心理健康教育中心或学院管理员。`}</p>
          </div>
        )}

        {copyFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`px-3 py-2 rounded-xl text-xs font-medium ${
              copyFeedback.isError
                ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                : 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
            }`}
          >
            {copyFeedback.message}
          </div>
        )}
      </div>

      <div slot="actions" className="px-6 pb-6 pt-3 flex justify-end">
        <OutlinedButton
          label="关闭"
          className="h-10 min-h-[40px] px-5 text-sm"
          onClick={() => {
            try {
              dialogRef.current?.close?.();
            } catch {
              // Ignore JSDOM dialog close errors
            }
            onClose();
          }}
        />
      </div>
    </md-dialog>,
    document.body
  );
};
