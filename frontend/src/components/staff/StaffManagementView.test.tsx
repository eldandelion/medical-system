import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StaffManagementView } from './StaffManagementView';
import * as teachersApi from '../../api/teachers';

let mockSession = { role: 'head-councillor', token: 'mock_head_councillor_token_wang' };

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: mockSession,
  }),
}));

vi.mock('../../api/teachers', () => ({
  fetchTeachers: vi.fn(),
}));

const mockTeachers: teachersApi.TeacherSummaryDto[] = [
  {
    id: 2,
    name: '艾米丽·沃森',
    employeeNumber: 'EMP-00001',
    collegeId: 1,
    collegeName: '医学院',
    status: 'ACTIVE',
    phone: '13800138002',
    email: 'emily@univ.edu.cn',
    assignedStudentCount: 4,
  },
  {
    id: 9,
    name: '赵老师',
    employeeNumber: 'EMP-00099',
    collegeId: 2,
    collegeName: '心理学院',
    status: 'PENDING_APPROVAL',
    phone: '13800138099',
    email: 'zhao@univ.edu.cn',
    assignedStudentCount: 0,
  },
];

describe('StaffManagementView', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = { role: 'head-councillor', token: 'mock_head_councillor_token_wang' };
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    vi.mocked(teachersApi.fetchTeachers).mockResolvedValue(mockTeachers);
  });

  afterEach(() => {
    cleanup();
  });

  const renderView = (onStaffSelect = vi.fn()) => {
    return {
      onStaffSelect,
      ...render(
        <QueryClientProvider client={queryClient}>
          <StaffManagementView onStaffSelect={onStaffSelect} />
        </QueryClientProvider>
      ),
    };
  };

  it('fetches real teachers and renders columns with caseload count and status', async () => {
    const onStaffSelect = vi.fn();
    renderView(onStaffSelect);

    await waitFor(() => {
      expect(teachersApi.fetchTeachers).toHaveBeenCalledWith('mock_head_councillor_token_wang');
      expect(screen.queryByText('教师与导师名录')).toBeNull();
      expect(screen.queryByText('查看教师详情并分配或调整负责学生')).toBeNull();
      expect(screen.getByText('艾米丽·沃森')).toBeDefined();
      expect(screen.getByText('工号: EMP-00001')).toBeDefined();
      expect(screen.getByText('医学院')).toBeDefined();
      expect(screen.getByText('4 名负责学生')).toBeDefined();
      expect(screen.getAllByText('已启用').length).toBeGreaterThan(0);
      expect(screen.getAllByText('待审核').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByText('艾米丽·沃森'));
    expect(onStaffSelect).toHaveBeenCalledWith(mockTeachers[0]);
  });

  it('filters teachers by keyword via ExpandableSearchBar and renders error state on failure', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getByText('艾米丽·沃森')).toBeDefined();
      expect(screen.getByText('赵老师')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: '展开搜索' }));
    const searchInput = screen.getByPlaceholderText('搜索教师姓名、工号或学院...');
    fireEvent.change(searchInput, { target: { value: 'EMP-00099' } });

    await waitFor(() => {
      expect(screen.queryByText('艾米丽·沃森')).toBeNull();
      expect(screen.getByText('赵老师')).toBeDefined();
    });

    cleanup();
    queryClient.clear();
    vi.mocked(teachersApi.fetchTeachers).mockRejectedValueOnce(new Error('网络错误'));
    renderView();

    await waitFor(() => {
      expect(screen.getByText(/无法加载教师列表/)).toBeDefined();
    });
  });

  it('does not render md-circular-progress or empty state while loading', () => {
    vi.mocked(teachersApi.fetchTeachers).mockReturnValue(new Promise(() => {}));
    renderView();

    expect(document.querySelector('md-circular-progress')).toBeNull();
    expect(screen.queryByText('暂无符合条件的教师记录')).toBeNull();
  });

  it('does not call fetchTeachers when session role is trial-admin', () => {
    mockSession = { role: 'trial-admin', token: 'mock_trial_admin_token' };
    renderView();

    expect(teachersApi.fetchTeachers).not.toHaveBeenCalled();
  });
});
