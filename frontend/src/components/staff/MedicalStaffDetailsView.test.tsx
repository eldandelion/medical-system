import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MedicalStaffDetailsView } from './MedicalStaffDetailsView';
import { DetailsContext, DetailsHeaderOverride } from '../../contexts/DetailsContext';
import { DetailsPanel } from '../common/DetailsPanel';
import { DoctorSummaryDto } from '../../api/doctors';

const mockDoctor: DoctorSummaryDto = {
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
};

describe('MedicalStaffDetailsView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('registers headerOverride and null tabsOverride on mount and cleans up on unmount', () => {
    const setHeaderOverrideMock = vi.fn();
    const setTabsOverrideMock = vi.fn();

    const { unmount } = render(
      <DetailsContext.Provider
        value={{
          isFullScreen: false,
          titleOverride: null,
          setTitleOverride: vi.fn(),
          tabsOverride: null,
          setTabsOverride: setTabsOverrideMock,
          headerOverride: null,
          setHeaderOverride: setHeaderOverrideMock,
        }}
      >
        <MedicalStaffDetailsView doctor={mockDoctor} />
      </DetailsContext.Provider>
    );

    expect(setTabsOverrideMock).toHaveBeenCalledWith(null);
    expect(setHeaderOverrideMock).toHaveBeenCalled();

    const lastCall = setHeaderOverrideMock.mock.calls[
      setHeaderOverrideMock.mock.calls.length - 1
    ][0] as DetailsHeaderOverride;
    expect(lastCall).toBeDefined();
    expect(lastCall.title).toBe('李医生');
    expect(lastCall.subtitle).toBe('DOC-00001 • 内科');

    const avatarRender = render(lastCall.avatar);
    expect(avatarRender.getByText('李')).toBeDefined();

    const badgeRender = render(lastCall.badge);
    expect(badgeRender.getByText('已启用')).toBeDefined();

    unmount();
    expect(setHeaderOverrideMock).toHaveBeenLastCalledWith(null);
    expect(setTabsOverrideMock).toHaveBeenLastCalledWith(null);
  });

  it('renders doctor info rows and copy buttons without teacher caseload tabs or assign buttons', async () => {
    render(
      <DetailsPanel isOpen={true} onClose={vi.fn()} title="医护详情" icon="person">
        <MedicalStaffDetailsView doctor={mockDoctor} />
      </DetailsPanel>
    );

    await waitFor(() => {
      expect(screen.getByText('李医生')).toBeDefined();
      expect(screen.getByText('DOC-00001 • 内科')).toBeDefined();
      expect(screen.getByText('已启用')).toBeDefined();
      expect(screen.getByText('工号')).toBeDefined();
      expect(screen.getByText('DOC-00001')).toBeDefined();
      expect(screen.getByText('所属医院')).toBeDefined();
      expect(screen.getByText('中南大学湘雅医院')).toBeDefined();
      expect(screen.getByText('所属科室')).toBeDefined();
      expect(screen.getByText('内科')).toBeDefined();
      expect(screen.getByText('在办转诊')).toBeDefined();
      expect(screen.getByText('2 例')).toBeDefined();
      expect(screen.getByText('联系电话')).toBeDefined();
      expect(screen.getByText('13800138005')).toBeDefined();
      expect(screen.getByText('电子邮箱')).toBeDefined();
      expect(screen.getByText('li@univ.edu.cn')).toBeDefined();
    });

    expect(screen.getByRole('button', { name: '复制工号' })).toBeDefined();
    expect(screen.getByRole('button', { name: '复制联系电话' })).toBeDefined();
    expect(screen.getByRole('button', { name: '复制电子邮箱' })).toBeDefined();

    expect(screen.queryByText('负责学生')).toBeNull();
    expect(screen.queryByText('分配学生')).toBeNull();
  });
});
