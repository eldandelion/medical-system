import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  intakeApi,
  TrialDailyLogDto,
  TrialDailyLogSubmitDto,
  TrialDailyMeasureDefinitionDto,
} from '../../api/intakeApi';
import { PrimaryButton } from '../common/Buttons';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { TrialSuccessScreen } from './TrialPostSessionFlow';

export interface DailyShortMeasureSheetProps {
  open: boolean;
  measure?: TrialDailyLogDto | null;
  onClose: () => void;
  onSubmitted?: (saved: TrialDailyLogDto) => void;
}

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

interface DailyMetricStepProps {
  title: string;
  prompt: string;
  metricLabel: string;
  ariaLabel: string;
  value: number;
  minLabel: string;
  maxLabel: string;
  onValueChange: (val: number) => void;
}

const DailyMetricStep: React.FC<DailyMetricStepProps> = ({
  title,
  prompt,
  metricLabel,
  ariaLabel,
  value,
  minLabel,
  maxLabel,
  onValueChange,
}) => {
  const handleSliderEvent = (e: Event) => {
    const val = Number((e.target as HTMLInputElement | null)?.value);
    if (!Number.isNaN(val)) onValueChange(val);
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

      <div className="flex flex-col items-center justify-center p-6 bg-[var(--md-sys-color-surface-container-low)] rounded-3xl">
        <div className="flex items-baseline gap-1.5 my-1">
          <span className="text-5xl font-extrabold font-mono text-[var(--md-sys-color-tertiary)]">
            {value}
          </span>
          <span className="text-base font-semibold text-[var(--md-sys-color-on-surface-variant)]">
            / 10 分
          </span>
        </div>
        <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] mt-1">
          {metricLabel}
        </span>
      </div>

      <div className="px-2 py-2 bg-transparent flex flex-col gap-3">
        <md-slider
          aria-label={ariaLabel}
          min={0}
          max={10}
          step={1}
          value={value}
          labeled
          ticks
          className="w-full"
          style={SLIDER_TERTIARY_STYLE}
          onInput={handleSliderEvent}
          onChange={handleSliderEvent}
        ></md-slider>
        <div className="flex justify-between items-center px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
          <span className="max-w-[45%] truncate">{minLabel}</span>
          <span className="max-w-[45%] truncate text-right">{maxLabel}</span>
        </div>
      </div>
    </div>
  );
};

export const DailyShortMeasureSheet: React.FC<DailyShortMeasureSheetProps> = ({
  open,
  measure = null,
  onClose,
  onSubmitted,
}) => {
  const { showSnackbar } = useSnackbar();
  const [definition, setDefinition] = useState<TrialDailyMeasureDefinitionDto | null>(null);
  const [step, setStep] = useState<number>(1);
  const [completed, setCompleted] = useState<boolean>(false);
  const [q1MoodScore, setQ1MoodScore] = useState<number>(5);
  const [q2HadOpportunity, setQ2HadOpportunity] = useState<boolean | null>(null);
  const [q3Avoided, setQ3Avoided] = useState<boolean | null>(null);
  const [q4TensionScore, setQ4TensionScore] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);

  // Pre-fill state and reset flow only when opening (false -> true) so parent
  // updating `measure` inside `onSubmitted` never bounces the user off the completion screen.
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setStep(1);
    setCompleted(false);
    setQ1MoodScore(measure?.q1MoodScore ?? 5);
    const hadOpp = measure?.q2HadOpportunity ?? null;
    setQ2HadOpportunity(hadOpp);
    if (hadOpp === true) {
      setQ3Avoided(measure?.q3Avoided ?? null);
      setQ4TensionScore(measure?.q4TensionScore ?? 5);
    } else {
      setQ3Avoided(null);
      setQ4TensionScore(null);
    }
  }, [open, measure]);

  // Fetch daily measure definition when sheet opens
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

  const handleSelectOpportunity = (hadOpportunity: boolean) => {
    setQ2HadOpportunity(hadOpportunity);
    if (!hadOpportunity) {
      setQ3Avoided(null);
      setQ4TensionScore(null);
    } else if (q4TensionScore === null) {
      setQ4TensionScore(measure?.q4TensionScore ?? 5);
    }
  };

  const totalSteps = q2HadOpportunity === true ? 4 : 2;
  const canSubmit =
    q2HadOpportunity !== null &&
    (q2HadOpportunity === false || q3Avoided !== null) &&
    !submitting;

  const handleBack = () => {
    if (step > 1) {
      setStep((prev) => prev - 1);
    } else {
      onClose();
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    const payload: TrialDailyLogSubmitDto = {
      q1MoodScore,
      q2HadOpportunity,
      q3Avoided: q2HadOpportunity === true ? q3Avoided : null,
      q4TensionScore: q2HadOpportunity === true ? q4TensionScore : null,
    };

    setSubmitting(true);
    try {
      const saved = measure?.logDate
        ? await intakeApi.submitDailyMeasureLog(payload, measure.logDate)
        : await intakeApi.submitDailyMeasureLog(payload);
      onSubmitted?.(saved);
      setCompleted(true);
    } catch (err: any) {
      showSnackbar({
        message: err?.message || '提交每日短测失败，请重试',
        variant: 'error',
        icon: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isSubmitStep = (step === 2 && q2HadOpportunity === false) || step === 4;
  const isNextDisabled =
    (step === 2 && q2HadOpportunity === null) ||
    (step === 3 && q3Avoided === null) ||
    submitting;

  const handlePrimaryAction = () => {
    if (isSubmitStep) {
      void handleSubmit();
      return;
    }
    if (!isNextDisabled) {
      setStep((prev) => Math.min(totalSteps, prev + 1));
    }
  };

  const q1Item = definition?.items?.find((i) => i.id === 'q1');
  const q2Item = definition?.items?.find((i) => i.id === 'q2');
  const q3Item = definition?.items?.find((i) => i.id === 'q3');
  const q4Item = definition?.items?.find((i) => i.id === 'q4');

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
          {completed ? (
            <TrialSuccessScreen
              title="今日记录已完成"
              description="感谢你的记录，数据已保存。"
              continueLabel="返回首页"
              onContinue={onClose}
            />
          ) : (
            <>
              <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
                <md-linear-progress
                  value={step}
                  max={totalSteps}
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
                      每日心情与沟通记录
                    </h2>
                    <span className="text-[11px] sm:text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] truncate mt-0.5 leading-tight block">
                      步骤 {step} / {totalSteps}
                    </span>
                  </div>
                </div>
              </header>

              <main className="flex-1 w-full overflow-y-auto overscroll-contain flex justify-center">
                <div className="w-full max-w-md px-5 py-6">
                  <AnimatePresence mode="wait">
                    {step === 1 && (
                      <motion.div key="daily-step-1" {...STEP_TRANSITION}>
                        <DailyMetricStep
                          title="总体心情"
                          prompt={
                            q1Item?.prompt || '今天此时此刻，你的总体心情怎么样？请从 0–10 中选择一个数字。'
                          }
                          metricLabel="此刻总体心情（0–10）"
                          ariaLabel="总体心情"
                          value={q1MoodScore}
                          minLabel={q1Item?.anchors?.[0] || '0=很差'}
                          maxLabel={q1Item?.anchors?.[1] || '10=很好'}
                          onValueChange={setQ1MoodScore}
                        />
                      </motion.div>
                    )}

                    {step === 2 && (
                      <motion.div key="daily-step-2" {...STEP_TRANSITION} className="space-y-6">
                        <div className="space-y-2">
                          <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)] leading-tight">
                            当日有无交往机会
                          </h3>
                          <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                            {q2Item?.prompt || '今天你是否有与真人交往或开口沟通的机会？'}
                          </p>
                        </div>

                        <md-chip-set className="flex flex-wrap gap-2.5">
                          <md-filter-chip
                            label="无机会"
                            selected={q2HadOpportunity === false}
                            onClick={(e: any) => {
                              if (e?.currentTarget) e.currentTarget.selected = true;
                              handleSelectOpportunity(false);
                            }}
                          >
                            <md-icon slot="icon">event_busy</md-icon>
                          </md-filter-chip>
                          <md-filter-chip
                            label="有机会"
                            selected={q2HadOpportunity === true}
                            onClick={(e: any) => {
                              if (e?.currentTarget) e.currentTarget.selected = true;
                              handleSelectOpportunity(true);
                            }}
                          >
                            <md-icon slot="icon">groups</md-icon>
                          </md-filter-chip>
                        </md-chip-set>

                        {definition?.countingGuidance && (
                          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)] bg-[var(--md-sys-color-surface-container-low)] rounded-2xl p-4">
                            {definition.countingGuidance}
                          </p>
                        )}
                      </motion.div>
                    )}

                    {step === 3 && (
                      <motion.div key="daily-step-3" {...STEP_TRANSITION} className="space-y-6">
                        <div className="space-y-2">
                          <h3 className="text-3xl font-normal tracking-tight font-[family-name:var(--md-ref-typeface-brand)] text-[var(--md-sys-color-on-surface)] leading-tight">
                            尝试或回避
                          </h3>
                          <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                            {q3Item?.prompt || '若有交往机会，你当时最终选择了尝试沟通还是回避？'}
                          </p>
                        </div>

                        <md-chip-set className="flex flex-wrap gap-2.5">
                          <md-filter-chip
                            label="尝试沟通"
                            selected={q3Avoided === false}
                            onClick={(e: any) => {
                              if (e?.currentTarget) e.currentTarget.selected = true;
                              setQ3Avoided(false);
                            }}
                          >
                            <md-icon slot="icon">chat</md-icon>
                          </md-filter-chip>
                          <md-filter-chip
                            label="选择了回避"
                            selected={q3Avoided === true}
                            onClick={(e: any) => {
                              if (e?.currentTarget) e.currentTarget.selected = true;
                              setQ3Avoided(true);
                            }}
                          >
                            <md-icon slot="icon">do_not_disturb_on</md-icon>
                          </md-filter-chip>
                        </md-chip-set>
                      </motion.div>
                    )}

                    {step === 4 && (
                      <motion.div key="daily-step-4" {...STEP_TRANSITION}>
                        <DailyMetricStep
                          title="该次机会紧张程度"
                          prompt={
                            q4Item?.prompt || '面对该次交往机会时，你的紧张程度是多少（0–10）？'
                          }
                          metricLabel="紧张程度（0–10）"
                          ariaLabel="该次机会紧张程度"
                          value={q4TensionScore ?? 5}
                          minLabel={q4Item?.anchors?.[0] || '0=无'}
                          maxLabel={q4Item?.anchors?.[1] || '10=极强'}
                          onValueChange={setQ4TensionScore}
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
                    disabled={isSubmitStep ? !canSubmit : isNextDisabled}
                    onClick={handlePrimaryAction}
                  />
                </div>
              </footer>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
