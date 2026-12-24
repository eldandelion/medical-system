import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  DailyAvoidanceReason,
  intakeApi,
  TrialDailyLogDto,
  TrialDailyLogSubmitDto,
  TrialDailyMeasureDefinitionDto,
  TrialDailyMeasureItemDto,
} from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { TrialSuccessScreen } from './TrialPostSessionFlow';
import { ConfirmAlertDialog } from './trialSessionShared';
import {
  evaluateDaily5Completeness,
  PARTIAL_UNANSWERED_DIALOG_COPY,
  SKIP_SURVEY_DIALOG_COPY,
} from './surveyCompleteness';

export interface DailyShortMeasureSheetProps {
  open: boolean;
  measure?: TrialDailyLogDto | null;
  onClose: () => void;
  onSubmitted?: (saved: TrialDailyLogDto) => void;
}

const TOTAL_STEPS = 5;

const DAILY5_DEFAULT_INSTRUCTIONS =
  '请回想今天截至填答时的感受，以及和他人面对面、通过电话、语音或文字交流的情况。一次连续交流只算一次。即使开始时紧张，只要最终参与了交流，就只计入参与次数。只有因焦虑完全放弃的交流才计入回避次数。模拟对话、阅读和填写问卷不计入。没有发生请填 0，记不清时可以留空。';

const DEFAULT_FREQ_OPTIONS = ['从不', '很少', '有时', '经常', '总是'];
const DEFAULT_FREQ_VALUES = [0, 1, 2, 3, 4];

const SLIDER_TERTIARY_STYLE = {
  width: '100%',
  '--md-sys-color-primary': 'var(--md-sys-color-tertiary)',
  '--md-sys-color-on-primary': 'var(--md-sys-color-on-tertiary)',
  '--md-slider-active-track-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-focus-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-hover-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-pressed-handle-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-hover-state-layer-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-pressed-state-layer-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-label-container-color': 'var(--md-sys-color-tertiary)',
  '--md-slider-label-text-color': 'var(--md-sys-color-on-tertiary)',
  '--md-slider-with-tick-marks-active-container-color': 'var(--md-sys-color-on-tertiary)',
} as React.CSSProperties;

const STEP_TRANSITION = {
  initial: { opacity: 0, x: 16 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -16 },
  transition: { duration: 0.2, ease: [0.2, 0, 0, 1] as const },
};

const NON_NEGATIVE_INT_REGEX = /^\d+$/;

interface ParsedCount {
  value: number | null;
  error: string | null;
}

function parseNonNegativeInteger(raw: string): ParsedCount {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { value: null, error: null };
  }
  if (!NON_NEGATIVE_INT_REGEX.test(trimmed)) {
    return { value: null, error: '请输入非负整数（0、1、2…），或留空' };
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { value: null, error: '请输入非负整数（0、1、2…），或留空' };
  }
  return { value: num, error: null };
}

interface DerivedMetrics {
  symptomScore: number | null;
  avoidancePercent: number | null;
  avoidanceReason: DailyAvoidanceReason;
}

function computeDerivedMetrics(
  interestLow: number | null,
  moodLow: number | null,
  participated: number | null,
  avoided: number | null
): DerivedMetrics {
  const symptomScore =
    interestLow !== null && moodLow !== null ? interestLow + moodLow : null;

  if (participated === null || avoided === null) {
    return { symptomScore, avoidancePercent: null, avoidanceReason: 'MISSING' };
  }
  const total = participated + avoided;
  if (total === 0) {
    return { symptomScore, avoidancePercent: null, avoidanceReason: 'NO_OPPORTUNITY' };
  }
  const avoidancePercent = Math.round((10000 * avoided) / total) / 100;
  return { symptomScore, avoidancePercent, avoidanceReason: 'COMPUTED' };
}

function formatAvoidanceDisplay(
  percent: number | null,
  reason: DailyAvoidanceReason
): string {
  if (reason === 'NO_OPPORTUNITY') return '不适用';
  if (reason === 'MISSING' || percent === null) return '缺失';
  return `${percent.toFixed(2)}%`;
}

function formatInitialCount(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function findItem(
  definition: TrialDailyMeasureDefinitionDto | null,
  id: string
): TrialDailyMeasureItemDto | undefined {
  return definition?.items?.find((i) => i.id === id);
}

interface FrequencyChipStepProps {
  title: string;
  prompt: string;
  options: string[];
  values: number[];
  selectedValue: number | null;
  onSelect: (value: number | null) => void;
}

const FrequencyChipStep: React.FC<FrequencyChipStepProps> = ({
  title,
  prompt,
  options,
  values,
  selectedValue,
  onSelect,
}) => (
  <div className="space-y-6">
    <div className="space-y-2">
      <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)] leading-tight">
        {title}
      </h3>
      <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {prompt}
      </p>
    </div>

    <md-chip-set className="flex flex-wrap gap-2.5">
      {options.map((label, idx) => {
        const optionValue = values[idx] ?? idx;
        const isSelected = selectedValue === optionValue;
        return (
          <md-filter-chip
            key={label}
            label={label}
            selected={isSelected}
            onClick={(e: React.MouseEvent<HTMLElement>) => {
              const nextValue = isSelected ? null : optionValue;
              (e.currentTarget as HTMLElement & { selected?: boolean }).selected =
                nextValue !== null;
              onSelect(nextValue);
            }}
          />
        );
      })}
    </md-chip-set>

    <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
      当前选择：{selectedValue === null ? '未选择（可留空）' : options[values.indexOf(selectedValue)] ?? String(selectedValue)}
    </p>
  </div>
);

interface CountInputStepProps {
  title: string;
  prompt: string;
  field: 'participated' | 'avoided';
  label: string;
  rawValue: string;
  error: string | null;
  instructions: string;
  onChange: (value: string) => void;
  preview?: DerivedMetrics;
}

const CountInputStep: React.FC<CountInputStepProps> = ({
  title,
  prompt,
  field,
  label,
  rawValue,
  error,
  instructions,
  onChange,
  preview,
}) => {
  const handleFieldEvent = (e: Event) => {
    const val = (e.target as (HTMLElement & { value?: string }) | null)?.value ?? '';
    onChange(val);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)] leading-tight">
          {title}
        </h3>
        <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          {prompt}
        </p>
      </div>

      <div className="space-y-2">
        <md-outlined-text-field
          data-field={field}
          label={label}
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          placeholder="请输入非负整数，或留空"
          value={rawValue}
          error={Boolean(error)}
          error-text={error ?? undefined}
          className="w-full"
          onInput={handleFieldEvent}
          onChange={handleFieldEvent}
        />
        {error && (
          <p role="alert" className="text-xs text-[var(--md-sys-color-error)]">
            {error}
          </p>
        )}
      </div>

      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)] bg-[var(--md-sys-color-surface-container-low)] rounded-2xl p-4">
        {instructions}
      </p>

      {preview && (
        <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--md-sys-color-on-surface-variant)]">情绪和分（0–8）</span>
            <span
              data-testid="daily-preview-symptom"
              className="font-mono font-semibold text-[var(--md-sys-color-on-surface)]"
            >
              {preview.symptomScore === null ? '缺失' : preview.symptomScore}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--md-sys-color-on-surface-variant)]">回避比例</span>
            <span
              data-testid="daily-preview-avoidance"
              className="font-mono font-semibold text-[var(--md-sys-color-on-surface)]"
            >
              {formatAvoidanceDisplay(preview.avoidancePercent, preview.avoidanceReason)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export const DailyShortMeasureSheet: React.FC<DailyShortMeasureSheetProps> = ({
  open,
  measure = null,
  onClose,
  onSubmitted,
}) => {
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const [definition, setDefinition] = useState<TrialDailyMeasureDefinitionDto | null>(null);
  const [step, setStep] = useState<number>(1);
  const [completed, setCompleted] = useState<boolean>(false);
  const [moodNow, setMoodNow] = useState<number | null>(null);
  const [interestLow, setInterestLow] = useState<number | null>(null);
  const [moodLow, setMoodLow] = useState<number | null>(null);
  const [participatedRaw, setParticipatedRaw] = useState<string>('');
  const [avoidedRaw, setAvoidedRaw] = useState<string>('');
  const [savedSummary, setSavedSummary] = useState<DerivedMetrics | null>(null);
  const [savedStatus, setSavedStatus] = useState<TrialDailyLogDto['status'] | null>(null);
  const [confirmMode, setConfirmMode] = useState<'partial' | 'skip' | null>(null);
  const [partialUnansweredCount, setPartialUnansweredCount] = useState<number>(0);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);
  const latestSubmitRef = useRef<() => Promise<void>>(async () => {});

  // Pre-fill state and reset flow only when opening (false -> true) so parent
  // updating `measure` inside `onSubmitted` never bounces the user off the completion screen.
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setStep(1);
    setCompleted(false);
    setSavedSummary(null);
    setSavedStatus(null);
    setConfirmMode(null);
    setPartialUnansweredCount(0);
    setMoodNow(measure?.moodNow ?? measure?.q1MoodScore ?? null);
    setInterestLow(measure?.interestLow ?? null);
    setMoodLow(measure?.moodLow ?? null);
    setParticipatedRaw(formatInitialCount(measure?.participated));
    setAvoidedRaw(formatInitialCount(measure?.avoided));
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    let isMounted = true;
    Promise.resolve(intakeApi.getDailyMeasureDefinition?.())
      .then((def) => {
        if (isMounted && def) {
          setDefinition(def);
        }
      })
      .catch(() => null);

    return () => {
      isMounted = false;
    };
  }, [open]);

  const participatedParsed = parseNonNegativeInteger(participatedRaw);
  const avoidedParsed = parseNonNegativeInteger(avoidedRaw);

  const derivedPreview = computeDerivedMetrics(
    interestLow,
    moodLow,
    participatedParsed.error ? null : participatedParsed.value,
    avoidedParsed.error ? null : avoidedParsed.value
  );

  const handleMoodSliderEvent = (e: Event) => {
    const val = Number((e.target as (HTMLElement & { value?: string | number }) | null)?.value);
    if (!Number.isNaN(val)) {
      setMoodNow(Math.min(10, Math.max(0, Math.round(val))));
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setStep((prev) => prev - 1);
    } else {
      onClose();
    }
  };

  const isSubmitStep = step === TOTAL_STEPS;
  const isStepDisabled =
    submitting ||
    (step === 4 && Boolean(participatedParsed.error)) ||
    (step === 5 && Boolean(avoidedParsed.error));

  const canSubmit =
    !submitting && !participatedParsed.error && !avoidedParsed.error;

  const performSubmit = async () => {
    if (!canSubmit) return;

    const payload: TrialDailyLogSubmitDto = {
      q1MoodScore: moodNow,
      moodNow,
      interestLow,
      moodLow,
      participated: participatedParsed.value,
      avoided: avoidedParsed.value,
    };

    setConfirmMode(null);
    clearSubmitError();
    setSubmitting(true);
    try {
      const saved = measure?.logDate
        ? await intakeApi.submitDailyMeasureLog(payload, measure.logDate)
        : await intakeApi.submitDailyMeasureLog(payload);
      setSavedStatus(saved.status);
      setSavedSummary({
        symptomScore: saved.symptomScore ?? derivedPreview.symptomScore,
        avoidancePercent: saved.avoidancePercent ?? derivedPreview.avoidancePercent,
        avoidanceReason: saved.avoidanceReason ?? derivedPreview.avoidanceReason,
      });
      onSubmitted?.(saved);
      setCompleted(true);
    } catch (err: unknown) {
      setSubmitting(false);
      const message = err instanceof Error ? err.message : '提交每日短测失败，请重试';
      showSubmitError(message || '提交每日短测失败，请重试', () => {
        void latestSubmitRef.current();
      });
    } finally {
      setSubmitting(false);
    }
  };
  latestSubmitRef.current = performSubmit;

  const handleSubmit = () => {
    if (!canSubmit) return;
    const completeness = evaluateDaily5Completeness({
      mood_now: moodNow,
      interest_low: interestLow,
      mood_low: moodLow,
      participated: participatedParsed.value,
      avoided: avoidedParsed.value,
    });
    if (completeness.state === 'all_empty') {
      setConfirmMode('skip');
      return;
    }
    if (completeness.state === 'partial') {
      setPartialUnansweredCount(completeness.unansweredCount);
      setConfirmMode('partial');
      return;
    }
    void performSubmit();
  };

  const handlePrimaryAction = () => {
    if (isSubmitStep) {
      handleSubmit();
      return;
    }
    if (!isStepDisabled) {
      setStep((prev) => Math.min(TOTAL_STEPS, prev + 1));
    }
  };

  const instructions = definition?.countingGuidance || DAILY5_DEFAULT_INSTRUCTIONS;
  const moodItem = findItem(definition, 'mood_now') ?? findItem(definition, 'q1');
  const interestItem = findItem(definition, 'interest_low');
  const moodLowItem = findItem(definition, 'mood_low');
  const participatedItem = findItem(definition, 'participated');
  const avoidedItem = findItem(definition, 'avoided');

  const summary = savedSummary ?? derivedPreview;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="daily-measure-page"
          role="dialog"
          aria-modal="true"
          aria-label="每日短测记录"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
          className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex flex-col justify-between overflow-hidden overscroll-contain"
        >
          <SubmissionBlockingOverlay open={submitting} />
          {completed ? (
            <TrialSuccessScreen
              title={savedStatus === 'SKIPPED' ? '已记录为跳过' : '今日记录已完成'}
              description={`情绪和分：${
                summary.symptomScore === null ? '缺失' : summary.symptomScore
              } ｜ 回避比例：${formatAvoidanceDisplay(
                summary.avoidancePercent,
                summary.avoidanceReason
              )}`}
              continueLabel="返回首页"
              onContinue={onClose}
            />
          ) : (
            <>
              <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
                <md-linear-progress
                  value={step}
                  max={TOTAL_STEPS}
                  style={{
                    width: '100%',
                    '--md-linear-progress-track-height': '4px',
                    '--md-linear-progress-active-indicator-height': '4px',
                  } as React.CSSProperties}
                ></md-linear-progress>
                <div className="w-full px-4 sm:px-8 py-2.5 flex items-center gap-1 sm:gap-2">
                  <md-icon-button onClick={handleBack} aria-label="返回" disabled={submitting}>
                    <md-icon>arrow_back</md-icon>
                  </md-icon-button>
                  <div className="flex flex-col min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate leading-tight">
                      今日心情与沟通记录
                    </h2>
                    <span className="text-[11px] sm:text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] truncate mt-0.5 leading-tight flex items-center gap-1.5">
                      <span>步骤 {step} / {TOTAL_STEPS}</span>
                      <span aria-hidden="true">·</span>
                      <span>共5道题，约1分钟</span>
                    </span>
                  </div>
                </div>
              </header>

              <main className="flex-1 w-full overflow-y-auto overscroll-contain flex justify-center">
                <div className="w-full max-w-md px-5 py-6">
                  <AnimatePresence mode="wait">
                    {step === 1 && (
                      <motion.div key="daily-step-1" {...STEP_TRANSITION} className="space-y-6">
                        <div className="space-y-2">
                          <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)] leading-tight">
                            此时此刻的心情
                          </h3>
                          <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                            {moodItem?.prompt || '此时此刻，你的心情怎么样？'}
                          </p>
                        </div>

                        <div className="flex flex-col items-center justify-center p-6 bg-[var(--md-sys-color-surface-container-low)] rounded-3xl">
                          {moodNow === null ? (
                            <span className="text-3xl font-semibold text-[var(--md-sys-color-on-surface-variant)] my-2">
                              未选择
                            </span>
                          ) : (
                            <div className="flex items-baseline gap-1.5 my-1">
                              <span className="text-5xl font-extrabold font-mono text-[var(--md-sys-color-tertiary)]">
                                {moodNow}
                              </span>
                              <span className="text-base font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                                / 10 分
                              </span>
                            </div>
                          )}
                          <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] mt-1">
                            拖动滑块即可选择，不选将保持为空
                          </span>
                          {moodNow !== null && (
                            <md-text-button
                              className="mt-2"
                              onClick={() => setMoodNow(null)}
                            >
                              清除
                            </md-text-button>
                          )}
                        </div>

                        <div className="px-2 py-2 bg-transparent flex flex-col gap-3">
                          <md-slider
                            aria-label="此时此刻的心情"
                            min={moodItem?.min ?? 0}
                            max={moodItem?.max ?? 10}
                            step={moodItem?.step ?? 1}
                            value={moodNow ?? 5}
                            labeled={moodNow !== null}
                            ticks
                            className="w-full"
                            style={SLIDER_TERTIARY_STYLE}
                            onInput={handleMoodSliderEvent}
                            onChange={handleMoodSliderEvent}
                          ></md-slider>
                          <div className="flex justify-between items-center px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
                            <span>{moodItem?.anchors?.[0] || '很差'}</span>
                            <span className="text-right">{moodItem?.anchors?.[1] || '很好'}</span>
                          </div>
                        </div>
                      </motion.div>
                    )}

                    {step === 2 && (
                      <motion.div key="daily-step-2" {...STEP_TRANSITION}>
                        <FrequencyChipStep
                          title="提不起劲或没兴趣"
                          prompt={
                            interestItem?.prompt || '今天做事情时，你是否感到提不起劲或没有兴趣？'
                          }
                          options={interestItem?.options ?? DEFAULT_FREQ_OPTIONS}
                          values={interestItem?.values ?? DEFAULT_FREQ_VALUES}
                          selectedValue={interestLow}
                          onSelect={setInterestLow}
                        />
                      </motion.div>
                    )}

                    {step === 3 && (
                      <motion.div key="daily-step-3" {...STEP_TRANSITION}>
                        <FrequencyChipStep
                          title="低落、沮丧或绝望"
                          prompt={
                            moodLowItem?.prompt || '今天你是否感到心情低落、沮丧或绝望？'
                          }
                          options={moodLowItem?.options ?? DEFAULT_FREQ_OPTIONS}
                          values={moodLowItem?.values ?? DEFAULT_FREQ_VALUES}
                          selectedValue={moodLow}
                          onSelect={setMoodLow}
                        />
                      </motion.div>
                    )}

                    {step === 4 && (
                      <motion.div key="daily-step-4" {...STEP_TRANSITION}>
                        <CountInputStep
                          title="实际参与交流次数"
                          prompt={
                            participatedItem?.prompt ||
                            '今天你实际参与了多少次与他人的社交互动？'
                          }
                          field="participated"
                          label="参与次数（非负整数，可留空）"
                          rawValue={participatedRaw}
                          error={participatedParsed.error}
                          instructions={instructions}
                          onChange={setParticipatedRaw}
                        />
                      </motion.div>
                    )}

                    {step === 5 && (
                      <motion.div key="daily-step-5" {...STEP_TRANSITION}>
                        <CountInputStep
                          title="因焦虑放弃交流次数"
                          prompt={
                            avoidedItem?.prompt ||
                            '今天有多少次你原本想要或需要与他人交流，却因为紧张、害怕或担心他人评价而放弃了交流？'
                          }
                          field="avoided"
                          label="回避次数（非负整数，可留空）"
                          rawValue={avoidedRaw}
                          error={avoidedParsed.error}
                          instructions={instructions}
                          onChange={setAvoidedRaw}
                          preview={derivedPreview}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </main>

              <footer
                className="shrink-0 w-full bg-transparent px-4 sm:px-8 py-3.5 flex justify-center z-10"
                style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.875rem)' }}
              >
                <div className="w-full max-w-md">
                  <PrimaryButton
                    label={
                      isSubmitStep
                        ? submitting
                          ? '提交中...'
                          : '提交记录'
                        : '下一步'
                    }
                    icon={isSubmitStep ? 'check' : 'arrow_forward'}
                    trailingIcon
                    className="w-full h-12 min-h-[48px] text-base font-medium rounded-full"
                    disabled={isSubmitStep ? !canSubmit : isStepDisabled}
                    onClick={handlePrimaryAction}
                  />
                </div>
              </footer>
            </>
          )}
          <ConfirmAlertDialog
            open={confirmMode === 'partial'}
            ariaLabel={PARTIAL_UNANSWERED_DIALOG_COPY.ariaLabel}
            title={PARTIAL_UNANSWERED_DIALOG_COPY.title}
            icon={PARTIAL_UNANSWERED_DIALOG_COPY.icon}
            description={PARTIAL_UNANSWERED_DIALOG_COPY.getDescription(partialUnansweredCount)}
            cancelLabel={PARTIAL_UNANSWERED_DIALOG_COPY.cancelLabel}
            confirmLabel={PARTIAL_UNANSWERED_DIALOG_COPY.confirmLabel}
            confirmVariant={PARTIAL_UNANSWERED_DIALOG_COPY.confirmVariant}
            disabled={submitting}
            onCancel={() => setConfirmMode(null)}
            onConfirm={() => void performSubmit()}
          />
          <ConfirmAlertDialog
            open={confirmMode === 'skip'}
            ariaLabel={SKIP_SURVEY_DIALOG_COPY.ariaLabel}
            title={SKIP_SURVEY_DIALOG_COPY.title}
            icon={SKIP_SURVEY_DIALOG_COPY.icon}
            description={SKIP_SURVEY_DIALOG_COPY.description}
            cancelLabel={SKIP_SURVEY_DIALOG_COPY.cancelLabel}
            confirmLabel={SKIP_SURVEY_DIALOG_COPY.confirmLabel}
            confirmVariant={SKIP_SURVEY_DIALOG_COPY.confirmVariant}
            disabled={submitting}
            onCancel={() => setConfirmMode(null)}
            onConfirm={() => void performSubmit()}
          />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
