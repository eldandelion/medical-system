/**
 * Core HTTP client utilities, auth token storage, and error primitives
 * for the Mobile Intake API.
 */

const TOKEN_KEY = 'mobile_intake_token';

export type RequestOptions = RequestInit & { timeoutMs?: number; skipAuth?: boolean };

let inMemoryToken: string | null = null;
let useMemoryFallback = false;

export const tokenStorage = {
  get: (): string | null => {
    if (useMemoryFallback) {
      return inMemoryToken;
    }
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return inMemoryToken;
    }
  },
  set: (token: string) => {
    inMemoryToken = token;
    try {
      localStorage.setItem(TOKEN_KEY, token);
      useMemoryFallback = false;
    } catch {
      // Restricted storage / quota exceeded — keep token in memory for current session
      useMemoryFallback = true;
    }
  },
  clear: () => {
    inMemoryToken = null;
    useMemoryFallback = false;
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Ignore storage access failures on clear
    }
  },
};

export type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function encodePathSegment(value: string | number): string {
  return encodeURIComponent(String(value));
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs, skipAuth, ...init } = options;
  const token = skipAuth ? null : tokenStorage.get();
  const mergedHeaders = new Headers(init.headers);
  if (!mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  const headers: Record<string, string> = {};
  mergedHeaders.forEach((value, key) => {
    const normalizedKey =
      key === 'authorization' ? 'Authorization' : key === 'content-type' ? 'Content-Type' : key;
    headers[normalizedKey] = value;
  });

  const controller = timeoutMs ? new AbortController() : null;
  let timedOut = false;
  let onCallerAbort: (() => void) | null = null;
  if (controller && init.signal) {
    if (init.signal.aborted) {
      controller.abort();
    } else {
      onCallerAbort = () => controller.abort();
      init.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }
  const timeoutId =
    timeoutMs && controller
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers,
      keepalive: init.keepalive,
      ...(controller ? { signal: controller.signal } : init.signal ? { signal: init.signal } : {}),
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('请求超时，请稍后重试');
    }
    throw err;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (onCallerAbort && init.signal) {
      init.signal.removeEventListener('abort', onCallerAbort);
    }
  }

  if (!res.ok) {
    let errorMsg = `请求失败 (${res.status})`;
    try {
      const errData: unknown = await res.json();
      if (typeof errData === 'object' && errData !== null) {
        const record = errData as { error?: unknown; message?: unknown };
        if (typeof record.error === 'string' && record.error.trim()) {
          errorMsg = record.error;
        } else if (typeof record.message === 'string' && record.message.trim()) {
          errorMsg = record.message;
        }
      }
    } catch {
      errorMsg = `请求失败 (${res.status})`;
    }
    if (res.status === 401 && token && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(errorMsg, res.status);
  }

  if (res.status === 204) {
    return null as unknown as T;
  }

  const text = await res.text();
  if (!text) {
    return null as unknown as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError('服务器响应格式异常', res.status);
  }
}

export async function requestVoid(path: string, options: RequestOptions = {}): Promise<void> {
  await request<void>(path, options);
}
