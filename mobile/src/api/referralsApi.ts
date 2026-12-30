import { encodePathSegment, request } from './httpClient';
import type { ReferralDetailsDto, ReferralDto, ReferralTrackingDto } from './types/referrals';

export const referralsApi = {
  getReferrals: () => request<ReferralDto[]>('/api/referrals'),

  getReferralDetails: (id: string | number) =>
    request<ReferralDetailsDto>(`/api/referrals/${encodePathSegment(id)}`),

  getReferralTracking: (id: string | number) =>
    request<ReferralTrackingDto>(`/api/referrals/${encodePathSegment(id)}/tracking`),
};
