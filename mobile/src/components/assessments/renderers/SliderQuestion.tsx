import React from 'react';
import '@material/web/slider/slider.js';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
import { getEventTargetValue } from '../../../utils/errorMessage';
import { TertiaryButton } from '../../common/Buttons';
import { SLIDER_TERTIARY_STYLE } from '../../common/sliderStyles';

export interface SliderQuestionProps {
  question: ScaleQuestion;
  answer: ScaleAnswerValue | undefined;
  noPrefill: boolean;
  onChange: (value: number) => void;
  onClear: () => void;
}

export const SliderQuestion: React.FC<SliderQuestionProps> = ({
  question,
  answer,
  noPrefill,
  onChange,
  onClear,
}) => {
  const hasSliderValue = typeof answer === 'number' && !Number.isNaN(answer);
  const isNoPrefill = Boolean(noPrefill || question.required === false);
  const displayValue = hasSliderValue
    ? String(answer)
    : isNoPrefill
    ? '未选择'
    : String(question.min ?? 0);

  return (
    <div className="space-y-6 pt-2">
      {/* Score display card */}
      <div className="flex flex-col items-center justify-center p-6 bg-[var(--md-sys-color-surface-container-low)] rounded-3xl">
        <div className="flex items-baseline gap-1.5 my-1">
          <span
            className={`font-extrabold ${
              hasSliderValue || !isNoPrefill
                ? 'text-5xl text-[var(--md-sys-color-tertiary)] font-mono'
                : 'text-2xl text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            {displayValue}
          </span>
          {(hasSliderValue || !isNoPrefill) && (
            <span className="text-base font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              / {question.max ?? 10} 分
            </span>
          )}
        </div>
        <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] mt-1">
          {hasSliderValue || !isNoPrefill ? '当前选择分值' : '拖动滑块以选择分值'}
        </span>
        {isNoPrefill && hasSliderValue && (
          <div className="mt-3">
            <TertiaryButton
              label="清除"
              icon="close"
              className="min-h-[44px] px-3 text-xs"
              onClick={onClear}
            />
          </div>
        )}
      </div>

      {/* Seek bar control */}
      <div className="px-2 py-2 bg-transparent flex flex-col gap-3">
        <md-slider
          min={question.min ?? 0}
          max={question.max ?? 10}
          step={question.step ?? 1}
          value={hasSliderValue ? answer : (question.min ?? 0)}
          labeled
          ticks
          className={`w-full ${!hasSliderValue && isNoPrefill ? 'opacity-65' : ''}`}
          style={SLIDER_TERTIARY_STYLE}
          onInput={(e: Event) => {
            const val = Number(getEventTargetValue(e));
            if (!isNaN(val)) {
              onChange(val);
            }
          }}
          onChange={(e: Event) => {
            const val = Number(getEventTargetValue(e));
            if (!isNaN(val)) {
              onChange(val);
            }
          }}
        ></md-slider>

        {/* Boundary labels */}
        <div className="flex justify-between items-center px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
          <span className="max-w-[45%] truncate">{question.minLabel || `${question.min ?? 0} 分`}</span>
          <span className="max-w-[45%] truncate text-right">{question.maxLabel || `${question.max ?? 10} 分`}</span>
        </div>
      </div>
    </div>
  );
};
