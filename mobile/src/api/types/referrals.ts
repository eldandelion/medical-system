export type ReferralType = 'INITIAL' | 'FOLLOW_UP' | 'EMERGENCY';

export type ReferralStatus =
  | 'DRAFT'
  | 'AWAITING_APPROVAL'
  | 'AWAITING_REVIEW'
  | 'AWAITING_TRIAGE'
  | 'WAITING_FOR_SCHEDULING'
  | 'WAITING_FOR_APPOINTMENT'
  | 'AWAITING_FEEDBACK_APPROVAL'
  | 'NEEDS_REASSIGNMENT'
  | 'REJECTED'
  | 'RECALLED'
  | 'CLOSED'
  | 'ERROR'
  | 'PENDING';

export type RiskStatus = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ReferredByDto {
  name: string;
}

export interface ReferralDto {
  id: string;
  studentId: number;
  studentName: string;
  studentNumber: string;
  type: ReferralType;
  date: string; // ISO-8601 LocalDateTime
  title: string;
  description: string;
  riskLevel: RiskStatus;
  status: ReferralStatus;
  referredBy: ReferredByDto;
  availableActions: string[];
}

export interface ReferralStudentDemographicsDto {
  studentId: string;
  school: string;
  grade: string;
  phone: string;
  age?: number | null;
  gender?: string | null;
}

export interface TriageInfoDto {
  isFirstVisit: boolean;
  isMedicated: boolean;
  priorTherapy: string;
  scidDiagnosis?: string | null;
  fullDescription: string;
}

export interface RiskAssessmentDto {
  ideation: boolean;
  attempt: boolean;
  selfHarm: boolean;
  notes?: string | null;
}

export interface AttachmentDto {
  name: string;
  size: string;
  fileId?: number | null;
}

export interface FeedbackDto {
  summary: string;
  followUp: string;
  attachments: AttachmentDto[];
}

export interface ReferralDetailsDto {
  baseInfo: ReferralDto;
  studentDemographics: ReferralStudentDemographicsDto;
  triageInfo: TriageInfoDto;
  riskAssessment: RiskAssessmentDto;
  feedback?: FeedbackDto | null;
  attachments: AttachmentDto[];
}

export interface DestinationDto {
  hospital: string;
  department: string;
  doctor: string;
  admin: string;
  transferDate?: string | null;
  appointmentTime?: string | null;
}

export interface ReferralStepDto {
  id: string;
  type: string; // INITIATION, REVIEW, TRIAGE, SCHEDULING, EVALUATION, FEEDBACK
  time: string;
  status: string; // COMPLETED, ACTIVE, PENDING, ISSUE
  reason?: string | null;
}

export interface ReferralTrackingDto {
  destination?: DestinationDto | null;
  steps?: ReferralStepDto[] | null;
}
