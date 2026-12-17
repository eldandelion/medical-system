import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AssessmentsPage } from './AssessmentsPage';
import { AuthContext } from '../contexts/AuthContext';
import { intakeApi } from '../api/intakeApi';

function renderWithRole(role: string) {
  return render(
    <AuthContext.Provider
      value={{
        student: null,
        token: 'test-token',
        role,
        loading: false,
        login: vi.fn(),
        loginWithSms: vi.fn(),
        register: vi.fn(),
        logout: vi.fn(),
        refreshStudent: vi.fn(),
      }}
    >
      <AssessmentsPage />
    </AuthContext.Provider>
  );
}

describe('AssessmentsPage staff role', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(intakeApi, 'getScales').mockResolvedValue([]);
  });

  for (const role of ['TEACHER', 'HEAD_COUNSELLOR']) {
    it(`does not request student-only trial onboarding status for ${role}`, async () => {
      const onboardingSpy = vi.spyOn(intakeApi, 'getOnboardingStatus');
      renderWithRole(role);

      await waitFor(() => {
        expect(intakeApi.getScales).toHaveBeenCalled();
      });
      await waitFor(() => {
        expect(screen.getByText('暂无测评任务')).toBeDefined();
      });

      expect(onboardingSpy).not.toHaveBeenCalled();
      expect(screen.queryByText('7天社交沟通自主训练研究')).toBeNull();
    });
  }
});
