import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ManualPracticeLogPayload,
  ResolveHelpPayload,
  SupportCategory,
  SupportLogPayload,
  TrialHelpRequestDto,
  TrialHelpRequestStatus,
  TrialProgressRow,
  createManualPracticeLog,
  createSupportLog,
  getTrialHelpRequests,
  getTrialProgress,
  resolveTrialHelpRequest,
} from '../../api/trial';
import { useAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { GenericDialog } from '../common/GenericDialog';
import {
  OutlinedButton,
  PrimaryButton,
  SecondaryButton,
  TertiaryButton,
} from '../common/Buttons';
import { StatusBadge } from '../common/StatusBadge';
import { MaterialChipSet, MaterialFilterChip } from '../common/MaterialChips';

const HELP_STATUS_META: Record<
  TrialHelpRequestStatus,
  { label: string; dotColorClass: string; containerClassName: string }
> = {
  OPEN: {
    label: '待处理',
    dotColorClass: 'bg-[var(--md-sys-color-error)]',
    containerClassName:
      'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]',
  },
  IN_PROGRESS: {
    label: '处理中',
    dotColorClass: 'bg-amber-500',
    containerClassName: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  RESOLVED: {
    label: '已解决',
    dotColorClass: 'bg-emerald-500',
    containerClassName: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
};

const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  TECHNICAL: '技术问题支持',
  PROFESSIONAL: '专业干预咨询',
  OTHER: '其他支持',
};

const FLAG_LABELS: Record<string, string> = {
  hadTechnicalIssue: '技术故障标记',
  extraSupportLogged: '已记录额外支持',
  highRisk: '高风险预警',
  dropoutRisk: '脱落风险',
};

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type HelpStatusFilter = 'ALL' | 'PENDING' | 'RESOLVED';

export function TrialProgressAndSupportView() {
  const { session } = useAuth();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();

  const [helpStatusFilter, setHelpStatusFilter] = React.useState<HelpStatusFilter>('ALL');

  // Manual practice log dialog state
  const [practiceDialogOpen, setPracticeDialogOpen] = React.useState(false);
  const [practiceStudyCode, setPracticeStudyCode] = React.useState('');
  const [practiceSessionDate, setPracticeSessionDate] = React.useState(getTodayDateString);
  const [practiceNumber, setPracticeNumber] = React.useState('1');
  const [activeSeconds, setActiveSeconds] = React.useState('300');
  const [effectiveTurns, setEffectiveTurns] = React.useState('6');
  const [repracticeCount, setRepracticeCount] = React.useState('0');
  const [hadTechnicalIssue, setHadTechnicalIssue] = React.useState(false);
  const [issueSeconds, setIssueSeconds] = React.useState('0');

  // Help request resolution dialog state
  const [resolvingRequest, setResolvingRequest] =
    React.useState<TrialHelpRequestDto | null>(null);
  const [handlingOutcome, setHandlingOutcome] = React.useState('');
  const [responseMinutes, setResponseMinutes] = React.useState('10');
  const [resolveSupportMinutes, setResolveSupportMinutes] = React.useState('');
  const [resolveNote, setResolveNote] = React.useState('');

  // Extra support log dialog state
  const [supportDialogOpen, setSupportDialogOpen] = React.useState(false);
  const [supportStudyCode, setSupportStudyCode] = React.useState('');
  const [supportContactDate, setSupportContactDate] = React.useState(getTodayDateString);
  const [supportMinutes, setSupportMinutes] = React.useState('15');
  const [supportCategory, setSupportCategory] = React.useState<SupportCategory>('TECHNICAL');
  const [supportNote, setSupportNote] = React.useState('');

  const progressQuery = useQuery<TrialProgressRow[]>({
    queryKey: ['/api/research/trial/progress', session.token],
    queryFn: () => getTrialProgress(session.token),
    enabled: Boolean(session.token),
  });

  const helpRequestsQuery = useQuery<TrialHelpRequestDto[]>({
    queryKey: ['/api/research/trial/help-requests', session.token],
    queryFn: () => getTrialHelpRequests(session.token),
    enabled: Boolean(session.token),
  });

  const invalidateProgressAndSupport = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['/api/research/trial/progress'] });
    queryClient.invalidateQueries({ queryKey: ['/api/research/trial/help-requests'] });
  }, [queryClient]);

  const manualPracticeMutation = useMutation({
    mutationFn: (payload: ManualPracticeLogPayload) =>
      createManualPracticeLog(session.token, payload),
    onSuccess: () => {
      invalidateProgressAndSupport();
      setPracticeDialogOpen(false);
      showSnackbar({ message: '已补录练习日志并更新受试者进度' });
    },
    onError: (err: unknown) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '补录练习日志失败',
      });
    },
  });

  const resolveHelpMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ResolveHelpPayload }) =>
      resolveTrialHelpRequest(session.token, id, payload),
    onSuccess: () => {
      invalidateProgressAndSupport();
      setResolvingRequest(null);
      setHandlingOutcome('');
      setResponseMinutes('10');
      setResolveSupportMinutes('');
      setResolveNote('');
      showSnackbar({ message: '求助工单已处理完成' });
    },
    onError: (err: unknown) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '处理求助工单失败',
      });
    },
  });

  const supportLogMutation = useMutation({
    mutationFn: (payload: SupportLogPayload) => createSupportLog(session.token, payload),
    onSuccess: () => {
      invalidateProgressAndSupport();
      setSupportDialogOpen(false);
      setSupportNote('');
      showSnackbar({ message: '已记录额外支持分钟' });
    },
    onError: (err: unknown) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '记录额外支持失败',
      });
    },
  });

  const progressRows = progressQuery.data ?? [];
  const helpRequests = helpRequestsQuery.data ?? [];

  const openPracticeDialog = (studyCode = '') => {
    setPracticeStudyCode(studyCode);
    setPracticeSessionDate(getTodayDateString());
    setPracticeNumber('1');
    setActiveSeconds('300');
    setEffectiveTurns('6');
    setRepracticeCount('0');
    setHadTechnicalIssue(false);
    setIssueSeconds('0');
    setPracticeDialogOpen(true);
  };

  const openSupportDialog = (studyCode = '') => {
    setSupportStudyCode(studyCode);
    setSupportContactDate(getTodayDateString());
    setSupportMinutes('15');
    setSupportCategory('TECHNICAL');
    setSupportNote('');
    setSupportDialogOpen(true);
  };

  const openResolveDialog = (request: TrialHelpRequestDto) => {
    setResolvingRequest(request);
    setHandlingOutcome(request.handlingOutcome ?? '');
    setResponseMinutes(
      request.responseMinutes != null ? String(request.responseMinutes) : '10'
    );
    setResolveSupportMinutes('');
    setResolveNote('');
  };

  // Manual practice log validation + CRITICAL INVARIANT:
  // hadTechnicalIssue ? issueSeconds > 0 : issueSeconds === 0
  const parsedPracticeNumber = Number(practiceNumber);
  const parsedActiveSeconds = Number(activeSeconds);
  const parsedEffectiveTurns = Number(effectiveTurns);
  const parsedRepracticeCount = Number(repracticeCount === '' ? '0' : repracticeCount);
  const parsedIssueSeconds = Number(issueSeconds === '' ? '0' : issueSeconds);

  let issueInvariantError = '';
  if (!Number.isInteger(parsedIssueSeconds) || parsedIssueSeconds < 0) {
    issueInvariantError = '技术故障秒数必须为非负整数';
  } else if (hadTechnicalIssue && !(parsedIssueSeconds > 0)) {
    issueInvariantError = '已勾选“发生技术故障”时，故障影响秒数必须大于 0';
  } else if (!hadTechnicalIssue && parsedIssueSeconds !== 0) {
    issueInvariantError = '未勾选“发生技术故障”时，故障影响秒数必须为 0';
  }

  const practiceGeneralError = React.useMemo(() => {
    if (!practiceStudyCode.trim()) return '请填写受试者研究编号 (studyCode)';
    if (!practiceSessionDate.trim()) return '请选择练习日期';
    if (![1, 2, 3].includes(parsedPracticeNumber)) return '练习编号必须为 1 至 3';
    if (!Number.isInteger(parsedActiveSeconds) || parsedActiveSeconds < 0) {
      return '有效练习秒数必须为非负整数';
    }
    if (!Number.isInteger(parsedEffectiveTurns) || parsedEffectiveTurns < 0) {
      return '有效对话轮次必须为非负整数';
    }
    if (!Number.isInteger(parsedRepracticeCount) || parsedRepracticeCount < 0) {
      return '重复练习次数必须为非负整数';
    }
    return '';
  }, [
    practiceStudyCode,
    practiceSessionDate,
    parsedPracticeNumber,
    parsedActiveSeconds,
    parsedEffectiveTurns,
    parsedRepracticeCount,
  ]);

  const isPracticeFormValid = !practiceGeneralError && !issueInvariantError;

  const handleSubmitManualPractice = () => {
    if (!isPracticeFormValid) return;
    manualPracticeMutation.mutate({
      studyCode: practiceStudyCode.trim().toUpperCase(),
      sessionDate: practiceSessionDate.trim(),
      practiceNumber: parsedPracticeNumber,
      activeSeconds: parsedActiveSeconds,
      effectiveTurns: parsedEffectiveTurns,
      repracticeCount: parsedRepracticeCount,
      hadTechnicalIssue,
      issueSeconds: parsedIssueSeconds,
      source: 'MANUAL',
    });
  };

  // Resolve help request validation
  const parsedResponseMinutes = Number(responseMinutes);
  const parsedResolveSupportMinutes =
    resolveSupportMinutes.trim() === '' ? null : Number(resolveSupportMinutes);
  const isResolveSupportValid =
    parsedResolveSupportMinutes === null ||
    (Number.isInteger(parsedResolveSupportMinutes) &&
      parsedResolveSupportMinutes >= 0 &&
      parsedResolveSupportMinutes <= 1440);
  const isResolveFormValid =
    handlingOutcome.trim().length > 0 &&
    Number.isInteger(parsedResponseMinutes) &&
    parsedResponseMinutes >= 0 &&
    isResolveSupportValid;

  const handleSubmitResolve = () => {
    if (!resolvingRequest || !isResolveFormValid) return;
    resolveHelpMutation.mutate({
      id: resolvingRequest.id,
      payload: {
        handlingOutcome: handlingOutcome.trim(),
        responseMinutes: parsedResponseMinutes,
        ...(parsedResolveSupportMinutes !== null
          ? { supportMinutes: parsedResolveSupportMinutes }
          : {}),
        ...(resolveNote.trim() ? { note: resolveNote.trim() } : {}),
      },
    });
  };

  // Extra support log validation
  const parsedSupportMinutes = Number(supportMinutes);
  const isSupportFormValid =
    supportStudyCode.trim().length > 0 &&
    supportContactDate.trim().length > 0 &&
    Number.isInteger(parsedSupportMinutes) &&
    parsedSupportMinutes >= 1 &&
    parsedSupportMinutes <= 1440;

  const handleSubmitSupportLog = () => {
    if (!isSupportFormValid) return;
    supportLogMutation.mutate({
      studyCode: supportStudyCode.trim().toUpperCase(),
      contactDate: supportContactDate.trim(),
      minutes: parsedSupportMinutes,
      category: supportCategory,
      note: supportNote.trim() || undefined,
    });
  };

  const filteredHelpRequests = React.useMemo(() => {
    return helpRequests.filter((req) => {
      if (helpStatusFilter === 'PENDING') {
        return req.status === 'OPEN' || req.status === 'IN_PROGRESS';
      }
      if (helpStatusFilter === 'RESOLVED') {
        return req.status === 'RESOLVED';
      }
      return true;
    });
  }, [helpRequests, helpStatusFilter]);

  const openHelpCount = helpRequests.filter((r) => r.status !== 'RESOLVED').length;
  const totalPracticesCompleted = progressRows.reduce(
    (sum, r) => sum + r.practicesCompleted,
    0
  );
  const technicalIssueSubjectCount = progressRows.filter(
    (r) => r.flags?.hadTechnicalIssue || r.totalIssueSeconds > 0
  ).length;
  const totalSupportMinutesAll = progressRows.reduce(
    (sum, r) => sum + r.totalSupportMinutes,
    0
  );

  const isLoading = progressQuery.isLoading || helpRequestsQuery.isLoading;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto w-full">
      <div className="flex flex-col gap-6 p-6 w-full max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] leading-[32px] font-medium text-[var(--md-sys-color-on-surface)]">
            7 天试验进度与人工支持台
          </h1>
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
            监控受试者练习完成度、技术故障时长与人工求助工单，支持手工补录与额外支持计时。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <OutlinedButton
            icon="support_agent"
            label="记录额外支持分钟"
            noCollapse
            onClick={() => openSupportDialog('')}
          />
          <PrimaryButton
            icon="edit_note"
            label="补录练习日志"
            noCollapse
            onClick={() => openPracticeDialog('')}
          />
        </div>
      </div>

      {isLoading && (
        <div className="w-full">
          <md-linear-progress indeterminate className="w-full" />
        </div>
      )}

      {(progressQuery.isError || helpRequestsQuery.isError) && (
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] flex items-center gap-3">
          <md-icon>error_outline</md-icon>
          <span className="text-[14px]">
            {(progressQuery.error instanceof Error && progressQuery.error.message) ||
              (helpRequestsQuery.error instanceof Error &&
                helpRequestsQuery.error.message) ||
              '加载进度矩阵或求助工单失败'}
          </span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]">
          <div className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
            追踪受试者人数
          </div>
          <div className="text-[28px] font-semibold mt-1">{progressRows.length}</div>
        </div>
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]">
          <div className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
            累计完成练习次数
          </div>
          <div className="text-[28px] font-semibold mt-1">{totalPracticesCompleted}</div>
        </div>
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]">
          <div className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
            存在技术故障记录人数
          </div>
          <div className="text-[28px] font-semibold mt-1">{technicalIssueSubjectCount}</div>
        </div>
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]">
          <div className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
            待处理求助 / 累计支持时长
          </div>
          <div className="text-[28px] font-semibold mt-1">
            {openHelpCount} <span className="text-[14px] font-normal text-[var(--md-sys-color-on-surface-variant)]">/ {totalSupportMinutesAll} 分钟</span>
          </div>
        </div>
      </div>

      {/* 7-day Progress Matrix */}
      <section aria-label="7天试验进度矩阵" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)]">
            7 天试验进度矩阵
          </h2>
          <span className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
            共 {progressRows.length} 名受试者
          </span>
        </div>

        <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[13px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  <th className="py-3 px-4">研究编号 / 代号</th>
                  <th className="py-3 px-4">完成练习</th>
                  <th className="py-3 px-4">有效时长 (分)</th>
                  <th className="py-3 px-4">有效对话轮次</th>
                  <th className="py-3 px-4">重复练习次数</th>
                  <th className="py-3 px-4">技术问题秒数</th>
                  <th className="py-3 px-4">额外支持 (分)</th>
                  <th className="py-3 px-4">风险 / 技术标记</th>
                  <th className="py-3 px-4 text-right">快捷操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--md-sys-color-outline-variant)] text-[14px]">
                {progressRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-10 px-4 text-center text-[var(--md-sys-color-on-surface-variant)]"
                    >
                      {isLoading ? '正在加载受试者进度矩阵...' : '暂无练习进度数据'}
                    </td>
                  </tr>
                ) : (
                  progressRows.map((row) => {
                    const activeFlagEntries = Object.entries(row.flags ?? {}).filter(
                      ([, enabled]) => Boolean(enabled)
                    );

                    return (
                      <tr
                        key={row.studyCode}
                        className="hover:bg-[var(--md-sys-color-surface-container-lowest)] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-medium text-[var(--md-sys-color-on-surface)]">
                            {row.studyCode}
                          </div>
                          <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                            {row.aliasDisplay}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium">
                          {row.practicesCompleted} 次
                        </td>
                        <td className="py-3 px-4">{row.totalActiveMinutes} 分钟</td>
                        <td className="py-3 px-4">
                          {row.totalEffectiveTurns == null ? '不适用' : `${row.totalEffectiveTurns} 轮`}
                        </td>
                        <td className="py-3 px-4">
                          {row.totalRepracticeCount == null ? '不适用' : `${row.totalRepracticeCount} 次`}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              row.totalIssueSeconds > 0
                                ? 'text-[var(--md-sys-color-error)] font-medium'
                                : 'text-[var(--md-sys-color-on-surface-variant)]'
                            }
                          >
                            {row.totalIssueSeconds} 秒
                          </span>
                        </td>
                        <td className="py-3 px-4">{row.totalSupportMinutes} 分钟</td>
                        <td className="py-3 px-4">
                          {activeFlagEntries.length === 0 ? (
                            <span className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                              正常
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {activeFlagEntries.map(([flagKey]) => {
                                const isIssueOrRisk =
                                  flagKey === 'hadTechnicalIssue' ||
                                  flagKey.toLowerCase().includes('risk') ||
                                  flagKey.toLowerCase().includes('issue');
                                return (
                                  <StatusBadge
                                    key={flagKey}
                                    label={FLAG_LABELS[flagKey] ?? flagKey}
                                    dotColorClass={
                                      isIssueOrRisk
                                        ? 'bg-[var(--md-sys-color-error)]'
                                        : 'bg-[var(--md-sys-color-primary)]'
                                    }
                                    containerClassName={
                                      isIssueOrRisk
                                        ? 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
                                        : 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                                    }
                                  />
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <TertiaryButton
                              label="补录日志"
                              noCollapse
                              onClick={() => openPracticeDialog(row.studyCode)}
                            />
                            <OutlinedButton
                              label="额外支持"
                              noCollapse
                              onClick={() => openSupportDialog(row.studyCode)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Human Help Request Queue */}
      <section aria-label="人工求助工单" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-[18px] font-medium text-[var(--md-sys-color-on-surface)]">
              人工求助工单
            </h2>
            <span className="text-[13px] px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
              待处理 {openHelpCount} / 总计 {helpRequests.length}
            </span>
          </div>

          <MaterialChipSet>
            <MaterialFilterChip
              label="全部工单"
              selected={helpStatusFilter === 'ALL' || undefined}
              onClick={() => setHelpStatusFilter('ALL')}
            />
            <MaterialFilterChip
              label="待处理"
              selected={helpStatusFilter === 'PENDING' || undefined}
              onClick={() => setHelpStatusFilter('PENDING')}
            />
            <MaterialFilterChip
              label="已解决"
              selected={helpStatusFilter === 'RESOLVED' || undefined}
              onClick={() => setHelpStatusFilter('RESOLVED')}
            />
          </MaterialChipSet>
        </div>

        {filteredHelpRequests.length === 0 ? (
          <div className="rounded-2xl p-8 text-center border border-[var(--md-sys-color-outline-variant)] text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            {isLoading ? '正在加载人工求助工单...' : '暂无人工求助工单'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredHelpRequests.map((req) => {
              const statusMeta = HELP_STATUS_META[req.status];
              return (
                <div
                  key={req.id}
                  className="rounded-2xl p-5 border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-[15px] text-[var(--md-sys-color-on-surface)]">
                          {req.studyCode ?? '未绑定编号'}
                        </span>
                        {req.aliasDisplay && (
                          <span className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
                            ({req.aliasDisplay})
                          </span>
                        )}
                        <span className="text-[12px] px-2 py-0.5 rounded-md bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                          {SUPPORT_CATEGORY_LABELS[req.category] ?? req.category}
                        </span>
                        {req.trialDay != null && (
                          <span className="text-[12px] px-2 py-0.5 rounded-md bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                            Day {req.trialDay}
                          </span>
                        )}
                      </div>
                      <span className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                        提交时间：{formatDateTime(req.createdAt)}
                      </span>
                    </div>

                    <StatusBadge
                      label={statusMeta.label}
                      dotColorClass={statusMeta.dotColorClass}
                      containerClassName={statusMeta.containerClassName}
                    />
                  </div>

                  <p className="text-[14px] text-[var(--md-sys-color-on-surface)] leading-relaxed bg-[var(--md-sys-color-surface)] p-3 rounded-xl border border-[var(--md-sys-color-outline-variant)]">
                    {req.description}
                  </p>

                  {req.status === 'RESOLVED' && (
                    <div className="text-[13px] p-3 rounded-xl bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 flex flex-col gap-1">
                      <div>
                        <strong>处理结果：</strong>
                        {req.handlingOutcome || '-'}
                      </div>
                      <div className="text-[12px] opacity-85">
                        响应耗时：{req.responseMinutes ?? 0} 分钟 · 解决时间：
                        {formatDateTime(req.resolvedAt)}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {req.studyCode && (
                      <OutlinedButton
                        label="记录额外支持分钟"
                        noCollapse
                        onClick={() => openSupportDialog(req.studyCode ?? '')}
                      />
                    )}
                    {req.status !== 'RESOLVED' && (
                      <SecondaryButton
                        icon="task_alt"
                        label="处理工单"
                        noCollapse
                        onClick={() => openResolveDialog(req)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Manual Practice Log Dialog */}
      <GenericDialog
        open={practiceDialogOpen}
        onClose={() => setPracticeDialogOpen(false)}
        title="补录练习日志"
        maxWidth="600px"
        isLoading={manualPracticeMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              onClick={() => setPracticeDialogOpen(false)}
              disabled={manualPracticeMutation.isPending}
            />
            <PrimaryButton
              label={manualPracticeMutation.isPending ? '提交中...' : '保存补录日志'}
              icon="save"
              noCollapse
              disabled={!isPracticeFormValid || manualPracticeMutation.isPending}
              onClick={handleSubmitManualPractice}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <md-outlined-text-field
              label="研究编号 (studyCode) *"
              placeholder="例如 TRIAL-001"
              className="w-full"
              value={practiceStudyCode}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setPracticeStudyCode(target.value);
              }}
            />
            <md-outlined-text-field
              label="练习日期 (YYYY-MM-DD) *"
              type="date"
              className="w-full"
              value={practiceSessionDate}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setPracticeSessionDate(target.value);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <md-outlined-select
              label="练习编号 (1-3) *"
              className="w-full"
              value={practiceNumber}
              onChange={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setPracticeNumber(target.value);
              }}
            >
              <md-select-option value="1">
                <div slot="headline">第 1 次练习 (Day 2)</div>
              </md-select-option>
              <md-select-option value="2">
                <div slot="headline">第 2 次练习 (Day 4)</div>
              </md-select-option>
              <md-select-option value="3">
                <div slot="headline">第 3 次练习 (Day 6)</div>
              </md-select-option>
            </md-outlined-select>

            <md-outlined-text-field
              label="有效练习秒数 *"
              type="number"
              className="w-full"
              value={activeSeconds}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setActiveSeconds(target.value);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <md-outlined-text-field
              label="有效对话轮次 *"
              type="number"
              className="w-full"
              value={effectiveTurns}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setEffectiveTurns(target.value);
              }}
            />
            <md-outlined-text-field
              label="重复练习次数"
              type="number"
              className="w-full"
              value={repracticeCount}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setRepracticeCount(target.value);
              }}
            />
          </div>

          <div className="p-3 rounded-xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)] flex flex-col gap-3">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[14px] text-[var(--md-sys-color-on-surface)] select-none">
              <md-checkbox
                checked={hadTechnicalIssue}
                aria-label="发生技术故障"
                onChange={(e: React.SyntheticEvent) => {
                  const target = e.target as HTMLInputElement;
                  setHadTechnicalIssue(Boolean(target.checked));
                }}
              />
              <span>发生技术故障 (hadTechnicalIssue)</span>
            </label>

            <md-outlined-text-field
              label="技术故障影响秒数 (issueSeconds)"
              type="number"
              className="w-full"
              value={issueSeconds}
              error={Boolean(issueInvariantError) || undefined}
              error-text={issueInvariantError || undefined}
              supporting-text={
                hadTechnicalIssue
                  ? '勾选技术故障时必须填写大于 0 的整数'
                  : '未发生技术故障时必须保持为 0'
              }
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setIssueSeconds(target.value);
              }}
            />
          </div>

          {(issueInvariantError || practiceGeneralError) && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] text-[13px] flex items-center gap-2"
            >
              <md-icon className="shrink-0">error_outline</md-icon>
              <span>{issueInvariantError || practiceGeneralError}</span>
            </div>
          )}
        </div>
      </GenericDialog>

      {/* Resolve Help Request Dialog */}
      <GenericDialog
        open={Boolean(resolvingRequest)}
        onClose={() => setResolvingRequest(null)}
        title={`处理求助工单 · #${resolvingRequest?.id ?? ''}`}
        maxWidth="560px"
        isLoading={resolveHelpMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              onClick={() => setResolvingRequest(null)}
              disabled={resolveHelpMutation.isPending}
            />
            <PrimaryButton
              label={resolveHelpMutation.isPending ? '提交中...' : '确认解决工单'}
              icon="task_alt"
              noCollapse
              disabled={!isResolveFormValid || resolveHelpMutation.isPending}
              onClick={handleSubmitResolve}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          {resolvingRequest && (
            <div className="p-3 rounded-xl bg-[var(--md-sys-color-surface-container-low)] text-[13px]">
              <div className="font-mono font-medium">
                {resolvingRequest.studyCode ?? '未绑定编号'} ·{' '}
                {SUPPORT_CATEGORY_LABELS[resolvingRequest.category]}
              </div>
              <div className="text-[var(--md-sys-color-on-surface-variant)] mt-1">
                {resolvingRequest.description}
              </div>
            </div>
          )}

          <md-outlined-text-field
            label="处理结果 (handlingOutcome) *"
            type="textarea"
            rows={3}
            placeholder="请描述工单处理方式与结果"
            className="w-full"
            value={handlingOutcome}
            onInput={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setHandlingOutcome(target.value);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <md-outlined-text-field
              label="响应耗时（分钟）*"
              type="number"
              className="w-full"
              value={responseMinutes}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setResponseMinutes(target.value);
              }}
            />
            <md-outlined-text-field
              label="同步记录支持时长（分钟，可选）"
              type="number"
              supporting-text="0–1440；大于 0 将自动生成支持日志"
              className="w-full"
              value={resolveSupportMinutes}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setResolveSupportMinutes(target.value);
              }}
            />
          </div>

          <md-outlined-text-field
            label="补充备注（可选）"
            type="textarea"
            rows={2}
            className="w-full"
            value={resolveNote}
            onInput={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setResolveNote(target.value);
            }}
          />
        </div>
      </GenericDialog>

      {/* Extra Support Log Dialog */}
      <GenericDialog
        open={supportDialogOpen}
        onClose={() => setSupportDialogOpen(false)}
        title="记录额外支持分钟"
        maxWidth="540px"
        isLoading={supportLogMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              onClick={() => setSupportDialogOpen(false)}
              disabled={supportLogMutation.isPending}
            />
            <PrimaryButton
              label={supportLogMutation.isPending ? '保存中...' : '确认记录'}
              icon="save"
              noCollapse
              disabled={!isSupportFormValid || supportLogMutation.isPending}
              onClick={handleSubmitSupportLog}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <md-outlined-text-field
              label="研究编号 (studyCode) *"
              placeholder="例如 TRIAL-001"
              className="w-full"
              value={supportStudyCode}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setSupportStudyCode(target.value);
              }}
            />
            <md-outlined-text-field
              label="联系日期 (YYYY-MM-DD) *"
              type="date"
              className="w-full"
              value={supportContactDate}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setSupportContactDate(target.value);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <md-outlined-text-field
              label="支持时长（分钟，1-1440）*"
              type="number"
              className="w-full"
              value={supportMinutes}
              onInput={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setSupportMinutes(target.value);
              }}
            />
            <md-outlined-select
              label="支持类别 *"
              className="w-full"
              value={supportCategory}
              onChange={(e: React.SyntheticEvent) => {
                const target = e.target as HTMLInputElement;
                setSupportCategory(target.value as SupportCategory);
              }}
            >
              <md-select-option value="TECHNICAL">
                <div slot="headline">技术问题支持</div>
              </md-select-option>
              <md-select-option value="PROFESSIONAL">
                <div slot="headline">专业干预咨询</div>
              </md-select-option>
              <md-select-option value="OTHER">
                <div slot="headline">其他支持</div>
              </md-select-option>
            </md-outlined-select>
          </div>

          <md-outlined-text-field
            label="支持记录备注（可选）"
            type="textarea"
            rows={3}
            placeholder="简述沟通或技术支持内容"
            className="w-full"
            value={supportNote}
            onInput={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setSupportNote(target.value);
            }}
          />
        </div>
      </GenericDialog>
      </div>
    </div>
  );
}
