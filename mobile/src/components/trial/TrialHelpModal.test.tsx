import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TrialHelpModal } from './TrialHelpModal';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi } from '../../api/intakeApi';

describe('TrialHelpModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('opens confirmation dialog for 撤回全部同意并退出研究 and calls withdrawTrialConsent', async () => {
    const onClose = vi.fn();
    const onWithdrawn = vi.fn();
    const withdrawSpy = vi.spyOn(intakeApi, 'withdrawTrialConsent').mockResolvedValue({
      status: 'DROPPED_OUT',
      consentAccepted: false,
      baselineCovariatesCompleted: false,
      day1BehavioralTaskCompleted: false,
      eligibleForRandomization: false,
    });

    const { container } = render(
      <SnackbarProvider>
        <TrialHelpModal
          open
          trialDay={2}
          sessionId={501}
          onClose={onClose}
          onWithdrawn={onWithdrawn}
        />
      </SnackbarProvider>
    );

    // Zero native inputs/textarea/select
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);

    fireEvent.click(screen.getByText('撤回全部同意并退出研究'));

    const dialog = await screen.findByRole('alertdialog', { name: '撤回全部同意并退出研究' });
    fireEvent.click(within(dialog).getByText('确认撤回并退出'));

    await waitFor(() => {
      expect(withdrawSpy).toHaveBeenCalledTimes(1);
      expect(onWithdrawn).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('does not call withdrawTrialConsent when user cancels confirmation dialog', async () => {
    const withdrawSpy = vi.spyOn(intakeApi, 'withdrawTrialConsent');

    render(
      <SnackbarProvider>
        <TrialHelpModal open trialDay={2} onClose={vi.fn()} />
      </SnackbarProvider>
    );

    fireEvent.click(screen.getByText('撤回全部同意并退出研究'));
    const dialog = await screen.findByRole('alertdialog', { name: '撤回全部同意并退出研究' });
    fireEvent.click(within(dialog).getByText('取消'));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog', { name: '撤回全部同意并退出研究' })).toBeNull();
    });
    expect(withdrawSpy).not.toHaveBeenCalled();
  });

  it('shows blocking overlay while submitting help request, undims on reject, and retries via snackbar', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstAttempt = new Promise<any>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const onSubmitted = vi.fn();
    const onClose = vi.fn();
    const submitSpy = vi
      .spyOn(intakeApi, 'submitTrialHelpRequest')
      .mockReturnValueOnce(firstAttempt)
      .mockResolvedValueOnce({
        id: 1,
        category: 'TECHNICAL',
        description: '页面卡顿',
        trialDay: 2,
        status: 'OPEN',
        createdAt: '2026-12-24T10:00:00Z',
      } as any);

    render(
      <SnackbarProvider>
        <TrialHelpModal
          open
          trialDay={2}
          sessionId={501}
          onClose={onClose}
          onSubmitted={onSubmitted}
        />
      </SnackbarProvider>
    );

    const field = document.querySelector('md-outlined-text-field') as unknown as HTMLInputElement;
    field.value = '页面卡顿';
    fireEvent.input(field);
    fireEvent.click(screen.getByText('提交求助'));

    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

    rejectFirst(new Error('提交求助失败'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByRole('button', { name: '重试' })).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(2);
      expect(onSubmitted).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });

  it('shows blocking overlay while withdrawing consent, undims on reject, and retries via snackbar', async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstAttempt = new Promise<any>((_resolve, reject) => {
      rejectFirst = reject;
    });
    const onWithdrawn = vi.fn();
    const onClose = vi.fn();
    const withdrawSpy = vi
      .spyOn(intakeApi, 'withdrawTrialConsent')
      .mockReturnValueOnce(firstAttempt)
      .mockResolvedValueOnce({
        status: 'DROPPED_OUT',
        consentAccepted: false,
        baselineCovariatesCompleted: false,
        day1BehavioralTaskCompleted: false,
        eligibleForRandomization: false,
      });

    render(
      <SnackbarProvider>
        <TrialHelpModal
          open
          trialDay={2}
          onClose={onClose}
          onWithdrawn={onWithdrawn}
        />
      </SnackbarProvider>
    );

    fireEvent.click(screen.getByText('撤回全部同意并退出研究'));
    const dialog = await screen.findByRole('alertdialog', { name: '撤回全部同意并退出研究' });
    fireEvent.click(within(dialog).getByText('确认撤回并退出'));

    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();

    rejectFirst(new Error('撤回失败'));

    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
      expect(screen.getByText('撤回失败')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => {
      expect(withdrawSpy).toHaveBeenCalledTimes(2);
      expect(onWithdrawn).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
  });

  it('enforces maxLength 1000 on description field', () => {
    render(
      <SnackbarProvider>
        <TrialHelpModal open trialDay={2} onClose={vi.fn()} />
      </SnackbarProvider>
    );

    const field = document.querySelector('md-outlined-text-field') as HTMLElement & {
      value: string;
    };
    expect(field.getAttribute('maxlength')).toBe('1000');
    field.value = 'z'.repeat(1200);
    fireEvent.input(field);
    expect(field.value).toHaveLength(1000);
  });
});
