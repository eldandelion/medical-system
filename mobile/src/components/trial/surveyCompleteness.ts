import type { ScaleQuestion, TrialAnswerValue } from '../../api/intakeApi';

export type SurveyCompletenessState = 'complete' | 'partial' | 'all_empty';

export interface SurveyCompletenessResult {
  state: SurveyCompletenessState;
  totalCount: number;
  answeredCount: number;
  unansweredCount: number;
  firstUnansweredIndex: number;
}

export const SKIPPABLE_TRIAL_SCALES = new Set([
  'trial_baseline_covariates',
  'trial_endpoint_feedback',
]);

export function isSkippableTrialScale(scaleCode: string): boolean {
  return SKIPPABLE_TRIAL_SCALES.has(scaleCode);
}

export const PARTIAL_UNANSWERED_DIALOG_COPY = {
  title: '还有题目未作答',
  getDescription: (unansweredCount: number) =>
    `还有 ${unansweredCount} 道题尚未作答。你可以返回继续填写，或确认直接提交。`,
  cancelLabel: '返回填写',
  confirmLabel: '仍然提交',
  confirmVariant: 'primary' as const,
  icon: 'warning',
  ariaLabel: '还有题目未作答',
};

export const SKIP_SURVEY_DIALOG_COPY = {
  title: '跳过整份问卷？',
  description: '所有题目均未作答。确认后本次问卷将记录为“已跳过”，而非“已完成”。',
  cancelLabel: '返回填写',
  confirmLabel: '确认跳过',
  confirmVariant: 'secondary' as const,
  icon: 'skip_next',
  ariaLabel: '跳过整份问卷？',
};

function hasNonBlankText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStructuredValueAnswered(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return !Number.isNaN(value);
  if (typeof value === 'boolean') return true;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return false;
}

function buildResult(
  totalCount: number,
  answeredCount: number,
  firstUnansweredIndex: number,
  hasOptionalFreeText: boolean
): SurveyCompletenessResult {
  const unansweredCount = totalCount - answeredCount;
  let state: SurveyCompletenessState;
  if (unansweredCount === 0) {
    state = 'complete';
  } else if (answeredCount === 0 && !hasOptionalFreeText) {
    state = 'all_empty';
  } else {
    state = 'partial';
  }
  return {
    state,
    totalCount,
    answeredCount,
    unansweredCount,
    firstUnansweredIndex: unansweredCount === 0 ? -1 : firstUnansweredIndex,
  };
}

export interface Daily5Values {
  mood_now: number | null | undefined;
  interest_low: number | null | undefined;
  mood_low: number | null | undefined;
  participated: number | null | undefined;
  avoided: number | null | undefined;
}

const DAILY5_KEYS: readonly (keyof Daily5Values)[] = [
  'mood_now',
  'interest_low',
  'mood_low',
  'participated',
  'avoided',
];

export function evaluateDaily5Completeness(values: Daily5Values): SurveyCompletenessResult {
  let answeredCount = 0;
  let firstUnansweredIndex = -1;
  DAILY5_KEYS.forEach((key, idx) => {
    if (isStructuredValueAnswered(values[key])) {
      answeredCount += 1;
    } else if (firstUnansweredIndex === -1) {
      firstUnansweredIndex = idx;
    }
  });
  return buildResult(DAILY5_KEYS.length, answeredCount, firstUnansweredIndex, false);
}

export interface PostSessionValues {
  mood_now: number | null | undefined;
  burden: number | null | undefined;
  difficulty: string[] | null | undefined;
  difficulty_other?: string | null | undefined;
}

export function evaluatePostSessionCompleteness(
  values: PostSessionValues
): SurveyCompletenessResult {
  const items: unknown[] = [values.mood_now, values.burden, values.difficulty];
  let answeredCount = 0;
  let firstUnansweredIndex = -1;
  items.forEach((val, idx) => {
    if (isStructuredValueAnswered(val)) {
      answeredCount += 1;
    } else if (firstUnansweredIndex === -1) {
      firstUnansweredIndex = idx;
    }
  });
  return buildResult(
    items.length,
    answeredCount,
    firstUnansweredIndex,
    hasNonBlankText(values.difficulty_other)
  );
}

function isMatrixQuestionAnswered(question: ScaleQuestion, value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rows = question.matrixRows ?? [];
  if (rows.length === 0) return false;
  const map = value as Record<string, unknown>;
  return rows.every((row) => hasNonBlankText(map[row.key]));
}

function hasAnyMatrixRowAnswer(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).some((v) => hasNonBlankText(v));
}

export function evaluateTrialScaleCompleteness(
  questions: ScaleQuestion[],
  answers: Record<string, TrialAnswerValue | unknown>
): SurveyCompletenessResult {
  let totalCount = 0;
  let answeredCount = 0;
  let firstUnansweredIndex = -1;
  let hasPartialContent = false;

  questions.forEach((question, idx) => {
    const typeLower = (question.type || '').toLowerCase();
    const isOptionalFreeText = question.required === false && typeLower === 'text';
    const rawValue = answers[question.id];

    if (isOptionalFreeText) {
      if (hasNonBlankText(rawValue)) {
        hasPartialContent = true;
      }
      return;
    }

    totalCount += 1;
    const isMatrix = typeLower === 'matrix_single';
    const isAnswered = isMatrix
      ? isMatrixQuestionAnswered(question, rawValue)
      : isStructuredValueAnswered(rawValue);

    if (isAnswered) {
      answeredCount += 1;
    } else {
      if (isMatrix && hasAnyMatrixRowAnswer(rawValue)) {
        hasPartialContent = true;
      }
      if (firstUnansweredIndex === -1) {
        firstUnansweredIndex = idx;
      }
    }
  });

  return buildResult(totalCount, answeredCount, firstUnansweredIndex, hasPartialContent);
}
