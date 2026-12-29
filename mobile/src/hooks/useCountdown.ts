import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Reusable countdown timer hook (e.g., 60s SMS resend cooldown).
 * Automatically clears the active interval on unmount.
 */
export function useCountdown(defaultSeconds = 60) {
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clear, [clear]);

  const start = useCallback(
    (duration = defaultSeconds) => {
      clear();
      if (duration <= 0) {
        setSeconds(0);
        return;
      }
      setSeconds(duration);
      timerRef.current = setInterval(() => {
        setSeconds((prev) => {
          if (prev <= 1) {
            clear();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [clear, defaultSeconds]
  );

  const reset = useCallback(() => {
    clear();
    setSeconds(0);
  }, [clear]);

  return {
    seconds,
    isRunning: seconds > 0,
    start,
    reset,
  };
}
