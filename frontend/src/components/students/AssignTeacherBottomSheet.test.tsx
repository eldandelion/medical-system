import * as React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AssignTeacherBottomSheet } from './AssignTeacherBottomSheet';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import { ApiError } from '../../api/client';
import * as teachersApi from '../../api/teachers';
import { Student } from '../../types';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'head-councillor', token: 'mock_head_councillor_token_wang' },
  }),
}));

vi.mock('../../api/teachers', async () => {
  const actual = await vi.importActual<typeof import('../../api/teachers')>('../../api/teachers');
  return {
    ...actual,
    fetchTeachers: vi.fn(),
    assignStudentsToTeacher: vi.fn(),
  };
});

const mockActiveTeachers: teachersApi.TeacherSummaryDto[] = [
  {
    id: 2,
    name: '艾米丽·沃森',
    employeeNumber: 'EMP-00001',
    collegeId: 1,
    collegeName: '医学院',
    status: 'ACTIVE',
    phone: '13800138002',
    email: 'emily@univ.edu.cn',
    assignedStudentCount: 2,
  },
  {
    id: 12,
    name: '李老师',
    employeeNumber: 'EMP-00002',
    collegeId: 2,
    collegeName: '心理学院',
    status: 'ACTIVE',
    phone: '13800138012',
    email: 'li@univ.edu.cn',
    assignedStudentCount: 0,
  },
];

const unassignedStudent: Student = {
  id: '3',
  studentNumber: '2022001',
  name: '王强',
  major: '生物学',
  status: 'Active',
  riskLevel: 'LOW',
  assignedTeacherId: null,
  assignedTeacherName: null,
  assignedTeacherEmployeeNumber: null,
};

const assignedStudent: Student = {
  id: '1',
  studentNumber: '2021001',
  name: '张伟',
  major: '计算机科学',
  status: 'Active',
  riskLevel: 'MEDIUM',
  assignedTeacherId: 2,
  assignedTeacherName: '艾米丽·沃森',
  assignedTeacherEmployeeNumber: 'EMP-00001',
};

describe('AssignTeacherBottomSheet', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    vi.mocked(teachersApi.fetchTeachers).mockResolvedValue(mockActiveTeachers);
    vi.mocked(teachersApi.assignStudentsToTeacher).mockResolvedValue({
      assignedCount: 1,
      reassignedCount: 0,
      unchangedCount: 0,
      assignedStudentIds: [3],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  const renderSheet = (student: Student = unassignedStudent, onClose = vi.fn(), onSuccess = vi.fn()) =>
    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <AssignTeacherBottomSheet student={student} onClose={onClose} onSuccess={onSuccess} />
        </SnackbarProvider>
      </QueryClientProvider>
    );

  it('fetches ACTIVE teachers, renders single-select MD3 radios with zero native inputs, and filters with 300ms debounce', async () => {
    const { container } = renderSheet(unassignedStudent);

    expect(container.querySelectorAll('input, textarea, select').length).toBe(0);

    await waitFor(() => {
      expect(teachersApi.fetchTeachers).toHaveBeenCalledWith('mock_head_councillor_token_wang', {
        status: 'ACTIVE',
      });
      expect(screen.getByText('艾米丽·沃森')).toBeDefined();
      expect(screen.getByText('李老师')).toBeDefined();
      expect(screen.getByText('EMP-00001 · 医学院')).toBeDefined();
      expect(screen.getByText('2 名负责学生')).toBeDefined();
      expect(screen.getByText('EMP-00002 · 心理学院')).toBeDefined();
      expect(screen.getByText('0 名负责学生')).toBeDefined();
    });

    const radios = container.querySelectorAll('md-radio[name="assigned-teacher"]');
    expect(radios.length).toBe(2);

    vi.useFakeTimers();
    const searchField = container.querySelector('md-outlined-text-field') as HTMLElement & { value: string };
    expect(searchField).toBeTruthy();
    searchField.value = '心理学院';
    fireEvent.input(searchField);

    expect(screen.getByText('艾米丽·沃森')).toBeDefined();

    await act(async () => {
      vi.advanceTimersByTime(310);
    });

    expect(screen.queryByText('艾米丽·沃森')).toBeNull();
    expect(screen.getByText('李老师')).toBeDefined();
  });

  it('marks current assigned teacher disabled and ensures single radio selection', async () => {
    const { container } = renderSheet(assignedStudent);

    await waitFor(() => {
      expect(screen.getByText('当前负责')).toBeDefined();
      expect(screen.getByText('李老师')).toBeDefined();
    });

    // Clicking the current teacher does not select it for replacement
    fireEvent.click(screen.getByText('艾米丽·沃森'));
    const confirmBtnBefore = screen.getByText('确认更换').closest('button, md-filled-button');
    expect(confirmBtnBefore?.hasAttribute('disabled')).toBe(true);

    // Selecting target teacher enables confirm and keeps single checked radio
    fireEvent.click(screen.getByText('李老师'));
    const checkedRadios = Array.from(container.querySelectorAll('md-radio')).filter((el) =>
      el.hasAttribute('checked')
    );
    expect(checkedRadios.length).toBe(1);
    const confirmBtnAfter = screen.getByText('确认更换').closest('button, md-filled-button');
    expect(confirmBtnAfter?.hasAttribute('disabled')).toBe(false);
  });

  it('assigns directly for unassigned student and invalidates all 4 query keys', async () => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    renderSheet(unassignedStudent, onClose, onSuccess);

    await waitFor(() => {
      expect(screen.getByText('李老师')).toBeDefined();
    });

    fireEvent.click(screen.getByText('李老师'));
    fireEvent.click(screen.getByText('确认分配'));

    await waitFor(() => {
      expect(teachersApi.assignStudentsToTeacher).toHaveBeenCalledWith(
        12,
        [3],
        'mock_head_councillor_token_wang'
      );
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['/api/students'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['/api/teachers'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['/api/admin/users'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'users'] });
      expect(onSuccess).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('opens confirmation dialog when reassigning a student who already has a teacher', async () => {
    vi.mocked(teachersApi.assignStudentsToTeacher).mockResolvedValueOnce({
      assignedCount: 0,
      reassignedCount: 1,
      unchangedCount: 0,
      assignedStudentIds: [1],
    });
    const onClose = vi.fn();

    renderSheet(assignedStudent, onClose);

    await waitFor(() => {
      expect(screen.getByText('李老师')).toBeDefined();
    });

    fireEvent.click(screen.getByText('李老师'));
    fireEvent.click(screen.getByText('确认更换'));

    await waitFor(() => {
      expect(screen.getByText('更换负责教师确认')).toBeDefined();
      expect(screen.getByText(/确定更换为/)).toBeDefined();
    });
    expect(teachersApi.assignStudentsToTeacher).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('确认更换教师'));

    await waitFor(() => {
      expect(teachersApi.assignStudentsToTeacher).toHaveBeenCalledWith(
        12,
        [1],
        'mock_head_councillor_token_wang'
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('renders error/retry state on load failure and surfaces 409 conflict on submit', async () => {
    vi.mocked(teachersApi.fetchTeachers).mockRejectedValueOnce(new Error('加载失败'));
    renderSheet(unassignedStudent);

    await waitFor(() => {
      expect(screen.getByText(/无法加载教师列表/)).toBeDefined();
    });

    vi.mocked(teachersApi.fetchTeachers).mockResolvedValueOnce(mockActiveTeachers);
    fireEvent.click(screen.getByText('重试'));

    await waitFor(() => {
      expect(screen.getByText('李老师')).toBeDefined();
    });

    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    vi.mocked(teachersApi.assignStudentsToTeacher).mockRejectedValueOnce(
      new ApiError('目标教师账号尚未启用，无法分配学生', 409)
    );

    fireEvent.click(screen.getByText('李老师'));
    fireEvent.click(screen.getByText('确认分配'));

    await waitFor(() => {
      expect(teachersApi.assignStudentsToTeacher).toHaveBeenCalledTimes(1);
      expect(screen.getByText('目标教师账号尚未启用，无法分配学生')).toBeDefined();
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['/api/teachers'] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['/api/students'] });
    });
  });
});
