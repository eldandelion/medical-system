import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GlobalSearchProvider, useGlobalSearch } from '../../contexts/GlobalSearchContext';
import { NavigationProvider, useNavigation } from '../../contexts/NavigationContext';
import { HelpProvider, useHelp } from '../../contexts/HelpContext';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { AuthContext, Role } from '../../contexts/AuthContext';
import { CommandPalette } from './CommandPalette';

function renderCommandPalette(
  role: Role = 'teacher',
  defaultOpen: boolean = true,
  onNavigate?: (tab: string, entityId?: string | number) => void
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  const mockAuthContext = {
    session: {
      role,
      token: `mock-${role}-token`,
      isAuthenticated: true,
    },
    setRole: vi.fn(),
    logout: vi.fn(),
  };

  function TestTrigger() {
    const { openSearch } = useGlobalSearch();
    React.useEffect(() => {
      if (defaultOpen) {
        openSearch();
      }
    }, [openSearch]);
    return null;
  }

  function NavigationWatcher() {
    const { lastEvent } = useNavigation();
    React.useEffect(() => {
      if (lastEvent && onNavigate) {
        onNavigate(lastEvent.tab, lastEvent.entityId);
      }
    }, [lastEvent]);
    return null;
  }

  return render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthContext.Provider value={mockAuthContext as any}>
          <NavigationProvider>
            <NavigationWatcher />
            <GlobalSearchProvider>
              <TestTrigger />
              <CommandPalette />
            </GlobalSearchProvider>
          </NavigationProvider>
        </AuthContext.Provider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('CommandPalette Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    try {
      localStorage.removeItem('app-help-locale');
    } catch {
      // ignore
    }
  });

  it('renders command palette when opened with input and default action sections', () => {
    renderCommandPalette('teacher', true);

    expect(screen.getByPlaceholderText(/搜索学生、转诊记录/i)).toBeDefined();
    expect(screen.getAllByText('快捷操作').length).toBeGreaterThan(0);
    expect(screen.getAllByText('系统导航').length).toBeGreaterThan(0);
  });

  it('shows "发起转诊" action for Teacher role but hides it for Student role', () => {
    renderCommandPalette('teacher', true);
    expect(screen.getByText('发起转诊')).toBeDefined();

    cleanup();
    document.body.innerHTML = '';

    renderCommandPalette('student', true);
    expect(screen.queryByText('发起转诊')).toBeNull();
    expect(screen.getByText('自我测评')).toBeDefined();
  });

  it('closes dialog when Escape key is pressed', async () => {
    renderCommandPalette('teacher', true);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.keyDown(input, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('filters actions when typing in the search box', () => {
    renderCommandPalette('teacher', true);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '深色' } });

    expect(screen.getByText('切换为深色模式')).toBeDefined();
    expect(screen.queryByText('切换为浅色模式')).toBeNull();
  });

  it('navigates with ArrowDown and ArrowUp keys without errors', () => {
    renderCommandPalette('teacher', true);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(input).toBeDefined();
  });

  it('selects an action item on click and triggers navigation and closing', async () => {
    renderCommandPalette('teacher', true);

    const referralAction = screen.getByText('发起转诊');
    fireEvent.click(referralAction);

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('closes dialog when backdrop is clicked', async () => {
    renderCommandPalette('teacher', true);

    const backdrop = document.querySelector('.bg-black\\/40');
    expect(backdrop).toBeDefined();
    if (backdrop) {
      fireEvent.click(backdrop);
    }

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('renders empty search state when query has no matches', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ query: 'XYZNotFoundTarget999', students: [], referrals: [], assessments: [] }),
    } as Response);

    renderCommandPalette('teacher', true);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: 'XYZNotFoundTarget999' } });

    await waitFor(
      () => {
        expect(screen.getByText('未找到相关结果')).toBeDefined();
        expect(screen.getByText('尝试搜索其他学生姓名、学号、转诊主题或量表代码')).toBeDefined();
      },
      { timeout: 2500 }
    );
  });

  it('selects a navigation item on click and triggers navigation and closing', async () => {
    renderCommandPalette('teacher', true);

    const navDashboard = screen.getByText('控制面板');
    fireEvent.click(navDashboard);

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('renders and selects search result entities (students, referrals, assessments)', async () => {
    const mockSearchResults = {
      query: '测试',
      students: [
        {
          id: 101,
          studentNumber: '2026001',
          name: '张三学生',
          majorName: '计算机科学与技术',
          collegeName: '计算机学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'HIGH' as const,
        },
      ],
      referrals: [
        {
          id: 'ref-101',
          studentId: 101,
          studentName: '张三学生',
          title: '心理情绪异常转诊',
          descriptionSnippet: '情绪低落多日',
          status: 'WAITING_FOR_APPOINTMENT' as const,
          type: 'INITIAL' as const,
          createdAt: '2026-10-01T10:00:00',
          riskLevel: 'HIGH' as const,
        },
      ],
      assessments: [
        {
          id: 'scale-phq9',
          resultType: 'CATALOG',
          batteryCode: 'phq-9',
          title: 'PHQ-9 抑郁症筛查量表',
          subtitle: '标准抑郁症测试',
          duration: '5-10 min',
        },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '测试' } });

    await waitFor(
      () => {
        expect(screen.getByText('张三学生')).toBeDefined();
        expect(screen.getByText('心理情绪异常转诊')).toBeDefined();
        expect(screen.getByText('PHQ-9 抑郁症筛查量表')).toBeDefined();
      },
      { timeout: 2000 }
    );

    // Click student entity
    const studentItem = screen.getByText('张三学生');
    fireEvent.click(studentItem);

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('Enter key on active query opens the first remote student record with entityId', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: '李四',
      students: [
        {
          id: 202,
          studentNumber: '2026202',
          name: '李四',
          majorName: '临床心理学',
          collegeName: '心理学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'MEDIUM' as const,
        },
      ],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '李四' } });

    await waitFor(
      () => {
        expect(screen.getByText('李四')).toBeDefined();
      },
      { timeout: 2000 }
    );

    // Press Enter directly on search input without arrow navigation
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith('Students', 202);
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('Enter key on active query opens remote referral record with entityId even when action keywords match', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: '转诊',
      students: [],
      referrals: [
        {
          id: 'ref-999',
          studentId: 101,
          studentName: '王五',
          title: '心理专科转诊',
          descriptionSnippet: '情绪低落需要转诊',
          status: 'WAITING_FOR_APPOINTMENT' as const,
          type: 'INITIAL' as const,
          createdAt: '2026-10-01T10:00:00',
          riskLevel: 'HIGH' as const,
        },
      ],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '转诊' } });

    await waitFor(
      () => {
        expect(screen.getByText('心理专科转诊')).toBeDefined();
      },
      { timeout: 2000 }
    );

    // Press Enter directly on search input
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      // Must open the specific referral record with its entityId, NOT generic tab switch without ID
      expect(navigateSpy).toHaveBeenCalledWith('Referral Management', 'ref-999');
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('ArrowDown navigation highlights specific item and Enter key opens highlighted entity', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: '张',
      students: [
        {
          id: 101,
          studentNumber: '2026001',
          name: '张一',
          majorName: '计算机科学',
          collegeName: '计算机学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'LOW' as const,
        },
        {
          id: 102,
          studentNumber: '2026002',
          name: '张二',
          majorName: '软件工程',
          collegeName: '软件学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'HIGH' as const,
        },
      ],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '张' } });

    await waitFor(
      () => {
        expect(screen.getByText('张一')).toBeDefined();
        expect(screen.getByText('张二')).toBeDefined();
      },
      { timeout: 2000 }
    );

    // Navigate to second student using ArrowDown
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith('Students', 102);
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('Enter key with zero search results does nothing and maintains focus on search input', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: 'NonExistentXYZ999',
      students: [],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: 'NonExistentXYZ999' } });

    await waitFor(
      () => {
        expect(screen.getByText('未找到相关结果')).toBeDefined();
      },
      { timeout: 2000 }
    );

    const focusSpy = vi.spyOn(input, 'focus');
    fireEvent.keyDown(input, { key: 'Enter' });

    // Palette should NOT navigate
    expect(navigateSpy).not.toHaveBeenCalled();
    // Palette should remain open and focus kept on input
    expect(focusSpy).toHaveBeenCalled();
    expect(screen.getByPlaceholderText(/搜索学生、转诊记录/i)).toBeDefined();
  });

  it('Enter key during IME composition does not trigger navigation', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: '李',
      students: [
        {
          id: 202,
          studentNumber: '2026202',
          name: '李四',
          majorName: '临床心理学',
          collegeName: '心理学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'MEDIUM' as const,
        },
      ],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '李' } });

    await waitFor(
      () => {
        expect(screen.getByText('李四')).toBeDefined();
      },
      { timeout: 2000 }
    );

    // Press Enter while IME is composing (e.g. confirming Pinyin input)
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });

    // Navigation must not be triggered
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText(/搜索学生、转诊记录/i)).toBeDefined();
  });

  it('Visual DOM ordering renders data records above actions when query is present', async () => {
    const mockSearchResults = {
      query: '深色',
      students: [
        {
          id: 101,
          studentNumber: '2026001',
          name: '深色模式研究员',
          majorName: '计算机科学',
          collegeName: '计算机学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'LOW' as const,
        },
      ],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '深色' } });

    await waitFor(
      () => {
        expect(screen.getByText('深色模式研究员')).toBeDefined();
        expect(screen.getByText('切换为深色模式')).toBeDefined();
      },
      { timeout: 2000 }
    );

    const studentHeader = screen.getByText(/学生档案/);
    const actionHeader = screen.getByText('快捷操作');

    // studentHeader must strictly appear before actionHeader in the document
    expect(
      Boolean(studentHeader.compareDocumentPosition(actionHeader) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);
  });

  it('Enter key with student role navigates to My Records tab with entityId', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: '李四',
      students: [
        {
          id: 202,
          studentNumber: '2026202',
          name: '李四',
          majorName: '临床心理学',
          collegeName: '心理学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'MEDIUM' as const,
        },
      ],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('student', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '李四' } });

    await waitFor(
      () => {
        expect(screen.getByText('李四')).toBeDefined();
      },
      { timeout: 2000 }
    );

    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith('My Records', 202);
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });
  });

  it('blurs search input upon selecting an entry', async () => {
    const navigateSpy = vi.fn();
    const mockSearchResults = {
      query: '李四',
      students: [
        {
          id: 202,
          studentNumber: '2026202',
          name: '李四',
          majorName: '临床心理学',
          collegeName: '心理学院',
          enrollmentDate: '2026-09-01',
          riskLevel: 'MEDIUM' as const,
        },
      ],
      referrals: [],
      assessments: [],
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => mockSearchResults,
    } as Response);

    renderCommandPalette('teacher', true, navigateSpy);

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    const blurSpy = vi.spyOn(input, 'blur');
    fireEvent.change(input, { target: { value: '李四' } });

    await waitFor(
      () => {
        expect(screen.getByText('李四')).toBeDefined();
      },
      { timeout: 2000 }
    );

    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(blurSpy).toHaveBeenCalled();
    });
  });

  it('renders complete WAI-ARIA combobox and listbox attributes', async () => {
    renderCommandPalette('teacher', true);

    const input = screen.getByRole('combobox');
    expect(input.getAttribute('aria-label')).toBe('全局指令与数据搜索');
    expect(input.getAttribute('aria-autocomplete')).toBe('list');
    expect(input.getAttribute('aria-controls')).toBe('command-palette-listbox');

    const listbox = screen.getByRole('listbox');
    expect(listbox.getAttribute('id')).toBe('command-palette-listbox');
    expect(listbox.getAttribute('aria-label')).toBe('搜索结果列表');
  });

  it('searches role-scoped help docs in Chinese and English and opens selected guide in HelpContext', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ query: '批量导入', students: [], referrals: [], assessments: [] }),
    } as Response);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    function IntegratedHarness({ role }: { role: Role }) {
      const { openSearch } = useGlobalSearch();
      const { mode, activeArticleId, locale } = useHelp();
      React.useEffect(() => {
        openSearch();
      }, [openSearch]);
      return (
        <div>
          <span data-testid="help-state">{`${mode}|${activeArticleId ?? ''}|${locale}`}</span>
          <CommandPalette />
        </div>
      );
    }

    const renderIntegrated = (role: Role) =>
      render(
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthContext.Provider
              value={{
                session: { role, token: `mock-${role}-token` },
                setRole: vi.fn(),
                loginWithSession: vi.fn(),
              } as any}
            >
              <NavigationProvider>
                <GlobalSearchProvider>
                  <HelpProvider>
                    <IntegratedHarness role={role} />
                  </HelpProvider>
                </GlobalSearchProvider>
              </NavigationProvider>
            </AuthContext.Provider>
          </ThemeProvider>
        </QueryClientProvider>
      );

    renderIntegrated('teacher');

    const input = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(input, { target: { value: '批量导入' } });

    expect(screen.getByText('帮助文档')).toBeDefined();
    const zhGuide = screen.getByText('学生管理、档案查看与批量导入');
    fireEvent.click(zhGuide);

    await waitFor(() => {
      expect(screen.getByTestId('help-state').textContent).toBe(
        'popover|teacher-students-management|zh-CN'
      );
      expect(screen.queryByPlaceholderText(/搜索学生、转诊记录/i)).toBeNull();
    });

    cleanup();

    // Student role must never see admin or trial-admin help docs in CommandPalette search
    renderIntegrated('student');
    const studentInput = screen.getByPlaceholderText(/搜索学生、转诊记录/i);
    fireEvent.change(studentInput, { target: { value: 'hospital triage' } });

    expect(screen.queryByText('Hospital Triage, Doctor Assignment & Medical Staff')).toBeNull();
  });
});

