/**
 * Mobile Intake API Client (Barrel Facade)
 * Re-exports domain types, HTTP primitives, and composes the unified `intakeApi` object
 * so existing callers and `vi.spyOn(intakeApi, ...)` work unchanged.
 */

export * from './types/auth';
export * from './types/scales';
export * from './types/referrals';
export * from './types/notifications';
export * from './types/trial';

export {
  ApiError,
  setUnauthorizedHandler,
  tokenStorage,
  type RequestOptions,
  type UnauthorizedHandler,
} from './httpClient';

export {
  TRIAL_SESSION_REQUEST_TIMEOUT_MS,
  TRIAL_TURN_REQUEST_TIMEOUT_MS,
  classifyTrialTurnError,
} from './trialApi';

import { authApi } from './authApi';
import { scalesApi } from './scalesApi';
import { referralsApi } from './referralsApi';
import { notificationsApi } from './notificationsApi';
import { trialApi } from './trialApi';

export const intakeApi = {
  ...authApi,
  ...scalesApi,
  ...referralsApi,
  ...notificationsApi,
  ...trialApi,
};
