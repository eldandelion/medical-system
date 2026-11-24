import * as React from 'react';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReferralCreationForm } from './ReferralCreationForm';

const mockShowSnackbar = vi.fn();
const mockSetHeaderActions = vi.fn();
const mockSetOnCloseInterceptor = vi.fn();
const mockOnClose = vi.fn();

vi.mock('../../contexts/SnackbarContext', () => ({
  useSnackbar: () => ({
    showSnackbar: mockShowSnackbar,
  }),
}));

vi.mock('../../contexts/CreationContext', () => ({
  useCreationOverlay: () => ({
    viewState: 'STANDARD',
    setHeaderActions: mockSetHeaderActions,
    setOnCloseInterceptor: mockSetOnCloseInterceptor,
  }),
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'teacher', token: 'mock-teacher-token' },
  }),
}));

describe('ReferralCreationForm', () => {
  let queryClient: QueryClient;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    global.fetch = originalFetch;
  });

  const renderForm = (initialData?: React.ComponentProps<typeof ReferralCreationForm>['initialData']) =>
    render(
      <QueryClientProvider client={queryClient}>
        <ReferralCreationForm onClose={mockOnClose} initialData={initialData} />
      </QueryClientProvider>
    );

  it('preselects the student in md-outlined-select and renders summary card after async student list load', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve([
          {
            id: '1',
            studentNumber: '2021001',
            name: '张伟',
            major: '计算机科学',
            status: 'Active',
            riskLevel: 'HIGH',
          },
          {
            id: '2',
            studentNumber: '2021002',
            name: '李明',
            major: '心理学',
            status: 'Active',
            riskLevel: 'LOW',
          },
        ]),
    });

    renderForm({ studentId: '1' });

    await waitFor(() => {
      const select = document.querySelector('md-outlined-select') as HTMLElement & { value?: string };
      expect(select).toBeDefined();
      expect(select.getAttribute('value') ?? select.value).toBe('1');
      expect(select.value).toBe('1');

      const selectedOption = document.querySelector('md-select-option[value="1"]');
      expect(selectedOption?.hasAttribute('selected')).toBe(true);

      expect(screen.getByText('2021001')).toBeDefined();
      expect(screen.getByText('计算机科学')).toBeDefined();
      expect(screen.getByText('风险因素')).toBeDefined();
      expect(screen.getAllByText('高风险').length).toBe(2);
    });
  });

  it('matches initialData.studentId even when /api/students returns numeric student IDs', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve([
          {
            id: 42,
            studentNumber: '20240042',
            name: '陈明',
            major: '临床医学',
            status: 'Active',
            riskLevel: 'MEDIUM',
          },
        ]),
    });

    renderForm({ studentId: '42' });

    await waitFor(() => {
      const select = document.querySelector('md-outlined-select') as HTMLElement & { value?: string };
      expect(select.value).toBe('42');

      const selectedOption = document.querySelector('md-select-option[value="42"]');
      expect(selectedOption?.hasAttribute('selected')).toBe(true);

      expect(screen.getByText('20240042')).toBeDefined();
      expect(screen.getByText('临床医学')).toBeDefined();
      expect(screen.getByText('中低风险')).toBeDefined();
    });
  });

  it('allows closing without warning when student is preselected and untouched', () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([]),
    });

    renderForm({ studentId: '1' });

    const setInterceptorArg = mockSetOnCloseInterceptor.mock.calls.find(
      ([fn]) => typeof fn === 'function'
    )?.[0];
    expect(setInterceptorArg).toBeDefined();

    const interceptor = setInterceptorArg();
    let shouldClose = false;
    act(() => {
      shouldClose = interceptor();
    });
    expect(shouldClose).toBe(true);
    expect(screen.queryByText('确认关闭？')).toBeNull();
  });
});
