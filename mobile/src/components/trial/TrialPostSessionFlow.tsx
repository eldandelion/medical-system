/**
 * Shared post-session screens and MIST review report card for mobile training workspaces.
 * 1) TrialSuccessScreen (hero completion + optional report/summary children)
 * 2) TrialPostMoodScreen (single-metric post-session mood slider 0–10)
 * 3) TrialPostBurdenScreen (single-metric post-session burden slider 1–5)
 * 4) TrialNextStepScreen (re-practice steps, MD3 note field, re-practice / finish actions)
 */

import React from 'react';
import { motion } from 'motion/react';
import { TrialPracticeSessionDto } from '../../api/intakeApi';
import { OutlinedButton, PrimaryButton, SecondaryButton } from '../common/Buttons';
import { GroupedInfoList } from '../common/GroupedInfoList';

export type TrialSessionPhase =
  | 'chat'
  | 'success'
  | 'post_mood'
  | 'post_burden'
  | 'post_check'
  | 'next_step';

export function resolvePostSessionNextPhase(
  session: Pick<TrialPracticeSessionDto, 'postMood' | 'postBurden'>,
  postCheckCompleted: boolean,
): 'post_mood' | 'post_burden' | 'post_check' | null {
  if (session.postMood == null) return 'post_mood';
  if (session.postBurden == null) return 'post_burden';
  if (!postCheckCompleted) return 'post_check';
  return null;
}

export interface ParsedDimensionScore {
  dimension: string;
  score: number;
  justification?: string;
  suggestion?: string;
}

export interface ParsedMistReport {
  strengths: string[];
  dimensions: ParsedDimensionScore[];
  summary?: string;
  overallScore?: number;
}

const STRENGTH_KEYS = ['strengths_01', 'strengths_02', 'strengths_03'] as const;

const SCREEN_ENTER_MOTION = {
  initial: { opacity: 0, scale: 0.97 },
  animate: { opacity: 1, scale: 1 },
  transition: { duration: 0.22, ease: 'easeOut' as const },
};

const SCREEN_SHELL_CLASS =
  'flex-1 min-h-0 flex flex-col max-w-md mx-auto w-full bg-[var(--md-sys-color-surface)]';

const HERO_ICON_STYLE = {
  '--md-icon-size': '48px',
  fontSize: '48px',
  width: '48px',
  height: '48px',
  overflow: 'visible',
} as React.CSSProperties;

function collectNumberedStrengths(obj: Record<string, unknown>, target: string[]): void {
  for (const key of STRENGTH_KEYS) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      target.push(val.trim());
    }
  }
}

function toDimensionScore(
  obj: Record<string, unknown>,
  trimDimension: boolean
): ParsedDimensionScore | null {
  if (typeof obj.dimension !== 'string') return null;
  const dimension = trimDimension ? obj.dimension.trim() : obj.dimension;
  if (trimDimension && !dimension) return null;

  const raw = typeof obj.score === 'number' ? obj.score : Number(obj.score ?? 0);
  const score = Number.isFinite(raw) ? Math.min(10, Math.max(0, raw)) : 0;

  return {
    dimension,
    score,
    justification: typeof obj.justification === 'string' ? obj.justification : undefined,
    suggestion: typeof obj.suggestion === 'string' ? obj.suggestion : undefined,
  };
}

export function parseMistReport(rawReport: unknown): ParsedMistReport | null {
  if (!rawReport) return null;

  const listCandidate = Array.isArray(rawReport) ? rawReport
    : typeof rawReport === 'object' && Array.isArray((rawReport as Record<string, unknown>).items)
      ? ((rawReport as Record<string, unknown>).items as unknown[]) : null;

  if (listCandidate) {
    const strengths: string[] = [];
    const dimensions: ParsedDimensionScore[] = [];
    for (const item of listCandidate) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      collectNumberedStrengths(obj, strengths);
      const parsedDim = toDimensionScore(obj, true);
      if (parsedDim) dimensions.push(parsedDim);
    }
    if (strengths.length > 0 || dimensions.length > 0) {
      return { strengths, dimensions };
    }
  }

  if (typeof rawReport === 'object') {
    const obj = rawReport as Record<string, unknown>;
    const strengths: string[] = [];
    collectNumberedStrengths(obj, strengths);
    if (Array.isArray(obj.strengths)) {
      for (const s of obj.strengths) {
        if (typeof s === 'string' && s.trim()) strengths.push(s.trim());
      }
    }

    const dimensions: ParsedDimensionScore[] = [];
    if (Array.isArray(obj.dimensions)) {
      for (const d of obj.dimensions) {
        if (!d || typeof d !== 'object') continue;
        const parsedDim = toDimensionScore(d as Record<string, unknown>, false);
        if (parsedDim) dimensions.push(parsedDim);
      }
    }

    return {
      strengths,
      dimensions,
      summary: typeof obj.summary === 'string' ? obj.summary : undefined,
      overallScore: typeof obj.overall_score === 'number' ? obj.overall_score : undefined,
    };
  }

  return null;
}

const DimensionScoreRow: React.FC<{ dim: ParsedDimensionScore }> = ({ dim }) => (
  <div className="rounded-xl p-3 bg-[var(--md-sys-color-surface)] space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-bold text-[var(--md-sys-color-on-surface)]">{dim.dimension}</span>
      <span className="text-xs font-mono font-bold text-[var(--md-sys-color-primary)]">{dim.score} / 10</span>
    </div>
    <md-linear-progress value={dim.score} max={10} />
    {dim.justification && (
      <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
        评价：{dim.justification}
      </p>
    )}
    {dim.suggestion && (
      <p className="text-[11px] text-[var(--md-sys-color-primary)]">
        建议：{dim.suggestion}
      </p>
    )}
  </div>
);

export const MistReportCard: React.FC<{ report: ParsedMistReport }> = ({ report }) => (
  <div className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
    <div className="flex items-center justify-between">
      <h3 className="text-base font-bold text-[var(--md-sys-color-on-surface)]">练习复盘报告</h3>
      {typeof report.overallScore === 'number' && (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
          综合 {report.overallScore} 分
        </span>
      )}
    </div>

    {report.summary && (
      <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {report.summary}
      </p>
    )}

    {report.strengths.length > 0 && (
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-[var(--md-sys-color-primary)]">本次表现亮点</div>
        <ul className="space-y-1.5">
          {report.strengths.map((item, idx) => (
            <li key={idx} className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface)] bg-[var(--md-sys-color-primary-container)]/40 px-3 py-2 rounded-xl">
              {item}
            </li>
          ))}
        </ul>
      </div>
    )}

    {report.dimensions.length > 0 && (
      <div className="space-y-2 pt-1">
        <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
          四维能力评估（0–10 分）
        </div>
        {report.dimensions.map((dim, idx) => (
          <DimensionScoreRow key={`${dim.dimension}-${idx}`} dim={dim} />
        ))}
      </div>
    )}
  </div>
);

export interface TrialSuccessScreenProps {
  title: string;
  subtitle?: string;
  description?: string;
  attemptNumber?: number;
  continueLabel?: string;
  onContinue: () => void;
  children?: React.ReactNode;
}

export const TrialSuccessScreen: React.FC<TrialSuccessScreenProps> = ({
  title,
  subtitle,
  description,
  attemptNumber,
  continueLabel,
  onContinue,
  children,
}) => (
  <motion.div {...SCREEN_ENTER_MOTION} className={SCREEN_SHELL_CLASS}>
    <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 flex flex-col items-center">
      <div className="w-full flex flex-col items-center my-auto">
        <div className="w-20 h-20 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center mb-6 shadow-md animate-bounce shrink-0">
          <md-icon style={HERO_ICON_STYLE}>task_alt</md-icon>
        </div>
        {attemptNumber != null && (
          <span className="mb-2 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)]">
            第 {attemptNumber} 次尝试
          </span>
        )}
        <h2 className="text-2xl font-bold text-[var(--md-sys-color-on-surface)] text-center">
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm font-medium text-[var(--md-sys-color-primary)] mt-1 text-center">
            {subtitle}
          </p>
        )}
        {description && (
          <p className="text-sm text-[var(--md-sys-color-on-surface-variant)] mt-3 leading-relaxed max-w-xs text-center">
            {description}
          </p>
        )}
        {children && <div className="w-full mt-6">{children}</div>}
      </div>
    </div>

    <div className="shrink-0 px-5 pb-6 pt-3">
      <PrimaryButton
        label={continueLabel ?? '继续'}
        icon="arrow_forward"
        trailingIcon
        className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
        onClick={onContinue}
      />
    </div>
  </motion.div>
);

interface TrialPostMetricScreenProps {
  trialDay: number;
  metricLabel: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  minLabel: string;
  maxLabel: string;
  onValueChange: (value: number) => void;
  saving?: boolean;
  onSaveAndContinue: () => void;
  onCancel?: () => void;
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

const TrialPostMetricScreen: React.FC<TrialPostMetricScreenProps> = ({
  trialDay,
  metricLabel,
  ariaLabel,
  value,
  min,
  max,
  minLabel,
  maxLabel,
  onValueChange,
  saving = false,
  onSaveAndContinue,
  onCancel,
}) => {
  const handleSliderEvent = (e: Event) => {
    const val = Number((e.target as HTMLInputElement | null)?.value);
    if (!Number.isNaN(val)) onValueChange(val);
  };

  return (
    <motion.div {...SCREEN_ENTER_MOTION} className={SCREEN_SHELL_CLASS}>
      {onCancel && (
        <header className="shrink-0 px-2 pt-3 flex items-center">
          <md-icon-button
            aria-label="返回训练中心"
            disabled={saving}
            onClick={onCancel}
          >
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
        </header>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 space-y-6">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-[var(--md-sys-color-on-surface)]">
            记录练习后感受
          </h2>
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            第 {trialDay} 天
          </p>
        </div>

        <div className="flex flex-col items-center justify-center p-6 bg-[var(--md-sys-color-surface-container-low)] rounded-3xl">
          <div className="flex items-baseline gap-1.5 my-1">
            <span className="text-5xl font-extrabold font-mono text-[var(--md-sys-color-tertiary)]">
              {value}
            </span>
            <span className="text-base font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              / {max} 分
            </span>
          </div>
          <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] mt-1">
            {metricLabel}
          </span>
        </div>

        <div className="px-2 py-2 bg-transparent flex flex-col gap-3">
          <md-slider
            aria-label={ariaLabel}
            min={min}
            max={max}
            step={1}
            value={value}
            labeled
            ticks
            className="w-full"
            style={SLIDER_TERTIARY_STYLE}
            onInput={handleSliderEvent}
            onChange={handleSliderEvent}
          />
          <div className="flex justify-between items-center px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            <span className="max-w-[45%] truncate">{minLabel}</span>
            <span className="max-w-[45%] truncate text-right">{maxLabel}</span>
          </div>
        </div>
      </div>

      <div className="shrink-0 px-5 pb-6 pt-3">
        <PrimaryButton
          label={saving ? '保存中...' : '保存并继续'}
          icon="arrow_forward"
          trailingIcon
          className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
          disabled={saving}
          onClick={onSaveAndContinue}
        />
      </div>
    </motion.div>
  );
};

export interface TrialPostMoodScreenProps {
  trialDay: number;
  postMood: number;
  onPostMoodChange: (value: number) => void;
  saving?: boolean;
  onSaveAndContinue: () => void;
  onCancel?: () => void;
}

export const TrialPostMoodScreen: React.FC<TrialPostMoodScreenProps> = ({
  trialDay,
  postMood,
  onPostMoodChange,
  saving = false,
  onSaveAndContinue,
  onCancel,
}) => (
  <TrialPostMetricScreen
    trialDay={trialDay}
    metricLabel="练习后心情评分（0–10）"
    ariaLabel="练习后心情评分"
    value={postMood}
    min={0}
    max={10}
    minLabel="0 = 很差"
    maxLabel="10 = 很好"
    onValueChange={onPostMoodChange}
    saving={saving}
    onSaveAndContinue={onSaveAndContinue}
    onCancel={onCancel}
  />
);

export interface TrialPostBurdenScreenProps {
  trialDay: number;
  postBurden: number;
  onPostBurdenChange: (value: number) => void;
  saving?: boolean;
  onSaveAndContinue: () => void;
  onCancel?: () => void;
}

export const TrialPostBurdenScreen: React.FC<TrialPostBurdenScreenProps> = ({
  trialDay,
  postBurden,
  onPostBurdenChange,
  saving = false,
  onSaveAndContinue,
  onCancel,
}) => (
  <TrialPostMetricScreen
    trialDay={trialDay}
    metricLabel="主观心理负担（1–5）"
    ariaLabel="主观心理负担"
    value={postBurden}
    min={1}
    max={5}
    minLabel="1 = 几乎无负担"
    maxLabel="5 = 负担很重"
    onValueChange={onPostBurdenChange}
    saving={saving}
    onSaveAndContinue={onSaveAndContinue}
    onCancel={onCancel}
  />
);

export interface TrialNextStepScreenProps {
  title: string;
  description?: string;
  ariaLabel?: string;
  attemptNumber?: number;
  selfAssessmentCompleted?: boolean;
  repracticeCount: number;
  repracticeSteps?: Array<{ step: number; instruction: string }>;
  repracticeNote: string;
  noteLabel: string;
  notePlaceholder: string;
  repracticing?: boolean;
  noteDisabled?: boolean;
  onRepracticeNoteChange: (value: string) => void;
  onRepractice: () => void;
  onFinish: () => void;
}

export const TrialNextStepScreen: React.FC<TrialNextStepScreenProps> = ({
  title,
  description,
  ariaLabel,
  attemptNumber,
  selfAssessmentCompleted = false,
  repracticeCount,
  repracticeSteps,
  repracticeNote,
  noteLabel,
  notePlaceholder,
  repracticing = false,
  noteDisabled = false,
  onRepracticeNoteChange,
  onRepractice,
  onFinish,
}) => {
  const finishLabel = selfAssessmentCompleted
    ? '返回训练中心'
    : (attemptNumber ?? 1) > 1
      ? '完成练习，进入自评'
      : '跳过再练，进入自评';

  return (
    <motion.section aria-label={ariaLabel} {...SCREEN_ENTER_MOTION} className={SCREEN_SHELL_CLASS}>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-[var(--md-sys-color-on-surface)]">{title}</h2>
          <span className="shrink-0 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)]">
            已再练 {repracticeCount} 次
          </span>
        </div>

        {description && (
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            {description}
          </p>
        )}

        {repracticeSteps && repracticeSteps.length > 0 && (
          <GroupedInfoList
            items={repracticeSteps.map((step) => ({
              id: `repractice-step-${step.step}`,
              label: `第 ${step.step} 步：${step.instruction}`,
              value: '',
              labelClassName: 'whitespace-normal! text-xs! leading-relaxed! font-normal!',
            }))}
            fallbackText=""
          />
        )}

        <md-outlined-text-field
          type="textarea"
          rows={2}
          maxLength={1000}
          label={noteLabel}
          placeholder={notePlaceholder}
          value={repracticeNote}
          disabled={repracticing || noteDisabled}
          className="w-full"
          onInput={(e: Event) => {
            const target = e.target as HTMLInputElement | null;
            onRepracticeNoteChange(target?.value ?? '');
          }}
        />
      </div>

      <div className="shrink-0 px-5 pb-6 pt-3 space-y-2.5">
        <SecondaryButton
          label={repracticing ? '准备新练习...' : '针对难点再练一次'}
          icon="replay"
          className="w-full h-12 min-h-[48px] rounded-full text-sm font-semibold"
          disabled={repracticing}
          onClick={onRepractice}
        />
        <OutlinedButton
          label={finishLabel}
          className="w-full h-11 min-h-[44px] rounded-full text-sm"
          disabled={repracticing}
          onClick={onFinish}
        />
      </div>
    </motion.section>
  );
};
