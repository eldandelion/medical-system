import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, waitFor, screen, within } from '@testing-library/react';
import { AppContent } from './StudentApp';
import { AuthContext } from './contexts/AuthContext';
import { AssessmentContext } from './contexts/AssessmentContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SnackbarProvider } from './contexts/SnackbarContext';
import { ReferralProvider } from './contexts/ReferralContext';

vi.mock('./api/intakeApi', () => ({
  intakeApi: {
    getReferrals: vi.fn().mockResolvedValue([]),
    getReferralDetails: vi.fn(),
    getReferralTracking: vi.fn(),
    getAssessmentCatalog: vi.fn().mockResolvedValue([
      { batteryCode: 'b', title: '量表X', duration: '5分钟', questionCount: 10, isEnabled: true },
    ]),
    getStaffStudents: vi.fn().mockResolvedValue([{ id: '1', name: '李明', studentNumber: 'S1', major: 'CS' }]),
    getScales: vi.fn().mockResolvedValue([]),
    getUserProfile: vi.fn().mockResolvedValue({
      id: 2,
      name: '艾米丽·沃森',
      role: 'TEACHER',
      email: 'emily@univ.edu.cn',
      staffProfile: {
        employeeNumber: 'EMP-00001',
        organization: '心理学院',
        department: '心理学院',
        title: '专任教师 / 班导师',
        contactNumber: '13800138002',
      },
    }),
  },
  tokenStorage: { get: () => 't', set: vi.fn(), clear: vi.fn() },
}));

describe('teacher tab routing', () => {
  it('clicking 发放问卷 shows dispatch page, not referrals', async () => {
    render(
      <ThemeProvider>
        <SnackbarProvider>
          <AuthContext.Provider
            value={{
              student: { studentNumber: 'EMP-00001', fullName: 'T', phone: '', registeredAt: '' },
              token: 't',
              role: 'TEACHER',
              loading: false,
              login: vi.fn(),
              loginWithSms: vi.fn(),
              register: vi.fn(),
              logout: vi.fn(),
              refreshStudent: vi.fn(),
            } as any}
          >
            <AssessmentContext.Provider
              value={{
                totalCount: 1,
                completedCount: 0,
                remainingCount: 1,
                isAllCompleted: false,
                loading: false,
                filter: 'all',
                setFilter: vi.fn(),
                isScrolled: false,
                setIsScrolled: vi.fn(),
                scales: [],
                refreshScales: vi.fn(),
              } as any}
            >
              <ReferralProvider>
                <AppContent />
              </ReferralProvider>
            </AssessmentContext.Provider>
          </AuthContext.Provider>
        </SnackbarProvider>
      </ThemeProvider>
    );

    const tabs = document.querySelectorAll('md-navigation-tab');
    const labels = Array.from(tabs).map(t => (t as any).label ?? t.getAttribute('label'));
    expect(labels).toEqual(['问卷测评', '发放问卷', '转诊进度']);

    fireEvent.click(tabs[1]);
    await waitFor(() =>
      expect(document.querySelector('main > div:not([hidden]) h2')?.textContent).toBe('发放问卷'),
    );

    fireEvent.click(tabs[2]);
    await waitFor(() =>
      expect(document.querySelector('main > div:not([hidden]) h2')?.textContent).toBe('转诊进度'),
    );

    const header = document.querySelector('header')!;
    const avatarButton = within(header).getByLabelText('个人中心');
    expect(avatarButton.parentElement?.lastElementChild).toBe(avatarButton);
    fireEvent.click(avatarButton);
    const profilePage = await screen.findByRole('dialog', { name: '个人信息' });
    expect(await within(profilePage).findByText('EMP-00001')).toBeDefined();
  });
});
