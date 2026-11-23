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
});
