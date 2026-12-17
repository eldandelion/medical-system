import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DoctorPage } from './DoctorPage';
import { NavigationProvider } from '../contexts/NavigationContext';
import { CreationOverlayProvider } from '../contexts/CreationContext';
import { ThemeProvider } from '../contexts/ThemeContext';
import { SnackbarProvider } from '../contexts/SnackbarContext';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'doctor', token: 'mock_doctor_token' },
    logout: vi.fn(),
  }),
}));

describe('DoctorPage sidebar notification badge', () => {
  let queryClient: QueryClient;

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <SnackbarProvider>
            <NavigationProvider>
              <CreationOverlayProvider>
                <DoctorPage />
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
              metrics: { referralsCount: 2, notificationsCount: 0 },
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
                id: 501,
                userId: 5,
                messageCode: 'REFERRAL_DOCTOR_ASSIGNED_DOCTOR',
                payload: { studentName: '周八', referralId: 6 },
                actionType: 'VIEW_REFERRAL',
                actionTargetId: 6,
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
              metrics: { referralsCount: 2, notificationsCount: allRead ? 0 : 1 },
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

  it('renders 盲法情境评分 tab and switches cleanly to BlindBehavioralRatingView without exposing cohort/arm/PII tabs', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/api/research/trial/ratings/queue')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve([
              {
                blindToken: 'BLIND-DOC-001',
                scenarioPrompt: '高压力答辩前夕的同辈沟通情境',
                turn1Text: '我先复述你的核心担忧。',
                turn2Text: '我们一起拆解下一步准备。',
                ratingsCount: 0,
                myRating: null,
              },
            ]),
        });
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
              metrics: { referralsCount: 2, notificationsCount: 0 },
              activities: [],
            }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });

    global.fetch = fetchMock;

    renderPage();

    const blindRatingNav = await screen.findByText('盲法情境评分');
    expect(screen.queryByText('试验入组与随机')).toBeNull();
    expect(screen.queryByText('试验进度与支持')).toBeNull();
    expect(screen.queryByText('MIST审计与导出')).toBeNull();

    fireEvent.click(blindRatingNav);

    await waitFor(() => {
      expect(screen.getByText('行为任务盲态双人评分队列')).toBeDefined();
      expect(screen.getAllByText('BLIND-DOC-001').length).toBeGreaterThan(0);
    });

    const queueCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes('/api/research/trial/ratings/queue')
    );
    expect(queueCalls.length).toBeGreaterThan(0);
  });
});
