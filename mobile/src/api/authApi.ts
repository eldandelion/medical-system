import { request } from './httpClient';
import type {
  AuthResponse,
  CheckAvailabilityResponse,
  LoginRequest,
  RegisterRequest,
  SendCodeResponse,
  StaffStudentDto,
  StudentDto,
  StudentProfileDto,
  UserProfileDto,
} from './types/auth';

export const authApi = {
  register: (data: RegisterRequest) =>
    request<AuthResponse>('/api/auth/student-register', {
      method: 'POST',
      body: JSON.stringify(data),
      skipAuth: true,
    }),

  login: (data: LoginRequest) => {
    const id = data.identifier || data.studentNumber || '';
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: id,
        studentNumber: id,
        password: data.password || '',
      }),
      skipAuth: true,
    });
  },

  loginWithSms: (phone: string, code: string) =>
    request<AuthResponse>('/api/auth/login-sms', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
      skipAuth: true,
    }),

  sendCode: (phone: string, purpose: 'REGISTRATION' | 'LOGIN' = 'REGISTRATION', studentNumber?: string) =>
    request<SendCodeResponse>('/api/auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ phone, purpose, studentNumber: studentNumber || undefined }),
      skipAuth: true,
    }),

  checkAvailability: (studentNumber?: string, phone?: string) =>
    request<CheckAvailabilityResponse>(
      `/api/auth/check-availability?${new URLSearchParams({
        ...(studentNumber ? { studentNumber } : {}),
        ...(phone ? { phone } : {}),
      }).toString()}`,
      { skipAuth: true }
    ),

  verifyCode: (phone: string, code: string, purpose: 'REGISTRATION' | 'LOGIN' = 'REGISTRATION') =>
    request<{ valid: boolean }>('/api/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ phone, code, purpose }),
      skipAuth: true,
    }),

  getMe: () => request<StudentDto>('/api/auth/me'),

  getMyProfile: () => request<StudentProfileDto>('/api/students/me/profile'),

  getUserProfile: () => request<UserProfileDto>('/api/user/profile'),

  getStaffStudents: () => request<StaffStudentDto[]>('/api/students'),
};
