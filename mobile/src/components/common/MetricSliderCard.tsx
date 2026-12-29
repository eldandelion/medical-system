import React from 'react';
import '@material/web/slider/slider.js';
import { SLIDER_TERTIARY_STYLE } from './sliderStyles';

export interface MetricSliderCardProps {
  /** Current metric value (`null` when optional and not yet chosen). */
  value: number | null;
  /** Displayed/bound slider position when `value` is `null`. */
  fallbackSliderValue?: number;
  min?: number;
  max?: number;
  step?: number;
  metricLabel?: string;
  ariaLabel: string;
  minLabel?: string;
  maxLabel?: string;
  unitLabel?: string;
  emptyLabel?: string;
  helperText?: string;
  clearLabel?: string;
  labeledWhenEmpty?: boolean;
  dimWhenEmpty?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
  onClear?: () => void;
}

/**
 * Shared M3 tertiary metric slider readout card (used by daily check-in and post-session surveys).
 */
export const MetricSliderCard: React.FC<MetricSliderCardProps> = ({
  value,
  fallbackSliderValue = 5,
  min = 0,
  max = 10,
  step = 1,
  metricLabel,
  ariaLabel,
  minLabel,
  maxLabel,
  unitLabel = '分',
  emptyLabel = '未选择',
  helperText,
  clearLabel = '清除',
  labeledWhenEmpty = true,
  dimWhenEmpty = false,
  disabled = false,
  onChange,
  onClear,
}) => {
  const handleSliderEvent = (e: Event) => {
    const val = Number((e.target as HTMLInputElement | null)?.value);
    if (!Number.isNaN(val)) {
      onChange(val);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center justify-center p-6 bg-[var(--md-sys-color-surface-container-low)] rounded-3xl">
        {value === null ? (
          <div className="flex items-center justify-center my-2 min-h-[52px]">
            <span className="text-2xl font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              {emptyLabel}
            </span>
          </div>
        ) : (
          <div className="flex items-baseline gap-1.5 my-1 min-h-[52px]">
            <span className="text-5xl font-extrabold font-mono text-[var(--md-sys-color-tertiary)]">
              {value}
            </span>
            <span className="text-base font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              / {max} {unitLabel}
            </span>
          </div>
        )}

        {(helperText || metricLabel) && (
          <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] mt-1">
            {helperText ?? metricLabel}
          </span>
        )}

        {onClear && value !== null && (
          <md-text-button
            className="mt-2"
            disabled={disabled || undefined}
            onClick={onClear}
          >
            {clearLabel}
          </md-text-button>
        )}
      </div>

      <div className="px-2 py-2 bg-transparent flex flex-col gap-3">
        <md-slider
          min={min}
          max={max}
          step={step}
          value={value ?? fallbackSliderValue}
          labeled={value !== null || labeledWhenEmpty}
          ticks
          className="w-full"
          disabled={disabled || undefined}
          aria-label={ariaLabel}
          style={
            dimWhenEmpty
              ? { ...SLIDER_TERTIARY_STYLE, opacity: value === null ? 0.55 : 1 }
              : SLIDER_TERTIARY_STYLE
          }
          onInput={handleSliderEvent}
          onChange={handleSliderEvent}
        ></md-slider>

        {(minLabel || maxLabel) && (
          <div className="flex justify-between items-center px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
            <span className="max-w-[45%] truncate">{minLabel}</span>
            <span className="max-w-[45%] truncate text-right">{maxLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
};
