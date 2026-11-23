import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { ProfilePage } from './ProfilePage';
import { AuthProvider } from '../contexts/AuthContext';
import { intakeApi, tokenStorage } from '../api/intakeApi';

describe('ProfilePage', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    localStorage.clear();
    tokenStorage.set('test-token');
    vi.spyOn(intakeApi, 'getMe').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '李同学',
      phone: '13812345678',
      registeredAt: '2026-09-01T10:00:00',
    });
    vi.spyOn(intakeApi, 'getScales').mockResolvedValue([
      {
        code: 'phq_9',
        title: 'PHQ-9 抑郁健康问卷',
        description: '评估情绪',
        questionCount: 9,
        estimatedMinutes: 2,
        status: 'COMPLETED',
      },
    ]);
    vi.spyOn(intakeApi, 'getMyProfile').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '李同学',
      phone: '13812345678',
      registeredAt: '2026-09-01T10:00:00',
      isDemographicsSubmitted: true,
      demographics: {
        isSubmitted: true,
        gender: '男',
        ethnicity: '汉族',
        major: '软件工程',
        birthday: '2001-02-05',
        idCardNumber: '110101200102051234',
        email: 'student@csu.edu.cn',
        homeAddress: '湖南省长沙市岳麓区',
      },
    });
    vi.spyOn(intakeApi, 'getSubmission').mockResolvedValue({
      scaleCode: 'demographics_survey',
      status: 'COMPLETED',
      completedAt: '2026-09-01T10:00:00',
      answers: {
        demo_gender: 1,
        demo_id_card: '110101200102051234',
        demo_email: 'student@csu.edu.cn',
        demo_major: '软件工程',
        demo_home_address: '湖南省长沙市岳麓区',
      },
    });
  });

  it('renders personal info list layout, statement card, and bottom logout button', async () => {
    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('个人信息')).toBeDefined();
      expect(screen.getByText('李同学')).toBeDefined();
    });

    // Check list headers and values
    expect(screen.getByText('个人资料照片')).toBeDefined();
    expect(screen.getByText('姓名')).toBeDefined();
    expect(screen.getByText('学号')).toBeDefined();
    expect(screen.getByText('8209220532')).toBeDefined();
    expect(screen.getByText('性别')).toBeDefined();
    expect(screen.getByText('男')).toBeDefined();
    expect(screen.getByText('民族')).toBeDefined();
    expect(screen.getByText('汉族')).toBeDefined();
    expect(screen.getByText('电话')).toBeDefined();
    expect(screen.getByText('13812345678')).toBeDefined();
    expect(screen.getByText('邮箱')).toBeDefined();
    expect(screen.getByText('student@csu.edu.cn')).toBeDefined();
    expect(screen.getByText('生日')).toBeDefined();
    expect(screen.getByText('2001年2月5日')).toBeDefined();
    expect(screen.getByText('院系专业')).toBeDefined();
    expect(screen.getByText('软件工程')).toBeDefined();
    expect(screen.getByText('住址')).toBeDefined();
    expect(screen.getByText('湖南省长沙市岳麓区')).toBeDefined();

    // Checklist remains removed
    expect(screen.queryByText('普查任务清单')).toBeNull();

    // Info card and logout action
    expect(screen.getByText('医疗与数据安全须知')).toBeDefined();
    expect(screen.getByText('退出登录')).toBeDefined();
  });

  it('renders 主任辅导员 and 负责教师 with phone or email fallback in student profile', async () => {
    vi.spyOn(intakeApi, 'getMyProfile').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '李同学',
      phone: '13812345678',
      registeredAt: '2026-09-01T10:00:00',
      isDemographicsSubmitted: true,
      demographics: {
        isSubmitted: true,
        major: '软件工程',
        homeAddress: '湖南省长沙市岳麓区',
      },
      headCounsellor: {
        name: '王主任',
        phone: '13800138003',
        email: 'wang_head@univ.edu.cn',
      },
      assignedTeacher: {
        name: '艾米丽·沃森',
        phone: '   ',
        email: 'emily@univ.edu.cn',
      },
    });

    const { container } = render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('王主任 · 13800138003')).toBeDefined();
    });

    expect(screen.getByText('主任辅导员')).toBeDefined();
    expect(screen.getByText('负责教师')).toBeDefined();
    expect(screen.getByText('艾米丽·沃森 · emily@univ.edu.cn')).toBeDefined();

    // Verify placement after 住址 and above 医疗与数据安全须知, and non-interactive read-only rows
    const text = container.textContent ?? '';
    expect(text.indexOf('住址')).toBeLessThan(text.indexOf('主任辅导员'));
    expect(text.indexOf('主任辅导员')).toBeLessThan(text.indexOf('负责教师'));
    expect(text.indexOf('负责教师')).toBeLessThan(text.indexOf('医疗与数据安全须知'));

    const hcRow = screen.getByText('主任辅导员').closest('div.flex.items-center');
    const teacherRow = screen.getByText('负责教师').closest('div.flex.items-center');
    expect(hcRow?.className ?? '').not.toContain('cursor-pointer');
    expect(teacherRow?.className ?? '').not.toContain('cursor-pointer');
  });

  it('renders 暂未分配 when headCounsellor and assignedTeacher are null even with unsubmitted demographics', async () => {
    vi.spyOn(intakeApi, 'getMyProfile').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '李同学',
      phone: '13812345678',
      registeredAt: '2026-09-01T10:00:00',
      isDemographicsSubmitted: false,
      demographics: {
        isSubmitted: false,
        major: '软件工程',
      },
      headCounsellor: null,
      assignedTeacher: null,
    });

    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('主任辅导员')).toBeDefined();
    });
    expect(screen.getByText('负责教师')).toBeDefined();
    expect(screen.getAllByText('暂未分配')).toHaveLength(2);
  });

  it('renders name-only fallback when phone and email are absent', async () => {
    vi.spyOn(intakeApi, 'getMyProfile').mockResolvedValue({
      studentNumber: '8209220532',
      fullName: '李同学',
      phone: '13812345678',
      registeredAt: '2026-09-01T10:00:00',
      isDemographicsSubmitted: true,
      demographics: { isSubmitted: true },
      headCounsellor: { name: '张主任', phone: null, email: null },
      assignedTeacher: { name: '李老师', phone: '', email: '   ' },
    });

    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('张主任')).toBeDefined();
    });
    expect(screen.getByText('李老师')).toBeDefined();
  });

  it('does not render mentor rows for non-student roles', async () => {
    localStorage.setItem('mh_role', 'TEACHER');

    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('个人信息')).toBeDefined();
    });

    expect(screen.queryByText('主任辅导员')).toBeNull();
    expect(screen.queryByText('负责教师')).toBeNull();
  });
});
