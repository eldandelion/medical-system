import * as React from 'react';
import { GenericDialog } from '../common/GenericDialog';
import { GroupedInfoList } from '../common/GroupedInfoList';
import { SecondaryButton } from '../common/Buttons';
import { Snackbar } from '../common/Snackbar';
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

/** Modal displaying a student's counselor or assigned teacher contact details with copy actions. */
export function StaffContactDialog({
  open,
  title,
  contact,
  onClose,
}: StaffContactDialogProps) {
  let contextShowSnackbar: ((options: { message: string }) => void) | undefined;
  try {
    contextShowSnackbar = useSnackbar().showSnackbar;
  } catch {
    // Allow standalone rendering outside SnackbarProvider in unit tests
  }

  const [fallbackToast, setFallbackToast] = React.useState<string | null>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const handleCopyResult = React.useCallback(
    (ok: boolean) => {
      const message = ok ? '已复制到剪贴板' : '复制失败，请手动选择复制';
      if (contextShowSnackbar) {
        contextShowSnackbar({ message });
      } else {
        setFallbackToast(message);
      }
    },
    [contextShowSnackbar]
  );

  const normalized = normalizeStaffContact(contact);

  return (
    <>
      <GenericDialog
        open={open}
        onClose={onClose}
        title={title}
        maxWidth="440px"
        actions={<SecondaryButton label="关闭" noCollapse onClick={onClose} />}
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
      </GenericDialog>
      {!contextShowSnackbar && (
        <Snackbar
          open={fallbackToast !== null}
          message={fallbackToast ?? ''}
          onClose={() => setFallbackToast(null)}
        />
      )}
    </>
  );
}
