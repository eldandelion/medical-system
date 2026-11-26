import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrialAdminPage } from './TrialAdminPage';
import { NavigationProvider } from '../contexts/NavigationContext';
import { CreationOverlayProvider } from '../contexts/CreationContext';
import { ThemeProvider } from '../contexts/ThemeContext';
import { SnackbarProvider } from '../contexts/SnackbarContext';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'trial-admin', token: 'mock_trial_admin_token' },
    logout: vi.fn(),
  }),
}));

describe('TrialAdminPage sidebar notification badge', () => {
  let queryClient: QueryClient;

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <SnackbarProvider>
            <NavigationProvider>
              <CreationOverlayProvider>
                <TrialAdminPage />
              </CreationOverlayProvider>
            </NavigationProvider>
          </SnackbarProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
  });

  it('does not render red badge dot when unreadCount is 0', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/notifications')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([]),
        });
      }
      if (url.includes('/api/dashboard')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              metrics: { staffCount: 10, referralsCount: 3 },
              activities: [],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    renderPage();

    const notifButtons = await screen.findAllByText('通知中心');
    const navBtn = notifButtons[0].closest('div.cursor-pointer') as HTMLElement | null;
    expect(navBtn).not.toBeNull();
    await waitFor(() => {
      expect(navBtn!.querySelector('.rounded-full')).toBeNull();
    });
  });

  it('renders red dot for unread notifications and clears it when opening 通知中心', async () => {
    let allRead = false;
    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.includes('/api/notifications/read-all') && init?.method === 'PATCH') {
        allRead = true;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.includes('/api/notifications')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve([
              {
                id: 401,
                userId: 4,
                messageCode: 'REFERRAL_NEEDS_TRIAGE_ADMIN',
                payload: { studentName: '孙七', referralId: 5 },
                actionType: 'ASSIGN_DOCTOR',
                actionTargetId: 5,
                isRead: allRead,
                createdAt: '2026-11-23T09:00:00Z',
                isActionAvailable: true,
              },
            ]),
        });
      }
      if (url.includes('/api/dashboard/activity')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ activities: [] }),
        });
      }
      if (url.includes('/api/dashboard')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              metrics: { staffCount: 10, referralsCount: 3 },
              activities: [],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    renderPage();

    const notifButtons = await screen.findAllByText('通知中心');
    const navBtn = notifButtons[0].closest('div.cursor-pointer') as HTMLElement | null;
    expect(navBtn).not.toBeNull();

    await waitFor(() => {
      expect(navBtn!.querySelector('.rounded-full')).not.toBeNull();
    });

    fireEvent.click(navBtn!);

    await waitFor(() => {
      expect(allRead).toBe(true);
      expect(navBtn!.querySelector('.rounded-full')).toBeNull();
    });
  });

  it('fetches /api/doctors (never /api/teachers) on 人员管理, shows only linear progress while loading, and opens MedicalStaffDetailsView', async () => {
    let resolveDoctors!: (value: Response) => void;
    const doctorsPendingPromise = new Promise<Response>((resolve) => {
      resolveDoctors = resolve;
    });

    const mockDoctorsPayload = [
      {
        id: 5,
        name: '李医生',
        employeeNumber: 'DOC-00001',
        departmentId: 8,
        departmentName: '内科',
        hospitalId: 1,
        hospitalName: '中南大学湘雅医院',
        status: 'ACTIVE',
        phone: '13800138005',
        email: 'li@univ.edu.cn',
        activeReferralCount: 2,
      },
    ];

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/teachers')) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'Forbidden' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          })
        );
      }
      if (url.includes('/api/doctors')) {
        return doctorsPendingPromise;
      }
      if (url.includes('/api/notifications')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([]),
        });
      }
      if (url.includes('/api/dashboard/activity')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ activities: [] }),
        });
      }
      if (url.includes('/api/dashboard')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              metrics: { staffCount: 10, referralsCount: 3 },
              activities: [],
            }),
        });
      }
      if (url.includes('/api/users/me/profile')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 4,
              name: '张老师',
              role: 'TRIAL_ADMIN',
              employeeId: 'TA-00001',
              hospital: '中南大学湘雅医院',
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    global.fetch = fetchMock;

    renderPage();

    const staffNavItem = await screen.findByText('人员管理');
    fireEvent.click(staffNavItem);

    await waitFor(() => {
      const doctorCalls = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes('/api/doctors')
      );
      expect(doctorCalls.length).toBeGreaterThan(0);
      const [, init] = doctorCalls[0];
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(
        'Bearer mock_trial_admin_token'
      );
      expect(document.querySelector('md-linear-progress')).not.toBeNull();
      expect(document.querySelector('md-circular-progress')).toBeNull();
    });

    const teacherCallsWhileLoading = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/teachers')
    );
    expect(teacherCallsWhileLoading).toHaveLength(0);

    resolveDoctors(
      new Response(JSON.stringify(mockDoctorsPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await waitFor(() => {
      expect(screen.getByText('李医生')).toBeDefined();
      expect(screen.getByText('工号: DOC-00001')).toBeDefined();
      expect(screen.getByText('内科')).toBeDefined();
      expect(screen.getByText('2 例在办转诊')).toBeDefined();
    });

    fireEvent.click(screen.getByText('李医生'));

    await waitFor(() => {
      expect(screen.queryByText('教师详情')).toBeNull();
      expect(screen.getByText('中南大学湘雅医院')).toBeDefined();
      expect(screen.getByText('13800138005')).toBeDefined();
      expect(screen.getByText('li@univ.edu.cn')).toBeDefined();
      expect(screen.getByText('DOC-00001 • 内科')).toBeDefined();
      expect(screen.queryByText('负责学生')).toBeNull();
      expect(screen.queryByText('分配学生')).toBeNull();
    });

    const allTeacherCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/teachers')
    );
    expect(allTeacherCalls).toHaveLength(0);
  });
});
