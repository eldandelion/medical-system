import React, { useCallback, useEffect, useState } from 'react';
import { AppDialog } from '../common/AppDialog';
import { GroupedInfoList } from '../common/GroupedInfoList';
import { TextButton } from '../common/Buttons';
import { useSnackbar } from '../../contexts/SnackbarContext';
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

  useEffect(() => {
    if (open) {
      setCopyFeedback(null);
    }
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

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      ariaLabel={title}
      headline={title}
      contentClassName="space-y-3"
      actions={
        <TextButton
          label="关闭"
          className="min-h-[44px] px-5 text-sm"
          onClick={onClose}
        />
      }
    >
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
          aria-hidden="true"
          className={`px-3 py-2 rounded-xl text-xs font-medium ${
            copyFeedback.isError
              ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
              : 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
          }`}
        >
          {copyFeedback.message}
        </div>
      )}
    </AppDialog>
  );
};
