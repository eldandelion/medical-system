import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { MdDialog } from '@material/web/dialog/dialog';
import {
  intakeApi,
  TrialDailyLogDto,
  TrialDailyLogSubmitDto,
  TrialDailyMeasureDefinitionDto,
} from '../../api/intakeApi';
import { PrimaryButton, OutlinedButton } from '../common/Buttons';
import { setCenteredDialogAnimation } from '../../utils/dialogAnimation';
import { useSnackbar } from '../../contexts/SnackbarContext';

export interface DailyShortMeasureSheetProps {
  open: boolean;
  measure?: TrialDailyLogDto | null;
  onClose: () => void;
  onSubmitted?: (saved: TrialDailyLogDto) => void;
}

export const DailyShortMeasureSheet: React.FC<DailyShortMeasureSheetProps> = ({
  open,
  measure = null,
  onClose,
  onSubmitted,
}) => {
  const { showSnackbar } = useSnackbar();
  const [definition, setDefinition] = useState<TrialDailyMeasureDefinitionDto | null>(null);
  const [q1MoodScore, setQ1MoodScore] = useState<number>(5);
  const [q2HadOpportunity, setQ2HadOpportunity] = useState<boolean | null>(null);
  const [q3Avoided, setQ3Avoided] = useState<boolean | null>(null);
  const [q4TensionScore, setQ4TensionScore] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const dialogRef = useRef<MdDialog | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setDialogRef = useCallback((node: MdDialog | null) => {
    dialogRef.current = node;
    if (node) {
      setCenteredDialogAnimation(node);
    }
  }, []);

  // Pre-fill state from `measure` whenever sheet opens or `measure` changes
  useEffect(() => {
    if (!open) return;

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

  // Sync <md-dialog> imperative open/close with `open` prop
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;

    const handleClosed = () => {
      onCloseRef.current();
    };
    dialog.addEventListener('closed', handleClosed);
    try {
      if (!dialog.open) {
        dialog.show?.();
      }
    } catch {
      // Ignore duplicate show() in test environments
    }

    return () => {
      dialog.removeEventListener('closed', handleClosed);
      try {
        if (dialog.open) {
          dialog.close?.();
        }
      } catch {
        // Ignore close errors during unmount
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const handleSelectOpportunity = (hadOpportunity: boolean) => {
    setQ2HadOpportunity(hadOpportunity);
    if (!hadOpportunity) {
      // Clear conditional answers immediately when switching Q2 back to false
      setQ3Avoided(null);
      setQ4TensionScore(null);
    } else if (q4TensionScore === null) {
      setQ4TensionScore(measure?.q4TensionScore ?? 5);
    }
  };

  const handleSliderValue = (
    e: any,
    setter: (val: number) => void
  ) => {
    const raw = e?.target?.value ?? e?.currentTarget?.value;
    const val = Number(raw);
    if (!Number.isNaN(val)) {
      setter(val);
    }
  };

  const canSubmit =
    q2HadOpportunity !== null &&
    (q2HadOpportunity === false || q3Avoided !== null) &&
    !submitting;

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
      try {
        dialogRef.current?.close?.();
      } catch {
        // Ignore JSDOM dialog close errors
      }
      onClose();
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

  const q1Item = definition?.items?.find((i) => i.id === 'q1');
  const q2Item = definition?.items?.find((i) => i.id === 'q2');
  const q3Item = definition?.items?.find((i) => i.id === 'q3');
  const q4Item = definition?.items?.find((i) => i.id === 'q4');

  const sliderStyle = {
    width: '100%',
    '--md-sys-color-primary': 'var(--md-sys-color-primary)',
    '--md-slider-active-track-color': 'var(--md-sys-color-primary)',
    '--md-slider-handle-color': 'var(--md-sys-color-primary)',
  } as React.CSSProperties;

  return createPortal(
    <md-dialog
      ref={setDialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="每日短测记录"
      style={{
        maxWidth: 'min(440px, calc(100vw - 24px))',
        minWidth: '300px',
        '--md-dialog-container-shape': '28px',
      } as React.CSSProperties}
    >
      <div slot="headline" className="px-6 pt-6 pb-2 flex items-center justify-between gap-2">
        <div>
          <div className="text-lg font-bold text-[var(--md-sys-color-on-surface)]">
            每日心情与沟通记录
          </div>
          <div className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
            {definition?.guidance || '共4道题，约30秒'}
          </div>
        </div>
      </div>

      <div slot="content" className="px-6 py-2 space-y-5 max-h-[65vh] overflow-y-auto">
        {/* Q1: Overall Mood */}
        <section className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
              1. 总体心情
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-xs font-bold font-mono">
              {q1MoodScore} / 10
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            {q1Item?.prompt || '今天此时此刻，你的总体心情怎么样？请从 0–10 中选择一个数字。'}
          </p>

          <md-slider
            min={0}
            max={10}
            step={1}
            value={q1MoodScore}
            labeled
            ticks
            aria-label="总体心情"
            className="w-full"
            style={sliderStyle}
            onInput={(e: any) => handleSliderValue(e, setQ1MoodScore)}
            onChange={(e: any) => handleSliderValue(e, setQ1MoodScore)}
          ></md-slider>

          <div className="flex justify-between text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] px-1">
            <span>{q1Item?.anchors?.[0] || '0=很差'}</span>
            <span>{q1Item?.anchors?.[1] || '10=很好'}</span>
          </div>
        </section>

        {/* Q2: Opportunity */}
        <section className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
          <div className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
            2. 当日有无交往机会
          </div>
          <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
            {q2Item?.prompt || '今天你是否有与真人交往或开口沟通的机会？'}
          </p>

          <md-chip-set className="flex flex-wrap gap-2">
            <md-filter-chip
              label="无机会"
              selected={q2HadOpportunity === false}
              onClick={(e: any) => {
                if (e?.currentTarget) e.currentTarget.selected = true;
                handleSelectOpportunity(false);
              }}
            ></md-filter-chip>
            <md-filter-chip
              label="有机会"
              selected={q2HadOpportunity === true}
              onClick={(e: any) => {
                if (e?.currentTarget) e.currentTarget.selected = true;
                handleSelectOpportunity(true);
              }}
            ></md-filter-chip>
          </md-chip-set>

          {definition?.countingGuidance && (
            <p className="text-[11px] leading-relaxed text-[var(--md-sys-color-on-surface-variant)] bg-[var(--md-sys-color-surface)] rounded-xl p-2.5">
              {definition.countingGuidance}
            </p>
          )}
        </section>

        {/* Conditional Q3 & Q4: Only visible when q2HadOpportunity === true */}
        {q2HadOpportunity === true && (
          <div className="space-y-4">
            {/* Q3: Tried vs Avoided */}
            <section className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
              <div className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                3. 尝试或回避
              </div>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                {q3Item?.prompt || '若有交往机会，你当时最终选择了尝试沟通还是回避？'}
              </p>

              <md-chip-set className="flex flex-wrap gap-2">
                <md-filter-chip
                  label="尝试沟通"
                  selected={q3Avoided === false}
                  onClick={(e: any) => {
                    if (e?.currentTarget) e.currentTarget.selected = true;
                    setQ3Avoided(false);
                  }}
                ></md-filter-chip>
                <md-filter-chip
                  label="选择了回避"
                  selected={q3Avoided === true}
                  onClick={(e: any) => {
                    if (e?.currentTarget) e.currentTarget.selected = true;
                    setQ3Avoided(true);
                  }}
                ></md-filter-chip>
              </md-chip-set>
            </section>

            {/* Q4: Tension Score */}
            <section className="rounded-2xl p-4 bg-[var(--md-sys-color-surface-container-low)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                  4. 该次机会紧张程度
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] text-xs font-bold font-mono">
                  {q4TensionScore ?? 5} / 10
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                {q4Item?.prompt || '面对该次交往机会时，你的紧张程度是多少（0–10）？'}
              </p>

              <md-slider
                min={0}
                max={10}
                step={1}
                value={q4TensionScore ?? 5}
                labeled
                ticks
                aria-label="该次机会紧张程度"
                className="w-full"
                style={sliderStyle}
                onInput={(e: any) => handleSliderValue(e, setQ4TensionScore)}
                onChange={(e: any) => handleSliderValue(e, setQ4TensionScore)}
              ></md-slider>

              <div className="flex justify-between text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] px-1">
                <span>{q4Item?.anchors?.[0] || '0=无'}</span>
                <span>{q4Item?.anchors?.[1] || '10=极强'}</span>
              </div>
            </section>
          </div>
        )}
      </div>

      <div slot="actions" className="px-6 pb-6 pt-3 flex items-center justify-end gap-3">
        <OutlinedButton
          label="取消"
          className="h-10 min-h-[40px] px-5 text-sm"
          onClick={() => {
            try {
              dialogRef.current?.close?.();
            } catch {
              // Ignore JSDOM dialog close errors
            }
            onClose();
          }}
        />
        <PrimaryButton
          label={submitting ? '提交中...' : '提交记录'}
          icon="check"
          className="h-10 min-h-[40px] px-5 text-sm"
          disabled={!canSubmit}
          onClick={handleSubmit}
        />
      </div>
    </md-dialog>,
    document.body
  );
};
