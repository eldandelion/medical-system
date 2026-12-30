import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react';
import { ProfilePage } from './ProfilePage';
import { AuthProvider } from '../contexts/AuthContext';
import { SnackbarProvider } from '../contexts/SnackbarContext';
import { intakeApi, tokenStorage, ApiError, type TrialDevResetProgressResponseDto } from '../api/intakeApi';

describe('ProfilePage', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);
  let originalClipboardDesc: PropertyDescriptor | undefined;

  afterEach(() => {
    cleanup();
    localStorage.clear();
    if (originalClipboardDesc) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDesc);
    } else {
      delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    localStorage.clear();
    tokenStorage.set('test-token');
    originalClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    writeTextMock.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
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

  it('renders as a fullscreen takeover page with a back arrow that closes it', async () => {
    const onClose = vi.fn();

    render(
      <SnackbarProvider>
        <AuthProvider>
          <ProfilePage onClose={onClose} />
        </AuthProvider>
      </SnackbarProvider>
    );

    const page = await screen.findByRole('dialog', { name: '个人信息' });
    expect(page.tagName.toLowerCase()).toBe('div');
    expect(page.className).toContain('fixed');
    expect(page.className).toContain('inset-0');
    expect(page.className).toContain('z-50');

    const backButton = within(page).getByLabelText('返回');
    expect(backButton.tagName.toLowerCase()).toBe('md-icon-button');
    expect(backButton.querySelector('md-icon')?.textContent).toBe('arrow_back');

    fireEvent.click(backButton);
    expect(onClose).toHaveBeenCalledTimes(1);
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

  it('renders 主任辅导员 and 负责教师 with name only and opens copyable details dialog on click', async () => {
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

    render(
      <SnackbarProvider>
        <AuthProvider>
          <ProfilePage />
        </AuthProvider>
      </SnackbarProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('王主任')).toBeDefined();
    });

    expect(screen.getByText('主任辅导员')).toBeDefined();
    expect(screen.getByText('负责教师')).toBeDefined();
    expect(screen.getByText('艾米丽·沃森')).toBeDefined();

    // Phone and email must not be rendered inline on the profile list rows
    expect(screen.queryByText('王主任 · 13800138003')).toBeNull();
    expect(screen.queryByText('13800138003')).toBeNull();
    expect(screen.queryByText('emily@univ.edu.cn')).toBeNull();

    // Verify placement right after 学号 (above the fold on mobile viewports) and interactive affordance
    const text = document.body.textContent ?? '';
    expect(text.indexOf('学号')).toBeLessThan(text.indexOf('主任辅导员'));
    expect(text.indexOf('主任辅导员')).toBeLessThan(text.indexOf('负责教师'));
    expect(text.indexOf('负责教师')).toBeLessThan(text.indexOf('性别'));

    const hcRow = screen.getByText('主任辅导员').closest('button') as HTMLButtonElement;
    const teacherRow = screen.getByText('负责教师').closest('button') as HTMLButtonElement;
    expect(hcRow.tagName.toLowerCase()).toBe('button');
    expect(hcRow.type).toBe('button');
    expect(hcRow.className).toContain('cursor-pointer');
    expect(teacherRow.tagName.toLowerCase()).toBe('button');
    expect(teacherRow.className).toContain('cursor-pointer');

    // Open 主任辅导员 via click (native button handles Enter/Space natively) -> opens dialog showing name, phone, email & copy buttons
    fireEvent.click(hcRow);
    const hcDialog = document.querySelector('md-dialog[aria-label="主任辅导员"]') as HTMLElement;
    expect(hcDialog).not.toBeNull();
    // waitFor guards against async re-render timing while dialog content mounts
    await waitFor(() => expect(screen.getByText('13800138003')).toBeDefined());
    expect(screen.getByText('wang_head@univ.edu.cn')).toBeDefined();

    fireEvent.click(screen.getByLabelText('复制手机号码'));
    expect(writeTextMock).toHaveBeenCalledWith('13800138003');
    fireEvent.click(screen.getByLabelText('复制电子邮箱'));
    expect(writeTextMock).toHaveBeenCalledWith('wang_head@univ.edu.cn');

    await waitFor(() => {
      expect(within(hcDialog).getByText('已复制到剪贴板')).toBeDefined();
    });

    fireEvent.click(within(hcDialog).getByText('关闭'));
    await waitFor(() => {
      expect(document.querySelector('md-dialog[aria-label="主任辅导员"]')).toBeNull();
    });

    // Click 负责教师 -> opens dialog showing email and 暂无 for blank phone
    fireEvent.click(screen.getByText('负责教师'));
    expect(document.querySelector('md-dialog[aria-label="负责教师"]')).not.toBeNull();
    expect(screen.getByText('emily@univ.edu.cn')).toBeDefined();
    expect(screen.getByText('暂无')).toBeDefined();
  });

  it('renders 暂未分配 when headCounsellor and assignedTeacher are null and opens unassigned dialog on click', async () => {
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

    fireEvent.click(screen.getByText('负责教师'));
    expect(document.querySelector('md-dialog[aria-label="负责教师"]')).not.toBeNull();
    expect(screen.getByText('暂未分配负责教师')).toBeDefined();
  });

  it('does not render mentor rows for non-student roles', async () => {
    localStorage.setItem('mh_role', 'TEACHER');
    const getMyProfileSpy = vi.spyOn(intakeApi, 'getMyProfile');
    const getUserProfileSpy = vi.spyOn(intakeApi, 'getUserProfile').mockResolvedValue({
      id: 2,
      name: '艾米丽·沃森',
      role: 'TEACHER',
      email: 'emily@univ.edu.cn',
      staffProfile: {
        employeeNumber: 'EMP-00001',
        organization: '心理学院',
        department: '心理学院',
        title: '专任教师 / 班导师',
        contactNumber: '13800138002',
      },
    });

    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('EMP-00001')).toBeDefined();
    });

    expect(getMyProfileSpy).not.toHaveBeenCalled();
    expect(getUserProfileSpy).toHaveBeenCalled();

    expect(screen.getByText('艾米丽·沃森')).toBeDefined();
    expect(screen.getByText('工号')).toBeDefined();
    expect(screen.getByText('所属机构')).toBeDefined();
    expect(screen.getByText('emily@univ.edu.cn')).toBeDefined();
    expect(screen.getByText('专任教师 / 班导师')).toBeDefined();
    expect(screen.getByText('13800138002')).toBeDefined();
    expect(screen.queryByText('主任辅导员')).toBeNull();
    expect(screen.queryByText('负责教师')).toBeNull();
    expect(screen.queryByText('学号')).toBeNull();
  });

  it('Recovers student role from JWT token when mh_role in localStorage is stale', async () => {
    localStorage.setItem('mh_role', 'TEACHER');
    const studentJwt = `header.${btoa(JSON.stringify({ sub: '3', role: 'STUDENT' }))}.sig`;
    tokenStorage.set(studentJwt);

    render(
      <AuthProvider>
        <ProfilePage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('主任辅导员')).toBeDefined();
      expect(screen.getByText('负责教师')).toBeDefined();
    });
    expect(localStorage.getItem('mh_role')).toBe('STUDENT');
  });

  it('shows error snackbar when staff profile loading fails and shows staff logout prompt', async () => {
    localStorage.setItem('mh_role', 'TEACHER');
    vi.spyOn(intakeApi, 'getUserProfile').mockRejectedValue(new Error('Network error'));

    render(
      <SnackbarProvider>
        <AuthProvider>
          <ProfilePage />
        </AuthProvider>
      </SnackbarProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('无法加载教职工资料，请稍后重试')).toBeDefined();
    });

    fireEvent.click(screen.getByText('退出登录'));
    expect(screen.getByText('退出登录后，再次进入需输入工号与密码重新验证。')).toBeDefined();
  });

  it('shows student identifier prompt in logout dialog for students', async () => {
    render(
      <SnackbarProvider>
        <AuthProvider>
          <ProfilePage />
        </AuthProvider>
      </SnackbarProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('退出登录')).toBeDefined();
    });

    fireEvent.click(screen.getByText('退出登录'));
    expect(screen.getByText('退出登录后，再次进入需输入学号与密码重新验证。')).toBeDefined();
  });

  describe('Dev tools reset progress (Option B)', () => {
    const mockResetResponse: TrialDevResetProgressResponseDto = {
      reset: true,
      studentId: 3,
      studyCode: 'MIST-001',
      trialArm: 'MIST',
      deletedCounts: {
        readingEvents: 0,
        sessionReports: 1,
        practiceSessions: 2,
        practiceSessionLogs: 4,
        dailyShortMeasures: 3,
        behavioralTasks: 1,
        behavioralBlindRatings: 0,
        trialAssignments: 2,
        scaleDrafts: 1,
        dailyMeasureNotifications: 1,
        randomizationSlotsReleased: 1,
        enrollments: 1,
        candidates: 1,
        identityMappings: 1,
        researchSubjects: 1,
      },
    };

    const seedLocalStorage = () => {
      localStorage.setItem('mobile_intake_token', 'test-token');
      localStorage.setItem('mh_role', 'STUDENT');
      localStorage.setItem('app-theme', 'dark');
      localStorage.setItem('unrelated_key', 'keep');
      localStorage.setItem('mist_strategy_tip_dismissed:day1', 'true');
      localStorage.setItem('trial_session_timer_10', '123');
      localStorage.setItem('trial_reading_journal_day1', '[]');
      localStorage.setItem('intake_draft_8209220532_lsas_sr_BASELINE', '{}');
      localStorage.setItem('intake_draft_8209220532_phq_9', '{"q1":1}');
    };

    it('renders 开发调试工具 card for STUDENT when devToolsEnabled is true', async () => {
      render(
        <SnackbarProvider>
          <AuthProvider>
            <ProfilePage devToolsEnabled={true} />
          </AuthProvider>
        </SnackbarProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('开发调试工具')).toBeDefined();
      });
      expect(screen.getByText('DEV')).toBeDefined();
      expect(screen.getByText('重置学习进度')).toBeDefined();

      const page = screen.getByRole('dialog', { name: '个人信息' });
      const text = page.textContent ?? '';
      expect(text.indexOf('医疗与数据安全须知')).toBeLessThan(text.indexOf('开发调试工具'));
      expect(text.indexOf('开发调试工具')).toBeLessThan(text.indexOf('退出登录'));
    });

    it('hides 开发调试工具 card when devToolsEnabled is false', async () => {
      render(
        <SnackbarProvider>
          <AuthProvider>
            <ProfilePage devToolsEnabled={false} />
          </AuthProvider>
        </SnackbarProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('退出登录')).toBeDefined();
      });
      expect(screen.queryByText('开发调试工具')).toBeNull();
      expect(screen.queryByText('重置学习进度')).toBeNull();
    });

    it('hides 开发调试工具 card for staff role even when devToolsEnabled is true', async () => {
      localStorage.setItem('mh_role', 'TEACHER');
      vi.spyOn(intakeApi, 'getUserProfile').mockResolvedValue({
        id: 2,
        name: '艾米丽·沃森',
        role: 'TEACHER',
        email: 'emily@univ.edu.cn',
      });

      render(
        <SnackbarProvider>
          <AuthProvider>
            <ProfilePage devToolsEnabled={true} />
          </AuthProvider>
        </SnackbarProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('退出登录')).toBeDefined();
      });
      expect(screen.queryByText('开发调试工具')).toBeNull();
      expect(screen.queryByText('重置学习进度')).toBeNull();
    });

    it('opens confirmation dialog on click and cancel does not call API or clear storage', async () => {
      seedLocalStorage();
      const resetSpy = vi.spyOn(intakeApi, 'resetTrialProgressDev').mockResolvedValue(mockResetResponse);
      const onReset = vi.fn();

      render(
        <SnackbarProvider>
          <AuthProvider>
            <ProfilePage devToolsEnabled={true} onTrialProgressReset={onReset} />
          </AuthProvider>
        </SnackbarProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('重置学习进度')).toBeDefined();
      });

      fireEvent.click(screen.getByText('重置学习进度'));
      expect(screen.getByText('确认重置全部试验进度？')).toBeDefined();

      const confirmDialog = screen.getByText('确认重置全部试验进度？').closest('md-dialog') as HTMLElement;
      expect(confirmDialog).not.toBeNull();

      fireEvent.click(within(confirmDialog).getByText('取消'));
      expect(resetSpy).not.toHaveBeenCalled();
      expect(onReset).not.toHaveBeenCalled();
      expect(localStorage.getItem('intake_draft_8209220532_lsas_sr_BASELINE')).toBe('{}');
      expect(localStorage.getItem('mobile_intake_token')).toBe('test-token');
    });

    it('calls API, clears only trial localStorage keys, shows success snackbar, and invokes callback on confirm', async () => {
      seedLocalStorage();
      const resetSpy = vi.spyOn(intakeApi, 'resetTrialProgressDev').mockResolvedValue(mockResetResponse);
      const onReset = vi.fn();

      render(
        <SnackbarProvider>
          <AuthProvider>
            <ProfilePage devToolsEnabled={true} onTrialProgressReset={onReset} />
          </AuthProvider>
        </SnackbarProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('重置学习进度')).toBeDefined();
      });

      fireEvent.click(screen.getByText('重置学习进度'));
      const confirmDialog = screen.getByText('确认重置全部试验进度？').closest('md-dialog') as HTMLElement;
      fireEvent.click(within(confirmDialog).getByText('确认重置'));

      await waitFor(() => {
        expect(resetSpy).toHaveBeenCalledTimes(1);
        expect(onReset).toHaveBeenCalledTimes(1);
        expect(screen.getByText('学习进度已重置，可重新开始入组流程')).toBeDefined();
      });

      expect(localStorage.getItem('mist_strategy_tip_dismissed:day1')).toBeNull();
      expect(localStorage.getItem('trial_session_timer_10')).toBeNull();
      expect(localStorage.getItem('trial_reading_journal_day1')).toBeNull();
      expect(localStorage.getItem('intake_draft_8209220532_lsas_sr_BASELINE')).toBeNull();
      expect(localStorage.getItem('intake_draft_8209220532_phq_9')).toBe('{"q1":1}');

      expect(localStorage.getItem('mobile_intake_token')).toBe('test-token');
      expect(localStorage.getItem('mh_role')).toBe('STUDENT');
      expect(localStorage.getItem('app-theme')).toBe('dark');
      expect(localStorage.getItem('unrelated_key')).toBe('keep');
    });

    it.each([
      { name: '404', error: new ApiError('Not found', 404), expected: '后端未启用开发调试重置接口' },
      { name: '403', error: new ApiError('Forbidden', 403), expected: '仅学生账号支持重置学习进度' },
      { name: 'network error', error: new Error('Failed to fetch'), expected: '重置学习进度失败，请稍后重试' },
    ])('shows localized snackbar on $name without clearing storage or calling callback', async ({ error, expected }) => {
      seedLocalStorage();
      vi.spyOn(intakeApi, 'resetTrialProgressDev').mockRejectedValue(error);
      const onReset = vi.fn();

      render(
        <SnackbarProvider>
          <AuthProvider>
            <ProfilePage devToolsEnabled={true} onTrialProgressReset={onReset} />
          </AuthProvider>
        </SnackbarProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('重置学习进度')).toBeDefined();
      });

      fireEvent.click(screen.getByText('重置学习进度'));
      const confirmDialog = screen.getByText('确认重置全部试验进度？').closest('md-dialog') as HTMLElement;
      fireEvent.click(within(confirmDialog).getByText('确认重置'));

      await waitFor(() => {
        expect(screen.getByText(expected)).toBeDefined();
      });

      expect(onReset).not.toHaveBeenCalled();
      expect(localStorage.getItem('intake_draft_8209220532_lsas_sr_BASELINE')).toBe('{}');
      expect(localStorage.getItem('trial_session_timer_10')).toBe('123');
      expect(localStorage.getItem('mobile_intake_token')).toBe('test-token');
    });
  });
});
