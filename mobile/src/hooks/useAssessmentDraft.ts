import { useState, useEffect, useRef, useCallback } from 'react';
import { intakeApi, type ScaleAnswers, type ScaleAnswerValue } from '../api/intakeApi';

export type SyncStatus = 'IDLE' | 'SAVING' | 'SAVED' | 'OFFLINE' | 'ERROR';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export interface UseAssessmentDraftOptions {
  scaleCode: string;
  studentNumber: string;
  trialTimepoint?: string;
  debounceMs?: number;
  onInitialHydrated?: (answers: ScaleAnswers) => void;
}

export function useAssessmentDraft({
  scaleCode,
  studentNumber,
  trialTimepoint,
  debounceMs = 1500,
  onInitialHydrated,
}: UseAssessmentDraftOptions) {
  const [answers, setAnswers] = useState<ScaleAnswers>({});
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('IDLE');
  const [localSaveError, setLocalSaveError] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  const answersRef = useRef<ScaleAnswers>({});

  const onHydratedRef = useRef(onInitialHydrated);
  onHydratedRef.current = onInitialHydrated;

  const draftKey = trialTimepoint
    ? `intake_draft_${studentNumber}_${scaleCode}_${trialTimepoint}`
    : `intake_draft_${studentNumber}_${scaleCode}`;
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cloud push function
  const pushToServer = useCallback(
    async (currentAnswers: ScaleAnswers, keepalive = false) => {
      if (Object.keys(currentAnswers).length === 0) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('OFFLINE');
        return;
      }
      setSyncStatus('SAVING');
      try {
        await intakeApi.saveDraft(
          scaleCode,
          {
            answers: currentAnswers,
            updatedAt: Date.now(),
          },
          keepalive
        );
        setSyncStatus('SAVED');
      } catch (err) {
        console.warn('Background draft sync failed, saved locally:', err);
        setSyncStatus('ERROR');
      }
    },
    [scaleCode]
  );

  // Flush in-flight answers on pagehide / visibilitychange
  useEffect(() => {
    const handleFlush = () => {
      if (document.visibilityState === 'hidden' && Object.keys(answersRef.current).length > 0) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pushToServer(answersRef.current, true);
      }
    };

    document.addEventListener('visibilitychange', handleFlush);
    window.addEventListener('pagehide', handleFlush);

    return () => {
      document.removeEventListener('visibilitychange', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [pushToServer]);

  // Initial Hydration: Monotonic additive reconciliation between LocalStorage and Cloud
  useEffect(() => {
    let isMounted = true;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    answersRef.current = {};
    setAnswers({});
    setIsInitialized(false);
    setLocalSaveError(false);

    async function hydrate() {
      let localAnswers: ScaleAnswers = {};
      let localTime = 0;

      // 1. Read local storage draft
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (isPlainObject(parsed)) {
            if (isPlainObject(parsed.answers)) {
              localAnswers = parsed.answers as ScaleAnswers;
              localTime = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
            } else if (!('answers' in parsed)) {
              localAnswers = parsed as ScaleAnswers;
              localTime = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
            }
          }
        }
      } catch (e) {
        console.warn('Failed to parse local draft:', e);
      }

      // 2. Fetch server draft in parallel
      try {
        const remote = await intakeApi.getDraft(scaleCode);
        if (remote && isPlainObject(remote.answers)) {
          // Additive union reconciliation: merge answers
          if (remote.updatedAt >= localTime) {
            localAnswers = { ...localAnswers, ...remote.answers };
            localTime = remote.updatedAt;
          } else {
            localAnswers = { ...remote.answers, ...localAnswers };
          }
          // Update local storage with reconciled state
          try {
            localStorage.setItem(
              draftKey,
              JSON.stringify({ answers: localAnswers, updatedAt: Math.max(localTime, Date.now()) })
            );
            if (isMounted) setLocalSaveError(false);
          } catch (storageErr) {
            console.warn('Failed to persist reconciled draft to localStorage:', storageErr);
            if (isMounted) setLocalSaveError(true);
          }
        }
      } catch (e) {
        // Network unavailable: proceed with local draft seamlessly
        console.warn('Unable to reach server draft, using local draft:', e);
      }

      if (isMounted) {
        const merged = { ...localAnswers, ...answersRef.current };
        answersRef.current = merged;
        setAnswers(merged);
        setIsInitialized(true);
        if (onHydratedRef.current) {
          onHydratedRef.current(merged);
        }
      }
    }

    hydrate();

    return () => {
      isMounted = false;
    };
  }, [scaleCode, draftKey]);

  // Record an answer: instant local commit + 1.5s debounced cloud push
  const recordAnswer = useCallback(
    (questionId: string, value: ScaleAnswerValue | undefined) => {
      const nextAnswers = { ...answersRef.current, [questionId]: value };
      const now = Date.now();

      // Immediate in-memory & LocalStorage update (0ms latency preserves 200ms auto-advance)
      answersRef.current = nextAnswers;
      setAnswers(nextAnswers);
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({ answers: nextAnswers, updatedAt: now })
        );
        setLocalSaveError(false);
      } catch (e) {
        console.warn('Failed to save draft to localStorage:', e);
        setLocalSaveError(true);
      }

      // Debounce cloud sync
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        pushToServer(nextAnswers);
      }, debounceMs);
    },
    [draftKey, debounceMs, pushToServer]
  );

  // Force immediate cloud sync (e.g. before opening overview drawer or exiting)
  const flushDraft = useCallback(async (): Promise<void> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (Object.keys(answersRef.current).length > 0) {
      await pushToServer(answersRef.current);
    }
  }, [pushToServer]);

  // Clear draft upon successful final submission
  const clearDraft = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    answersRef.current = {};
    setAnswers({});
    setLocalSaveError(false);
    try {
      localStorage.removeItem(draftKey);
    } catch (e) {
      console.warn('Failed to remove local draft:', e);
    }
    intakeApi.deleteDraft(scaleCode).catch((err) => {
      console.warn('Failed to delete remote draft:', err);
    });
  }, [draftKey, scaleCode]);

  return {
    answers,
    recordAnswer,
    flushDraft,
    clearDraft,
    syncStatus,
    localSaveError,
    isInitialized,
  };
}
