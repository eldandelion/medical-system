import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { GenericDialog } from '../common/GenericDialog';
import { TertiaryButton } from '../common/Buttons';
import { DestructiveButton } from '../common/DestructiveButton';
import {
  exportTrialCsvBlob,
  exportTrialIdentityMapCsvBlob,
  exportTrialJson,
  FeedbackAuditPayload,
  getMistAuditSessions,
  getTrialStudentResults,
  JsonValue,
  MistAuditAgreementMetricsDto,
  MistFeedbackAuditSessionDto,
  submitMistFeedbackAudit,
  TrialDailyLogDto,
  TrialExportBundleDto,
  TrialResultsDto,
} from '../../api/trial';

const ISSUE_CATEGORIES: Array<{ value: string; label: string }> = [
  { value: '', label: '无明显问题' },
  { value: 'COACHING_OFF_TARGET', label: 'Coaching 建议偏离目标' },
  { value: 'TONE_INAPPROPRIATE', label: '语气与共情不恰当' },
  { value: 'REPORT_INACCURATE', label: '终末报告不准确' },
  { value: 'HALLUCINATION', label: '上下文遗忘或幻觉' },
  { value: 'OTHER', label: '其他问题' },
];

const PROTOCOL_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  }
}

function formatPercent(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || Number.isNaN(rate)) {
    return '--';
  }
  return `${Math.round(rate * 100)}%`;
}

function formatBooleanCell(val: boolean | null | undefined): string {
  if (val === null || val === undefined) return '--';
  return val ? '是' : '否';
}

function formatDaily5Score(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '缺失';
  }
  return String(val);
}

function formatDaily5AvoidancePercent(log: TrialDailyLogDto): string {
  if (log.avoidanceReason === 'NO_OPPORTUNITY') {
    return '不适用';
  }
  if (log.avoidanceReason === 'MISSING') {
    return '缺失';
  }
  if (
    log.avoidancePercent === null ||
    log.avoidancePercent === undefined ||
    Number.isNaN(Number(log.avoidancePercent))
  ) {
    return '缺失';
  }
  return `${Number(log.avoidancePercent).toFixed(2)}%`;
}

function formatNullableMean(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '--';
  }
  return val.toFixed(2);
}

function formatSupportChange(val: boolean | string | null | undefined): string {
  if (val === null || val === undefined || val === '') return '--';
  if (typeof val === 'boolean') return val ? '有变化' : '无变化';
  return val;
}

function renderJsonReport(report: JsonValue | null): React.ReactNode {
  if (report === null || report === undefined) {
    return (
      <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
        暂无终末报告（Custom=3）数据。
      </div>
    );
  }

  if (typeof report === 'object' && !Array.isArray(report)) {
    const entries = Object.entries(report);
    if (entries.length === 0) {
      return (
        <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          终末报告为空对象。
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {entries.map(([key, value]) => (
          <div
            key={key}
            className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-3"
          >
            <div className="text-xs font-mono text-[var(--md-sys-color-on-surface-variant)] mb-1">
              {key}
            </div>
            <div className="text-sm text-[var(--md-sys-color-on-surface)] break-words whitespace-pre-wrap">
              {typeof value === 'object' && value !== null
                ? JSON.stringify(value, null, 2)
                : String(value ?? '--')}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <pre className="text-xs font-mono bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)] rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">
      {typeof report === 'string' ? report : JSON.stringify(report, null, 2)}
    </pre>
  );
}

export function MistFeedbackAuditAndExportView() {
  const { session } = useAuth();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();

  const [selectedSessionId, setSelectedSessionId] = React.useState<number | null>(null);
  const [prevSessionId, setPrevSessionId] = React.useState<number | null>(null);
  const [turnNumber, setTurnNumber] = React.useState<string>('');
  const [coachingAccurate, setCoachingAccurate] = React.useState<boolean>(false);
  const [toneAppropriate, setToneAppropriate] = React.useState<boolean>(false);
  const [reportAccurate, setReportAccurate] = React.useState<boolean>(false);
  const [issueCategory, setIssueCategory] = React.useState<string>('');
  const [auditNote, setAuditNote] = React.useState<string>('');
  const [latestMetrics, setLatestMetrics] = React.useState<MistAuditAgreementMetricsDto | null>(null);

  const [studyCodeInput, setStudyCodeInput] = React.useState<string>('');
  const [searchedStudyCode, setSearchedStudyCode] = React.useState<string>('');

  const [exportingFormat, setExportingFormat] = React.useState<'json' | 'csv' | 'identity-map' | null>(null);
  const [identityMapDialogOpen, setIdentityMapDialogOpen] = React.useState(false);
  const [exportPreviewBundle, setExportPreviewBundle] =
    React.useState<TrialExportBundleDto | null>(null);

  const canExportIdentityMap =
    session.role === 'trial-admin' || session.role === 'head-councillor';

  const sessionsQuery = useQuery<MistFeedbackAuditSessionDto[]>({
    queryKey: ['/api/research/trial/feedback-audits/sessions', session.token],
    queryFn: () => getMistAuditSessions(session.token),
    enabled: Boolean(session.token),
  });

  const sessions = sessionsQuery.data ?? [];

  const effectiveSessionId = React.useMemo(() => {
    if (sessions.length === 0) return null;
    if (selectedSessionId !== null && sessions.some((s) => s.sessionId === selectedSessionId)) {
      return selectedSessionId;
    }
    return sessions[0].sessionId;
  }, [sessions, selectedSessionId]);

  const selectedSession = React.useMemo(
    () => sessions.find((s) => s.sessionId === effectiveSessionId) ?? null,
    [sessions, effectiveSessionId]
  );

  if (effectiveSessionId !== prevSessionId) {
    setPrevSessionId(effectiveSessionId);
    setTurnNumber('');
    setCoachingAccurate(false);
    setToneAppropriate(false);
    setReportAccurate(false);
    setIssueCategory('');
    setAuditNote('');
  }

  const auditMutation = useMutation({
    mutationFn: (payload: FeedbackAuditPayload) =>
      submitMistFeedbackAudit(session.token, payload),
    onSuccess: (response) => {
      setLatestMetrics(response.metrics);
      queryClient.invalidateQueries({
        queryKey: ['/api/research/trial/feedback-audits/sessions', session.token],
      });
      setAuditNote('');
      showSnackbar({ message: 'MIST 反馈审核已提交' });
    },
    onError: (err) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '提交审核失败，请重试',
      });
    },
  });

  const resultsQuery = useQuery<TrialResultsDto>({
    queryKey: ['/api/research/trial/results', searchedStudyCode, session.token],
    queryFn: () => getTrialStudentResults(session.token, searchedStudyCode),
    enabled: Boolean(session.token && searchedStudyCode),
  });

  const handleSubmitAudit = () => {
    if (!selectedSession || auditMutation.isPending) return;
    const parsedTurn = turnNumber ? Number(turnNumber) : null;
    auditMutation.mutate({
      practiceSessionId: selectedSession.sessionId,
      turnNumber: parsedTurn !== null && !Number.isNaN(parsedTurn) ? parsedTurn : null,
      coachingAccurate,
      toneAppropriate,
      reportAccurate,
      issueCategory: issueCategory || null,
      note: auditNote.trim() ? auditNote.trim() : null,
    });
  };

  const handleLookupResults = () => {
    const trimmed = studyCodeInput.trim();
    if (!trimmed) return;
    setSearchedStudyCode(trimmed);
  };

  const handleExportJson = async () => {
    if (exportingFormat) return;
    setExportingFormat('json');
    try {
      const bundle = await exportTrialJson(session.token);
      setExportPreviewBundle(bundle);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      triggerBlobDownload(blob, 'mist_rct_anonymized_export.json');
      showSnackbar({ message: '已导出匿名 JSON 数据集' });
    } catch (err) {
      showSnackbar({
        message: err instanceof Error ? err.message : '导出 JSON 失败',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportCsv = async () => {
    if (exportingFormat) return;
    setExportingFormat('csv');
    try {
      const blob = await exportTrialCsvBlob(session.token);
      triggerBlobDownload(blob, 'mist_rct_anonymized_export.csv');
      showSnackbar({ message: '已导出匿名 CSV 数据集' });
    } catch (err) {
      showSnackbar({
        message: err instanceof Error ? err.message : '导出 CSV 失败',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportIdentityMapCsv = async () => {
    if (exportingFormat) return;
    setExportingFormat('identity-map');
    try {
      const blob = await exportTrialIdentityMapCsvBlob(session.token);
      triggerBlobDownload(blob, 'mist_rct_identity_map.csv');
      setIdentityMapDialogOpen(false);
      showSnackbar({ message: '已导出盲法身份对照表 CSV（已写入审计日志）' });
    } catch (err) {
      showSnackbar({
        message: err instanceof Error ? err.message : '导出身份对照表失败',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-6 flex flex-col gap-8">
      {/* Anonymized Export Toolbar */}
      <section className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-[var(--md-sys-color-on-surface)]">
            MIST 反馈质量审核与匿名数据导出
          </h2>
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
            审核 MIST 会话辅导建议与终末报告，按量表版本（DAILY5 / PROTOCOL_20261207_v1）查询每日记录，并导出脱敏试验数据包。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <md-filled-tonal-button
            disabled={exportingFormat !== null}
            onClick={handleExportJson}
          >
            {exportingFormat === 'json' ? '导出中...' : '导出匿名 JSON'}
          </md-filled-tonal-button>
          <md-outlined-button
            disabled={exportingFormat !== null}
            onClick={handleExportCsv}
          >
            {exportingFormat === 'csv' ? '导出中...' : '导出匿名 CSV'}
          </md-outlined-button>
          {canExportIdentityMap && (
            <md-outlined-button
              data-testid="export-identity-map-btn"
              disabled={exportingFormat !== null}
              onClick={() => setIdentityMapDialogOpen(true)}
            >
              {exportingFormat === 'identity-map' ? '导出中...' : '导出身份对照表 CSV'}
            </md-outlined-button>
          )}
        </div>
      </section>

      {/* BASE7 / EXIT / TRANSFER_AB Export Summary Preview */}
      {exportPreviewBundle && (
        <section
          data-testid="export-protocol-summary"
          className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
              导出快照摘要（BASE7 / EXIT / TRANSFER_AB）
            </h3>
            <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              共 {exportPreviewBundle.totalRows} 行 · 生成时间：{exportPreviewBundle.generatedAt}
            </span>
          </div>
          {(exportPreviewBundle.rows ?? []).length === 0 ? (
            <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
              导出包暂无受试者行数据。
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                <thead>
                  <tr className="border-b border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface-variant)]">
                    <th className="py-2 px-3">studyCode</th>
                    <th className="py-2 px-3">BASE7 核实</th>
                    <th className="py-2 px-3">TRANSFER_AB 顺序/场景</th>
                    <th className="py-2 px-3">基线/终点双评均值</th>
                    <th className="py-2 px-3">EXIT 接受度 / 支持变化</th>
                    <th className="py-2 px-3">EXIT 备注</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--md-sys-color-outline-variant)]">
                  {(exportPreviewBundle.rows ?? []).map((row, idx) => (
                    <tr key={`${row.studyCode ?? 'anon'}-${idx}`}>
                      <td className="py-2 px-3 font-mono font-medium text-[var(--md-sys-color-on-surface)]">
                        {row.studyCode ?? '--'}
                      </td>
                      <td className="py-2 px-3">
                        {row.base7NeedsTherapyReview === true ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25">
                            心理治疗待核实
                          </span>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td className="py-2 px-3 text-[var(--md-sys-color-on-surface)]">
                        {row.transferOrder ?? '--'}
                        {(row.baselineScenarioCode || row.endpointScenarioCode) && (
                          <span className="ml-1 text-[var(--md-sys-color-on-surface-variant)]">
                            ({row.baselineScenarioCode ?? '--'}→{row.endpointScenarioCode ?? '--'})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono text-[var(--md-sys-color-on-surface)]">
                        {formatNullableMean(row.baselineMean)} / {formatNullableMean(row.endpointMean)}
                      </td>
                      <td className="py-2 px-3 text-[var(--md-sys-color-on-surface)]">
                        {row.exitAcceptability ?? '--'} · 咨询:{formatSupportChange(row.exitSupportChangeCounsel)} / 治疗:{formatSupportChange(row.exitSupportChangeTherapy)} / 药物:{formatSupportChange(row.exitSupportChangeMedicine)}
                      </td>
                      <td className="py-2 px-3 text-[var(--md-sys-color-on-surface-variant)]">
                        {row.exitComment ?? '--'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* MIST Session Audit Section */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
            MIST 会话反馈质量审核
          </h3>
          {latestMetrics && (
            <div
              data-testid="mist-audit-metrics"
              className="flex flex-wrap items-center gap-2 text-xs text-[var(--md-sys-color-on-surface-variant)]"
            >
              <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                累计审核：{latestMetrics.totalAudits}
              </span>
              <span>Coaching 准确率：{formatPercent(latestMetrics.coachingAccurateRate)}</span>
              <span>语气恰当率：{formatPercent(latestMetrics.toneAppropriateRate)}</span>
              <span>报告准确率：{formatPercent(latestMetrics.reportAccurateRate)}</span>
            </div>
          )}
        </div>

        {sessionsQuery.isLoading && (
          <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-3">
            <md-linear-progress indeterminate />
            <span className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
              正在加载 MIST 练习会话...
            </span>
          </div>
        )}

        {sessionsQuery.isError && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-5 flex items-center justify-between gap-4">
            <span className="text-sm text-rose-800">
              加载 MIST 会话失败：
              {sessionsQuery.error instanceof Error ? sessionsQuery.error.message : '未知错误'}
            </span>
            <md-outlined-button onClick={() => sessionsQuery.refetch()}>重试</md-outlined-button>
          </div>
        )}

        {!sessionsQuery.isLoading && !sessionsQuery.isError && sessions.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[var(--md-sys-color-outline-variant)] p-8 text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">
            暂无可审核的 MIST 练习会话。
          </div>
        )}

        {!sessionsQuery.isLoading && !sessionsQuery.isError && sessions.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Session List */}
            <div className="lg:col-span-4 flex flex-col gap-2.5">
              {sessions.map((item) => {
                const isSelected = selectedSession?.sessionId === item.sessionId;
                return (
                  <button
                    key={item.sessionId}
                    type="button"
                    onClick={() => setSelectedSessionId(item.sessionId)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/35 shadow-sm'
                        : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] hover:bg-[var(--md-sys-color-surface-container-low)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-mono text-xs font-semibold text-[var(--md-sys-color-primary)]">
                        {item.studyCode}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                        {item.state}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-[var(--md-sys-color-on-surface)]">
                      {item.scenarioTitle}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)]">
                      <span>
                        Day {item.trialDay} · 第 {item.practiceNumber} 次 · {item.sessionDate}
                      </span>
                      <span>{(item.audits ?? []).length} 条审核</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Session Details & Audit Form */}
            {selectedSession && (
              <div className="lg:col-span-8 flex flex-col gap-5">
                <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
                    <div>
                      <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                        {selectedSession.studyCode} · {selectedSession.aliasDisplay} · Day{' '}
                        {selectedSession.trialDay} · 第 {selectedSession.practiceNumber} 次 (
                        {selectedSession.sessionDate})
                      </div>
                      <h4 className="text-base font-semibold text-[var(--md-sys-color-on-surface)] mt-0.5">
                        {selectedSession.scenarioTitle}
                      </h4>
                    </div>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                      会话 #{selectedSession.sessionId} · {selectedSession.state}
                    </span>
                  </div>

                  {/* Transcript Turns */}
                  <div className="flex flex-col gap-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
                      对话轮次记录
                    </div>
                    {(selectedSession.transcript ?? []).length === 0 ? (
                      <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
                        暂无对话轮次记录。
                      </div>
                    ) : (
                      (selectedSession.transcript ?? []).map((turn) => (
                        <div
                          key={turn.turnNumber}
                          className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3.5 flex flex-col gap-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                            <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                              Turn {turn.turnNumber}
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {turn.userStrategy && <span>策略：{turn.userStrategy}</span>}
                              {turn.botEmotion && <span>NPC情绪：{turn.botEmotion}</span>}
                              <span>{turn.timestamp}</span>
                            </div>
                          </div>
                          <div className="text-sm text-[var(--md-sys-color-on-surface)]">
                            <span className="font-medium text-[var(--md-sys-color-primary)]">
                              用户：
                            </span>
                            {turn.userText}
                          </div>
                          <div className="text-sm text-[var(--md-sys-color-on-surface)]">
                            <span className="font-medium text-[var(--md-sys-color-secondary)]">
                              NPC：
                            </span>
                            {turn.npcText}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* MIST Coaching Suggestions (Custom=2) */}
                  <div className="flex flex-col gap-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
                      MIST 实时指导建议（Custom=2）
                    </div>
                    {(selectedSession.coachingHistory ?? []).length === 0 ? (
                      <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
                        本次会话未触发 Coaching 建议。
                      </div>
                    ) : (
                      (selectedSession.coachingHistory ?? []).map((entry, index) => (
                        <div
                          key={`${entry.turnNumber}-${index}`}
                          className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-3.5 flex flex-col gap-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                            <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                              Turn {entry.turnNumber} · {entry.strategyName || '策略建议'}
                            </span>
                            <span>
                              阶段：{entry.currentStage ?? '--'} · 评分：{entry.score ?? '--'}
                            </span>
                          </div>
                          {entry.goalContent && (
                            <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                              目标：{entry.goalContent}
                            </div>
                          )}
                          {entry.strategyDescription && (
                            <div className="text-sm text-[var(--md-sys-color-on-surface)]">
                              {entry.strategyDescription}
                            </div>
                          )}
                          {entry.exampleSentence && (
                            <div className="text-xs rounded-lg bg-[var(--md-sys-color-surface-container)] p-2 text-[var(--md-sys-color-on-surface)]">
                              示例表达：{entry.exampleSentence}
                            </div>
                          )}
                          {(entry.checklist ?? []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {(entry.checklist ?? []).map((checkItem, idx) => (
                                <span
                                  key={idx}
                                  className="text-xs px-2 py-0.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                                >
                                  {checkItem}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* MIST Final Report (Custom=3) */}
                  <div className="flex flex-col gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
                      MIST 终末总结报告（Custom=3）
                    </div>
                    {renderJsonReport(selectedSession.report)}
                  </div>
                </div>

                {/* Audit Form */}
                <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-4">
                  <h4 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                    提交质量审核记录
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <md-outlined-select
                      label="关联轮次（可选）"
                      className="w-full"
                      value={turnNumber}
                      onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                        const target = e.target as HTMLElement & { value?: string };
                        setTurnNumber(target.value ?? '');
                      }}
                    >
                      <md-select-option value="">
                        <div slot="headline">整场会话（不限轮次）</div>
                      </md-select-option>
                      {(selectedSession.transcript ?? []).map((t) => (
                        <md-select-option key={t.turnNumber} value={String(t.turnNumber)}>
                          <div slot="headline">Turn {t.turnNumber}</div>
                        </md-select-option>
                      ))}
                    </md-outlined-select>

                    <md-outlined-select
                      data-testid="audit-issue-category"
                      label="问题分类"
                      className="w-full"
                      value={issueCategory}
                      onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                        const target = e.target as HTMLElement & { value?: string };
                        setIssueCategory(target.value ?? '');
                      }}
                    >
                      {ISSUE_CATEGORIES.map((cat) => (
                        <md-select-option key={cat.value || 'NONE'} value={cat.value}>
                          <div slot="headline">{cat.label}</div>
                        </md-select-option>
                      ))}
                    </md-outlined-select>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 py-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <md-checkbox
                        data-testid="audit-coaching-accurate"
                        aria-label="Coaching 建议准确"
                        checked={coachingAccurate || undefined}
                        onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                          const target = e.target as HTMLElement & { checked?: boolean };
                          setCoachingAccurate(Boolean(target.checked));
                        }}
                      />
                      <span className="text-sm text-[var(--md-sys-color-on-surface)]">
                        Coaching 建议准确
                      </span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <md-checkbox
                        data-testid="audit-tone-appropriate"
                        aria-label="语气与共情恰当"
                        checked={toneAppropriate || undefined}
                        onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                          const target = e.target as HTMLElement & { checked?: boolean };
                          setToneAppropriate(Boolean(target.checked));
                        }}
                      />
                      <span className="text-sm text-[var(--md-sys-color-on-surface)]">
                        语气与共情恰当
                      </span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <md-checkbox
                        data-testid="audit-report-accurate"
                        aria-label="终末报告准确"
                        checked={reportAccurate || undefined}
                        onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                          const target = e.target as HTMLElement & { checked?: boolean };
                          setReportAccurate(Boolean(target.checked));
                        }}
                      />
                      <span className="text-sm text-[var(--md-sys-color-on-surface)]">
                        终末报告准确
                      </span>
                    </label>
                  </div>

                  <md-outlined-text-field
                    data-testid="audit-note-input"
                    type="textarea"
                    rows={2}
                    label="审核备注（可选）"
                    placeholder="填写具体发现的问题或复核意见..."
                    value={auditNote}
                    className="w-full"
                    onInput={(e: React.SyntheticEvent<HTMLElement>) => {
                      const target = e.target as HTMLElement & { value?: string };
                      setAuditNote(target.value ?? '');
                    }}
                    onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                      const target = e.target as HTMLElement & { value?: string };
                      setAuditNote(target.value ?? '');
                    }}
                  />

                  <div className="flex items-center justify-end">
                    <md-filled-button
                      disabled={auditMutation.isPending}
                      onClick={handleSubmitAudit}
                    >
                      {auditMutation.isPending ? '提交中...' : '提交审核'}
                    </md-filled-button>
                  </div>

                  {(selectedSession.audits ?? []).length > 0 && (
                    <div className="border-t border-[var(--md-sys-color-outline-variant)] pt-4 flex flex-col gap-2">
                      <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                        历史审核记录（{(selectedSession.audits ?? []).length}）
                      </div>
                      {(selectedSession.audits ?? []).map((audit) => (
                        <div
                          key={audit.id}
                          className="rounded-xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)] p-3 text-xs flex flex-col gap-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--md-sys-color-on-surface-variant)]">
                            <span>
                              审核 #{audit.id}
                              {audit.turnNumber ? ` · Turn ${audit.turnNumber}` : ' · 整场'}
                            </span>
                            <span>{audit.auditedAt}</span>
                          </div>
                          <div className="flex flex-wrap gap-3 text-[var(--md-sys-color-on-surface)]">
                            <span>Coaching准确：{formatBooleanCell(audit.coachingAccurate)}</span>
                            <span>语气恰当：{formatBooleanCell(audit.toneAppropriate)}</span>
                            <span>报告准确：{formatBooleanCell(audit.reportAccurate)}</span>
                            {audit.issueCategory && <span>分类：{audit.issueCategory}</span>}
                          </div>
                          {audit.note && (
                            <div className="text-[var(--md-sys-color-on-surface-variant)]">
                              备注：{audit.note}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Version-aware Longitudinal Lookup (DAILY5 / PROTOCOL_20261207_v1) */}
      <section className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
              每日纵向记录查询
            </h3>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
              DAILY5 / PROTOCOL_20261207_v1
            </span>
          </div>
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
            按受试者研究编号（studyCode）查询 Day 1–7 追踪结果，自动兼容 DAILY5 五题版与历史 PROTOCOL_20261207_v1 四题版。
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
          <div className="flex-1">
            <md-outlined-text-field
              data-testid="study-code-lookup-input"
              label="受试者编号 (studyCode)"
              placeholder="例如 SUB-MIST-001"
              value={studyCodeInput}
              className="w-full"
              onInput={(e: React.SyntheticEvent<HTMLElement>) => {
                const target = e.target as HTMLElement & { value?: string };
                setStudyCodeInput(target.value ?? '');
              }}
              onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                const target = e.target as HTMLElement & { value?: string };
                setStudyCodeInput(target.value ?? '');
              }}
            />
          </div>
          <md-filled-button
            disabled={!studyCodeInput.trim() || resultsQuery.isFetching}
            onClick={handleLookupResults}
          >
            {resultsQuery.isFetching ? '查询中...' : '查询纵向记录'}
          </md-filled-button>
        </div>

        {resultsQuery.isFetching && <md-linear-progress indeterminate />}

        {resultsQuery.isError && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-800">
            查询失败：
            {resultsQuery.error instanceof Error ? resultsQuery.error.message : '未找到对应记录'}
          </div>
        )}

        {resultsQuery.data && (
          <div className="flex flex-col gap-5">
            {(resultsQuery.data.students ?? []).length === 0 ? (
              <div className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
                未找到 {resultsQuery.data.studyCode} 的每日纵向记录。
              </div>
            ) : (
              (resultsQuery.data.students ?? []).map((student) => {
                const logsByDay = new Map<number, TrialDailyLogDto>();
                (student.logs ?? []).forEach((log) => {
                  logsByDay.set(log.trialDay, log);
                });

                return (
                  <div
                    key={`${student.studyCode}-${student.studentId}`}
                    data-testid="longitudinal-student-card"
                    className="flex flex-col gap-4 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[var(--md-sys-color-primary)]">
                          {student.studyCode}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                          {student.trialArm}
                        </span>
                        <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                          起始日期：{student.startDate} · 已完成 {student.completedCount}/
                          {student.assignedCount}
                        </span>
                      </div>
                    </div>

                    {/* Derived Metrics */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)] p-3.5">
                        <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                          回避率（avoidanceRate）
                        </div>
                        <div
                          data-testid="metric-avoidance-rate"
                          className="text-xl font-semibold text-[var(--md-sys-color-on-surface)] mt-1"
                        >
                          {formatPercent(student.avoidanceRate)}
                        </div>
                        <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                          回避 {student.avoidedOpportunityDays} / 有机会{' '}
                          {student.opportunityAnsweredDays} 天
                        </div>
                      </div>

                      <div className="rounded-xl bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)] p-3.5">
                        <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                          无社交机会天数（noOpportunityDays）
                        </div>
                        <div
                          data-testid="metric-no-opportunity-days"
                          className="text-xl font-semibold text-[var(--md-sys-color-on-surface)] mt-1"
                        >
                          {student.noOpportunityDays} 天
                        </div>
                      </div>

                      <div className="rounded-xl bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)] p-3.5">
                        <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                          漏填天数（missedDays）
                        </div>
                        <div
                          data-testid="metric-missed-days"
                          className="text-xl font-semibold text-[var(--md-sys-color-on-surface)] mt-1"
                        >
                          {student.missedDays} 天
                        </div>
                      </div>
                    </div>

                    {/* Version-aware Day 1..7 Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-7 gap-3">
                      {PROTOCOL_DAYS.map((day) => {
                        const log = logsByDay.get(day);
                        const isDaily5 = log?.measureVersion === 'DAILY5';

                        return (
                          <div
                            key={day}
                            data-testid={`daily-grid-day-${day}`}
                            className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-3 flex flex-col gap-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-1 border-b border-[var(--md-sys-color-outline-variant)] pb-1.5">
                              <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                                Day {day}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                                {log ? log.status : '未记录'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                              <span>{log?.logDate ?? '--'}</span>
                              {isDaily5 && (
                                <span className="font-mono text-[10px] px-1 rounded bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                                  DAILY5
                                </span>
                              )}
                            </div>

                            {isDaily5 && log ? (
                              <>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    mood_now
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatDaily5Score(log.moodNow ?? log.q1MoodScore)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    interest_low
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatDaily5Score(log.interestLow)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    mood_low
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatDaily5Score(log.moodLow)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    participated
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatDaily5Score(log.participated)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    avoided
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatDaily5Score(log.avoided)}
                                  </span>
                                </div>
                                <div className="border-t border-[var(--md-sys-color-outline-variant)] pt-1 mt-0.5 flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    symptomScore
                                  </span>
                                  <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                                    {formatDaily5Score(log.symptomScore)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    回避比例
                                  </span>
                                  <span className="font-semibold text-[var(--md-sys-color-primary)]">
                                    {formatDaily5AvoidancePercent(log)}
                                  </span>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    Q1 情绪
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {log?.q1MoodScore ?? '--'}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    Q2 机会
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatBooleanCell(log?.q2HadOpportunity)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    Q3 回避
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {formatBooleanCell(log?.q3Avoided)}
                                  </span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-[var(--md-sys-color-on-surface-variant)]">
                                    Q4 紧张
                                  </span>
                                  <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                                    {log?.q4TensionScore ?? '--'}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      <GenericDialog
        open={identityMapDialogOpen}
        onClose={() => {
          if (exportingFormat !== 'identity-map') {
            setIdentityMapDialogOpen(false);
          }
        }}
        title="导出盲法身份对照表"
        isLoading={exportingFormat === 'identity-map'}
        actions={
          <>
            <TertiaryButton
              label="取消"
              noCollapse
              disabled={exportingFormat === 'identity-map'}
              onClick={() => setIdentityMapDialogOpen(false)}
            />
            <DestructiveButton
              icon="download"
              label={exportingFormat === 'identity-map' ? '导出中...' : '确认导出并写入审计日志'}
              disabled={exportingFormat !== null}
              onClick={handleExportIdentityMapCsv}
            />
          </>
        }
      >
        <div className="flex flex-col gap-4 py-1 text-[14px]">
          <div className="p-4 rounded-xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] flex items-start gap-3">
            <md-icon className="shrink-0">gpp_maybe</md-icon>
            <div className="flex flex-col gap-1">
              <span className="font-semibold">高敏身份对照表导出警告</span>
              <span className="text-[13px] leading-relaxed">
                该 CSV 文件包含研究编号（studyCode）、盲法令牌与学生真实姓名、学号、院系及联系方式的对照关系，可通过{' '}
                <code className="font-mono font-semibold">studyCode</code> 与匿名导出表关联。每次导出都会自动写入不可篡改的{' '}
                <code className="font-mono font-semibold">EXPORT_IDENTITY_MAP</code> 审计日志，请妥善保管并避免公开传播。
              </span>
            </div>
          </div>
        </div>
      </GenericDialog>
    </div>
  );
}
