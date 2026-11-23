import { NotificationDto } from '../../api/notifications';
import { mockDashboardActivities } from './dashboard';

export type MockNotificationRole =
  | 'student'
  | 'teacher'
  | 'head-councillor'
  | 'trial-admin'
  | 'doctor'
  | 'admin';

const buildInitialNotifications = (): Record<MockNotificationRole, NotificationDto[]> => ({
  student: [
    {
      id: 101,
      userId: 10,
      messageCode: 'ASSESSMENT_ASSIGNED_STUDENT',
      payload: { batteryCode: 'phq_9', assignerName: '艾米丽·沃森' },
      actionType: 'VIEW_RECORDS',
      actionTargetId: 1,
      isRead: false,
      createdAt: '2026-11-23T09:30:00Z',
      isActionAvailable: true,
    },
    {
      id: 102,
      userId: 10,
      messageCode: 'REFERRAL_STATUS_CHANGED',
      payload: { referralId: 1, status: 'WAITING_FOR_SCHEDULING' },
      actionType: 'VIEW_REFERRAL',
      actionTargetId: 1,
      isRead: false,
      createdAt: '2026-11-23T08:45:00Z',
      isActionAvailable: true,
    },
    {
      id: 103,
      userId: 10,
      messageCode: 'APPOINTMENT_SCHEDULED',
      payload: { referralId: 1, hospitalName: '中南大学湘雅二医院' },
      actionType: 'NONE',
      isRead: false,
      createdAt: '2026-11-23T08:00:00Z',
      isActionAvailable: false,
    },
  ],
  teacher: [
    {
      id: 201,
      userId: 2,
      messageCode: 'ASSESSMENT_HIGH_RISK_ALERT_TEACHER',
      payload: {
        studentId: 1,
        studentNumber: '2021001',
        studentName: '张伟',
        crisisFlags: '自杀倾向',
        riskFlags: ['SUICIDAL_IDEATION'],
        riskStatus: 'HIGH',
      },
      actionType: 'VIEW_STUDENT',
      actionTargetId: 1,
      isRead: false,
      createdAt: '2026-11-23T10:00:00Z',
      isActionAvailable: true,
      canCreateReferral: true,
    },
    {
      id: 202,
      userId: 2,
      messageCode: 'REFERRAL_CREATED_FOR_STUDENT_TEACHER',
      payload: { referralId: 2, studentName: '李娜', initiatorName: '张老师' },
      actionType: 'VIEW_REFERRAL',
      actionTargetId: 2,
      isRead: false,
      createdAt: '2026-11-23T09:15:00Z',
      isActionAvailable: true,
    },
    {
      id: 203,
      userId: 2,
      messageCode: 'STUDENT_ASSIGNED_TEACHER',
      payload: {
        studentId: '1',
        studentName: '张伟',
        studentNumber: '2021001',
        assignerName: '王主任',
      },
      actionType: 'VIEW_STUDENT',
      actionTargetId: 1,
      isRead: false,
      createdAt: '2026-11-23T08:20:00Z',
      isActionAvailable: true,
    },
  ],
  'head-councillor': [
    {
      id: 301,
      userId: 3,
      messageCode: 'ASSESSMENT_HIGH_RISK_ALERT_HC',
      payload: {
        studentId: 1,
        studentNumber: '2021001',
        studentName: '张伟',
        crisisFlags: '高危预警',
        riskFlags: ['SUICIDAL_IDEATION'],
        riskStatus: 'HIGH',
      },
      actionType: 'VIEW_STUDENT',
      actionTargetId: 1,
      isRead: false,
      createdAt: '2026-11-23T09:50:00Z',
      isActionAvailable: true,
      canCreateReferral: true,
    },
    {
      id: 302,
      userId: 3,
      messageCode: 'REFERRAL_REQUIRES_REVIEW_HC',
      payload: { referralId: 4, studentName: '陈思宇', initiatorName: '李老师' },
      actionType: 'REVIEW_REFERRAL',
      actionTargetId: 4,
      isRead: false,
      createdAt: '2026-11-23T08:30:00Z',
      isActionAvailable: true,
    },
  ],
  'trial-admin': [
    {
      id: 401,
      userId: 4,
      messageCode: 'REFERRAL_NEEDS_TRIAGE_ADMIN',
      payload: { referralId: 5, studentName: '孙七' },
      actionType: 'ASSIGN_DOCTOR',
      actionTargetId: 5,
      isRead: false,
      createdAt: '2026-11-23T09:40:00Z',
      isActionAvailable: true,
    },
    {
      id: 402,
      userId: 4,
      messageCode: 'REFERRAL_STATUS_CHANGED',
      payload: { referralId: 5, status: 'AWAITING_TRIAGE' },
      actionType: 'VIEW_REFERRAL',
      actionTargetId: 5,
      isRead: false,
      createdAt: '2026-11-23T08:10:00Z',
      isActionAvailable: true,
    },
  ],
  doctor: [
    {
      id: 501,
      userId: 5,
      messageCode: 'REFERRAL_DOCTOR_ASSIGNED_DOCTOR',
      payload: { referralId: 6, studentName: '周八' },
      actionType: 'CREATE_APPOINTMENT',
      actionTargetId: 6,
      isRead: false,
      createdAt: '2026-11-23T09:20:00Z',
      isActionAvailable: true,
    },
    {
      id: 502,
      userId: 5,
      messageCode: 'EVALUATION_COMPLETED',
      payload: { referralId: 6, studentName: '周八' },
      actionType: 'VIEW_REFERRAL',
      actionTargetId: 6,
      isRead: false,
      createdAt: '2026-11-23T07:50:00Z',
      isActionAvailable: true,
    },
  ],
  admin: [
    {
      id: 601,
      userId: 1,
      messageCode: 'REFERRAL_INITIATED',
      payload: { referralId: 1, studentName: '张伟' },
      actionType: 'NONE',
      isRead: false,
      createdAt: '2026-11-23T09:05:00Z',
      isActionAvailable: false,
    },
  ],
});

const initialActivitiesSnapshot = Object.fromEntries(
  Object.entries(mockDashboardActivities).map(([role, feed]) => [
    role,
    feed.activities.map((item) => ({ ...item })),
  ])
);

export const mockNotificationsByRole: Record<MockNotificationRole, NotificationDto[]> =
  buildInitialNotifications();

export const resetMockNotifications = () => {
  const fresh = buildInitialNotifications();
  (Object.keys(fresh) as MockNotificationRole[]).forEach((role) => {
    mockNotificationsByRole[role] = fresh[role];
  });
  Object.entries(initialActivitiesSnapshot).forEach(([role, items]) => {
    if (mockDashboardActivities[role]) {
      mockDashboardActivities[role].activities = items.map((item) => ({ ...item }));
    }
  });
};
