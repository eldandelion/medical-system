/**
 * Separated Help Modal (Mobile MD3)
 * Isolated human escalation modal ("人工求助") completely separate from MIST/Control practice chat.
 */

import React, { useEffect, useRef, useState } from 'react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/textfield/outlined-text-field.js';
import '@material/web/chips/chip-set.js';
import '@material/web/chips/filter-chip.js';
import {
  intakeApi,
  SupportCategory,
  TrialHelpRequestDto,
} from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { DestructiveButton } from '../common/DestructiveButton';
import { FullScreenShell } from '../common/FullScreenShell';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { ConfirmAlertDialog } from '../common/ConfirmAlertDialog';

export interface TrialHelpModalProps {
  open: boolean;
  trialDay: number;
  sessionId?: number;
  onClose: () => void;
  onSubmitted?: (created: TrialHelpRequestDto) => void;
  onWithdrawn?: () => void;
}

export const MAX_HELP_DESCRIPTION_LENGTH = 1000;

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
  onWithdrawn,
}) => {
  const { showSnackbar } = useSnackbar();
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const latestSubmitRef = useRef<() => Promise<void>>(async () => {});
  const latestWithdrawRef = useRef<() => Promise<void>>(async () => {});
  const [category, setCategory] = useState<SupportCategory>('TECHNICAL');
  const [description, setDescription] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmWithdrawOpen, setConfirmWithdrawOpen] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorText(null);
  }, [open]);

  const handleCancel = () => {
    onClose();
  };

  const handleSubmit = async () => {
    if (submitting || withdrawing) return;
    const trimmed = description.trim();
    if (!trimmed) {
      setErrorText('请填写具体问题描述');
      return;
    }
    if (trimmed.length > MAX_HELP_DESCRIPTION_LENGTH) {
      setErrorText(`问题描述不能超过 ${MAX_HELP_DESCRIPTION_LENGTH} 字`);
      return;
    }

    clearSubmitError();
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
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '提交求助失败，请稍后重试';
      setErrorText(msg);
      showSubmitError(msg, () => {
        void latestSubmitRef.current();
      });
    } finally {
      setSubmitting(false);
    }
  };
  latestSubmitRef.current = handleSubmit;

  const handleConfirmWithdraw = async () => {
    if (withdrawing) return;
    clearSubmitError();
    setWithdrawing(true);
    setConfirmWithdrawOpen(false);
    try {
      await intakeApi.withdrawTrialConsent();
      showSnackbar({
        message: '已撤回知情同意并退出研究',
        icon: 'check_circle',
      });
      onWithdrawn?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '撤回同意失败，请稍后重试';
      showSubmitError(msg, () => {
        void latestWithdrawRef.current();
      });
    } finally {
      setWithdrawing(false);
    }
  };
  latestWithdrawRef.current = handleConfirmWithdraw;

  return (
    <FullScreenShell
      open={open}
      ariaLabel="人工求助"
      closeOnEscape={false}
      className="justify-between"
    >
          <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
            <div className="w-full px-4 sm:px-8 py-2.5 flex items-center gap-1 sm:gap-2">
              <md-icon-button onClick={handleCancel} aria-label="返回">
                <md-icon>arrow_back</md-icon>
              </md-icon-button>
              <div className="flex items-center gap-2 min-w-0">
                <md-icon
                  className="text-[var(--md-sys-color-primary)]"
                  style={{ '--md-icon-size': '22px' } as React.CSSProperties}
                >
                  support_agent
                </md-icon>
                <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate leading-tight">
                  人工求助
                </h2>
              </div>
            </div>
          </header>

          <main className="flex-1 w-full overflow-y-auto overscroll-contain flex justify-center">
            <div className="w-full max-w-md p-4 sm:p-5 pb-8 space-y-4">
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
                maxLength={MAX_HELP_DESCRIPTION_LENGTH}
                label="请描述您遇到的问题"
                placeholder="例如：页面加载异常、需要老师沟通协助，或其他疑问..."
                value={description}
                error={Boolean(errorText)}
                error-text={errorText || undefined}
                disabled={submitting}
                className="w-full"
                onInput={(e: Event) => {
                  const target = e.target as HTMLInputElement | null;
                  const raw = target?.value ?? '';
                  const clamped = raw.slice(0, MAX_HELP_DESCRIPTION_LENGTH);
                  if (target && target.value !== clamped) {
                    target.value = clamped;
                  }
                  setDescription(clamped);
                  if (errorText) setErrorText(null);
                }}
                onChange={(e: Event) => {
                  const target = e.target as HTMLInputElement | null;
                  const raw = target?.value ?? '';
                  const clamped = raw.slice(0, MAX_HELP_DESCRIPTION_LENGTH);
                  if (target && target.value !== clamped) {
                    target.value = clamped;
                  }
                  setDescription(clamped);
                }}
              />

              <div className="pt-4 mt-4 border-t border-[var(--md-sys-color-outline-variant)]/50 space-y-2">
                <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  如果您不再希望继续参与本次研究，可随时撤回全部知情同意并退出研究，这不会对您的学业或常规心理服务产生任何影响。
                </p>
                <DestructiveButton
                  label={withdrawing ? '处理中...' : '撤回全部同意并退出研究'}
                  icon="logout"
                  className="w-full min-h-[44px] text-xs rounded-full"
                  disabled={submitting || withdrawing}
                  onClick={() => setConfirmWithdrawOpen(true)}
                />
              </div>
            </div>
          </main>

          <ConfirmAlertDialog
            open={confirmWithdrawOpen}
            ariaLabel="撤回全部同意并退出研究"
            title="确认撤回全部同意？"
            icon="warning"
            iconClassName="text-[var(--md-sys-color-error)]"
            description="撤回同意后，您将退出本次 7 天随机对照研究，后续不再推送研究任务。此操作不可自行撤销，确定要继续吗？"
            confirmLabel="确认撤回并退出"
            confirmIcon="logout"
            confirmVariant="destructive"
            disabled={withdrawing}
            onCancel={() => setConfirmWithdrawOpen(false)}
            onConfirm={() => void handleConfirmWithdraw()}
          />

          <footer
            className="shrink-0 w-full bg-transparent px-4 sm:px-8 py-3.5 flex justify-center z-10"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.875rem)' }}
          >
            <div className="w-full max-w-md">
              <PrimaryButton
                label={submitting ? '提交中...' : '提交求助'}
                icon="send"
                trailingIcon
                className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
                disabled={submitting}
                onClick={() => void handleSubmit()}
              />
            </div>
          </footer>

          <SubmissionBlockingOverlay open={submitting || withdrawing} />
    </FullScreenShell>
  );
};
