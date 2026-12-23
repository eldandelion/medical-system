import * as React from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrialProgressAndSupportView } from './TrialProgressAndSupportView';
import { SnackbarProvider } from '../../contexts/SnackbarContext';
import * as trialApi from '../../api/trial';
import type { TrialHelpRequestDto, TrialProgressRow } from '../../api/trial';

const mockUseAuth = vi.fn();
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../api/trial', async () => {
  const actual = await vi.importActual<typeof import('../../api/trial')>('../../api/trial');
  return {
    ...actual,
    getTrialProgress: vi.fn(),
    getTrialHelpRequests: vi.fn(),
    createManualPracticeLog: vi.fn(),
    resolveTrialHelpRequest: vi.fn(),
    createSupportLog: vi.fn(),
  };
});

function setMdValue(el: HTMLElement, value: string, eventType: 'input' | 'change' = 'input') {
  (el as HTMLInputElement).value = value;
  fireEvent(el, new Event(eventType, { bubbles: true, cancelable: true }));
}

function setMdCheckbox(el: HTMLElement, checked: boolean) {
  (el as HTMLInputElement).checked = checked;
  fireEvent(el, new Event('change', { bubbles: true, cancelable: true }));
}

describe('TrialProgressAndSupportView', () => {
  let queryClient: QueryClient;

  const mockProgressRows: TrialProgressRow[] = [
    {
      studyCode: 'TRIAL-001',
      aliasDisplay: '晨曦代号',
      practicesCompleted: 2,
      totalActiveMinutes: 18,
      totalSupportMinutes: 15,
      flags: {
        hadTechnicalIssue: true,
        extraSupportLogged: true,
      },
      totalIssueSeconds: 45,
      totalEffectiveTurns: 12,
      totalRepracticeCount: 1,
    },
    {
      studyCode: 'TRIAL-002',
      aliasDisplay: '松风代号',
      practicesCompleted: 3,
      totalActiveMinutes: 25,
      totalSupportMinutes: 0,
      flags: {
        hadTechnicalIssue: false,
        extraSupportLogged: false,
      },
      totalIssueSeconds: 0,
      totalEffectiveTurns: null,
      totalRepracticeCount: null,
    },
  ];

  const mockHelpRequests: TrialHelpRequestDto[] = [
    {
      id: 101,
      studyCode: 'TRIAL-001',
      aliasDisplay: '晨曦代号',
      trialDay: 2,
      sessionId: 5001,
      category: 'TECHNICAL',
      description: '语音输入中途无响应，持续约45秒',
      status: 'OPEN',
      handlingOutcome: null,
      responseMinutes: null,
      handledByStaffId: null,
      createdAt: '2026-12-03T10:15:00Z',
      resolvedAt: null,
    },
    {
      id: 102,
      studyCode: 'TRIAL-002',
      aliasDisplay: '松风代号',
      trialDay: 4,
      sessionId: 5002,
      category: 'PROFESSIONAL',
      description: '对练习反馈步骤有疑问',
      status: 'RESOLVED',
      handlingOutcome: '已电话解释练习引导流程',
      responseMinutes: 8,
      handledByStaffId: 7,
      createdAt: '2026-12-04T09:00:00Z',
      resolvedAt: '2026-12-04T09:08:00Z',
    },
  ];

  const renderView = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <SnackbarProvider>
          <TrialProgressAndSupportView />
        </SnackbarProvider>
      </QueryClientProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      session: { role: 'trial-admin', token: 'mock_trial_admin_token' },
    });
    vi.mocked(trialApi.getTrialProgress).mockResolvedValue(mockProgressRows);
    vi.mocked(trialApi.getTrialHelpRequests).mockResolvedValue(mockHelpRequests);
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders 7-day progress matrix and help request queue without native form controls', async () => {
    renderView();

    await waitFor(() => {
      expect(screen.getAllByText('TRIAL-001').length).toBeGreaterThan(0);
    });

    // Progress matrix values
    expect(screen.getByText('晨曦代号')).toBeDefined();
    expect(screen.getByText('2 次')).toBeDefined();
    expect(screen.getByText('18 分钟')).toBeDefined();
    expect(screen.getByText('12 轮')).toBeDefined();
    expect(screen.getByText('1 次')).toBeDefined();
    expect(screen.getByText('45 秒')).toBeDefined();
    expect(screen.getByText('15 分钟')).toBeDefined();
    expect(screen.getByText('技术故障标记')).toBeDefined();
    expect(screen.getByText('已记录额外支持')).toBeDefined();

    expect(screen.getByText('松风代号')).toBeDefined();
    expect(screen.getByText('3 次')).toBeDefined();
    expect(screen.getByText('25 分钟')).toBeDefined();
    expect(screen.getAllByText('不适用').length).toBe(2);
    expect(screen.queryByText('0 轮')).toBeNull();
    expect(screen.queryByText('0 次')).toBeNull();

    // Help requests
    expect(screen.getByText('语音输入中途无响应，持续约45秒')).toBeDefined();
    expect(screen.getByText('已电话解释练习引导流程')).toBeDefined();

    expect(trialApi.getTrialProgress).toHaveBeenCalledWith('mock_trial_admin_token');
    expect(trialApi.getTrialHelpRequests).toHaveBeenCalledWith('mock_trial_admin_token');

    // Zero native <input>, <textarea>, <select>
    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);
  });

  it('enforces hadTechnicalIssue / issueSeconds invariant on manual practice log dialog', async () => {
    vi.mocked(trialApi.createManualPracticeLog).mockResolvedValue({
      accepted: 1,
      upserted: 1,
    });

    renderView();

    await waitFor(() => {
      expect(screen.getAllByText('补录日志').length).toBeGreaterThan(0);
    });

    // Open dialog from first row's quick action to prefill TRIAL-001
    fireEvent.click(screen.getAllByText('补录日志')[0]);

    const practiceSelect = document.querySelector(
      'md-outlined-select[label="练习编号 (1-3) *"]'
    ) as HTMLElement;
    const activeField = document.querySelector(
      'md-outlined-text-field[label="有效练习秒数 *"]'
    ) as HTMLElement;
    const turnsField = document.querySelector(
      'md-outlined-text-field[label="有效对话轮次 *"]'
    ) as HTMLElement;
    const checkbox = document.querySelector(
      'md-checkbox[aria-label="发生技术故障"]'
    ) as HTMLElement;
    const issueSecondsField = document.querySelector(
      'md-outlined-text-field[label="技术故障影响秒数 (issueSeconds)"]'
    ) as HTMLElement;
    const submitBtn = screen.getByText('保存补录日志').closest('md-filled-button') as HTMLElement;

    expect(practiceSelect).toBeTruthy();
    expect(checkbox).toBeTruthy();
    expect(issueSecondsField).toBeTruthy();
    expect(submitBtn).toBeTruthy();
    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);

    // Case 1: hadTechnicalIssue = true AND issueSeconds = 0 -> MUST show error & disable submit
    setMdCheckbox(checkbox, true);
    expect(
      screen.getByText('已勾选“发生技术故障”时，故障影响秒数必须大于 0')
    ).toBeDefined();
    expect(submitBtn.hasAttribute('disabled')).toBe(true);
    fireEvent.click(submitBtn);
    expect(trialApi.createManualPracticeLog).not.toHaveBeenCalled();

    // Case 2: hadTechnicalIssue = false AND issueSeconds = 30 -> MUST show error & disable submit
    setMdCheckbox(checkbox, false);
    setMdValue(issueSecondsField, '30', 'input');
    expect(
      screen.getByText('未勾选“发生技术故障”时，故障影响秒数必须为 0')
    ).toBeDefined();
    expect(submitBtn.hasAttribute('disabled')).toBe(true);
    fireEvent.click(submitBtn);
    expect(trialApi.createManualPracticeLog).not.toHaveBeenCalled();

    // Case 3: valid invariant (hadTechnicalIssue = true, issueSeconds = 30) -> enabled & submits
    setMdCheckbox(checkbox, true);
    setMdValue(practiceSelect, '2', 'change');
    setMdValue(activeField, '420', 'input');
    setMdValue(turnsField, '9', 'input');

    expect(submitBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(trialApi.createManualPracticeLog).toHaveBeenCalledWith(
        'mock_trial_admin_token',
        expect.objectContaining({
          studyCode: 'TRIAL-001',
          practiceNumber: 2,
          activeSeconds: 420,
          effectiveTurns: 9,
          hadTechnicalIssue: true,
          issueSeconds: 30,
          source: 'MANUAL',
        })
      );
    });
  });

  it('resolves help request and logs extra support minutes with MD3 controls', async () => {
    vi.mocked(trialApi.resolveTrialHelpRequest).mockResolvedValue({
      ...mockHelpRequests[0],
      status: 'RESOLVED',
      handlingOutcome: '已协助重连麦克风并补测',
      responseMinutes: 6,
      resolvedAt: '2026-12-03T10:21:00Z',
    });
    vi.mocked(trialApi.createSupportLog).mockResolvedValue({
      id: 77,
      studyCode: 'TRIAL-001',
      contactDate: '2026-12-03',
      minutes: 20,
      category: 'TECHNICAL',
      note: '远程调试语音权限',
      staffId: 7,
    });

    renderView();

    await waitFor(() => {
      expect(screen.getByText('处理工单')).toBeDefined();
    });

    // Open resolve help request dialog
    fireEvent.click(screen.getByText('处理工单'));

    const outcomeField = document.querySelector(
      'md-outlined-text-field[label="处理结果 (handlingOutcome) *"]'
    ) as HTMLElement;
    const responseMinutesField = document.querySelector(
      'md-outlined-text-field[label="响应耗时（分钟）*"]'
    ) as HTMLElement;
    const supportMinutesField = document.querySelector(
      'md-outlined-text-field[label="同步记录支持时长（分钟，可选）"]'
    ) as HTMLElement;
    const noteField = document.querySelector(
      'md-outlined-text-field[label="补充备注（可选）"]'
    ) as HTMLElement;

    setMdValue(outcomeField, '已协助重连麦克风并补测', 'input');
    setMdValue(responseMinutesField, '6', 'input');
    setMdValue(supportMinutesField, '12', 'input');
    setMdValue(noteField, '麦克风权限重置', 'input');

    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);

    fireEvent.click(screen.getByText('确认解决工单'));
    await waitFor(() => {
      expect(trialApi.resolveTrialHelpRequest).toHaveBeenCalledWith(
        'mock_trial_admin_token',
        101,
        {
          handlingOutcome: '已协助重连麦克风并补测',
          responseMinutes: 6,
          supportMinutes: 12,
          note: '麦克风权限重置',
        }
      );
    });

    // Open extra support log dialog
    fireEvent.click(screen.getAllByText('记录额外支持分钟')[0]);
    const supportCodeField = document.querySelector(
      'md-outlined-text-field[label="研究编号 (studyCode) *"]'
    ) as HTMLElement;
    const supportDateField = document.querySelector(
      'md-outlined-text-field[label="联系日期 (YYYY-MM-DD) *"]'
    ) as HTMLElement;
    const extraMinutesField = document.querySelector(
      'md-outlined-text-field[label="支持时长（分钟，1-1440）*"]'
    ) as HTMLElement;
    const categorySelect = document.querySelector(
      'md-outlined-select[label="支持类别 *"]'
    ) as HTMLElement;
    const supportNoteField = document.querySelector(
      'md-outlined-text-field[label="支持记录备注（可选）"]'
    ) as HTMLElement;

    setMdValue(supportCodeField, 'TRIAL-001', 'input');
    setMdValue(supportDateField, '2026-12-03', 'input');
    setMdValue(extraMinutesField, '20', 'input');
    setMdValue(categorySelect, 'TECHNICAL', 'change');
    setMdValue(supportNoteField, '远程调试语音权限', 'input');

    expect(document.querySelectorAll('input, textarea, select').length).toBe(0);

    fireEvent.click(screen.getByText('确认记录'));
    await waitFor(() => {
      expect(trialApi.createSupportLog).toHaveBeenCalledWith('mock_trial_admin_token', {
        studyCode: 'TRIAL-001',
        contactDate: '2026-12-03',
        minutes: 20,
        category: 'TECHNICAL',
        note: '远程调试语音权限',
      });
    });
  });
});
