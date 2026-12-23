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
});
