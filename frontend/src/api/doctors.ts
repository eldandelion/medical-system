import { apiFetch } from './client';
import { AccountStatus } from '../types/admin';

export interface DoctorSummaryDto {
  id: number;
  name: string;
  employeeNumber: string;
  departmentId: number | null;
  departmentName: string;
  hospitalId: number | null;
  hospitalName: string | null;
  status: AccountStatus;
  phone: string | null;
  email: string;
  activeReferralCount: number;
}

/**
 * Fetches medical staff (doctor) summaries visible to the authenticated user.
 * Backend scopes results to the caller's hospital for TRIAL_ADMIN and returns
 * all doctors globally for SYSTEM_ADMIN.
 *
 * @param token - Bearer auth token for the current session.
 * @param params - Optional keyword and account status query filters.
 * @returns List of visible doctor summary DTOs.
 */
export async function fetchDoctors(
  token?: string,
  params?: { keyword?: string; status?: AccountStatus }
): Promise<DoctorSummaryDto[]> {
  return apiFetch<DoctorSummaryDto[]>('/api/doctors', {
    token,
    params,
  });
}
