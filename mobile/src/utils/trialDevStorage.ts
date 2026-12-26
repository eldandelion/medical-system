export const TRIAL_LOCAL_STORAGE_PREFIXES = [
  'mist_strategy_tip_dismissed:',
  'trial_session_timer_',
  'trial_reading_journal_',
] as const;

export const TRIAL_DRAFT_PREFIX = 'intake_draft_' as const;

export const TRIAL_DRAFT_TIMEPOINT_SUFFIXES = [
  '_BASELINE',
  '_DAY_2',
  '_DAY_4',
  '_DAY_6',
  '_ENDPOINT',
  '_DAY_14',
  '_POST_SESSION',
] as const;

export const TRIAL_DRAFT_SCALE_CODES = [
  '_lsas_sr',
  '_comm_self_efficacy',
  '_bfne_12',
  '_trial_baseline_covariates',
  '_post_session',
  '_trial_post_session_check',
  '_trial_endpoint_feedback',
] as const;

export function isTrialLocalStorageKey(key: string): boolean {
  if (TRIAL_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
    return true;
  }
  if (key.startsWith(TRIAL_DRAFT_PREFIX)) {
    return (
      TRIAL_DRAFT_TIMEPOINT_SUFFIXES.some((suffix) => key.endsWith(suffix)) ||
      TRIAL_DRAFT_SCALE_CODES.some((code) => key.includes(code))
    );
  }
  return false;
}

export function clearTrialLocalStorage(storage: Storage = localStorage): number {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && isTrialLocalStorageKey(key)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
    return keysToRemove.length;
  } catch (err) {
    console.warn('Failed to clear trial localStorage keys:', err);
    return 0;
  }
}
