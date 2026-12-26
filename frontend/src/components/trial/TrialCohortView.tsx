import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  TrialArm,
  TrialCandidateDto,
  TrialCandidateStatus,
  TrialFunnelDto,
  ResearchResolveResponse,
  deferTrialCandidate,
  dropoutTrialCandidate,
  getTrialCandidates,
  getTrialFunnel,
  randomizeTrialCandidate,
  resolveStudyCode,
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
import { DestructiveButton } from '../common/DestructiveButton';
import { StatusBadge } from '../common/StatusBadge';
import { MaterialChipSet, MaterialFilterChip } from '../common/MaterialChips';

const STATUS_META: Record<
  TrialCandidateStatus,
  { label: string; dotColorClass: string; containerClassName: string }
> = {
  SCREENED_INELIGIBLE: {
    label: '不符合条件',
    dotColorClass: 'bg-[var(--md-sys-color-outline)]',
    containerClassName:
      'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]',
  },
  CONSENTED: {
    label: '已知情同意',
    dotColorClass: 'bg-sky-500',
    containerClassName: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  DEFERRED: {
    label: '暂缓入组',
    dotColorClass: 'bg-amber-500',
    containerClassName: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  BASELINE_PENDING: {
    label: '待完成基线',
    dotColorClass: 'bg-indigo-500',
    containerClassName: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  RANDOMIZED: {
    label: '已随机分组',
    dotColorClass: 'bg-teal-500',
    containerClassName: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
  },
  ACTIVE: {
    label: '试验进行中',
    dotColorClass: 'bg-emerald-500',
    containerClassName: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  DROPPED_OUT: {
    label: '已脱落',
    dotColorClass: 'bg-[var(--md-sys-color-error)]',
    containerClassName:
      'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]',
  },
  COMPLETED: {
    label: '已完成试验',
    dotColorClass: 'bg-[var(--md-sys-color-primary)]',
    containerClassName:
      'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]',
  },
};

const DROPOUT_STAGE_OPTIONS = [
  { value: 'PRE_RANDOMIZATION', label: '随机分组前 (Pre-randomization)' },
  { value: 'BASELINE', label: '基线评估阶段 (Baseline)' },
  { value: 'DAY_1', label: 'Day 1 行为任务阶段' },
  { value: 'DAY_2_6', label: 'Day 2–6 干预阶段' },
  { value: 'DAY_7_14', label: 'Day 7–14 随访阶段' },
  { value: 'OTHER', label: '其他阶段' },
] as const;

type StatusFilter = 'ALL' | 'ELIGIBLE_PENDING' | TrialCandidateStatus;

const STATUS_FILTER_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: 'ALL', label: '全部受试者' },
  { key: 'ELIGIBLE_PENDING', label: '待随机分组' },
  { key: 'ACTIVE', label: '进行中' },
  { key: 'DEFERRED', label: '暂缓入组' },
  { key: 'DROPPED_OUT', label: '已脱落' },
  { key: 'COMPLETED', label: '已完成' },
  { key: 'SCREENED_INELIGIBLE', label: '不符合条件' },
];

function canRandomizeCandidate(candidate: TrialCandidateDto): boolean {
  return (
    Boolean(candidate.studyCode) &&
    candidate.meetsLsasThreshold === true &&
    candidate.baselineCovariatesCompleted &&
    candidate.day1BehavioralTaskCompleted &&
    (candidate.status === 'CONSENTED' || candidate.status === 'BASELINE_PENDING')
  );
}

function canDeferCandidate(candidate: TrialCandidateDto): boolean {
  return (
    Boolean(candidate.studyCode) &&
    candidate.status !== 'DEFERRED' &&
    candidate.status !== 'DROPPED_OUT' &&
    candidate.status !== 'COMPLETED' &&
    candidate.status !== 'SCREENED_INELIGIBLE'
  );
}

function canDropoutCandidate(candidate: TrialCandidateDto): boolean {
  return (
    Boolean(candidate.studyCode) &&
    candidate.status !== 'DROPPED_OUT' &&
    candidate.status !== 'COMPLETED' &&
    candidate.status !== 'SCREENED_INELIGIBLE'
  );
}

function formatTrialArm(arm: TrialArm | null, blindMode: boolean): string {
  if (!arm) return '未分组';
  if (blindMode) return '盲态已遮蔽';
  return arm === 'MIST' ? 'MIST 干预组' : 'CONTROL 对照组';
}

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TrialCohortView() {
  const { session } = useAuth();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();

  const canResolveIdentity =
    session.role === 'trial-admin' || session.role === 'head-councillor';

  const [isBlindMode, setIsBlindMode] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('ALL');
  const [searchTerm, setSearchTerm] = React.useState('');

  // Detail modal state (uses placeholderData: selectedCandidate)
  const [selectedCandidate, setSelectedCandidate] =
    React.useState<TrialCandidateDto | null>(null);

  // Action dialog states
  const [randomizeTarget, setRandomizeTarget] =
    React.useState<TrialCandidateDto | null>(null);
  const [deferTarget, setDeferTarget] = React.useState<TrialCandidateDto | null>(null);
  const [deferReason, setDeferReason] = React.useState('');

  const [dropoutTarget, setDropoutTarget] =
    React.useState<TrialCandidateDto | null>(null);
  const [dropoutStage, setDropoutStage] = React.useState<string>('DAY_2_6');
  const [dropoutReason, setDropoutReason] = React.useState('');

  const [resolveTarget, setResolveTarget] =
    React.useState<TrialCandidateDto | null>(null);
  const [resolvedIdentity, setResolvedIdentity] =
    React.useState<ResearchResolveResponse | null>(null);
  const [resolveError, setResolveError] = React.useState<string | null>(null);

  const funnelQuery = useQuery<TrialFunnelDto>({
    queryKey: ['/api/research/trial/funnel', session.token],
    queryFn: () => getTrialFunnel(session.token),
    enabled: Boolean(session.token),
  });

  const candidatesQuery = useQuery<TrialCandidateDto[]>({
    queryKey: ['/api/research/trial/candidates', session.token],
    queryFn: () => getTrialCandidates(session.token),
    enabled: Boolean(session.token),
  });

  const selectedCandidateDetailQuery = useQuery<TrialCandidateDto | undefined>({
    queryKey: [
      '/api/research/trial/candidates',
      selectedCandidate?.studyCode ?? selectedCandidate?.createdAt ?? 'detail',
      session.token,
    ],
    queryFn: async () => {
      const list = await getTrialCandidates(session.token);
      return (
        list.find((item) => item.studyCode === selectedCandidate?.studyCode) ??
        selectedCandidate ??
        undefined
      );
    },
    enabled: Boolean(selectedCandidate && session.token),
    placeholderData: selectedCandidate ?? undefined,
  });

  const invalidateCohortQueries = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['/api/research/trial/funnel'] });
    queryClient.invalidateQueries({ queryKey: ['/api/research/trial/candidates'] });
  }, [queryClient]);

  const randomizeMutation = useMutation({
    mutationFn: (studyCode: string) => randomizeTrialCandidate(session.token, studyCode),
    onSuccess: (updated) => {
      invalidateCohortQueries();
      setRandomizeTarget(null);
      if (selectedCandidate?.studyCode === updated.studyCode) {
        setSelectedCandidate(updated);
      }
      showSnackbar({
        message: `已完成随机分组 (${updated.studyCode ?? ''})`,
      });
    },
    onError: (err: unknown) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '随机分组失败，请检查入组条件',
      });
    },
  });

  const deferMutation = useMutation({
    mutationFn: ({ studyCode, reason }: { studyCode: string; reason?: string }) =>
      deferTrialCandidate(session.token, studyCode, reason),
    onSuccess: (updated) => {
      invalidateCohortQueries();
      setDeferTarget(null);
      setDeferReason('');
      if (selectedCandidate?.studyCode === updated.studyCode) {
        setSelectedCandidate(updated);
      }
      showSnackbar({ message: '已记录暂缓入组' });
    },
    onError: (err: unknown) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '暂缓入组操作失败',
      });
    },
  });

  const dropoutMutation = useMutation({
    mutationFn: ({
      studyCode,
      reason,
      stage,
    }: {
      studyCode: string;
      reason?: string;
      stage?: string;
    }) => dropoutTrialCandidate(session.token, studyCode, reason, stage),
    onSuccess: (updated) => {
      invalidateCohortQueries();
      setDropoutTarget(null);
      setDropoutReason('');
      if (selectedCandidate?.studyCode === updated.studyCode) {
        setSelectedCandidate(updated);
      }
      showSnackbar({ message: '已记录受试者脱落状态' });
    },
    onError: (err: unknown) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '记录脱落失败',
      });
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (studyCode: string) => resolveStudyCode(session.token, studyCode),
    onSuccess: (res) => {
      setResolvedIdentity(res);
      setResolveError(null);
      showSnackbar({ message: '身份解析完成，审计日志已记录' });
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : '身份解析失败或权限不足';
      setResolveError(message);
      showSnackbar({ message });
    },
  });

  const candidates = candidatesQuery.data ?? [];
  const funnel = funnelQuery.data;
  const countsByStatus = funnel?.countsByStatus ?? {};

  const totalScreened = funnel?.totalCandidates ?? candidates.length;
  const consentedCount =
    candidates.length > 0
      ? candidates.filter(
          (c) => Boolean(c.consentedAt) || c.status !== 'SCREENED_INELIGIBLE'
        ).length
      : (countsByStatus.CONSENTED ?? 0) +
        (countsByStatus.BASELINE_PENDING ?? 0) +
        (countsByStatus.RANDOMIZED ?? 0) +
        (countsByStatus.ACTIVE ?? 0) +
        (countsByStatus.DEFERRED ?? 0) +
        (countsByStatus.DROPPED_OUT ?? 0) +
        (countsByStatus.COMPLETED ?? 0);
  const lsasEligibleCount = candidates.filter((c) => c.meetsLsasThreshold === true).length;
  const ineligibleCount =
    countsByStatus.SCREENED_INELIGIBLE ??
    candidates.filter((c) => c.status === 'SCREENED_INELIGIBLE').length;
  const deferredCount =
    countsByStatus.DEFERRED ?? candidates.filter((c) => c.status === 'DEFERRED').length;
  const mistCount =
    funnel?.mistCount ?? candidates.filter((c) => c.trialArm === 'MIST').length;
  const controlCount =
    funnel?.controlCount ?? candidates.filter((c) => c.trialArm === 'CONTROL').length;
  const randomizedTotal = mistCount + controlCount;
  const droppedCount =
    countsByStatus.DROPPED_OUT ??
    candidates.filter((c) => c.status === 'DROPPED_OUT').length;
  const completedCount =
    countsByStatus.COMPLETED ?? candidates.filter((c) => c.status === 'COMPLETED').length;

  const consortCards = [
    {
      key: 'screened',
      label: '筛选总人数',
      value: totalScreened,
      hint: '全部筛查建档记录',
    },
    {
      key: 'consented',
      label: '知情同意',
      value: consentedCount,
      hint: '已签署知情同意书',
    },
    {
      key: 'lsas',
      label: 'LSAS >= 38 入组资格',
      value: lsasEligibleCount,
      hint: '达到社交焦虑量表阈值',
    },
    {
      key: 'ineligible',
      label: '不符合条件',
      value: ineligibleCount,
      hint: '未达到入组或排除标准',
    },
    {
      key: 'deferred',
      label: '暂缓入组',
      value: deferredCount,
      hint: '需延后入组观察',
    },
    {
      key: 'randomized',
      label: '已随机分组 (MIST vs CONTROL)',
      value: randomizedTotal,
      hint: isBlindMode
        ? '盲态已开启，组别分布已遮蔽'
        : `MIST ${mistCount} vs CONTROL ${controlCount}`,
    },
    {
      key: 'dropout',
      label: '脱落人数',
      value: droppedCount,
      hint: '中途退出或失访',
    },
    {
      key: 'completed',
      label: '完成试验',
      value: completedCount,
      hint: '完成全部试验周期',
    },
  ];

  const filteredCandidates = React.useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    return candidates.filter((candidate) => {
      if (statusFilter === 'ELIGIBLE_PENDING') {
        if (
          candidate.status !== 'CONSENTED' &&
          candidate.status !== 'BASELINE_PENDING'
        ) {
          return false;
        }
      } else if (statusFilter !== 'ALL' && candidate.status !== statusFilter) {
        return false;
      }

      if (!keyword) return true;
      const code = (candidate.studyCode ?? '').toLowerCase();
      const alias = (candidate.aliasDisplay ?? '').toLowerCase();
      return code.includes(keyword) || alias.includes(keyword);
    });
  }, [candidates, statusFilter, searchTerm]);

  const activeDetailCandidate =
    selectedCandidateDetailQuery.data ?? selectedCandidate ?? null;

  const isLoading = funnelQuery.isLoading || candidatesQuery.isLoading;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto w-full">
      <div className="flex flex-col gap-6 p-6 w-full max-w-[1440px] mx-auto">
      {/* Header & Blind Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] leading-[32px] font-medium text-[var(--md-sys-color-on-surface)]">
            RCT 试验队列与 CONSORT 漏斗管理
          </h1>
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)] mt-1">
            全程采用研究编号 (studyCode) 与匿名代号 (aliasDisplay) 脱敏展示，严禁暴露受试者个人隐私。
          </p>
        </div>
        <div className="flex items-center gap-3">
          <MaterialFilterChip
            label={isBlindMode ? '盲态遮蔽：已开启' : '盲态遮蔽分组 (Trial Arm)'}
            selected={isBlindMode || undefined}
            onClick={() => setIsBlindMode((prev) => !prev)}
          />
          <OutlinedButton
            icon="refresh"
            label="刷新队列"
            noCollapse
            onClick={() => {
              funnelQuery.refetch();
              candidatesQuery.refetch();
            }}
          />
        </div>
      </div>

      {/* Loading Indicator */}
      {isLoading && (
        <div className="w-full">
          <md-linear-progress indeterminate className="w-full" />
        </div>
      )}

      {/* Error State */}
      {(funnelQuery.isError || candidatesQuery.isError) && (
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] flex items-center gap-3">
          <md-icon>error_outline</md-icon>
          <span className="text-[14px]">
            {(funnelQuery.error instanceof Error && funnelQuery.error.message) ||
              (candidatesQuery.error instanceof Error && candidatesQuery.error.message) ||
              '加载试验漏斗与受试者队列失败'}
          </span>
        </div>
      )}

      {/* CONSORT Summary Cards */}
      <section aria-label="CONSORT 试验漏斗统计">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {consortCards.map((card) => (
            <div
              key={card.key}
              className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)] flex flex-col gap-1.5"
            >
              <span className="text-[13px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                {card.label}
              </span>
              <span className="text-[28px] leading-[36px] font-semibold text-[var(--md-sys-color-on-surface)]">
                {card.value}
              </span>
              <span className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                {card.hint}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <MaterialChipSet>
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <MaterialFilterChip
              key={opt.key}
              label={opt.label}
              selected={statusFilter === opt.key || undefined}
              onClick={() => setStatusFilter(opt.key)}
            />
          ))}
        </MaterialChipSet>

        <div className="w-full sm:w-[280px]">
          <md-outlined-text-field
            label="按研究编号或代号搜索"
            placeholder="例如 TRIAL-001"
            className="w-full"
            value={searchTerm}
            onInput={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setSearchTerm(target.value);
            }}
          />
        </div>
      </div>

      {/* Candidate Table */}
      <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[13px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                <th className="py-3 px-4">研究编号 (studyCode)</th>
                <th className="py-3 px-4">匿名代号 (aliasDisplay)</th>
                <th className="py-3 px-4">队列状态</th>
                <th className="py-3 px-4">试验分组 (Trial Arm)</th>
                <th className="py-3 px-4">LSAS 筛查</th>
                <th className="py-3 px-4">基线 / Day1 完成情况</th>
                <th className="py-3 px-4 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--md-sys-color-outline-variant)] text-[14px]">
              {filteredCandidates.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 px-4 text-center text-[var(--md-sys-color-on-surface-variant)]"
                  >
                    {isLoading ? '正在加载受试者队列...' : '暂无符合条件的受试者记录'}
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((candidate, index) => {
                  const statusInfo = STATUS_META[candidate.status];
                  const eligibleForRandomize = canRandomizeCandidate(candidate);
                  const rowKey = candidate.studyCode ?? `candidate-${index}`;

                  return (
                    <tr
                      key={rowKey}
                      className="hover:bg-[var(--md-sys-color-surface-container-lowest)] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-medium text-[var(--md-sys-color-on-surface)]">
                        {candidate.studyCode ?? '待分配编号'}
                      </td>
                      <td className="py-3 px-4 text-[var(--md-sys-color-on-surface)]">
                        {candidate.aliasDisplay ?? '待生成代号'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge
                            label={statusInfo.label}
                            dotColorClass={statusInfo.dotColorClass}
                            containerClassName={statusInfo.containerClassName}
                          />
                          {candidate.base7NeedsTherapyReview === true && (
                            <span
                              data-testid="therapy-review-badge"
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25"
                            >
                              心理治疗待核实
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium ${
                            isBlindMode && candidate.trialArm
                              ? 'bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]'
                              : candidate.trialArm === 'MIST'
                                ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                                : candidate.trialArm === 'CONTROL'
                                  ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                                  : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                          }`}
                        >
                          {formatTrialArm(candidate.trialArm, isBlindMode)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                            {candidate.lsasTotalScore != null
                              ? `${candidate.lsasTotalScore} 分`
                              : '未评估'}
                          </span>
                          {candidate.meetsLsasThreshold === true && (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              &gt;= 38 达标
                            </span>
                          )}
                          {candidate.meetsLsasThreshold === false && (
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]">
                              未达标
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                          <span
                            className={`px-2 py-0.5 rounded-md ${
                              candidate.baselineCovariatesCompleted
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                            }`}
                          >
                            {candidate.baselineCovariatesCompleted
                              ? '基线协变量已完成'
                              : '基线协变量未完成'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md ${
                              candidate.day1BehavioralTaskCompleted
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                            }`}
                          >
                            {candidate.day1BehavioralTaskCompleted
                              ? 'Day1任务已完成'
                              : 'Day1任务未完成'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          <TertiaryButton
                            label="详情"
                            noCollapse
                            onClick={() => setSelectedCandidate(candidate)}
                          />
                          {eligibleForRandomize && (
                            <PrimaryButton
                              label="手动随机分组"
                              icon="shuffle"
                              noCollapse
                              onClick={() => setRandomizeTarget(candidate)}
                            />
                          )}
                          {canDeferCandidate(candidate) && (
                            <OutlinedButton
                              label="暂缓入组"
                              noCollapse
                              onClick={() => {
                                setDeferTarget(candidate);
                                setDeferReason(candidate.deferralReason ?? '');
                              }}
                            />
                          )}
                          {canDropoutCandidate(candidate) && (
                            <DestructiveButton
                              icon="person_off"
                              label="记录脱落"
                              onClick={() => {
                                setDropoutTarget(candidate);
                                setDropoutStage(candidate.dropoutStage ?? 'DAY_2_6');
                                setDropoutReason(candidate.dropoutReason ?? '');
                              }}
                            />
                          )}
                          {canResolveIdentity && candidate.studyCode && (
                            <SecondaryButton
                              label="解析真实身份"
                              icon="verified_user"
                              noCollapse
                              onClick={() => {
                                setResolveTarget(candidate);
                                setResolvedIdentity(null);
                                setResolveError(null);
                              }}
                            />
                          )}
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

      {/* Candidate Detail Dialog (Hydrated with placeholderData: selectedCandidate) */}
      <GenericDialog
        open={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        title={`受试者队列详情 · ${activeDetailCandidate?.studyCode ?? '待分配编号'}`}
        maxWidth="640px"
        isLoading={selectedCandidateDetailQuery.isFetching}
        actions={
          <TertiaryButton
            label="关闭"
            noCollapse
            onClick={() => setSelectedCandidate(null)}
          />
        }
      >
        {activeDetailCandidate && (
          <div className="flex flex-col gap-4 py-1 text-[14px]">
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[var(--md-sys-color-surface-container-low)]">
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  研究编号 (studyCode)
                </div>
                <div className="font-mono font-medium mt-0.5">
                  {activeDetailCandidate.studyCode ?? '待分配'}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  匿名代号 (aliasDisplay)
                </div>
                <div className="font-medium mt-0.5">
                  {activeDetailCandidate.aliasDisplay ?? '待生成'}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  当前状态
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <StatusBadge
                    label={STATUS_META[activeDetailCandidate.status].label}
                    dotColorClass={STATUS_META[activeDetailCandidate.status].dotColorClass}
                    containerClassName={
                      STATUS_META[activeDetailCandidate.status].containerClassName
                    }
                  />
                  {activeDetailCandidate.base7NeedsTherapyReview === true && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25">
                      心理治疗待核实
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  试验分组
                </div>
                <div className="font-medium mt-0.5">
                  {formatTrialArm(activeDetailCandidate.trialArm, isBlindMode)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  LSAS 总分
                </div>
                <div className="font-medium mt-0.5">
                  {activeDetailCandidate.lsasTotalScore != null
                    ? `${activeDetailCandidate.lsasTotalScore} 分`
                    : '未评估'}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  知情同意时间
                </div>
                <div className="mt-0.5">
                  {formatTimestamp(activeDetailCandidate.consentedAt)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  随机分组时间
                </div>
                <div className="mt-0.5">
                  {formatTimestamp(activeDetailCandidate.randomizedAt)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  最近更新时间
                </div>
                <div className="mt-0.5">
                  {formatTimestamp(activeDetailCandidate.updatedAt)}
                </div>
              </div>
            </div>

            {activeDetailCandidate.deferralReason && (
              <div className="p-3 rounded-xl bg-amber-500/10 text-amber-900 dark:text-amber-200">
                <div className="text-[12px] font-medium">暂缓入组原因</div>
                <div className="mt-1">{activeDetailCandidate.deferralReason}</div>
              </div>
            )}

            {(activeDetailCandidate.dropoutReason || activeDetailCandidate.dropoutStage) && (
              <div className="p-3 rounded-xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]">
                <div className="text-[12px] font-medium">
                  脱落记录 {activeDetailCandidate.dropoutStage ? `(${activeDetailCandidate.dropoutStage})` : ''}
                </div>
                <div className="mt-1">
                  {activeDetailCandidate.dropoutReason || '未填写具体原因'}
                </div>
              </div>
            )}
          </div>
        )}
      </GenericDialog>

      {/* Manual Randomization Dialog */}
      <GenericDialog
        open={Boolean(randomizeTarget)}
        onClose={() => setRandomizeTarget(null)}
        title="确认执行随机分组"
        isLoading={randomizeMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              onClick={() => setRandomizeTarget(null)}
              disabled={randomizeMutation.isPending}
            />
            <PrimaryButton
              label={randomizeMutation.isPending ? '分组中...' : '确认随机分组'}
              icon="shuffle"
              noCollapse
              disabled={randomizeMutation.isPending || !randomizeTarget?.studyCode}
              onClick={() => {
                if (randomizeTarget?.studyCode) {
                  randomizeMutation.mutate(randomizeTarget.studyCode);
                }
              }}
            />
          </>
        }
      >
        <div className="flex flex-col gap-3 text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          <p>
            即将为受试者{' '}
            <strong className="text-[var(--md-sys-color-on-surface)] font-mono">
              {randomizeTarget?.studyCode}
            </strong>{' '}
            （{randomizeTarget?.aliasDisplay}）分配区组随机试验组别（MIST 或 CONTROL），并自动激活每日推送排程。
          </p>
          <div className="p-3 rounded-xl bg-[var(--md-sys-color-surface-container-low)] text-[13px]">
            已核验资格：LSAS &gt;= 38 达标、基线协变量已完成、Day 1 行为任务已完成。
          </div>
        </div>
      </GenericDialog>

      {/* Defer Candidate Dialog */}
      <GenericDialog
        open={Boolean(deferTarget)}
        onClose={() => setDeferTarget(null)}
        title={`暂缓入组 · ${deferTarget?.studyCode ?? ''}`}
        isLoading={deferMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              onClick={() => setDeferTarget(null)}
              disabled={deferMutation.isPending}
            />
            <PrimaryButton
              label={deferMutation.isPending ? '提交中...' : '确认暂缓入组'}
              noCollapse
              disabled={deferMutation.isPending || !deferTarget?.studyCode}
              onClick={() => {
                if (deferTarget?.studyCode) {
                  deferMutation.mutate({
                    studyCode: deferTarget.studyCode,
                    reason: deferReason.trim() || undefined,
                  });
                }
              }}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            将受试者{' '}
            <strong className="text-[var(--md-sys-color-on-surface)] font-mono">
              {deferTarget?.studyCode}
            </strong>{' '}
            标记为暂缓入组（DEFERRED），可填写暂缓原因以便后续随访跟进。
          </p>
          <md-outlined-text-field
            label="暂缓入组原因"
            type="textarea"
            rows={3}
            placeholder="请说明暂缓入组的具体情况（例如：近期考试周延后开始）"
            className="w-full"
            value={deferReason}
            onInput={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setDeferReason(target.value);
            }}
          />
        </div>
      </GenericDialog>

      {/* Dropout Candidate Dialog */}
      <GenericDialog
        open={Boolean(dropoutTarget)}
        onClose={() => setDropoutTarget(null)}
        title={`记录受试者脱落 · ${dropoutTarget?.studyCode ?? ''}`}
        isLoading={dropoutMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              onClick={() => setDropoutTarget(null)}
              disabled={dropoutMutation.isPending}
            />
            <DestructiveButton
              icon="person_off"
              label={dropoutMutation.isPending ? '提交中...' : '确认记录脱落'}
              disabled={dropoutMutation.isPending || !dropoutTarget?.studyCode}
              onClick={() => {
                if (dropoutTarget?.studyCode) {
                  dropoutMutation.mutate({
                    studyCode: dropoutTarget.studyCode,
                    stage: dropoutStage || undefined,
                    reason: dropoutReason.trim() || undefined,
                  });
                }
              }}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1">
          <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            记录脱落将终止受试者{' '}
            <strong className="text-[var(--md-sys-color-on-surface)] font-mono">
              {dropoutTarget?.studyCode}
            </strong>{' '}
            的活跃入组状态与每日测量推送。
          </p>
          <md-outlined-select
            label="脱落阶段"
            className="w-full"
            value={dropoutStage}
            onChange={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setDropoutStage(target.value);
            }}
          >
            {DROPOUT_STAGE_OPTIONS.map((opt) => (
              <md-select-option key={opt.value} value={opt.value}>
                <div slot="headline">{opt.label}</div>
              </md-select-option>
            ))}
          </md-outlined-select>
          <md-outlined-text-field
            label="脱落原因"
            type="textarea"
            rows={3}
            placeholder="请填写受试者退出试验或失访的具体原因"
            className="w-full"
            value={dropoutReason}
            onInput={(e: React.SyntheticEvent) => {
              const target = e.target as HTMLInputElement;
              setDropoutReason(target.value);
            }}
          />
        </div>
      </GenericDialog>

      {/* Audited Identity Resolve Dialog (Gated to TRIAL_ADMIN / HEAD_COUNSELLOR) */}
      <GenericDialog
        open={Boolean(resolveTarget)}
        onClose={() => {
          setResolveTarget(null);
          setResolvedIdentity(null);
          setResolveError(null);
        }}
        title={`解析真实身份 · ${resolveTarget?.studyCode ?? ''}`}
        isLoading={resolveMutation.isPending}
        actions={
          <>
            <TertiaryButton
              label="关闭"
              noCollapse
              onClick={() => {
                setResolveTarget(null);
                setResolvedIdentity(null);
                setResolveError(null);
              }}
            />
            {!resolvedIdentity && (
              <DestructiveButton
                icon="verified_user"
                label={resolveMutation.isPending ? '解析中...' : '确认解析并写入审计日志'}
                disabled={resolveMutation.isPending || !resolveTarget?.studyCode}
                onClick={() => {
                  if (resolveTarget?.studyCode) {
                    resolveMutation.mutate(resolveTarget.studyCode);
                  }
                }}
              />
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1 text-[14px]">
          <div className="p-4 rounded-xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] flex items-start gap-3">
            <md-icon className="shrink-0">gpp_maybe</md-icon>
            <div className="flex flex-col gap-1">
              <span className="font-semibold">高敏身份解析审计警告</span>
              <span className="text-[13px] leading-relaxed">
                每次调用研究编号身份解析，系统都会自动写入一条不可篡改的{' '}
                <code className="font-mono font-semibold">ResearchAccessAuditEntity</code>{' '}
                审计日志（记录操作人、目标 studyCode 与时间戳）。仅限危机干预或临床随访应急使用。
              </span>
            </div>
          </div>

          {resolveError && (
            <div className="p-3 rounded-xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] text-[13px]">
              {resolveError}
            </div>
          )}

          {resolvedIdentity ? (
            <div className="p-4 rounded-xl bg-[var(--md-sys-color-surface-container-high)] border border-[var(--md-sys-color-outline-variant)] flex flex-col gap-2">
              <div className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                已解析关联学生标识（本次查询已写入审计日志）
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--md-sys-color-on-surface-variant)]">研究编号：</span>
                <span className="font-mono font-semibold">{resolvedIdentity.studyCode}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--md-sys-color-on-surface-variant)]">学生 ID (studentId)：</span>
                <span className="font-mono text-[18px] font-bold text-[var(--md-sys-color-primary)]">
                  {resolvedIdentity.studentId}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[var(--md-sys-color-on-surface-variant)]">
              目标研究编号：
              <strong className="font-mono text-[var(--md-sys-color-on-surface)] ml-1">
                {resolveTarget?.studyCode}
              </strong>
              （匿名代号：{resolveTarget?.aliasDisplay ?? '-'}）
            </p>
          )}
        </div>
      </GenericDialog>
      </div>
    </div>
  );
}
