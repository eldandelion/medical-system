import { useCallback, useEffect, useRef } from 'react';
import { useSnackbar } from '../contexts/SnackbarContext';

export const RETRY_SNACKBAR_DURATION_MS = 8000;
export const DEFAULT_SUBMIT_RETRY_LABEL = '重试';

export function useSubmissionErrorSnackbar() {
  const { showSnackbar, hideSnackbar } = useSnackbar();
  const mountedRef = useRef(true);
  const retryActionRef = useRef<(() => void | Promise<void>) | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      retryActionRef.current = null;
    };
  }, []);

  const showSubmitError = useCallback(
    (message: string, retry?: () => void | Promise<void>) => {
      retryActionRef.current = retry ?? null;
      showSnackbar({
        message,
        variant: 'error',
        icon: 'error',
        duration: RETRY_SNACKBAR_DURATION_MS,
        ...(retry
          ? {
              actionLabel: DEFAULT_SUBMIT_RETRY_LABEL,
              onAction: () => {
                if (mountedRef.current) {
                  void retryActionRef.current?.();
                }
              },
            }
          : {}),
      });
    },
    [showSnackbar]
  );

  const clearSubmitError = useCallback(() => {
    retryActionRef.current = null;
    hideSnackbar();
  }, [hideSnackbar]);

  return { showSubmitError, clearSubmitError };
}
