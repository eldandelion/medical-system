import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { AuthContext, type Role } from '../../contexts/AuthContext';
import { NavigationProvider, useNavigation } from '../../contexts/NavigationContext';
import { GlobalSearchProvider } from '../../contexts/GlobalSearchContext';
import { HelpProvider } from '../../contexts/HelpContext';
import { Header } from '../layout/Header';
import { HelpDrawer } from './HelpDrawer';

function renderHelpWorkspace(
  initialRole: Role = 'teacher',
  onNavigate?: (tab: string) => void
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Harness() {
    const [role, setRole] = React.useState<Role>(initialRole);
    const { lastEvent } = useNavigation();

    React.useEffect(() => {
      if (lastEvent && onNavigate) {
        onNavigate(lastEvent.tab);
      }
    }, [lastEvent]);

    return (
      <AuthContext.Provider
        value={{
          session: { role, token: `token-${role}` },
          setRole,
          loginWithSession: () => {},
        }}
      >
        <HelpProvider>
          <div className="relative">
            <button
              type="button"
              data-testid="switch-to-student"
              onClick={() => setRole('student')}
            >
              Switch to Student
            </button>
            <Header />
            <HelpDrawer />
          </div>
        </HelpProvider>
      </AuthContext.Provider>
    );
  }

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <NavigationProvider>
          <GlobalSearchProvider>
            <Harness />
          </GlobalSearchProvider>
        </NavigationProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('Google-style Help Header Trigger, Popover & Companion Drawer', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, val: string) => {
        store.set(key, String(val));
      }),
      removeItem: vi.fn((key: string) => {
        store.delete(key);
      }),
      clear: vi.fn(() => {
        store.clear();
      }),
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ name: '张老师', email: 'zhang@univ.edu.cn' }),
    } as Response);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('opens HelpPopover from the header ? button, filters via md-outlined-text-field, opens an article, and pins to drawer', async () => {
    const onNavigate = vi.fn();
    const { container } = renderHelpWorkspace('teacher', onNavigate);

    // Trigger '?' button in header
    const helpBtn = container.querySelector('#help-anchor');
    expect(helpBtn).not.toBeNull();
    fireEvent.click(helpBtn!);

    // Verify popover home view & bottom MD3 search field (zero native <input>)
    const dialog = await screen.findByRole('dialog', { name: 'Help' });
    expect(dialog).toBeDefined();
    expect(screen.getByText('Popular help resources')).toBeDefined();
    expect(dialog.querySelector('input')).toBeNull();

    const searchField = dialog.querySelector('md-outlined-text-field[placeholder="Search Help"]') as HTMLElement & {
      value: string;
    };
    expect(searchField).not.toBeNull();
    expect(searchField.style.getPropertyValue('--md-outlined-text-field-container-shape')).toBe('24px');

    // Filter results via MD3 text field
    searchField.value = 'initiate a student referral';
    fireEvent.input(searchField);
    expect(await screen.findByText('How to Initiate a Student Referral')).toBeDefined();

    // Click into the article
    fireEvent.click(screen.getByText('How to Initiate a Student Referral'));
    await waitFor(() => {
      expect(screen.getByText('Step-by-Step Creation Flow')).toBeDefined();
    });

    // Pin article to companion drawer
    const pinBtn = screen.getByLabelText('Pin to side');
    fireEvent.click(pinBtn);

    const drawer = await screen.findByRole('complementary', { name: 'Pinned Help' });
    expect(drawer).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Help' })).toBeNull();
    expect(screen.getByText('Step-by-Step Creation Flow')).toBeDefined();

    // Clicking an app://tab chip inside pinned drawer navigates while keeping drawer open
    const goChip = Array.from(drawer.querySelectorAll('md-assist-chip')).find(
      (el) => el.getAttribute('label') === 'Go to Referral Management'
    );
    expect(goChip).toBeDefined();
    fireEvent.click(goChip!);
    expect(onNavigate).toHaveBeenCalledWith('Referral Management');
    expect(screen.getByRole('complementary', { name: 'Pinned Help' })).toBeDefined();

    // Close drawer cleanly
    fireEvent.click(screen.getByLabelText('Close help'));
    await waitFor(() => {
      expect(screen.queryByRole('complementary', { name: 'Pinned Help' })).toBeNull();
    });
  });

  it('switches UI and open article cleanly between EN and 中文 inside HelpPopover', async () => {
    const { container } = renderHelpWorkspace('teacher');

    fireEvent.click(container.querySelector('#help-anchor')!);
    const dialog = await screen.findByRole('dialog', { name: 'Help' });
    expect(screen.getByText('Popular help resources')).toBeDefined();

    // Switch home view to Chinese
    fireEvent.click(screen.getByRole('button', { name: '中文' }));
    expect(await screen.findByText('常用帮助指南')).toBeDefined();
    expect(dialog.querySelector('md-outlined-text-field[placeholder="搜索帮助文档..."]')).not.toBeNull();
    expect(localStorage.getItem('app-help-locale')).toBe('zh-CN');

    // Open a Chinese article
    fireEvent.click(await screen.findByText('如何发起学生转诊'));
    await waitFor(() => {
      expect(screen.getByText('创建转诊步骤')).toBeDefined();
    });

    // Switch back to EN while keeping the exact same article open
    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    await waitFor(() => {
      expect(screen.getByText('Step-by-Step Creation Flow')).toBeDefined();
    });
    expect(localStorage.getItem('app-help-locale')).toBe('en');
  });

  it('clears restricted open guide automatically when switching role', async () => {
    const { container } = renderHelpWorkspace('teacher');

    fireEvent.click(container.querySelector('#help-anchor')!);
    const dialog = await screen.findByRole('dialog', { name: 'Help' });
    const searchField = dialog.querySelector('md-outlined-text-field[placeholder="Search Help"]') as HTMLElement & {
      value: string;
    };
    searchField.value = 'Initiate a Student Referral';
    fireEvent.input(searchField);

    fireEvent.click(await screen.findByText('How to Initiate a Student Referral'));
    await waitFor(() => {
      expect(screen.getByText('Step-by-Step Creation Flow')).toBeDefined();
    });

    // Pin so switching role must also clear/close restricted pinned content
    fireEvent.click(screen.getByLabelText('Pin to side'));
    expect(await screen.findByRole('complementary', { name: 'Pinned Help' })).toBeDefined();

    // Switch role from teacher to student
    fireEvent.click(screen.getByTestId('switch-to-student'));
    await waitFor(() => {
      expect(screen.queryByText('Step-by-Step Creation Flow')).toBeNull();
      expect(screen.queryByRole('complementary', { name: 'Pinned Help' })).toBeNull();
    });
  });
});
