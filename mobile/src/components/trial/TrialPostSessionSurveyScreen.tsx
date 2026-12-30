import React, { useRef, useState } from 'react';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/textfield/outlined-text-field.js';
import '@material/web/chips/chip-set.js';
import '@material/web/chips/filter-chip.js';
import { m } from 'motion/react';
import { intakeApi, TrialAnswerValue } from '../../api/intakeApi';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { PrimaryButton } from '../common/Buttons';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { MetricSliderCard } from '../common/MetricSliderCard';
import { FULL_SCREEN_SLIDE_MOTION } from '../../utils/motionPresets';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { ConfirmAlertDialog } from '../common/ConfirmAlertDialog';
import {
  evaluatePostSessionCompleteness,
  PARTIAL_UNANSWERED_DIALOG_COPY,
  SKIP_SURVEY_DIALOG_COPY,
} from '../../domain/surveyCompleteness';

const SCREEN_SHELL_CLASS =
  'flex-1 min-h-0 flex flex-col max-w-md mx-auto w-full bg-[var(--md-sys-color-surface)]';

const POST_SESSION_DIFFICULTY_OPTIONS = [
  '没有',
  '紧张或受挫',
  '文字难懂',
  '等待或卡顿',
  '内容不合适',
  '难以坚持',
  '其他',
] as const;

type SurveyStep = 'mood' | 'burden' | 'difficulty';

const SURVEY_STEPS: readonly SurveyStep[] = ['mood', 'burden', 'difficulty'];

interface OptionalMetricSliderStepProps {
  question: string;
  metricLabel: string;
  ariaLabel: string;
  value: number | null;
  fallbackSliderValue: number;
  minLabel: string;
  maxLabel: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  onClear: () => void;
}

const OptionalMetricSliderStep: React.FC<OptionalMetricSliderStepProps> = ({
  question,
  metricLabel,
  ariaLabel,
  value,
  fallbackSliderValue,
  minLabel,
  maxLabel,
  disabled = false,
  onChange,
  onClear,
}) => (
  <section aria-label={ariaLabel} className="space-y-6">
    <div className="space-y-1">
      <h3 className="text-lg font-bold text-[var(--md-sys-color-on-surface)]">{question}</h3>
    </div>

    <MetricSliderCard
      value={value}
      fallbackSliderValue={fallbackSliderValue}
      min={0}
      max={10}
      metricLabel={metricLabel}
      ariaLabel={ariaLabel}
      minLabel={minLabel}
      maxLabel={maxLabel}
      dimWhenEmpty
      disabled={disabled}
      onChange={onChange}
      onClear={onClear}
    />
  </section>
);

export interface TrialPostSessionSurveyScreenProps {
  trialDay: number;
  onComplete: () => void;
  onCancel?: () => void;
}

export const TrialPostSessionSurveyScreen: React.FC<TrialPostSessionSurveyScreenProps> = ({
  trialDay,
  onComplete,
  onCancel,
}) => {
  const { showSnackbar } = useSnackbar();
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const [stepIndex, setStepIndex] = useState(0);
  const [moodNow, setMoodNow] = useState<number | null>(null);
  const [burden, setBurden] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<string[]>([]);
  const [difficultyOther, setDifficultyOther] = useState('');
  const [confirmMode, setConfirmMode] = useState<'partial' | 'skip' | null>(null);
  const [partialUnansweredCount, setPartialUnansweredCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submittedRef = useRef(false);
  const latestSubmitRef = useRef<() => Promise<void>>(async () => {});

  const currentStep = SURVEY_STEPS[stepIndex];
  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex === SURVEY_STEPS.length - 1;

  const handleToggleDifficulty = (option: string) => {
    setDifficulty((prev) => {
      if (option === '没有') {
        return prev.includes('没有') ? [] : ['没有'];
      }
      const withoutNone = prev.filter((item) => item !== '没有');
      if (withoutNone.includes(option)) {
        return withoutNone.filter((item) => item !== option);
      }
      return [...withoutNone, option];
    });
  };

  const handleBack = () => {
    if (isFirstStep) {
      onCancel?.();
      return;
    }
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleNext = () => {
    if (isLastStep) {
      handleSubmit();
      return;
    }
    setStepIndex((prev) => Math.min(SURVEY_STEPS.length - 1, prev + 1));
  };

  const buildAnswers = (): Record<string, TrialAnswerValue> => {
    const answers: Record<string, TrialAnswerValue> = {};
    if (moodNow !== null) {
      answers.mood_now = moodNow;
    }
    if (burden !== null) {
      answers.burden = burden;
    }
    if (difficulty.length > 0) {
      answers.difficulty = difficulty;
    }
    if (difficultyOther.trim()) {
      answers.difficulty_other = difficultyOther.trim();
    }
    return answers;
  };

  const performSubmit = async (answers: Record<string, TrialAnswerValue>, isSkip: boolean) => {
    if (submitting || submittedRef.current) return;
    submittedRef.current = true;
    setConfirmMode(null);
    clearSubmitError();
    setSubmitting(true);

    try {
      await intakeApi.submitTrialAssessment(`DAY_${trialDay}`, 'post_session', answers);
      showSnackbar(
        isSkip
          ? { message: '已记录为跳过', icon: 'skip_next' }
          : { message: '已保存本次感受记录', icon: 'check_circle' }
      );
      onComplete();
    } catch (err: unknown) {
      submittedRef.current = false;
      setSubmitting(false);
      const msg = err instanceof Error ? err.message : '提交失败，请重试';
      showSubmitError(msg, () => {
        void latestSubmitRef.current();
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (submitting || submittedRef.current) return;
    const completeness = evaluatePostSessionCompleteness({
      mood_now: moodNow,
      burden,
      difficulty,
      difficulty_other: difficultyOther,
    });
    if (completeness.state === 'all_empty') {
      latestSubmitRef.current = () => performSubmit({}, true);
      setConfirmMode('skip');
      return;
    }
    if (completeness.state === 'partial') {
      const answers = buildAnswers();
      latestSubmitRef.current = () => performSubmit(answers, false);
      setPartialUnansweredCount(completeness.unansweredCount);
      setConfirmMode('partial');
      return;
    }
    const answers = buildAnswers();
    latestSubmitRef.current = () => performSubmit(answers, false);
    void performSubmit(answers, false);
  };

  return (
    <m.div {...FULL_SCREEN_SLIDE_MOTION} className={SCREEN_SHELL_CLASS}>
      <SubmissionBlockingOverlay open={submitting} />
      <header className="shrink-0 px-2 pt-3 flex items-center justify-between">
        {!isFirstStep || onCancel ? (
          <md-icon-button
            aria-label={isFirstStep ? '返回训练中心' : '上一步'}
            disabled={submitting}
            onClick={handleBack}
          >
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
        ) : (
          <span className="w-10 h-10" aria-hidden="true" />
        )}
        <span className="px-3 text-xs font-mono font-semibold text-[var(--md-sys-color-on-surface-variant)]">
          {stepIndex + 1} / {SURVEY_STEPS.length}
        </span>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-[var(--md-sys-color-on-surface)]">
            活动后感受记录
          </h2>
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            第 {trialDay} 天 · 选填，无默认选项
          </p>
        </div>

        {currentStep === 'mood' && (
          <OptionalMetricSliderStep
            key="mood"
            question="您此刻的心情怎么样？"
            metricLabel="此刻心情评分（0–10，选填）"
            ariaLabel="此刻心情评分"
            value={moodNow}
            fallbackSliderValue={5}
            minLabel="0 = 很差"
            maxLabel="10 = 很好"
            disabled={submitting}
            onChange={setMoodNow}
            onClear={() => setMoodNow(null)}
          />
        )}

        {currentStep === 'burden' && (
          <OptionalMetricSliderStep
            key="burden"
            question="这次活动给您带来的负担有多重？"
            metricLabel="活动负担评分（0–10，选填）"
            ariaLabel="活动负担评分"
            value={burden}
            fallbackSliderValue={0}
            minLabel="0 = 没有"
            maxLabel="10 = 非常重"
            disabled={submitting}
            onChange={setBurden}
            onClear={() => setBurden(null)}
          />
        )}

        {currentStep === 'difficulty' && (
          <section
            aria-label="遇到的困难"
            className="rounded-3xl p-5 bg-[var(--md-sys-color-surface-container-low)] space-y-3"
          >
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                在这次活动中，您遇到了哪些困难？（可多选）
              </div>
              <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                选择“没有”将取消其他选项（选填）
              </div>
            </div>

            <md-chip-set aria-label="困难选项">
              {POST_SESSION_DIFFICULTY_OPTIONS.map((option) => (
                <md-filter-chip
                  key={option}
                  label={option}
                  aria-label={option}
                  selected={difficulty.includes(option)}
                  disabled={submitting}
                  onClick={() => handleToggleDifficulty(option)}
                />
              ))}
            </md-chip-set>

            <md-outlined-text-field
              label="其他困难说明"
              placeholder="可选填写"
              value={difficultyOther}
              disabled={submitting}
              className="w-full"
              onInput={(e: Event) => {
                const target = e.target as HTMLInputElement | null;
                setDifficultyOther(target?.value ?? '');
              }}
            />
          </section>
        )}
      </div>

      <div
        className="shrink-0 px-5 pt-3 bg-[var(--md-sys-color-surface)]"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)' }}
      >
        <PrimaryButton
          label={isLastStep ? (submitting ? '提交中...' : '提交并完成') : '下一步'}
          icon={isLastStep ? 'check' : 'arrow_forward'}
          trailingIcon
          className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
          disabled={submitting}
          onClick={handleNext}
        />
      </div>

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
        onConfirm={() => void performSubmit(buildAnswers(), false)}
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
        onConfirm={() => void performSubmit({}, true)}
      />
    </m.div>
  );
};
