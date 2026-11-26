import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MedicalStaffManagementView } from './MedicalStaffManagementView';
import * as doctorsApi from '../../api/doctors';

let mockSession = { role: 'trial-admin', token: 'mock_trial_admin_token' };

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: mockSession,
  }),
}));

vi.mock('../../api/doctors', () => ({
  fetchDoctors: vi.fn(),
}));

const mockDoctors: doctorsApi.DoctorSummaryDto[] = [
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
  {
    id: 10,
    name: '刘医生（待审核）',
    employeeNumber: 'DOC-00099',
    departmentId: null,
    departmentName: '精神卫生科',
    hospitalId: 1,
    hospitalName: '中南大学湘雅医院',
    status: 'PENDING_APPROVAL',
    phone: '13800138098',
    email: 'liu_pending@univ.edu.cn',
    activeReferralCount: 0,
  },
];

describe('MedicalStaffManagementView', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSession = { role: 'trial-admin', token: 'mock_trial_admin_token' };
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    vi.mocked(doctorsApi.fetchDoctors).mockResolvedValue(mockDoctors);
  });

  afterEach(() => {
    cleanup();
  });

  const renderView = (onStaffSelect = vi.fn()) => {
    return {
      onStaffSelect,
      ...render(
        <QueryClientProvider client={queryClient}>
          <MedicalStaffManagementView onStaffSelect={onStaffSelect} />
        </QueryClientProvider>
      ),
    };
  };

  it('fetches doctors with session token and renders columns with activeReferralCount and status', async () => {
    const onStaffSelect = vi.fn();
    renderView(onStaffSelect);

    await waitFor(() => {
      expect(doctorsApi.fetchDoctors).toHaveBeenCalledWith('mock_trial_admin_token');
      expect(screen.getByText('医生姓名')).toBeDefined();
      expect(screen.getByText('所属科室')).toBeDefined();
      expect(screen.getByText('在办转诊')).toBeDefined();
      expect(screen.getByText('账号状态')).toBeDefined();
      expect(screen.getByText('李医生')).toBeDefined();
      expect(screen.getByText('工号: DOC-00001')).toBeDefined();
      expect(screen.getByText('内科')).toBeDefined();
      expect(screen.getByText('2 例在办转诊')).toBeDefined();
      expect(screen.getAllByText('已启用').length).toBeGreaterThan(0);
      expect(screen.getAllByText('待审核').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByText('李医生'));
    expect(onStaffSelect).toHaveBeenCalledWith(mockDoctors[0]);
  });

  it('filters doctors by keyword and status filter chip, and renders error state with retry', async () => {
    const { container } = renderView();

    await waitFor(() => {
      expect(screen.getByText('李医生')).toBeDefined();
      expect(screen.getByText('刘医生（待审核）')).toBeDefined();
    });

    // Keyword filter
    fireEvent.click(screen.getByRole('button', { name: '展开搜索' }));
    const searchInput = screen.getByPlaceholderText('搜索医生姓名、工号或科室...');
    fireEvent.change(searchInput, { target: { value: 'DOC-00099' } });

    await waitFor(() => {
      expect(screen.queryByText('李医生')).toBeNull();
      expect(screen.getByText('刘医生（待审核）')).toBeDefined();
    });

    // Clear keyword and test status filter chip
    fireEvent.change(searchInput, { target: { value: '' } });
    await waitFor(() => {
      expect(screen.getByText('李医生')).toBeDefined();
    });

    const statusChipButton = screen.getByRole('button', { name: /状态/ });
    fireEvent.click(statusChipButton);
    const pendingOption = Array.from(container.querySelectorAll('md-menu-item')).find((el) =>
      el.textContent?.includes('待审核')
    );
    expect(pendingOption).toBeDefined();
    fireEvent.click(pendingOption!);

    await waitFor(() => {
      expect(screen.queryByText('李医生')).toBeNull();
      expect(screen.getByText('刘医生（待审核）')).toBeDefined();
    });

    // Error state & retry
    cleanup();
    queryClient.clear();
    vi.mocked(doctorsApi.fetchDoctors)
      .mockRejectedValueOnce(new Error('网络错误'))
      .mockResolvedValueOnce(mockDoctors);
    renderView();

    await waitFor(() => {
      expect(screen.getByText('无法加载医护人员列表，请检查网络或权限后重试')).toBeDefined();
    });

    fireEvent.click(screen.getByText('重试'));
    await waitFor(() => {
      expect(screen.getByText('李医生')).toBeDefined();
    });
  });

  it('does not render md-circular-progress or empty state while loading', () => {
    vi.mocked(doctorsApi.fetchDoctors).mockReturnValue(new Promise(() => {}));
    renderView();

    const loadingStatus = screen.getByRole('status');
    expect(loadingStatus.getAttribute('aria-busy')).toBe('true');
    expect(document.querySelector('md-circular-progress')).toBeNull();
    expect(screen.queryByText('暂无符合条件的医护人员记录')).toBeNull();
  });

  it('does not call fetchDoctors when session role is head-councillor', () => {
    mockSession = { role: 'head-councillor', token: 'mock_head_councillor_token_wang' };
    renderView();

    expect(doctorsApi.fetchDoctors).not.toHaveBeenCalled();
  });
});
