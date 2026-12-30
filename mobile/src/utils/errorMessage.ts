import type { SyntheticEvent } from 'react';

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) {
      return msg;
    }
  }
  return fallback;
}

export function getEventTargetValue(e: Event | SyntheticEvent): string {
  const target = e.target;
  if (target && typeof target === 'object' && 'value' in target) {
    const val = (target as { value?: unknown }).value;
    if (typeof val === 'string') return val;
    if (typeof val === 'number') return String(val);
    if (val != null) return String(val);
  }
  return '';
}
