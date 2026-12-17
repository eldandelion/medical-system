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

  it('renders blind dialogue without studyCode or arm/timepoint labels and submits blind rating', async () => {
    let queueFetchCount = 0;
    let postedBody: Record<string, unknown> | null = null;
    let postedAuthHeader: string | null = null;
    let postedUrl = '';

    const queueBefore = [
      {
        taskId: 501,
        blindToken: 'BLIND-TK-001',
        scenarioTitle: '课堂小组讨论邀请',
        scenarioPrompt: '同学邀请你加入专业课小组讨论，但你担心发言冷场，请回复对方。',
        turn1UserText: '谢谢邀请，我也正想找一个小组，平时你们一般什么时候讨论？',
        turn1NpcReply: '我们通常周三晚自习后在图书馆三楼讨论，你能来吗？',
        turn2UserText: '周三晚上我有空，可以一起，到时候我先把资料看一下。',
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
          note: '表达清晰，能够确认周三时间',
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
            note: '表达清晰，能够确认周三时间',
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

    expect(screen.getAllByText('课堂小组讨论邀请').length).toBeGreaterThan(0);
    expect(screen.getByText('同学邀请你加入专业课小组讨论，但你担心发言冷场，请回复对方。')).toBeDefined();
    expect(screen.getByText('谢谢邀请，我也正想找一个小组，平时你们一般什么时候讨论？')).toBeDefined();
    expect(screen.getByText('我们通常周三晚自习后在图书馆三楼讨论，你能来吗？')).toBeDefined();
    expect(screen.getByText('周三晚上我有空，可以一起，到时候我先把资料看一下。')).toBeDefined();
    expect(screen.getByText('1/2')).toBeDefined();

    // Strict blinding verification: never renders studyCode or arm/timepoint tokens
    const textContent = container.textContent ?? '';
    expect(textContent).not.toContain('studyCode');
    expect(textContent).not.toContain('SUB-');
    expect(textContent).not.toContain('MIST');
    expect(textContent).not.toContain('CONTROL');
    expect(textContent).not.toContain('BASELINE');
    expect(textContent).not.toContain('ENDPOINT');

    // Adjust sliders for Criterion 1 (2) and Criterion 2 (1) -> Total 3/4
    const slider1 = container.querySelector('[data-testid="criterion1-slider"]') as HTMLElement & {
      value?: number;
    };
    const slider2 = container.querySelector('[data-testid="criterion2-slider"]') as HTMLElement & {
      value?: number;
    };
    expect(slider1).not.toBeNull();
    expect(slider2).not.toBeNull();

    slider1.value = 2;
    fireEvent(slider1, new Event('input', { bubbles: true }));
    slider2.value = 1;
    fireEvent(slider2, new Event('change', { bubbles: true }));

    await waitFor(() => {
      expect(screen.getByTestId('blind-total-score').textContent).toContain('3 / 4');
    });

    const noteField = container.querySelector('[data-testid="blind-rating-note"]') as HTMLElement & {
      value?: string;
    };
    expect(noteField).not.toBeNull();
    noteField.value = '表达清晰，能够确认周三时间';
    fireEvent(noteField, new Event('input', { bubbles: true }));

    const submitButton = screen.getByText('提交盲评');
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(postedUrl).toContain('/api/research/trial/ratings/BLIND-TK-001');
      expect(postedAuthHeader).toBe('Bearer mock_rater_token');
      expect(postedBody).toEqual({
        criterion1Score: 2,
        criterion2Score: 1,
        note: '表达清晰，能够确认周三时间',
      });
    });

    // Queue invalidated and agreement feedback displayed
    await waitFor(() => {
      expect(queueFetchCount).toBeGreaterThanOrEqual(2);
      const feedback = screen.getByTestId('blind-agreement-feedback');
      expect(feedback.textContent).toContain('双人均值：3.5');
      expect(feedback.textContent).toContain('±1分一致性：一致');
      expect(screen.getByText('2/2')).toBeDefined();
    });
  });
});
