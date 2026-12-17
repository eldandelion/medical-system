/**
 * Separated Help Modal (Mobile MD3)
 * Isolated human escalation modal ("人工求助") completely separate from MIST/Control practice chat.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MdDialog } from '@material/web/dialog/dialog';
import {
  intakeApi,
  SupportCategory,
  TrialHelpRequestDto,
} from '../../api/intakeApi';
import { OutlinedButton, PrimaryButton } from '../common/Buttons';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { setCenteredDialogAnimation } from '../../utils/dialogAnimation';

export interface TrialHelpModalProps {
  open: boolean;
  trialDay: number;
  sessionId?: number;
  onClose: () => void;
  onSubmitted?: (created: TrialHelpRequestDto) => void;
}

const HELP_CATEGORIES: ReadonlyArray<{ value: SupportCategory; label: string }> = [
  { value: 'TECHNICAL', label: '技术故障' },
  { value: 'PROFESSIONAL', label: '心理/专业支持' },
  { value: 'OTHER', label: '其他问题' },
];

export const TrialHelpModal: React.FC<TrialHelpModalProps> = ({
  open,
  trialDay,
  sessionId,
  onClose,
  onSubmitted,
}) => {
  const { showSnackbar } = useSnackbar();
  const [category, setCategory] = useState<SupportCategory>('TECHNICAL');
  const [description, setDescription] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

    setErrorText(null);
    const handleClosed = () => {
      onCloseRef.current();
    };
    dialog.addEventListener('closed', handleClosed);
    try {
      if (!dialog.open) {
        dialog.show?.();
      }
    } catch {
      // Ignore duplicate show() in jsdom test environment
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

  const handleCancel = () => {
    try {
      dialogRef.current?.close?.();
    } catch {
      // Ignore jsdom dialog close errors
    }
    onClose();
  };

  const handleSubmit = async () => {
    const trimmed = description.trim();
    if (!trimmed) {
      setErrorText('请填写具体问题描述');
      return;
    }

    setSubmitting(true);
    setErrorText(null);
    try {
      const created = await intakeApi.submitTrialHelpRequest({
        category,
        description: trimmed,
        trialDay,
        ...(sessionId !== undefined ? { sessionId } : {}),
      });
      showSnackbar({
        message: '求助已发送，工作人员将尽快联系您',
        icon: 'check_circle',
      });
      setDescription('');
      setCategory('TECHNICAL');
      onSubmitted?.(created);
      handleCancel();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '提交求助失败，请稍后重试';
      setErrorText(msg);
      showSnackbar({ message: msg, variant: 'error', icon: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <md-dialog
      ref={setDialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="人工求助"
      style={{
        maxWidth: 'min(440px, calc(100vw - 32px))',
        minWidth: '300px',
        '--md-dialog-container-shape': '28px',
      } as React.CSSProperties}
    >
      <div
        slot="headline"
        className="px-6 pt-6 pb-2 text-xl font-bold text-[var(--md-sys-color-on-surface)] flex items-center gap-2"
      >
        <md-icon className="text-[var(--md-sys-color-primary)]">support_agent</md-icon>
        <span>人工求助</span>
      </div>

      <div slot="content" className="px-6 py-2 space-y-4">
        <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 rounded-xl">
          此求助将直接发送至研究团队与校心理中心值班老师，与当前情景练习对话完全隔离，不会发送给模拟角色。
        </p>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
            求助类型
          </div>
          <md-chip-set aria-label="求助类型">
            {HELP_CATEGORIES.map((item) => (
              <md-filter-chip
                key={item.value}
                label={item.label}
                aria-label={item.label}
                selected={category === item.value}
                data-category={item.value}
                onClick={() => setCategory(item.value)}
              />
            ))}
          </md-chip-set>
        </div>

        <md-outlined-text-field
          type="textarea"
          rows={4}
          label="请描述您遇到的问题"
          placeholder="例如：页面加载异常、需要老师沟通协助，或其他疑问..."
          value={description}
          error={Boolean(errorText)}
          error-text={errorText || undefined}
          disabled={submitting}
          className="w-full"
          onInput={(e: Event) => {
            const target = e.target as HTMLInputElement | null;
            setDescription(target?.value ?? '');
            if (errorText) setErrorText(null);
          }}
          onChange={(e: Event) => {
            const target = e.target as HTMLInputElement | null;
            setDescription(target?.value ?? '');
          }}
        />
      </div>

      <div slot="actions" className="px-6 pb-6 pt-3 flex items-center justify-end gap-3">
        <OutlinedButton
          label="取消"
          className="h-10 min-h-[40px] px-5 text-sm"
          disabled={submitting}
          onClick={handleCancel}
        />
        <PrimaryButton
          label={submitting ? '提交中...' : '提交求助'}
          icon="send"
          className="h-10 min-h-[40px] px-5 text-sm"
          disabled={submitting}
          onClick={() => void handleSubmit()}
        />
      </div>
    </md-dialog>,
    document.body
  );
};
