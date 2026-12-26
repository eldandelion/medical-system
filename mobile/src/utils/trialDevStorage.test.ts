import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  TRIAL_LOCAL_STORAGE_PREFIXES,
  isTrialLocalStorageKey,
  clearTrialLocalStorage,
} from './trialDevStorage';

describe('trialDevStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('exports the exact trial localStorage prefixes', () => {
    expect(TRIAL_LOCAL_STORAGE_PREFIXES).toEqual([
      'mist_strategy_tip_dismissed:',
      'trial_session_timer_',
      'trial_reading_journal_',
    ]);
  });

  it('removes only trial keys (prefixes + trial intake drafts) and preserves non-trial drafts, auth, theme, and unrelated keys', () => {
    localStorage.setItem('mist_strategy_tip_dismissed:day1', 'true');
    localStorage.setItem('mist_strategy_tip_dismissed:day2', 'true');
    localStorage.setItem('trial_session_timer_42', '{"active":120}');
    localStorage.setItem('trial_reading_journal_day1', '["event1"]');
    localStorage.setItem('intake_draft_8209220532_lsas_sr_BASELINE', '{"q1":2}');
    localStorage.setItem('intake_draft_8209220532_post_session', '{"q1":1}');
    localStorage.setItem('intake_draft_8209220532_bfne_12', '{"q1":3}');
    localStorage.setItem('intake_draft_8209220532_custom_ENDPOINT', '{"q1":4}');

    localStorage.setItem('intake_draft_8209220532_phq_9', '{"q1":0}');
    localStorage.setItem('mobile_intake_token', 'jwt-token');
    localStorage.setItem('mh_role', 'STUDENT');
    localStorage.setItem('app-theme', 'dark');
    localStorage.setItem('unrelated_setting', 'keep-me');

    expect(isTrialLocalStorageKey('intake_draft_8209220532_phq_9')).toBe(false);
    expect(isTrialLocalStorageKey('intake_draft_8209220532_lsas_sr_BASELINE')).toBe(true);
    expect(isTrialLocalStorageKey('intake_draft_8209220532_post_session')).toBe(true);

    const removedCount = clearTrialLocalStorage(localStorage);

    expect(removedCount).toBe(8);
    expect(localStorage.getItem('mist_strategy_tip_dismissed:day1')).toBeNull();
    expect(localStorage.getItem('mist_strategy_tip_dismissed:day2')).toBeNull();
    expect(localStorage.getItem('trial_session_timer_42')).toBeNull();
    expect(localStorage.getItem('trial_reading_journal_day1')).toBeNull();
    expect(localStorage.getItem('intake_draft_8209220532_lsas_sr_BASELINE')).toBeNull();
    expect(localStorage.getItem('intake_draft_8209220532_post_session')).toBeNull();
    expect(localStorage.getItem('intake_draft_8209220532_bfne_12')).toBeNull();
    expect(localStorage.getItem('intake_draft_8209220532_custom_ENDPOINT')).toBeNull();

    expect(localStorage.getItem('intake_draft_8209220532_phq_9')).toBe('{"q1":0}');
    expect(localStorage.getItem('mobile_intake_token')).toBe('jwt-token');
    expect(localStorage.getItem('mh_role')).toBe('STUDENT');
    expect(localStorage.getItem('app-theme')).toBe('dark');
    expect(localStorage.getItem('unrelated_setting')).toBe('keep-me');
  });

  it('returns 0 when no matching keys exist', () => {
    localStorage.setItem('mobile_intake_token', 'jwt-token');
    localStorage.setItem('app-theme', 'light');

    expect(clearTrialLocalStorage(localStorage)).toBe(0);
    expect(localStorage.getItem('mobile_intake_token')).toBe('jwt-token');
    expect(localStorage.getItem('app-theme')).toBe('light');
  });

  it('handles throwing storage gracefully and logs a warning', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const brokenStorage = {
      get length() {
        throw new Error('SecurityError');
      },
      clear: vi.fn(),
      getItem: vi.fn(),
      key: vi.fn(),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    } as unknown as Storage;

    expect(clearTrialLocalStorage(brokenStorage)).toBe(0);
    expect(warnSpy).toHaveBeenCalled();
  });
});
