import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MistFeedbackAuditAndExportView } from './MistFeedbackAuditAndExportView';
import { SnackbarProvider } from '../../contexts/SnackbarContext';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'trial-admin', token: 'mock_audit_token' },
    setRole: vi.fn(),
    loginWithSession: vi.fn(),
  }),
}));

describe('MistFeedbackAuditAndExportView', () => {
  let queryClient: QueryClient;

  const renderView = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <MistFeedbackAuditAndExportView />
        </SnackbarProvider>
      </QueryClientProvider>
    );

  const mockSessions = [
    {
      sessionId: 101,
      studyCode: 'SUB-MIST-001',
      aliasDisplay: '受试者 M01',
      trialDay: 3,
      practiceNumber: 1,
      sessionDate: '2026-12-08',
      scenarioTitle: '向任课老师请教课后问题',
      state: 'COMPLETED',
      transcript: [
        {
          turnNumber: 1,
          userText: '老师您好，刚才课堂上的例题推导我有一处不太理解，方便请教一下吗？',
          npcText: '当然可以，你说说具体是哪一步卡住了？',
          userStrategy: '礼貌开场并说明来意',
          strategySort: 'OPENING',
          botEmotion: 'FRIENDLY',
          promptVersion: 'v1',
          presetOptionId: null,
          timestamp: '2026-12-08T09:10:00',
        },
      ],
      coachingHistory: [
        {
          turnNumber: 1,
          currentStage: 1,
          score: 4,
          goalContent: '清晰表达请教意愿并限定具体问题',
          strategyName: '礼貌开场 + 具体提问',
          strategyDescription: '先致意再提出具体问题能显著降低沟通阻力。',
          exampleSentence: '老师您好，请问第3页推导中的假设条件是怎么来的？',
          checklist: ['礼貌问候', '说明具体章节或问题'],
          fixedPrompt: null,
          requestedAt: '2026-12-08T09:09:30',
        },
      ],
      report: {
        overallScore: 86,
        summary: '沟通主动且表达清晰，能够根据对方反馈继续推进对话。',
      },
      audits: [],
    },
  ];

  const mockResultsResponse = {
    studyCode: 'SUB-MIST-001',
    students: [
      {
        studentId: 1,
        studyCode: 'SUB-MIST-001',
        trialArm: 'MIST',
        startDate: '2026-12-06',
        active: true,
        assignedCount: 3,
        completedCount: 2,
        avoidanceRate: 0.5,
        avoidedOpportunityDays: 1,
        opportunityAnsweredDays: 2,
        noOpportunityDays: 1,
        missedDays: 1,
        logs: [
          {
            id: 1,
            studentId: 1,
            trialDay: 1,
            logDate: '2026-12-06',
            trialArm: 'MIST',
            status: 'COMPLETED',
            measureVersion: 'PROTOCOL_20261207_v1',
            q1MoodScore: 6,
            q2HadOpportunity: true,
            q3Avoided: false,
            q4TensionScore: 4,
            answeredAt: '2026-12-06T21:10:00',
          },
          {
            id: 2,
            studentId: 1,
            trialDay: 2,
            logDate: '2026-12-07',
            trialArm: 'MIST',
            status: 'COMPLETED',
            measureVersion: 'PROTOCOL_20261207_v1',
            q1MoodScore: 7,
            q2HadOpportunity: true,
            q3Avoided: true,
            q4TensionScore: 6,
            answeredAt: '2026-12-07T20:45:00',
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
    queryClient.clear();
  });

  it('inspects MIST session transcript/coaching/report and submits audit with auth header', async () => {
    let auditPayload: Record<string, unknown> | null = null;
    let auditAuthHeader: string | null = null;
    let sessionsFetchCount = 0;

    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);

      if (url.endsWith('/api/research/trial/feedback-audits/sessions')) {
        sessionsFetchCount += 1;
        expect(headers.get('Authorization')).toBe('Bearer mock_audit_token');
        return new Response(JSON.stringify(mockSessions), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/api/research/trial/feedback-audits') && init?.method === 'POST') {
        auditAuthHeader = headers.get('Authorization');
        auditPayload = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            audit: {
              id: 77,
              practiceSessionId: 101,
              studyCode: 'SUB-MIST-001',
              auditorStaffId: 4,
              turnNumber: null,
              coachingAccurate: true,
              toneAppropriate: true,
              reportAccurate: false,
              issueCategory: 'REPORT_INACCURATE',
              note: '报告遗漏第二轮追问',
              auditedAt: '2026-12-15T10:15:00Z',
            },
            metrics: {
              totalAudits: 1,
              coachingAccurateRate: 1,
              toneAppropriateRate: 1,
              reportAccurateRate: 0,
              coachingAgreementRate: null,
              toneAgreementRate: null,
              reportAgreementRate: null,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({}), { status: 404 });
    });

    const { container } = renderView();

    await waitFor(() => {
      expect(screen.getAllByText('向任课老师请教课后问题').length).toBeGreaterThan(0);
    });

    expect(
      screen.getByText('老师您好，刚才课堂上的例题推导我有一处不太理解，方便请教一下吗？')
    ).toBeDefined();
    expect(screen.getByText('先致意再提出具体问题能显著降低沟通阻力。')).toBeDefined();
    expect(screen.getByText('沟通主动且表达清晰，能够根据对方反馈继续推进对话。')).toBeDefined();

    const coachingCb = container.querySelector('[data-testid="audit-coaching-accurate"]') as HTMLElement & {
      checked?: boolean;
    };
    const toneCb = container.querySelector('[data-testid="audit-tone-appropriate"]') as HTMLElement & {
      checked?: boolean;
    };
    const issueSelect = container.querySelector('[data-testid="audit-issue-category"]') as HTMLElement & {
      value?: string;
    };
    const noteField = container.querySelector('[data-testid="audit-note-input"]') as HTMLElement & {
      value?: string;
    };

    coachingCb.checked = true;
    fireEvent(coachingCb, new Event('change', { bubbles: true }));
    toneCb.checked = true;
    fireEvent(toneCb, new Event('change', { bubbles: true }));
    issueSelect.value = 'REPORT_INACCURATE';
    fireEvent(issueSelect, new Event('change', { bubbles: true }));
    noteField.value = '报告遗漏第二轮追问';
    fireEvent(noteField, new Event('input', { bubbles: true }));

    fireEvent.click(screen.getByText('提交审核'));

    await waitFor(() => {
      expect(auditAuthHeader).toBe('Bearer mock_audit_token');
      expect(auditPayload).toEqual({
        practiceSessionId: 101,
        turnNumber: null,
        coachingAccurate: true,
        toneAppropriate: true,
        reportAccurate: false,
        issueCategory: 'REPORT_INACCURATE',
        note: '报告遗漏第二轮追问',
      });
    });

    await waitFor(() => {
      expect(sessionsFetchCount).toBeGreaterThanOrEqual(2);
      expect(screen.getByTestId('mist-audit-metrics').textContent).toContain('累计审核：1');
    });
  });

  it('looks up 4-item PROTOCOL_20261207_v1 daily logs by studyCode', async () => {
    let requestedResultsUrl = '';
    let resultsAuthHeader: string | null = null;

    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);

      if (url.endsWith('/api/research/trial/feedback-audits/sessions')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/research/trial/results')) {
        requestedResultsUrl = url;
        resultsAuthHeader = headers.get('Authorization');
        return new Response(JSON.stringify(mockResultsResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({}), { status: 404 });
    });

    const { container } = renderView();

    const lookupField = container.querySelector('[data-testid="study-code-lookup-input"]') as HTMLElement & {
      value?: string;
    };
    expect(lookupField).not.toBeNull();
    lookupField.value = 'SUB-MIST-001';
    fireEvent(lookupField, new Event('input', { bubbles: true }));

    fireEvent.click(screen.getByText('查询纵向记录'));

    await waitFor(() => {
      expect(requestedResultsUrl).toContain('/api/research/trial/results?studyCode=SUB-MIST-001');
      expect(resultsAuthHeader).toBe('Bearer mock_audit_token');
    });

    await waitFor(() => {
      expect(screen.getByTestId('metric-avoidance-rate').textContent).toContain('50%');
      expect(screen.getByTestId('metric-no-opportunity-days').textContent).toContain('1 天');
      expect(screen.getByTestId('metric-missed-days').textContent).toContain('1 天');
      expect(screen.getByTestId('daily-grid-day-1').textContent).toContain('6');
      expect(screen.getByTestId('daily-grid-day-2').textContent).toContain('7');
      expect(screen.getByTestId('daily-grid-day-7')).toBeDefined();
    });
  });

  it('triggers authenticated JSON and CSV Blob downloads', async () => {
    const authHeadersSeen: Record<string, string | null> = {};
    const downloadedFiles: string[] = [];

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName);
      if (tagName.toLowerCase() === 'a') {
        vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => {
          downloadedFiles.push((el as HTMLAnchorElement).download);
        });
      }
      return el;
    });

    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);

      if (url.endsWith('/api/research/trial/feedback-audits/sessions')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/research/trial/export?format=json')) {
        authHeadersSeen.json = headers.get('Authorization');
        return new Response(
          JSON.stringify({
            generatedAt: '2026-12-15T10:00:00Z',
            totalRows: 1,
            cohortRaterAgreementRate: 1.0,
            rows: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/research/trial/export?format=csv')) {
        authHeadersSeen.csv = headers.get('Authorization');
        return new Response('studyCode,trialArm\nSUB-MIST-001,MIST', {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8' },
        });
      }

      return new Response(JSON.stringify({}), { status: 404 });
    });

    renderView();

    fireEvent.click(screen.getByText('导出匿名 JSON'));
    await waitFor(() => {
      expect(authHeadersSeen.json).toBe('Bearer mock_audit_token');
      expect(downloadedFiles).toContain('mist_rct_anonymized_export.json');
    });

    fireEvent.click(screen.getByText('导出匿名 CSV'));
    await waitFor(() => {
      expect(authHeadersSeen.csv).toBe('Bearer mock_audit_token');
      expect(downloadedFiles).toContain('mist_rct_anonymized_export.csv');
    });

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(2);
    expect(revokeObjectUrlSpy).toHaveBeenCalledTimes(2);
  });
});
