import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ApiError,
  classifyTrialTurnError,
  intakeApi,
  tokenStorage,
  TRIAL_SESSION_REQUEST_TIMEOUT_MS,
  TRIAL_TURN_REQUEST_TIMEOUT_MS,
} from './intakeApi';

describe('intakeApi referral methods', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    tokenStorage.set('test-jwt-token');
  });

  it('getReferrals invokes GET /api/referrals with Authorization header and parses list', async () => {
    const mockReferrals = [
      {
        id: 'ref-1',
        studentId: 3,
        studentName: '李明',
        studentNumber: 'S2023001',
        type: 'INITIAL',
        date: '2026-10-31T10:00:00',
        title: '期中考试后急性焦虑',
        description: '情绪低落、睡眠障碍',
        riskLevel: 'HIGH',
        status: 'WAITING_FOR_APPOINTMENT',
        referredBy: { name: '张辅导员' },
        availableActions: [],
      },
    ];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify(mockReferrals),
      json: async () => mockReferrals,
    } as Response);

    const result = await intakeApi.getReferrals();

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/referrals',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-token',
        }),
      })
    );
    expect(result).toEqual(mockReferrals);
  });

  it('getReferralDetails invokes GET /api/referrals/{id}', async () => {
    const mockDetails = {
      baseInfo: {
        id: 'ref-1',
        studentId: 3,
        studentName: '李明',
        studentNumber: 'S2023001',
        type: 'INITIAL',
        date: '2026-10-31T10:00:00',
        title: '期中考试后急性焦虑',
        description: '情绪低落',
        riskLevel: 'HIGH',
        status: 'WAITING_FOR_APPOINTMENT',
        referredBy: { name: '张辅导员' },
        availableActions: [],
      },
      studentDemographics: {
        studentId: 'S2023001',
        school: '计算机学院',
        grade: '大二',
        phone: '13800138000',
      },
      triageInfo: {
        isFirstVisit: true,
        isMedicated: false,
        priorTherapy: '无',
        fullDescription: '详细主诉',
      },
      riskAssessment: {
        ideation: true,
        attempt: false,
        selfHarm: false,
      },
      attachments: [],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify(mockDetails),
      json: async () => mockDetails,
    } as Response);

    const result = await intakeApi.getReferralDetails('ref-1');

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/referrals/ref-1',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-token',
        }),
      })
    );
    expect(result).toEqual(mockDetails);
  });

  it('getReferralTracking invokes GET /api/referrals/{id}/tracking', async () => {
    const mockTracking = {
      destination: {
        hospital: '湘雅附二医院',
        department: '临床心理科',
        doctor: '王医生',
        admin: '张初审',
        transferDate: '2026-10-31',
        appointmentTime: '2026-11-02 09:30',
      },
      steps: [
        {
          id: 'step-1',
          type: 'INITIATION',
          time: '2026-10-31 10:00',
          status: 'COMPLETED',
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify(mockTracking),
      json: async () => mockTracking,
    } as Response);

    const result = await intakeApi.getReferralTracking('ref-1');

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/referrals/ref-1/tracking',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-token',
        }),
      })
    );
    expect(result).toEqual(mockTracking);
  });

  it('throws descriptive Error when API returns HTTP 4xx/5xx', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 403,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: '未授权访问此转诊记录' }),
    } as Response);

    await expect(intakeApi.getReferrals()).rejects.toThrow('未授权访问此转诊记录');
  });
});

describe('intakeApi request timeout', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    tokenStorage.set('test-jwt-token');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps fetch options unchanged when timeoutMs is not passed', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify([]),
      json: async () => [],
    } as Response);

    await intakeApi.getReferrals();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const init = fetchSpy.mock.calls[0][1] as RequestInit & { timeoutMs?: number };
    expect(init).not.toHaveProperty('signal');
    expect(init).not.toHaveProperty('timeoutMs');
  });

  it('uses TRIAL_TURN_REQUEST_TIMEOUT_MS (150s) for submitTrialTurn and keeps TRIAL_SESSION_REQUEST_TIMEOUT_MS (60s)', async () => {
    expect(TRIAL_SESSION_REQUEST_TIMEOUT_MS).toBe(60_000);
    expect(TRIAL_TURN_REQUEST_TIMEOUT_MS).toBe(150_000);

    vi.useFakeTimers();
    let capturedSignal: AbortSignal | null | undefined;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      capturedSignal = init?.signal;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError'))
        );
      });
    });

    const promise = intakeApi.submitTrialTurn(101, { userText: '你好' });
    const assertion = expect(promise).rejects.toThrow('请求超时，请稍后重试');

    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(false);

    // Must still be pending after 60s
    await vi.advanceTimersByTimeAsync(TRIAL_SESSION_REQUEST_TIMEOUT_MS);
    expect(capturedSignal?.aborted).toBe(false);

    // Must still be pending just before 150s
    await vi.advanceTimersByTimeAsync(
      TRIAL_TURN_REQUEST_TIMEOUT_MS - TRIAL_SESSION_REQUEST_TIMEOUT_MS - 1
    );
    expect(capturedSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await assertion;

    expect(capturedSignal?.aborted).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/trial/sessions/101/turn',
      expect.objectContaining({
        method: 'POST',
        signal: capturedSignal,
      })
    );
    expect(fetchSpy.mock.calls[0][1]).not.toHaveProperty('timeoutMs');
  });

  it('passes the timeout signal to all trial session mutation endpoints', async () => {
    vi.useFakeTimers();
    const signals: Array<AbortSignal | null | undefined> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      signals.push(init?.signal);
      return Promise.resolve({
        ok: true,
        status: 204,
        headers: new Headers(),
        text: async () => '',
      } as Response);
    });

    await intakeApi.submitTrialTurn(1, { userText: 'a' });
    await intakeApi.requestTrialCoaching(2, {});
    await intakeApi.requestTrialReport(3, {});
    await intakeApi.recordTrialRepractice(4, 'COMPLETED', {});
    await intakeApi.updateTrialSessionState(5, { action: 'PAUSE' });

    expect(signals).toHaveLength(5);
    for (const signal of signals) {
      expect(signal).toBeInstanceOf(AbortSignal);
    }
  });
});

describe('intakeApi.startTrialSession', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    tokenStorage.set('test-jwt-token');
  });

  it('omits forceNew from POST body when options are omitted or forceNew is false', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify({ id: 101 }),
      json: async () => ({ id: 101 }),
    } as Response);

    await intakeApi.startTrialSession(2, 1);
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/trial/sessions/start',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ trialDay: 2, practiceNumber: 1 }),
      })
    );

    await intakeApi.startTrialSession(2, 1, { forceNew: false });
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/trial/sessions/start',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ trialDay: 2, practiceNumber: 1 }),
      })
    );
  });

  it('includes forceNew: true in POST body when options.forceNew is true', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => JSON.stringify({ id: 102 }),
      json: async () => ({ id: 102 }),
    } as Response);

    await intakeApi.startTrialSession(2, 1, { forceNew: true });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/trial/sessions/start',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ trialDay: 2, practiceNumber: 1, forceNew: true }),
      })
    );
  });
});

describe('classifyTrialTurnError', () => {
  it('classifies timeout and abort errors with the unconfirmed-status friendly message', () => {
    const expectedMessage =
      '发送状态暂时无法确认。你的消息已保留，可以重试，也可以暂停后再回来。';

    expect(classifyTrialTurnError(new DOMException('Aborted', 'AbortError'))).toEqual({
      category: 'timeout',
      message: expectedMessage,
    });
    expect(classifyTrialTurnError(new Error('请求超时，请稍后重试'))).toEqual({
      category: 'timeout',
      message: expectedMessage,
    });
    expect(classifyTrialTurnError(new ApiError('model_timeout', 504))).toEqual({
      category: 'timeout',
      message: expectedMessage,
    });
    expect(classifyTrialTurnError(new Error('mist_timeout'))).toEqual({
      category: 'timeout',
      message: expectedMessage,
    });
    expect(classifyTrialTurnError(new Error('MIST timeout'))).toEqual({
      category: 'timeout',
      message: expectedMessage,
    });
  });

  it('classifies network/fetch failures as delivery errors mentioning network and saved text', () => {
    const result = classifyTrialTurnError(new TypeError('Failed to fetch'));
    expect(result.category).toBe('delivery');
    expect(result.message).toContain('网络');
    expect(result.message).toContain('已保留');
    expect(result.message).not.toMatch(/Failed to fetch/i);
  });

  it('classifies conflicts (409 / conversation_conflict / idempotency_conflict) without raw codes', () => {
    for (const err of [
      new ApiError('conversation_conflict', 409),
      new ApiError('idempotency_conflict', 409),
      new ApiError('请求冲突', 409),
      new Error('conversation_conflict'),
    ]) {
      const result = classifyTrialTurnError(err);
      expect(result.category).toBe('conflict');
      expect(result.message).toMatch(/处理|稍后/);
      expect(result.message).not.toMatch(/conversation_conflict|idempotency_conflict/i);
    }
  });

  it('classifies upstream/model errors without exposing raw machine codes', () => {
    for (const err of [
      new ApiError('model_unavailable', 503),
      new ApiError('mist_unavailable', 503),
      new ApiError('invalid_model_output', 502),
      new ApiError('invalid_upstream_response', 502),
      new ApiError('llm_unconfigured', 500),
      new ApiError('Bad Gateway', 502),
      new ApiError('Service Unavailable', 503),
      new ApiError('Gateway Timeout', 504),
    ]) {
      const result = classifyTrialTurnError(err);
      expect(result.category).toBe('upstream');
      expect(result.message).not.toMatch(
        /model_unavailable|mist_unavailable|invalid_model_output|invalid_upstream_response|llm_unconfigured|Bad Gateway|Service Unavailable|Gateway Timeout/i
      );
    }
  });

  it('falls back to unknown with a safe friendly message and never leaks raw machine codes', () => {
    const result = classifyTrialTurnError(new Error('unexpected_internal_code_500'));
    expect(result.category).toBe('unknown');
    expect(result.message).toContain('已保留');
    expect(result.message).not.toContain('unexpected_internal_code_500');

    const nonErrorResult = classifyTrialTurnError('raw_error_token');
    expect(nonErrorResult.category).toBe('unknown');
    expect(nonErrorResult.message).not.toContain('raw_error_token');
  });
});

describe('intakeApi transport hardening', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    tokenStorage.set('test-jwt-token');
  });

  it('rejects non-JSON 200 OK responses (e.g. HTML fallback) instead of returning raw text as T', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html' }),
      text: async () => '<!doctype html><html><body>portal</body></html>',
    } as Response);

    await expect(intakeApi.getScales()).rejects.toThrow(ApiError);
  });

  it('encodes dynamic scale code and referral id path segments', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => '{}',
    }) as Response);

    await intakeApi.getScaleDetail('../admin?foo=1');
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/scales/..%2Fadmin%3Ffoo%3D1',
      expect.anything()
    );

    await intakeApi.getReferralDetails('ref/1?x=2');
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/referrals/ref%2F1%3Fx%3D2',
      expect.anything()
    );

    await intakeApi.getReferralTracking('ref#frag');
    expect(fetchSpy).toHaveBeenLastCalledWith(
      '/api/referrals/ref%23frag/tracking',
      expect.anything()
    );
  });

  it('invokes registered unauthorized handler on HTTP 401 when token was sent', async () => {
    const onUnauthorized = vi.fn();
    const apiModule = await import('./intakeApi');
    apiModule.setUnauthorizedHandler(onUnauthorized);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: 'token expired' }),
    } as Response);

    await expect(intakeApi.getMe()).rejects.toThrow(ApiError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    apiModule.setUnauthorizedHandler(null);
  });

  it('handles localStorage failures gracefully in tokenStorage with in-memory fallback', () => {
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceeded', 'QuotaExceededError');
    });
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('SecurityError', 'SecurityError');
    });
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('SecurityError', 'SecurityError');
    });

    expect(() => tokenStorage.set('fallback-token')).not.toThrow();
    expect(tokenStorage.get()).toBe('fallback-token');
    expect(() => tokenStorage.clear()).not.toThrow();
    expect(tokenStorage.get()).toBeNull();

    setSpy.mockRestore();
    getSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it('safely narrows non-object JSON error bodies on failed responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => null,
    } as Response);

    await expect(intakeApi.getReferrals()).rejects.toThrow('请求失败 (500)');
  });

  it('does not attach Authorization or invoke unauthorizedHandler on login 401', async () => {
    const onUnauthorized = vi.fn();
    const apiModule = await import('./intakeApi');
    apiModule.setUnauthorizedHandler(onUnauthorized);
    tokenStorage.set('retained-stale-token');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: '账号或密码错误' }),
    } as Response);

    await expect(
      intakeApi.login({ identifier: 'S001', password: 'wrong' })
    ).rejects.toThrow('账号或密码错误');

    const sentHeaders = (fetchSpy.mock.calls[0][1]?.headers ?? {}) as Record<string, string>;
    expect(sentHeaders.Authorization).toBeUndefined();
    expect(onUnauthorized).not.toHaveBeenCalled();

    apiModule.setUnauthorizedHandler(null);
  });

  it('keeps in-memory token when localStorage.setItem fails even if getItem succeeds', () => {
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceeded', 'QuotaExceededError');
    });
    const getSpy = vi.spyOn(localStorage, 'getItem').mockReturnValue(null);

    tokenStorage.set('mem-only-token');
    expect(tokenStorage.get()).toBe('mem-only-token');

    tokenStorage.clear();
    expect(tokenStorage.get()).toBeNull();

    setSpy.mockRestore();
    getSpy.mockRestore();
  });
});
