export interface StudentDto {
  studentNumber: string;
  fullName: string;
  phone: string;
  registeredAt: string;
}

export interface AuthStudentPayload extends Partial<StudentDto> {
  createdAt?: string;
  registeredAt?: string;
}

export interface AuthResponse {
  token: string;
  studentNumber?: string;
  fullName?: string;
  phone?: string;
  student?: AuthStudentPayload;
  role?: 'STUDENT' | 'TEACHER' | 'DOCTOR' | 'HEAD_COUNSELLOR' | 'ADMIN' | string;
  name?: string;
  userId?: number;
}

export interface RegisterRequest {
  studentNumber: string;
  fullName: string;
  phone: string;
  password?: string;
  verificationCode?: string;
}

export interface CheckAvailabilityResponse {
  studentNumberAvailable: boolean;
  phoneAvailable: boolean;
  message?: string;
}

export interface LoginRequest {
  identifier?: string;
  studentNumber?: string;
  password?: string;
}

export interface SendCodeResponse {
  phone: string;
  devCode?: string;
  expiresInSeconds: number;
}

export interface StudentDemographicsDto {
  isSubmitted: boolean;
  gender?: string | null;
  ethnicity?: string | null;
  major?: string | null;
  birthday?: string | null;
  idCardNumber?: string | null;
  email?: string | null;
  homeAddress?: string | null;
  emergencyContact?: string | null;
  emergencyPhone?: string | null;
  completedAt?: string | null;
}

export interface StaffContactDto {
  name: string;
  phone?: string | null;
  email?: string | null;
}

export interface StudentProfileDto {
  studentNumber: string;
  fullName: string;
  phone: string;
  registeredAt: string;
  isDemographicsSubmitted: boolean;
  demographics: StudentDemographicsDto;
  headCounsellor?: StaffContactDto | null;
  assignedTeacher?: StaffContactDto | null;
}

export interface StaffProfileDetailsDto {
  employeeNumber: string;
  organization?: string | null;
  department?: string | null;
  title?: string | null;
  contactNumber?: string | null;
}

export interface UserProfileDto {
  id: number;
  name: string;
  role: string;
  email: string;
  avatarInitial?: string | null;
  avatarBg?: string | null;
  passwordLastChanged?: string | null;
  staffProfile?: StaffProfileDetailsDto | null;
}

export interface StaffStudentDto {
  id: string;
  studentNumber?: string;
  name: string;
  major: string;
  riskLevel?: 'HIGH' | 'MEDIUM' | 'LOW';
}
