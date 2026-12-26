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

  it('hides 人员管理 and 转诊管理 tabs and dashboard metric links', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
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

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('试验入组与随机')).toBeDefined();
    });

    expect(screen.queryByText('人员管理')).toBeNull();
    expect(screen.queryByText('转诊管理')).toBeNull();
    expect(screen.queryByText('人员总数')).toBeNull();
    expect(screen.queryByText('待审核转诊')).toBeNull();
    expect(screen.queryByPlaceholderText('搜索转诊与人员')).toBeNull();
  });

  it('renders vertically scrollable containers for all four experiment tabs', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/notifications')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      }
      if (url.includes('/api/dashboard/activity')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ activities: [] }) });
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
      if (url.includes('/api/research/trial/funnel')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              totalCandidates: 0,
              countsByStatus: {},
              mistCount: 0,
              controlCount: 0,
            }),
        });
      }
      if (
        url.includes('/api/research/trial/candidates') ||
        url.includes('/api/research/trial/progress') ||
        url.includes('/api/research/trial/help-requests') ||
        url.includes('/api/research/trial/ratings/queue') ||
        url.includes('/api/research/trial/feedback-audits/sessions')
      ) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    renderPage();

    const tabs: Array<{ nav: string; heading: string }> = [
      { nav: '试验入组与随机', heading: 'RCT 试验队列与 CONSORT 漏斗管理' },
      { nav: '试验进度与支持', heading: '7 天试验进度与人工支持台' },
      { nav: '盲法评分队列', heading: '行为任务盲态双人评分队列' },
      { nav: 'MIST审计与导出', heading: 'MIST 反馈质量审核与匿名数据导出' },
    ];

    for (const tab of tabs) {
      fireEvent.click(await screen.findByText(tab.nav));
      const heading = await screen.findByText(tab.heading);
      const scrollContainer = heading.closest('.overflow-y-auto');
      expect(scrollContainer).not.toBeNull();
      expect(scrollContainer!.className).toContain('flex-1');
      expect(scrollContainer!.className).toContain('min-h-0');
    }
  });
});
