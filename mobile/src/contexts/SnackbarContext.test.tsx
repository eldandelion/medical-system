import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { SnackbarProvider, useSnackbar } from './SnackbarContext';
import {
  useSubmissionErrorSnackbar,
  RETRY_SNACKBAR_DURATION_MS,
  DEFAULT_SUBMIT_RETRY_LABEL,
} from '../hooks/useSubmissionErrorSnackbar';

function TestComponent() {
  const { showSnackbar, hideSnackbar } = useSnackbar();
  return (
    <div>
      <button onClick={() => showSnackbar('测试普通消息')}>Show Default</button>
      <button onClick={() => showSnackbar({ message: '测试错误消息', variant: 'error' })}>Show Error</button>
      <button onClick={hideSnackbar}>Hide</button>
    </div>
  );
}

describe('SnackbarContext', () => {
  it('displays snackbar with string message', () => {
    render(
      <SnackbarProvider>
        <TestComponent />
      </SnackbarProvider>
    );

    act(() => {
      screen.getByText('Show Default').click();
    });

    expect(screen.getByText('测试普通消息')).toBeDefined();
  });

  it('displays snackbar with error options and custom variant', () => {
    render(
      <SnackbarProvider>
        <TestComponent />
      </SnackbarProvider>
    );

    act(() => {
      screen.getByText('Show Error').click();
    });

    expect(screen.getByText('测试错误消息')).toBeDefined();
  });

  it('hides snackbar when hideSnackbar is called', () => {
    render(
      <SnackbarProvider>
        <TestComponent />
      </SnackbarProvider>
    );

    act(() => {
      screen.getByText('Show Default').click();
    });
    expect(screen.getByText('测试普通消息')).toBeDefined();

    act(() => {
      screen.getByText('Hide').click();
    });
  });

  it('returns no-op functions when useSnackbar is called outside provider', () => {
    function Standalone() {
      const { showSnackbar, hideSnackbar } = useSnackbar();
      return (
        <button onClick={() => { showSnackbar('msg'); hideSnackbar(); }}>
          Outside
        </button>
      );
    }

    render(<Standalone />);
    // Should not throw
    act(() => {
      screen.getByText('Outside').click();
    });
  });

  it('keeps a new snackbar shown inside onAction instead of wiping it with hideSnackbar', () => {
    function ActionChainComponent() {
      const { showSnackbar } = useSnackbar();
      return (
        <button
          onClick={() =>
            showSnackbar({
              message: '提交失败',
              variant: 'error',
              actionLabel: '重试',
              onAction: () => {
                showSnackbar({ message: '正在重试', variant: 'default' });
              },
            })
          }
        >
          Trigger Chain
        </button>
      );
    }

    render(
      <SnackbarProvider>
        <ActionChainComponent />
      </SnackbarProvider>
    );

    act(() => {
      screen.getByText('Trigger Chain').click();
    });
    expect(screen.getByText('提交失败')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(screen.getByTestId('snackbar').textContent).toContain('正在重试');
  });
});

describe('useSubmissionErrorSnackbar', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows error snackbar with retry label, error icon, 8000ms duration, and invokes latest retry on action click', () => {
    vi.useFakeTimers();
    const firstRetry = vi.fn();
    const secondRetry = vi.fn();

    function Consumer() {
      const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
      return (
        <div>
          <button onClick={() => showSubmitError('网络异常，请重试', firstRetry)}>
            Show First
          </button>
          <button onClick={() => showSubmitError('提交超时，请重试', secondRetry)}>
            Show Second
          </button>
          <button onClick={clearSubmitError}>Clear Error</button>
        </div>
      );
    }

    render(
      <SnackbarProvider>
        <Consumer />
      </SnackbarProvider>
    );

    act(() => {
      screen.getByText('Show First').click();
    });

    const snackbar = screen.getByTestId('snackbar');
    expect(snackbar.className).toContain('bg-[var(--md-sys-color-error-container)]');
    expect(snackbar.textContent).toContain('error');
    expect(snackbar.textContent).toContain('网络异常，请重试');
    expect(screen.getByRole('button', { name: DEFAULT_SUBMIT_RETRY_LABEL })).toBeDefined();

    // Update retry handler to secondRetry before clicking
    act(() => {
      screen.getByText('Show Second').click();
    });

    // Still open just before RETRY_SNACKBAR_DURATION_MS (8000ms)
    expect(RETRY_SNACKBAR_DURATION_MS).toBe(8000);
    act(() => {
      vi.advanceTimersByTime(7999);
    });
    expect(screen.getByTestId('snackbar').textContent).toContain('提交超时，请重试');

    fireEvent.click(screen.getByRole('button', { name: DEFAULT_SUBMIT_RETRY_LABEL }));
    expect(firstRetry).not.toHaveBeenCalled();
    expect(secondRetry).toHaveBeenCalledTimes(1);
  });

  it('does not invoke retry callback after consumer unmounts', () => {
    const retry = vi.fn();

    function Consumer() {
      const { showSubmitError } = useSubmissionErrorSnackbar();
      return (
        <button onClick={() => showSubmitError('保存失败', retry)}>
          Trigger Error
        </button>
      );
    }

    function Host({ show }: { show: boolean }) {
      return (
        <SnackbarProvider>
          {show && <Consumer />}
        </SnackbarProvider>
      );
    }

    const { rerender } = render(<Host show={true} />);

    act(() => {
      screen.getByText('Trigger Error').click();
    });
    expect(screen.getByRole('button', { name: '重试' })).toBeDefined();

    rerender(<Host show={false} />);

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(retry).not.toHaveBeenCalled();
  });
});
