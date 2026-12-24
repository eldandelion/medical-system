import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TrialPostSessionRecoveryModal } from './TrialPostSessionRecoveryModal';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { intakeApi, TrialPracticeSessionDto } from '../../api/intakeApi';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeSession(
  overrides: Partial<TrialPracticeSessionDto> = {}
): TrialPracticeSessionDto {
  return {
    id: 101,
    studyCode: 'TEST-001',
    trialArm: 'MIST',
    trialDay: 2,
    practiceNumber: 1,
    sessionDate: '2026-12-23',
    scenarioTitle: '日常交流练习',
    attemptNumber: 1,
    state: 'COMPLETED',
    transcript: [],
    coachingHistory: [],
    repracticeCount: 0,
    activeSeconds: 120,
    technicalIssueSeconds: 0,
    hadTechnicalIssue: false,
    postMood: null,
    postBurden: null,
    createdAt: '2026-12-23T10:00:00Z',
    updatedAt: '2026-12-23T10:02:00Z',
    ...overrides,
  };
}

describe('TrialPostSessionRecoveryModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows blocking overlay while saving mood, undims on reject with retry snackbar, and advances to burden on retry success', async () => {
    const first = createDeferred<TrialPracticeSessionDto>();
    const second = createDeferred<TrialPracticeSessionDto>();
    const updateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const onCompleted = vi.fn();

    render(
      <SnackbarProvider>
        <TrialPostSessionRecoveryModal
          session={makeSession({ postMood: null, postBurden: null })}
          onClose={vi.fn()}
          onCompleted={onCompleted}
        />
      </SnackbarProvider>
    );

    expect(screen.getByText('练习后心情评分（0–10）')).toBeDefined();
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();

    fireEvent.click(screen.getByText('保存并继续'));
    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenLastCalledWith(
      101,
      expect.objectContaining({ action: 'COMPLETE', postMood: 6 })
    );

    first.reject(new Error('心情保存失败'));
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(screen.getByText('心情保存失败')).toBeDefined();

    const retryBtn = screen.getByText('重试');
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(updateSpy).toHaveBeenLastCalledWith(
      101,
      expect.objectContaining({ action: 'COMPLETE', postMood: 6 })
    );

    second.resolve(makeSession({ postMood: 6, postBurden: null }));
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(screen.getByText('主观心理负担（1–5）')).toBeDefined();
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it('shows blocking overlay while saving burden, undims on reject with retry snackbar, and calls onCompleted on retry success', async () => {
    const first = createDeferred<TrialPracticeSessionDto>();
    const second = createDeferred<TrialPracticeSessionDto>();
    const updateSpy = vi
      .spyOn(intakeApi, 'updateTrialSessionState')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const onCompleted = vi.fn();

    render(
      <SnackbarProvider>
        <TrialPostSessionRecoveryModal
          session={makeSession({ postMood: 7, postBurden: null, state: 'ABANDONED' })}
          onClose={vi.fn()}
          onCompleted={onCompleted}
        />
      </SnackbarProvider>
    );

    expect(screen.getByText('主观心理负担（1–5）')).toBeDefined();
    expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();

    fireEvent.click(screen.getByText('保存并继续'));
    expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenLastCalledWith(
      101,
      expect.objectContaining({ action: 'ABANDON', postBurden: 2 })
    );

    first.reject(new Error('负担保存失败'));
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(screen.getByText('负担保存失败')).toBeDefined();

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByTestId('submission-blocking-overlay')).toBeDefined();
    });
    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(updateSpy).toHaveBeenLastCalledWith(
      101,
      expect.objectContaining({ action: 'ABANDON', postBurden: 2 })
    );

    second.resolve(makeSession({ postMood: 7, postBurden: 2, state: 'ABANDONED' }));
    await waitFor(() => {
      expect(screen.queryByTestId('submission-blocking-overlay')).toBeNull();
    });
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });
});
