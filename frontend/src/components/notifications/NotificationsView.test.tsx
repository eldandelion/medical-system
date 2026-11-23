import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NotificationsView } from './NotificationsView';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'head-councillor', token: 'mock_hc_token' },
  }),
}));

const mockOpenCreation = vi.fn();
const mockCloseCreation = vi.fn();
const mockExpandToFullscreen = vi.fn();

vi.mock('../../contexts/CreationContext', () => ({
  useCreationOverlay: () => ({
    openCreation: mockOpenCreation,
    closeCreation: mockCloseCreation,
    expandToFullscreen: mockExpandToFullscreen,
  }),
}));

const mockNotifications = [
  {
    id: 1,
    userId: 100,
    messageCode: 'ASSESSMENT_HIGH_RISK_ALERT_HC',
    actionType: 'VIEW_STUDENT',
    actionTargetId: 42,
    payload: {
      studentId: 42,
      studentNumber: '20240001',
      studentName: '陈明',
      crisisFlags: '自杀意念',
      riskFlags: ['SUICIDAL_IDEATION'],
      riskStatus: 'HIGH',
    },
    isRead: false,
    createdAt: '2026-10-25T09:00:00Z',
    isActionAvailable: true,
    canCreateReferral: true,
  },
  {
    id: 2,
    userId: 101,
    messageCode: 'ASSESSMENT_HIGH_RISK_ALERT_TEACHER',
    actionType: 'VIEW_STUDENT',
    actionTargetId: 43,
    payload: {
      studentId: 43,
      studentNumber: '20240002',
      studentName: '李华',
      crisisFlags: '自残行为',
      riskFlags: ['SELF_HARM'],
      riskStatus: 'HIGH',
    },
    isRead: false,
    createdAt: '2026-10-25T09:05:00Z',
    isActionAvailable: true,
    canCreateReferral: false, // Already has an open referral
  },
  {
    id: 3,
    userId: 102,
    messageCode: 'ASSESSMENT_ASSIGNED_STUDENT',
    actionType: 'VIEW_RECORDS',
    actionTargetId: 10,
    payload: {},
    isRead: false,
    createdAt: '2026-10-25T09:10:00Z',
    isActionAvailable: true,
  },
  {
    id: 4,
    userId: 103,
    messageCode: 'ASSESSMENT_COMPLETED_TEACHER',
    actionType: 'VIEW_RECORDS',
    actionTargetId: 42,
    payload: {
      studentId: 42,
      studentName: '陈明',
    },
    isRead: false,
    createdAt: '2026-10-25T09:20:00Z',
    isActionAvailable: true,
  },
  {
    id: 5,
    userId: 103,
    messageCode: 'STUDENT_ASSIGNED_TEACHER',
    actionType: 'VIEW_STUDENT',
    actionTargetId: 55,
    payload: {
      studentId: '55',
      studentName: '林小夕',
      studentNumber: '20250001',
      assignerName: '王主任',
    },
    isRead: false,
    createdAt: '2026-10-25T09:25:00Z',
    isActionAvailable: true,
  },
];

const mockMarkAsRead = vi.fn();
const mockMarkAllAsRead = vi.fn();
let mockUseNotificationsState = {
  notifications: mockNotifications,
  markAsRead: mockMarkAsRead,
  markAllAsRead: mockMarkAllAsRead,
  isMarkingAllAsRead: false,
  isLoading: false,
};

vi.mock('../../hooks/useNotifications', () => ({
  useNotifications: () => mockUseNotificationsState,
}));

describe('NotificationsView Assessment Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseNotificationsState = {
      notifications: mockNotifications,
      markAsRead: mockMarkAsRead,
      markAllAsRead: mockMarkAllAsRead,
      isMarkingAllAsRead: false,
      isLoading: false,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('renders Chinese titles and descriptions for assessment notifications and handles VIEW_STUDENT action', () => {
    const onViewStudentMock = vi.fn();
    const onViewRecordsMock = vi.fn();

    render(
      <NotificationsView
        onViewStudent={onViewStudentMock}
        onViewRecords={onViewRecordsMock}
      />
    );

    expect(screen.getAllByText('高危心理测评预警').length).toBe(2);
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('学生 陈明 的心理测评结果触发高危预警（自杀意念）') ?? false).length).toBeGreaterThan(0);
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('学生 李华 的心理测评结果触发高危预警（自残行为）') ?? false).length).toBeGreaterThan(0);

    expect(screen.getByText('新测评任务提醒')).toBeDefined();
    expect(screen.getByText(/您收到了一项新的心理健康测评任务/)).toBeDefined();

    expect(screen.getByText('学生已完成测评')).toBeDefined();
    expect(screen.getByText(/已完成心理健康测评/)).toBeDefined();

    const viewStudentBtns = screen.getAllByText('查看学生');
    fireEvent.click(viewStudentBtns[0]);
    expect(onViewStudentMock).toHaveBeenCalledWith('42');
  });

  it('renders 发起转诊 when canCreateReferral is true and triggers pre-filled referral creation overlay', () => {
    render(<NotificationsView />);

    const createReferralBtns = screen.getAllByText('发起转诊');
    // Only notification id 1 has canCreateReferral = true; notification id 2 has canCreateReferral = false
    expect(createReferralBtns.length).toBe(1);

    fireEvent.click(createReferralBtns[0]);
    expect(mockOpenCreation).toHaveBeenCalled();
    const [title, formElement] = mockOpenCreation.mock.calls[0];
    expect(title).toBe('发起转诊 - 陈明');
    expect(formElement.props.initialData).toEqual({
      studentId: '42',
      title: '高风险筛查转诊 - 陈明 (20240001)',
      riskLevel: 'HIGH',
      severeRiskFactors: ['SUICIDAL_IDEATION'],
    });
  });

  it('does NOT render 发起转诊 when canCreateReferral is false', () => {
    render(<NotificationsView />);

    // Check that李华 notification only has 查看学生 and not 发起转诊
    const createReferralBtns = screen.queryAllByText('发起转诊');
    expect(createReferralBtns.length).toBe(1); // Only for 陈明
  });

  it('renders 学生分配通知 title, person_add icon, body, and routes VIEW_STUDENT to onViewStudent', () => {
    const onViewStudentMock = vi.fn();
    render(<NotificationsView onViewStudent={onViewStudentMock} />);

    expect(screen.getByText('学生分配通知')).toBeDefined();
    expect(screen.getByText('person_add')).toBeDefined();
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('王主任 已将学生 林小夕（20250001） 分配给您负责') ?? false).length
    ).toBeGreaterThan(0);

    const viewStudentBtns = screen.getAllByText('查看学生');
    fireEvent.click(viewStudentBtns[viewStudentBtns.length - 1]);
    expect(onViewStudentMock).toHaveBeenCalledWith('55');
  });

  it('aligns each notification date and time to the end of the item header and applies larger item sizing and separation', () => {
    const { container } = render(<NotificationsView />);

    const formattedTime = new Date(mockNotifications[0].createdAt).toLocaleString();
    const timeEl = screen.getByText(formattedTime);
    expect(timeEl.className).toContain('ml-auto');
    expect(timeEl.className).toContain('text-right');

    const headerRow = timeEl.parentElement;
    expect(headerRow?.className).toContain('justify-between');

    const listContainer = container.querySelector('.flex.flex-col.gap-6');
    expect(listContainer).not.toBeNull();

    const iconAvatar = container.querySelector('.w-\\[48px\\].h-\\[48px\\]');
    expect(iconAvatar).not.toBeNull();

    const widthContainer = container.querySelector('.max-w-lg');
    expect(widthContainer).not.toBeNull();
  });

  it('automatically marks unread notifications as read on view when loaded', () => {
    render(<NotificationsView />);
    expect(mockMarkAllAsRead).toHaveBeenCalledTimes(1);
  });

  it('does not call markAllAsRead while loading, when empty, or when all notifications are already read', () => {
    mockUseNotificationsState = {
      ...mockUseNotificationsState,
      isLoading: true,
    };
    const { rerender } = render(<NotificationsView />);
    expect(mockMarkAllAsRead).not.toHaveBeenCalled();

    mockUseNotificationsState = {
      ...mockUseNotificationsState,
      isLoading: false,
      notifications: [],
    };
    rerender(<NotificationsView />);
    expect(mockMarkAllAsRead).not.toHaveBeenCalled();

    mockUseNotificationsState = {
      ...mockUseNotificationsState,
      isLoading: false,
      notifications: mockNotifications.map((n) => ({ ...n, isRead: true })),
    };
    rerender(<NotificationsView />);
    expect(mockMarkAllAsRead).not.toHaveBeenCalled();
  });

  it('does not re-trigger markAllAsRead for the same unread set on rerender, but triggers when new unread IDs arrive', () => {
    const { rerender } = render(<NotificationsView />);
    expect(mockMarkAllAsRead).toHaveBeenCalledTimes(1);

    mockUseNotificationsState = {
      ...mockUseNotificationsState,
      notifications: [...mockNotifications],
    };
    rerender(<NotificationsView />);
    expect(mockMarkAllAsRead).toHaveBeenCalledTimes(1);

    mockUseNotificationsState = {
      ...mockUseNotificationsState,
      notifications: [
        {
          ...mockNotifications[0],
          id: 99,
          isRead: false,
        },
        ...mockNotifications.map((n) => ({ ...n, isRead: true })),
      ],
    };
    rerender(<NotificationsView />);
    expect(mockMarkAllAsRead).toHaveBeenCalledTimes(2);
  });
});
