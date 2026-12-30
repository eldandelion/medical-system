import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import { ApiError, intakeApi, setUnauthorizedHandler, tokenStorage } from '../api/intakeApi';

function makeJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.sig`;
}

let latestAuth: ReturnType<typeof useAuth> | null = null;
function AuthConsumer() {
  latestAuth = useAuth();
  return <div data-testid="state">{latestAuth.loading ? 'loading' : latestAuth.student?.studentNumber ?? 'guest'}</div>;
}

describe('AuthContext lifecycle & PII cleanup', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    latestAuth = null;
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    setUnauthorizedHandler(null);
  });

  it('retains token and mh_role when getMe fails with transient network or 5xx error', async () => {
    const validToken = makeJwt({ role: 'STUDENT', exp: Math.floor(Date.now() / 1000) + 3600 });
    tokenStorage.set(validToken);
    localStorage.setItem('mh_role', 'STUDENT');
    vi.spyOn(intakeApi, 'getMe').mockRejectedValueOnce(new ApiError('Service Unavailable', 503));

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await waitFor(() => expect(latestAuth?.loading).toBe(false));
    expect(tokenStorage.get()).toBe(validToken);
    expect(localStorage.getItem('mh_role')).toBe('STUDENT');
    expect(latestAuth?.token).toBe(validToken);
  });

  it('clears token, mh_role, intake drafts, and trial storage when getMe returns 401', async () => {
    const validToken = makeJwt({ role: 'STUDENT', exp: Math.floor(Date.now() / 1000) + 3600 });
    tokenStorage.set(validToken);
    localStorage.setItem('mh_role', 'STUDENT');
    localStorage.setItem('intake_draft_S001_demographics_survey', '{"idCardNumber":"110101199001011234"}');
    localStorage.setItem('mist_strategy_tip_dismissed:SUBJ-1', '1');
    localStorage.setItem('trial_reading_journal_42', '{"pendingEvents":[]}');
    vi.spyOn(intakeApi, 'getMe').mockRejectedValueOnce(new ApiError('Unauthorized', 401));

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await waitFor(() => expect(latestAuth?.loading).toBe(false));
    expect(tokenStorage.get()).toBeNull();
    expect(localStorage.getItem('mh_role')).toBeNull();
    expect(localStorage.getItem('intake_draft_S001_demographics_survey')).toBeNull();
    expect(localStorage.getItem('mist_strategy_tip_dismissed:SUBJ-1')).toBeNull();
    expect(localStorage.getItem('trial_reading_journal_42')).toBeNull();
  });

  it('ignores expired JWT role claim and treats token as invalid', async () => {
    const expiredToken = makeJwt({ role: 'TEACHER', exp: Math.floor(Date.now() / 1000) - 60 });
    tokenStorage.set(expiredToken);
    const getMeSpy = vi.spyOn(intakeApi, 'getMe').mockRejectedValueOnce(new ApiError('Unauthorized', 401));

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await waitFor(() => expect(latestAuth?.loading).toBe(false));
    expect(getMeSpy).not.toHaveBeenCalled();
    expect(tokenStorage.get()).toBeNull();
    expect(latestAuth?.role).toBeNull();
    expect(latestAuth?.token).toBeNull();
  });

  it('purges intake_draft_* and trial localStorage entries on explicit logout', async () => {
    const validToken = makeJwt({ role: 'STUDENT', exp: Math.floor(Date.now() / 1000) + 3600 });
    tokenStorage.set(validToken);
    localStorage.setItem('intake_draft_S001_demographics_survey', '{"name":"test"}');
    localStorage.setItem('intake_draft_S001_lsas_sr_BASELINE', '{"q1":2}');
    localStorage.setItem('mist_strategy_tip_dismissed:SUBJ-1', '1');
    localStorage.setItem('trial_reading_journal_99', '{}');
    vi.spyOn(intakeApi, 'getMe').mockResolvedValueOnce({
      studentNumber: 'S001',
      fullName: '张三',
      phone: '13800138000',
      registeredAt: '2026-01-01T00:00:00Z',
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await waitFor(() => expect(latestAuth?.student?.studentNumber).toBe('S001'));

    act(() => {
      latestAuth?.logout();
    });

    expect(tokenStorage.get()).toBeNull();
    expect(localStorage.getItem('mh_role')).toBeNull();
    expect(localStorage.getItem('intake_draft_S001_demographics_survey')).toBeNull();
    expect(localStorage.getItem('intake_draft_S001_lsas_sr_BASELINE')).toBeNull();
    expect(localStorage.getItem('mist_strategy_tip_dismissed:SUBJ-1')).toBeNull();
    expect(localStorage.getItem('trial_reading_journal_99')).toBeNull();
  });

  it('clears session on mid-session HTTP 401 via intakeApi unauthorized handler', async () => {
    const validToken = makeJwt({ role: 'STUDENT', exp: Math.floor(Date.now() / 1000) + 3600 });
    tokenStorage.set(validToken);
    localStorage.setItem('intake_draft_S001_demographics_survey', '{"name":"test"}');
    vi.spyOn(intakeApi, 'getMe').mockResolvedValueOnce({
      studentNumber: 'S001',
      fullName: '张三',
      phone: '13800138000',
      registeredAt: '2026-01-01T00:00:00Z',
    });

    render(
      <AuthProvider>
        <AuthConsumer />
      </AuthProvider>
    );

    await waitFor(() => expect(latestAuth?.student?.studentNumber).toBe('S001'));

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: 'expired' }),
    } as Response);

    await act(async () => {
      await expect(intakeApi.getReferrals()).rejects.toThrow(ApiError);
    });

    expect(tokenStorage.get()).toBeNull();
    expect(latestAuth?.token).toBeNull();
    expect(latestAuth?.student).toBeNull();
    expect(localStorage.getItem('intake_draft_S001_demographics_survey')).toBeNull();
  });
});
