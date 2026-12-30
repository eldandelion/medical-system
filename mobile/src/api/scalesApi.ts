import { encodePathSegment, request, requestVoid } from './httpClient';
import type {
  AssessmentCatalogItem,
  ScaleAnswers,
  ScaleDetail,
  ScaleDraftDto,
  ScaleSubmissionDto,
  ScaleSummaryDto,
  SubmitScaleResponse,
} from './types/scales';

export const scalesApi = {
  getScales: () => request<ScaleSummaryDto[]>('/api/scales'),

  getScaleDetail: (code: string) =>
    request<ScaleDetail>(`/api/scales/${encodePathSegment(code)}`),

  submitScale: (code: string, answers: ScaleAnswers) =>
    request<SubmitScaleResponse>(`/api/scales/${encodePathSegment(code)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  getSubmission: (code: string, timepoint?: string | null) =>
    request<ScaleSubmissionDto>(
      timepoint
        ? `/api/scales/${encodePathSegment(code)}/submission?timepoint=${encodePathSegment(timepoint)}`
        : `/api/scales/${encodePathSegment(code)}/submission`
    ),

  getDraft: (code: string) =>
    request<ScaleDraftDto | null>(`/api/scales/${encodePathSegment(code)}/draft`),

  saveDraft: (code: string, data: { answers: ScaleAnswers; updatedAt: number }, keepalive?: boolean) =>
    requestVoid(`/api/scales/${encodePathSegment(code)}/draft`, {
      method: 'PUT',
      body: JSON.stringify(data),
      keepalive,
    }),

  deleteDraft: (code: string) =>
    requestVoid(`/api/scales/${encodePathSegment(code)}/draft`, {
      method: 'DELETE',
    }),

  getAssessmentCatalog: () => request<AssessmentCatalogItem[]>('/api/assessments/catalog'),

  assignAssessment: (studentId: number, batteryCode: string, dueDate?: string) =>
    request<{ assignedCount: number }>('/api/assessments/assign', {
      method: 'POST',
      body: JSON.stringify({
        studentId,
        batteryCodes: [batteryCode],
        dueDate: dueDate || undefined,
      }),
    }),
};
