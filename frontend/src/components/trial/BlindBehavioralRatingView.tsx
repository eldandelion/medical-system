import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import {
  BlindQueueItemDto,
  BlindRatingResultDto,
  BlindRubricCriterionDto,
  getBlindRatingQueue,
  submitBlindRating,
} from '../../api/trial';

const MISSING_TOTAL_LABEL = '总分：缺失（需两项均评分）';
const SCORE_OPTIONS = [0, 1, 2] as const;

function normalizeCriterionScore(rawValue: number | null | undefined): number | null {
  if (rawValue === null || rawValue === undefined) return null;
  const num = Number(rawValue);
  if (Number.isNaN(num)) return null;
  return Math.max(0, Math.min(2, Math.round(num)));
}

function computeTotalScore(
  criterion1: number | null,
  criterion2: number | null
): number | null {
  if (criterion1 === null || criterion2 === null) return null;
  return criterion1 + criterion2;
}

function formatTotalScoreLabel(total: number | null): string {
  return total === null ? MISSING_TOTAL_LABEL : `总分：${total} / 4`;
}

function getCompletionBadgeStyle(ratingsCount: number): string {
  if (ratingsCount >= 2) {
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  }
  if (ratingsCount === 1) {
    return 'bg-amber-100 text-amber-800 border-amber-200';
  }
  return 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] border-[var(--md-sys-color-outline-variant)]';
}

interface RubricScoreChipGroupProps {
  title: string;
  testIdPrefix: string;
  selectedScore: number | null;
  levels: Array<{ score: number; label: string }>;
  disabled?: boolean;
  onSelect: (score: number | null) => void;
}

function getSortedCriterionLevels(criterion: BlindRubricCriterionDto | undefined): Array<{ score: number; label: string }> {
  const levels = criterion?.levels ?? [];
  return SCORE_OPTIONS.map((score) => {
    const matched = levels.find((lvl) => lvl.score === score);
    return { score, label: matched?.label ?? '' };
  });
}

function RubricScoreChipGroup({
  title,
  testIdPrefix,
  selectedScore,
  levels,
  disabled = false,
  onSelect,
}: RubricScoreChipGroupProps) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--md-sys-color-on-surface)]">{title}</span>
        <span className="text-sm font-semibold text-[var(--md-sys-color-primary)]">
          {selectedScore === null ? '未评' : `${selectedScore} 分`}
        </span>
      </div>
      <md-chip-set aria-label={title}>
        {SCORE_OPTIONS.map((score) => {
          const isSelected = selectedScore === score;
          return (
            <md-filter-chip
              key={score}
              data-testid={`${testIdPrefix}-chip-${score}`}
              label={`${score} 分`}
              selected={isSelected ? true : undefined}
              disabled={disabled || undefined}
              onClick={() => {
                if (disabled) return;
                onSelect(isSelected ? null : score);
              }}
            />
          );
        })}
      </md-chip-set>
      <div className="flex flex-col gap-1 text-xs text-[var(--md-sys-color-on-surface-variant)] px-1">
        {levels.map((level) => (
          <span key={level.score}>
            {level.score} 分：{level.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BlindBehavioralRatingView() {
  const { session } = useAuth();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();

  const [selectedToken, setSelectedToken] = React.useState<string | null>(null);
  const [prevToken, setPrevToken] = React.useState<string | null>(null);
  const [criterion1Score, setCriterion1Score] = React.useState<number | null>(null);
  const [criterion2Score, setCriterion2Score] = React.useState<number | null>(null);
  const [note, setNote] = React.useState<string>('');
  const [lastResult, setLastResult] = React.useState<BlindRatingResultDto | null>(null);

  const queueQuery = useQuery<BlindQueueItemDto[]>({
    queryKey: ['/api/research/trial/ratings/queue', session.token],
    queryFn: () => getBlindRatingQueue(session.token),
    enabled: Boolean(session.token),
  });

  const queueItems = queueQuery.data ?? [];

  const effectiveSelectedToken = React.useMemo(() => {
    if (queueItems.length === 0) return null;
    if (selectedToken && queueItems.some((item) => item.blindToken === selectedToken)) {
      return selectedToken;
    }
    const nextUnrated = queueItems.find((item) => !item.myRating);
    return (nextUnrated ?? queueItems[0]).blindToken;
  }, [queueItems, selectedToken]);

  const selectedItem = React.useMemo(
    () => queueItems.find((item) => item.blindToken === effectiveSelectedToken) ?? null,
    [queueItems, effectiveSelectedToken]
  );

  if (effectiveSelectedToken !== prevToken) {
    setPrevToken(effectiveSelectedToken);
    if (selectedItem?.myRating) {
      setCriterion1Score(normalizeCriterionScore(selectedItem.myRating.criterion1Score));
      setCriterion2Score(normalizeCriterionScore(selectedItem.myRating.criterion2Score));
      setNote(selectedItem.myRating.note ?? '');
    } else {
      setCriterion1Score(null);
      setCriterion2Score(null);
      setNote('');
    }
    if (lastResult && lastResult.blindToken !== effectiveSelectedToken) {
      setLastResult(null);
    }
  }

  const submitMutation = useMutation({
    mutationFn: (payload: {
      blindToken: string;
      criterion1Score: number | null;
      criterion2Score: number | null;
      note: string;
    }) =>
      submitBlindRating(session.token, payload.blindToken, {
        criterion1Score: payload.criterion1Score,
        criterion2Score: payload.criterion2Score,
        note: payload.note.trim() ? payload.note.trim() : null,
      }),
    onSuccess: (result) => {
      setLastResult(result);
      queryClient.invalidateQueries({
        queryKey: ['/api/research/trial/ratings/queue', session.token],
      });
      showSnackbar({ message: '盲评提交成功' });
    },
    onError: (err) => {
      showSnackbar({
        message: err instanceof Error ? err.message : '盲评提交失败，请重试',
      });
    },
  });

  const totalScore = computeTotalScore(criterion1Score, criterion2Score);
  const myRatedCount = queueItems.filter((item) => item.myRating !== null).length;
  const dualCompletedCount = queueItems.filter((item) => item.ratingsCount >= 2).length;

  const handleSelectItem = (blindToken: string) => {
    setSelectedToken(blindToken);
  };

  const isReadOnly = Boolean(selectedItem?.myRating);

  const handleSubmit = () => {
    if (!selectedItem || isReadOnly || submitMutation.isPending) return;
    submitMutation.mutate({
      blindToken: selectedItem.blindToken,
      criterion1Score,
      criterion2Score,
      note,
    });
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-6 flex flex-col gap-6">
      <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-[var(--md-sys-color-on-surface)]">
            行为任务盲态双人评分队列
          </h2>
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
            仅展示匿名盲评令牌、场景提示与两轮交互文本，独立评估沟通表现。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1 rounded-full bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)] border border-[var(--md-sys-color-outline-variant)]">
            队列样本：{queueItems.length}
          </span>
          <span className="px-3 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
            我的评分：{myRatedCount}/{queueItems.length}
          </span>
          <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
            双人齐评：{dualCompletedCount}/{queueItems.length}
          </span>
        </div>
      </div>

      {queueQuery.isLoading && (
        <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-6 flex flex-col gap-3">
          <md-linear-progress indeterminate />
          <span className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
            正在加载盲评队列...
          </span>
        </div>
      )}

      {queueQuery.isError && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-5 flex items-center justify-between gap-4">
          <div className="text-sm text-rose-800">
            加载盲评队列失败：
            {queueQuery.error instanceof Error ? queueQuery.error.message : '未知错误'}
          </div>
          <md-outlined-button onClick={() => queueQuery.refetch()}>重试</md-outlined-button>
        </div>
      )}

      {!queueQuery.isLoading && !queueQuery.isError && queueItems.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-10 text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">
          当前暂无待盲态评分的行为任务样本。
        </div>
      )}

      {!queueQuery.isLoading && !queueQuery.isError && queueItems.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 flex flex-col gap-3">
            <div className="text-xs font-medium uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)] px-1">
              盲评样本列表
            </div>
            <div className="flex flex-col gap-2.5">
              {queueItems.map((item) => {
                const isSelected = selectedItem?.blindToken === item.blindToken;
                return (
                  <button
                    key={item.blindToken}
                    type="button"
                    onClick={() => handleSelectItem(item.blindToken)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/35 shadow-sm'
                        : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] hover:bg-[var(--md-sys-color-surface-container-low)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]">
                        {item.blindToken}
                      </span>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-full border ${getCompletionBadgeStyle(
                          item.ratingsCount
                        )}`}
                      >
                        {item.ratingsCount}/2
                      </span>
                    </div>
                    <div className="text-sm font-medium text-[var(--md-sys-color-on-surface)] line-clamp-1">
                      {item.scenarioTitle}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)]">
                      <span>我的评分</span>
                      {item.myRating ? (
                        <span className="font-medium text-[var(--md-sys-color-primary)]">
                          {item.myRating.totalScore === null
                            ? '缺失（需两项均评分）'
                            : `已评 ${item.myRating.totalScore}/4 分`}
                        </span>
                      ) : (
                        <span>未评分</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedItem && (
            <div className="lg:col-span-8 flex flex-col gap-5">
              <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-md bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                        {selectedItem.blindToken}
                      </span>
                      <span
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${getCompletionBadgeStyle(
                          selectedItem.ratingsCount
                        )}`}
                      >
                        完成度 {selectedItem.ratingsCount}/2
                      </span>
                      {selectedItem.myRating && (
                        <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                          {selectedItem.myRating.totalScore === null
                            ? `我的${MISSING_TOTAL_LABEL}`
                            : `我的评分：${selectedItem.myRating.totalScore}/4`}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                      {selectedItem.scenarioTitle}
                    </h3>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--md-sys-color-surface-container-low)] p-4 border border-[var(--md-sys-color-outline-variant)]">
                  <div className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1">
                    场景提示
                  </div>
                  <p className="text-sm text-[var(--md-sys-color-on-surface)] leading-relaxed">
                    {selectedItem.scenarioPrompt}
                  </p>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="text-xs font-medium uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
                    两轮行为交互记录
                  </div>

                  <div className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-3.5">
                    <div className="text-xs font-medium text-[var(--md-sys-color-primary)] mb-1">
                      第 1 轮 · 受试者开口回应
                    </div>
                    <p className="text-sm text-[var(--md-sys-color-on-surface)] whitespace-pre-wrap">
                      {selectedItem.turn1UserText}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] p-3.5">
                    <div className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1">
                      固定脚本 NPC 回复
                    </div>
                    <p className="text-sm text-[var(--md-sys-color-on-surface)] whitespace-pre-wrap">
                      {selectedItem.turn1NpcReply}
                    </p>
                  </div>

                  {selectedItem.secondPrompt && (
                    <div className="rounded-xl bg-[var(--md-sys-color-surface-container-low)] p-3.5 border border-[var(--md-sys-color-outline-variant)]">
                      <div className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1">
                        第 2 轮引导
                      </div>
                      <p className="text-sm text-[var(--md-sys-color-on-surface)] leading-relaxed">
                        {selectedItem.secondPrompt}
                      </p>
                    </div>
                  )}

                  <div className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-3.5">
                    <div className="text-xs font-medium text-[var(--md-sys-color-primary)] mb-1">
                      第 2 轮 · 受试者推进回应
                    </div>
                    <p className="text-sm text-[var(--md-sys-color-on-surface)] whitespace-pre-wrap">
                      {selectedItem.turn2UserText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] p-5 flex flex-col gap-5">
                <div className="flex items-center justify-between gap-4">
                  <h4 className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                    盲态评分面板
                  </h4>
                  <div
                    data-testid="blind-total-score"
                    className="px-3.5 py-1.5 rounded-xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-sm font-semibold"
                  >
                    {formatTotalScoreLabel(totalScore)}
                  </div>
                </div>

                <RubricScoreChipGroup
                  title={selectedItem.rubric?.criteria?.[0]?.name || '第 1 轮请求表达 0–2'}
                  testIdPrefix="criterion1"
                  selectedScore={criterion1Score}
                  levels={getSortedCriterionLevels(selectedItem.rubric?.criteria?.[0])}
                  disabled={isReadOnly}
                  onSelect={setCriterion1Score}
                />

                <RubricScoreChipGroup
                  title={selectedItem.rubric?.criteria?.[1]?.name || '第 2 轮限制回应与协商 0–2'}
                  testIdPrefix="criterion2"
                  selectedScore={criterion2Score}
                  levels={getSortedCriterionLevels(selectedItem.rubric?.criteria?.[1])}
                  disabled={isReadOnly}
                  onSelect={setCriterion2Score}
                />

                <md-outlined-text-field
                  data-testid="blind-rating-note"
                  type="textarea"
                  rows={3}
                  label="评分备注（可选）"
                  placeholder="记录关键沟通行为或评分说明..."
                  value={note}
                  disabled={isReadOnly || undefined}
                  className="w-full"
                  onInput={(e: React.SyntheticEvent<HTMLElement>) => {
                    if (isReadOnly) return;
                    const target = e.target as HTMLElement & { value?: string };
                    setNote(target.value ?? '');
                  }}
                  onChange={(e: React.SyntheticEvent<HTMLElement>) => {
                    if (isReadOnly) return;
                    const target = e.target as HTMLElement & { value?: string };
                    setNote(target.value ?? '');
                  }}
                />

                <div className="flex items-center justify-end gap-3">
                  {isReadOnly ? (
                    <span
                      data-testid="blind-rating-readonly-badge"
                      className="text-xs font-medium px-3 py-1.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
                    >
                      已提交盲评（只读）
                    </span>
                  ) : (
                    <md-filled-button
                      disabled={submitMutation.isPending}
                      onClick={handleSubmit}
                    >
                      {submitMutation.isPending ? '提交中...' : '提交盲评'}
                    </md-filled-button>
                  )}
                </div>

                {lastResult && lastResult.blindToken === selectedItem.blindToken && (
                  <div
                    data-testid="blind-agreement-feedback"
                    className="rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-secondary-container)]/40 p-4 flex flex-col gap-1.5 text-sm"
                  >
                    <div className="font-medium text-[var(--md-sys-color-on-surface)]">
                      已保存评估员 #{lastResult.raterSlot} 评分（
                      {lastResult.totalScore === null
                        ? MISSING_TOTAL_LABEL
                        : `总分 ${lastResult.totalScore}/4`}
                      ，当前完成度 {lastResult.ratingsCount}/2）
                    </div>
                    {lastResult.ratingsCount >= 2 ||
                    lastResult.exactMatch !== null ||
                    lastResult.withinOnePoint !== null ? (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                        {lastResult.meanScore !== null && (
                          <span>双人均值：{lastResult.meanScore}</span>
                        )}
                        {lastResult.exactMatch !== null && (
                          <span>
                            完全一致：{lastResult.exactMatch ? '是（双人一致）' : '否（存在差异）'}
                          </span>
                        )}
                        {lastResult.withinOnePoint !== null && (
                          <span>
                            ±1分一致性：{lastResult.withinOnePoint ? '一致' : '分差超过1分'}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                        已记录第 1 位盲评结果，待第 2 位评估员提交后将自动计算双人一致性指标。
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
