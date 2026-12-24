import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BlindBehavioralRatingView } from './BlindBehavioralRatingView';
import { SnackbarProvider } from '../../contexts/SnackbarContext';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { role: 'trial-admin', token: 'mock_rater_token' },
    setRole: vi.fn(),
    loginWithSession: vi.fn(),
  }),
}));

describe('BlindBehavioralRatingView', () => {
  let queryClient: QueryClient;

  const renderView = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <BlindBehavioralRatingView />
        </SnackbarProvider>
      </QueryClientProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
  });

  it('defaults scores to null, shows missing total until both criteria are rated, uses filter chips with deselect, and hides PII/arm/timepoint/order', async () => {
    let queueFetchCount = 0;
    let postedBody: Record<string, unknown> | null = null;
    let postedAuthHeader: string | null = null;
    let postedUrl = '';

    const queueBefore = [
      {
        blindToken: 'BLIND-TK-001',
        scenarioTitle: '借展示架沟通',
        scenarioPrompt: '你希望向另一个社团借展示架，用于周五下午的活动。请给对方负责人发一条消息。',
        turn1UserText: '请问周五下午能借一下展示架吗？',
        turn1NpcReply: '我们周五也要用，下午三点前肯定借不了。',
        secondPrompt: '看到这条回复后，你会怎么接着说？',
        turn2UserText: '明白你们周五也要用，那下午三点后方便借吗？',
        rubric: {
          totalMax: 4,
          criteria: [
            {
              id: 'criterion1',
              name: '第 1 轮请求表达',
              maxScore: 2,
              levels: [
                { score: 2, label: '请求具体并询问可行性或提出可调条件' },
                { score: 0, label: '未提出明确请求或仅下命令' },
                { score: 1, label: '提出具体需要但未留选择空间' },
              ],
            },
            {
              id: 'criterion2',
              name: '第 2 轮限制回应与协商',
              maxScore: 2,
              levels: [
                { score: 0, label: '忽略限制、重复要求或指责' },
                { score: 2, label: '回应限制并协商可行的替代时间或办法' },
                { score: 1, label: '承认限制但未提出下一步' },
              ],
            },
          ],
        },
        ratingsCount: 1,
        myRating: null,
      },
    ];

    const queueAfter = [
      {
        ...queueBefore[0],
        ratingsCount: 2,
        myRating: {
          ratingId: 9001,
          raterSlot: 2,
          criterion1Score: 2,
          criterion2Score: 1,
          totalScore: 3,
          note: '表达清晰，能够协商时间',
          ratedAt: '2026-12-15T10:05:00Z',
        },
      },
    ];

    global.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);

      if (url.endsWith('/api/research/trial/ratings/queue')) {
        queueFetchCount += 1;
        expect(headers.get('Authorization')).toBe('Bearer mock_rater_token');
        return new Response(
          JSON.stringify(queueFetchCount === 1 ? queueBefore : queueAfter),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('/api/research/trial/ratings/BLIND-TK-001') && init?.method === 'POST') {
        postedUrl = url;
        postedAuthHeader = headers.get('Authorization');
        postedBody = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            ratingId: 9001,
            blindToken: 'BLIND-TK-001',
            raterSlot: 2,
            criterion1Score: 2,
            criterion2Score: 1,
            totalScore: 3,
            note: '表达清晰，能够协商时间',
            ratedAt: '2026-12-15T10:05:00Z',
            ratingsCount: 2,
            exactMatch: false,
            withinOnePoint: true,
            meanScore: 3.5,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({}), { status: 404 });
    });

    const { container } = renderView();

    await waitFor(() => {
      expect(screen.getAllByText('BLIND-TK-001').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('借展示架沟通').length).toBeGreaterThan(0);
    expect(screen.getByText('我们周五也要用，下午三点前肯定借不了。')).toBeDefined();
    expect(screen.getByText('看到这条回复后，你会怎么接着说？')).toBeDefined();
    expect(screen.getByText('明白你们周五也要用，那下午三点后方便借吗？')).toBeDefined();
    expect(screen.getByText('1/2')).toBeDefined();

    // Strict blinding verification: never renders student PII, arm, timepoint, or transferOrder
    const textContent = container.textContent ?? '';
    expect(textContent).not.toContain('studyCode');
    expect(textContent).not.toContain('studentId');
    expect(textContent).not.toContain('aliasDisplay');
    expect(textContent).not.toContain('transferOrder');
    expect(textContent).not.toContain('SUB-');
    expect(textContent).not.toContain('MIST');
    expect(textContent).not.toContain('CONTROL');
    expect(textContent).not.toContain('BASELINE');
    expect(textContent).not.toContain('ENDPOINT');

    // Default scores MUST be null -> missing total label (never 0 / 4)
    expect(screen.getByTestId('blind-total-score').textContent).toBe('总分：缺失（需两项均评分）');
    expect(screen.queryByTestId('criterion1-slider')).toBeNull();
    expect(screen.queryByTestId('criterion2-slider')).toBeNull();

    // Select criterion 1 = 2 using md-filter-chip
    const c1Chip2 = container.querySelector('md-filter-chip[data-testid="criterion1-chip-2"]') as HTMLElement;
    const c2Chip1 = container.querySelector('md-filter-chip[data-testid="criterion2-chip-1"]') as HTMLElement;
    expect(c1Chip2).not.toBeNull();
    expect(c2Chip1).not.toBeNull();

    fireEvent.click(c1Chip2);

    // Partial rating (c1=2, c2=null) MUST still show missing total
    await waitFor(() => {
      expect(screen.getByTestId('blind-total-score').textContent).toBe('总分：缺失（需两项均评分）');
    });

    // Re-clicking selected chip deselects to null
    fireEvent.click(c1Chip2);
    expect(c1Chip2.hasAttribute('selected')).toBe(false);

    // Select both: c1=2 and c2=1 -> total 3 / 4
    fireEvent.click(c1Chip2);
    fireEvent.click(c2Chip1);

    await waitFor(() => {
      expect(screen.getByTestId('blind-total-score').textContent).toContain('3 / 4');
    });

    const noteField = container.querySelector('[data-testid="blind-rating-note"]') as HTMLElement & {
      value?: string;
    };
    expect(noteField).not.toBeNull();
    noteField.value = '表达清晰，能够协商时间';
    fireEvent(noteField, new Event('input', { bubbles: true }));

    const submitButton = screen.getByText('提交盲评');
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(postedUrl).toContain('/api/research/trial/ratings/BLIND-TK-001');
      expect(postedAuthHeader).toBe('Bearer mock_rater_token');
      expect(postedBody).toEqual({
        criterion1Score: 2,
        criterion2Score: 1,
        note: '表达清晰，能够协商时间',
      });
    });

    // Queue invalidated, agreement feedback displayed, and re-submission disabled (read-only)
    await waitFor(() => {
      expect(queueFetchCount).toBeGreaterThanOrEqual(2);
      const feedback = screen.getByTestId('blind-agreement-feedback');
      expect(feedback.textContent).toContain('双人均值：3.5');
      expect(feedback.textContent).toContain('±1分一致性：一致');
      expect(screen.getByText('2/2')).toBeDefined();
      expect(screen.getByTestId('blind-rating-readonly-badge').textContent).toContain('已提交盲评');
      expect(screen.queryByText('更新盲评')).toBeNull();
    });
  });
});
