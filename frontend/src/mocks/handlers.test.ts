import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { handlers } from './handlers';
import { mockReferralsDb } from './db';

const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

describe('MSW Handlers - Referrals', () => {
  it('should return complete ReferralDetails including triageInfo on fallback', async () => {
    // Get a valid referral ID from the mock DB
    const testReferralId = mockReferralsDb[0].id;
    
    // We fetch the referral details endpoint (JSDOM default origin is localhost:3000)
    const response = await fetch(`http://localhost:3000/api/referrals/${testReferralId}`);
    
    expect(response.status).toBe(200);
    
    const data = await response.json();
    
    // Validate that the fallback correctly populates baseInfo
    expect(data.baseInfo).toBeDefined();
    expect(data.baseInfo.id).toBe(testReferralId);
    
    // Validate that triageInfo and riskAssessment are populated
    expect(data.triageInfo).toBeDefined();
    expect(data.triageInfo.fullDescription).toBe(data.baseInfo.description);
    
    expect(data.riskAssessment).toBeDefined();
    
    // Validate demographics
    expect(data.studentDemographics).toBeDefined();
    expect(data.studentDemographics.school).toBe('计算机科学与技术学院');

    // Validate attachments
    expect(data.attachments).toBeDefined();
    expect(Array.isArray(data.attachments)).toBe(true);
  });
});

describe('MSW Handlers - Assessments', () => {
  it('should return assessment catalog with psychometric scale definitions', async () => {
    const response = await fetch('http://localhost:3000/api/assessments/catalog');
    expect(response.status).toBe(200);

    const catalog = await response.json();
    expect(Array.isArray(catalog)).toBe(true);
    expect(catalog.length).toBeGreaterThanOrEqual(5);

    const phq9 = catalog.find((item: any) => item.batteryCode === 'PHQ_9');
    expect(phq9).toBeDefined();
    expect(phq9.title).toContain('情绪状况评估');
    expect(phq9.questionCount).toBe(9);
  });

  it('should return assessments list for student', async () => {
    const response = await fetch('http://localhost:3000/api/assessments');
    expect(response.status).toBe(200);

    const assessments = await response.json();
    expect(Array.isArray(assessments)).toBe(true);
    expect(assessments.length).toBeGreaterThan(0);
  });

  it('should assign assessments to student successfully', async () => {
    const response = await fetch('http://localhost:3000/api/assessments/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentId: '101',
        batteryCode: 'PHQ_9'
      })
    });
    expect(response.status).toBe(201);

    const result = await response.json();
    expect(result.batteryCode).toBe('PHQ_9');
  });

  it('should submit assessment answers successfully', async () => {
    const response = await fetch('http://localhost:3000/api/assessments/1/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [
          { questionId: 'phq9_1', selectedValue: 1 },
          { questionId: 'phq9_2', selectedValue: 2 }
        ]
      })
    });
    expect(response.status).toBe(200);

    const result = await response.json();
    expect(result.success).toBe(true);
    expect(result.totalQuestionsAnswered).toBe(2);
  });
});

describe('MSW Handlers - Admin Governance', () => {
  it('should fetch admin users list with role and status filtering', async () => {
    const response = await fetch('http://localhost:3000/api/admin/users?role=TEACHER');
    expect(response.status).toBe(200);

    const users = await response.json();
    expect(Array.isArray(users)).toBe(true);
    expect(users.every((u: any) => u.role === 'TEACHER')).toBe(true);
  });

  it('should update user account status and manage soft deletion', async () => {
    const response = await fetch('http://localhost:3000/api/admin/users/2/status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'DISABLED' })
    });
    expect(response.status).toBe(200);

    const updated = await response.json();
    expect(updated.status).toBe('DISABLED');
  });

  it('should toggle assessment catalog scale availability', async () => {
    const response = await fetch('http://localhost:3000/api/assessments/catalog/PHQ_9/availability', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isAvailable: false })
    });
    expect(response.status).toBe(200);

    const updated = await response.json();
    expect(updated.isEnabled).toBe(false);
  });

  it('should cancel referral and transition to CLOSED', async () => {
    const testId = mockReferralsDb[0].id;
    const response = await fetch(`http://localhost:3000/api/referrals/${testId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Admin cancelled' })
    });
    expect(response.status).toBe(200);

    const cancelled = await response.json();
    expect(cancelled.status).toBe('CLOSED');
  });
});

describe('MSW Handlers - Teachers & Student Assignment', () => {
  it('should reject unauthorized roles with 403 on /api/teachers', async () => {
    const res = await fetch('http://localhost:3000/api/teachers', {
      headers: { Authorization: 'Bearer mock_teacher_token_zhang' }
    });
    expect(res.status).toBe(403);

    const trialAdminRes = await fetch('http://localhost:3000/api/teachers', {
      headers: { Authorization: 'Bearer mock_trial_admin_token' }
    });
    expect(trialAdminRes.status).toBe(403);
  });

  it('should list teachers with assignedStudentCount and fetch teacher detail caseload', async () => {
    // Ensure teacher 2 is ACTIVE (previous admin governance test sets id 2 to DISABLED)
    await fetch('http://localhost:3000/api/admin/users/2/status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE' })
    });

    const listRes = await fetch('http://localhost:3000/api/teachers', {
      headers: { Authorization: 'Bearer mock_head_councillor_token_wang' }
    });
    expect(listRes.status).toBe(200);
    const teachers = await listRes.json();
    expect(Array.isArray(teachers)).toBe(true);
    const teacher2 = teachers.find((t: any) => t.id === 2);
    expect(teacher2).toBeDefined();
    expect(teacher2.assignedStudentCount).toBeGreaterThanOrEqual(2);

    const detailRes = await fetch('http://localhost:3000/api/teachers/2', {
      headers: { Authorization: 'Bearer mock_admin_token' }
    });
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.id).toBe(2);
    expect(Array.isArray(detail.assignedStudents)).toBe(true);
    expect(detail.assignedStudents.every((s: any) => s.assignedTeacherId === 2)).toBe(true);
  });

  it('should assign and unassign students and return 409 for inactive teacher or mismatched unassign', async () => {
    await fetch('http://localhost:3000/api/admin/users/2/status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE' })
    });

    // Assign student 3 (unassigned) to teacher 2
    const assignRes = await fetch('http://localhost:3000/api/teachers/2/students', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock_head_councillor_token_wang'
      },
      body: JSON.stringify({ studentIds: [3] })
    });
    expect(assignRes.status).toBe(200);
    const assignBody = await assignRes.json();
    expect(assignBody.assignedCount).toBe(1);
    expect(assignBody.assignedStudentIds).toEqual([3]);

    // Pending teacher 9 should return 409 Conflict
    const pendingRes = await fetch('http://localhost:3000/api/teachers/9/students', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock_admin_token'
      },
      body: JSON.stringify({ studentIds: [3] })
    });
    expect(pendingRes.status).toBe(409);

    // Unassign student 3 from teacher 2
    const unassignRes = await fetch('http://localhost:3000/api/teachers/2/students/3', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock_admin_token' }
    });
    expect(unassignRes.status).toBe(200);
    const unassignBody = await unassignRes.json();
    expect(unassignBody.success).toBe(true);
    expect(unassignBody.unassignedStudentId).toBe(3);

    // Unassigning again returns 409 Conflict
    const mismatchRes = await fetch('http://localhost:3000/api/teachers/2/students/3', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock_admin_token' }
    });
    expect(mismatchRes.status).toBe(409);
  });
});

describe('MSW Handlers - SMS Auth', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('send-code LOGIN enforces phone lookup, active account status, and REGISTRATION duplicate checks', async () => {
    // Active student
    const studentRes = await fetch('http://localhost:3000/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800138000', purpose: 'LOGIN' }),
    });
    expect(studentRes.status).toBe(200);
    expect(await studentRes.json()).toEqual({
      phone: '13800138000',
      devCode: '123456',
      expiresInSeconds: 300,
    });

    // Unregistered phone -> 404
    const missingRes = await fetch('http://localhost:3000/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13999999999', purpose: 'LOGIN' }),
    });
    expect(missingRes.status).toBe(404);

    // Disabled and pending accounts -> 401
    for (const phone of ['13800138055', '13800138099']) {
      const inactiveRes = await fetch('http://localhost:3000/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, purpose: 'LOGIN' }),
      });
      expect(inactiveRes.status).toBe(401);
    }

    // Registration with existing phone -> 409; unregistered -> 200
    const conflictRes = await fetch('http://localhost:3000/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800138000', purpose: 'REGISTRATION' }),
    });
    expect(conflictRes.status).toBe(409);

    const newRegRes = await fetch('http://localhost:3000/api/auth/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13999999999', purpose: 'REGISTRATION' }),
    });
    expect(newRegRes.status).toBe(200);
  });

  it('login-sms returns full AuthResponse matching role and rejects unregistered/inactive accounts', async () => {
    // Active student (李明)
    const stuRes = await fetch('http://localhost:3000/api/auth/login-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800138000', code: '123456' }),
    });
    expect(stuRes.status).toBe(200);
    const stuBody = await stuRes.json();
    expect(stuBody.role).toBe('STUDENT');
    expect(stuBody.userId).toBe(7);
    expect(stuBody.email).toBe('liming@univ.edu.cn');
    expect(stuBody.name).toBe('李明');
    expect(stuBody.student?.studentNumber).toBe('S2023001');

    // Active teacher (艾米丽·沃森) -> student must be null
    const teacherRes = await fetch('http://localhost:3000/api/auth/login-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800138002', code: '123456' }),
    });
    expect(teacherRes.status).toBe(200);
    const teacherBody = await teacherRes.json();
    expect(teacherBody.role).toBe('TEACHER');
    expect(teacherBody.name).toBe('艾米丽·沃森');
    expect(teacherBody.student).toBeNull();

    // Unregistered -> 404
    const notFoundRes = await fetch('http://localhost:3000/api/auth/login-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13999999999', code: '123456' }),
    });
    expect(notFoundRes.status).toBe(404);

    // Disabled -> 401
    const disabledRes = await fetch('http://localhost:3000/api/auth/login-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '13800138055', code: '123456' }),
    });
    expect(disabledRes.status).toBe(401);
  });

  it('forwards live backend 404 responses instead of masking them with mock data', async () => {
    vi.stubEnv('MODE', 'development');
    server.close();
    const fetchSpy = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: '该手机号码尚未登记，请先创建账号' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    const prevFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    server.listen({ onUnhandledRequest: 'error' });

    try {
      for (const [url, payload] of [
        ['http://localhost:3000/api/auth/send-code', { phone: '13800138000', purpose: 'LOGIN' }],
        ['http://localhost:3000/api/auth/verify-code', { phone: '13800138000', code: '123456', purpose: 'LOGIN' }],
        ['http://localhost:3000/api/auth/login-sms', { phone: '13800138000', code: '123456' }],
      ] as const) {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        expect(res.status).toBe(404);
        const body = await res.json();
        expect(body.error).toBe('该手机号码尚未登记，请先创建账号');
      }

      expect(fetchSpy).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllEnvs();
      server.close();
      globalThis.fetch = prevFetch;
      server.listen({ onUnhandledRequest: 'error' });
    }
  });
});

describe('MSW Handlers - User Profile Support Staff Contacts', () => {
  it('returns matched headCounsellor and assignedTeacher on GET /api/user/profile for students', async () => {
    const res = await fetch('http://localhost:3000/api/user/profile', {
      headers: { Authorization: 'Bearer mock_student_token' },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe('STUDENT');
    expect(body.studentProfile.headCounsellor).toEqual({
      name: '王主任',
      phone: '13800138003',
      email: 'wang_head@univ.edu.cn',
    });
    expect(body.studentProfile.assignedTeacher).toEqual({
      name: '艾米丽·沃森',
      phone: '13800138002',
      email: 'emily@univ.edu.cn',
    });
  });

  it('returns null studentProfile for non-student tokens and preserves mentor contacts on PUT', async () => {
    for (const token of ['mock_teacher_token_zhang', 'mock_doctor_token', 'mock_head_councillor_token_wang']) {
      const staffRes = await fetch('http://localhost:3000/api/user/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(staffRes.status).toBe(200);
      const staffBody = await staffRes.json();
      expect(staffBody.studentProfile, `token=${token}, role=${staffBody.role}`).toBeNull();
    }

    const putRes = await fetch('http://localhost:3000/api/user/profile', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer mock_student_token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ homeAddress: '新校区宿舍8栋' }),
    });
    expect(putRes.status).toBe(200);
    const updated = await putRes.json();
    expect(updated.studentProfile.homeAddress).toBe('新校区宿舍8栋');
    expect(updated.studentProfile.headCounsellor).toEqual({
      name: '王主任',
      phone: '13800138003',
      email: 'wang_head@univ.edu.cn',
    });
    expect(updated.studentProfile.assignedTeacher).toEqual({
      name: '艾米丽·沃森',
      phone: '13800138002',
      email: 'emily@univ.edu.cn',
    });
  });
});

describe('MSW Handlers - Notifications', () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    const { resetMockNotifications } = await import('./db');
    resetMockNotifications?.();
  });

  it('rejects missing Authorization header with 401 on notification endpoints', async () => {
    const getRes = await fetch('http://localhost:3000/api/notifications');
    expect(getRes.status).toBe(401);

    const readAllRes = await fetch('http://localhost:3000/api/notifications/read-all', {
      method: 'PATCH',
    });
    expect(readAllRes.status).toBe(401);

    const readOneRes = await fetch('http://localhost:3000/api/notifications/101/read', {
      method: 'PATCH',
    });
    expect(readOneRes.status).toBe(401);
  });

  it('returns role-specific notifications with isRead & isActionAvailable and syncs dashboard metrics on read / read-all', async () => {
    const studentHeaders = { Authorization: 'Bearer mock_student_token' };
    const teacherHeaders = { Authorization: 'Bearer mock_teacher_token_zhang' };

    const listRes = await fetch('http://localhost:3000/api/notifications', {
      headers: studentHeaders,
    });
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(Array.isArray(listBody)).toBe(true);
    expect(listBody.length).toBe(3);
    expect(listBody.every((n: any) => typeof n.isRead === 'boolean' && typeof n.isActionAvailable === 'boolean')).toBe(true);

    const dashBeforeRes = await fetch('http://localhost:3000/api/dashboard/student', {
      headers: studentHeaders,
    });
    expect((await dashBeforeRes.json()).metrics.notificationsCount).toBe(3);

    const oneRes = await fetch(`http://localhost:3000/api/notifications/${listBody[0].id}/read`, {
      method: 'PATCH',
      headers: studentHeaders,
    });
    expect(oneRes.status).toBe(200);

    const forbiddenRes = await fetch(`http://localhost:3000/api/notifications/${listBody[0].id}/read`, {
      method: 'PATCH',
      headers: teacherHeaders,
    });
    expect(forbiddenRes.status).toBe(403);

    const missingRes = await fetch('http://localhost:3000/api/notifications/999999/read', {
      method: 'PATCH',
      headers: studentHeaders,
    });
    expect(missingRes.status).toBe(404);

    const dashAfterOneRes = await fetch('http://localhost:3000/api/dashboard/student', {
      headers: studentHeaders,
    });
    expect((await dashAfterOneRes.json()).metrics.notificationsCount).toBe(2);

    const readAllRes = await fetch('http://localhost:3000/api/notifications/read-all', {
      method: 'PATCH',
      headers: studentHeaders,
    });
    expect(readAllRes.status).toBe(204);

    const dashAfterAllRes = await fetch('http://localhost:3000/api/dashboard/student', {
      headers: studentHeaders,
    });
    expect((await dashAfterAllRes.json()).metrics.notificationsCount).toBe(0);

    const activityRes = await fetch('http://localhost:3000/api/dashboard/activity', {
      headers: studentHeaders,
    });
    const activityBody = await activityRes.json();
    expect(activityBody.activities.some((a: any) => a.type === 'UNREAD_NOTIFICATION')).toBe(false);

    // Other role notifications remain untouched
    const teacherListRes = await fetch('http://localhost:3000/api/notifications', {
      headers: teacherHeaders,
    });
    const teacherList = await teacherListRes.json();
    expect(teacherList.filter((n: any) => !n.isRead).length).toBe(3);
  });

  it('forwards 4xx client errors without masking and returns 204 when backend read-all succeeds in non-test mode', async () => {
    vi.stubEnv('MODE', 'development');
    server.close();
    const fetchSpy = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const reqUrl = typeof input === 'string' ? input : input instanceof Request ? input.url : input.toString();
      if (reqUrl.includes('/api/notifications/read-all')) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(
        new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });
    const prevFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    server.listen({ onUnhandledRequest: 'error' });

    try {
      const getErrRes = await fetch('http://localhost:3000/api/notifications', {
        headers: { Authorization: 'Bearer mock_student_token' },
      });
      expect(getErrRes.status).toBe(403);

      const patchOkRes = await fetch('http://localhost:3000/api/notifications/read-all', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer mock_student_token' },
      });
      expect(patchOkRes.status).toBe(204);
    } finally {
      vi.unstubAllEnvs();
      server.close();
      globalThis.fetch = prevFetch;
      server.listen({ onUnhandledRequest: 'error' });
    }
  });
});

describe('MSW Handlers - Student Assigned Teacher EmployeeNumber & 4xx Guard', () => {
  it('returns and syncs assignedTeacherEmployeeNumber across GET, POST assign, and DELETE unassign', async () => {
    const student1Res = await fetch('http://localhost:3000/api/students/1', {
      headers: { Authorization: 'Bearer mock_admin_token' },
    });
    expect(student1Res.status).toBe(200);
    const student1 = await student1Res.json();
    expect(student1.assignedTeacherId).toBe(2);
    expect(student1.assignedTeacherEmployeeNumber).toBe('EMP-00001');

    const teacher2Res = await fetch('http://localhost:3000/api/teachers/2', {
      headers: { Authorization: 'Bearer mock_admin_token' },
    });
    expect(teacher2Res.status).toBe(200);
    const teacher2 = await teacher2Res.json();
    expect(teacher2.assignedStudents.some((s: any) => s.id === '1' && s.assignedTeacherEmployeeNumber === 'EMP-00001')).toBe(true);

    const activeTeachersRes = await fetch('http://localhost:3000/api/teachers?status=ACTIVE', {
      headers: { Authorization: 'Bearer mock_head_councillor_token_wang' },
    });
    expect(activeTeachersRes.status).toBe(200);
    const activeTeachers = await activeTeachersRes.json();
    expect(activeTeachers.some((t: any) => t.id === 12 && t.employeeNumber === 'EMP-00002')).toBe(true);

    // Assign unassigned student 3 to teacher 12
    const assignRes = await fetch('http://localhost:3000/api/teachers/12/students', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock_head_councillor_token_wang',
      },
      body: JSON.stringify({ studentIds: [3] }),
    });
    expect(assignRes.status).toBe(200);

    const student3AfterAssign = await (
      await fetch('http://localhost:3000/api/students/3', {
        headers: { Authorization: 'Bearer mock_admin_token' },
      })
    ).json();
    expect(student3AfterAssign.assignedTeacherId).toBe(12);
    expect(student3AfterAssign.assignedTeacherName).toBe('李老师');
    expect(student3AfterAssign.assignedTeacherEmployeeNumber).toBe('EMP-00002');

    // Unassign student 3 from teacher 12
    const unassignRes = await fetch('http://localhost:3000/api/teachers/12/students/3', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock_admin_token' },
    });
    expect(unassignRes.status).toBe(200);

    const student3AfterUnassign = await (
      await fetch('http://localhost:3000/api/students/3', {
        headers: { Authorization: 'Bearer mock_admin_token' },
      })
    ).json();
    expect(student3AfterUnassign.assignedTeacherId).toBeNull();
    expect(student3AfterUnassign.assignedTeacherName).toBeNull();
    expect(student3AfterUnassign.assignedTeacherEmployeeNumber).toBeNull();
  }, 15000);

  it('forwards 4xx client errors from GET /api/students/:id instead of falling back to mock data', async () => {
    vi.stubEnv('MODE', 'development');
    server.close();
    const prevFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as unknown as typeof fetch;
    server.listen({ onUnhandledRequest: 'error' });

    try {
      const res = await fetch('http://localhost:3000/api/students/1', {
        headers: { Authorization: 'Bearer mock_student_token' },
      });
      expect(res.status).toBe(403);
    } finally {
      vi.unstubAllEnvs();
      server.close();
      globalThis.fetch = prevFetch;
      server.listen({ onUnhandledRequest: 'error' });
    }
  });
});

describe('MSW Handlers - Doctors (Medical Staff)', () => {
  it('returns doctors scoped to 中南大学湘雅医院 for trial_admin', async () => {
    const res = await fetch('http://localhost:3000/api/doctors', {
      headers: { Authorization: 'Bearer mock_trial_admin_token' },
    });
    expect(res.status).toBe(200);
    const doctors = await res.json();
    expect(Array.isArray(doctors)).toBe(true);
    const names = doctors.map((d: { name: string }) => d.name);
    expect(names).toContain('李医生');
    expect(names).toContain('王医生');
    expect(names).toContain('刘医生（待审核）');
    expect(doctors.every((d: { hospitalName: string | null }) => d.hospitalName === '中南大学湘雅医院')).toBe(true);
  });

  it('returns doctors for system admin and supports status and keyword filtering', async () => {
    const allRes = await fetch('http://localhost:3000/api/doctors', {
      headers: { Authorization: 'Bearer mock_admin_token' },
    });
    expect(allRes.status).toBe(200);
    const allDoctors = await allRes.json();
    expect(allDoctors.length).toBeGreaterThanOrEqual(3);

    const filteredRes = await fetch('http://localhost:3000/api/doctors?status=ACTIVE&keyword=李医生', {
      headers: { Authorization: 'Bearer mock_admin_token' },
    });
    expect(filteredRes.status).toBe(200);
    const filteredDoctors = await filteredRes.json();
    expect(filteredDoctors).toHaveLength(1);
    expect(filteredDoctors[0].name).toBe('李医生');
    expect(filteredDoctors[0].status).toBe('ACTIVE');
  });

  it('rejects unauthorized roles and unauthenticated requests with 403', async () => {
    const unauthorizedHeaders = [
      { Authorization: 'Bearer mock_teacher_token_zhang' },
      { Authorization: 'Bearer mock_head_councillor_token_wang' },
      { Authorization: 'Bearer mock_student_token_zhang' },
      { Authorization: 'Bearer mock_doctor_token_li' },
      undefined,
    ];

    for (const headers of unauthorizedHeaders) {
      const res = await fetch('http://localhost:3000/api/doctors', headers ? { headers } : undefined);
      expect(res.status).toBe(403);
    }
  });
});


