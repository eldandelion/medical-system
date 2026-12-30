import React from 'react';
import '@material/web/slider/slider.js';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
import { getMessages } from '../../../i18n';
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
  const messages = getMessages();
  const sliderMessages = messages.assessments.slider;
  const min = question.min ?? 0;
  const max = question.max ?? 10;
  const hasSliderValue = typeof answer === 'number' && !Number.isNaN(answer);
  const isNoPrefill = Boolean(noPrefill || question.required === false);
  const showNumericValue = hasSliderValue || !isNoPrefill;
  const displayValue = hasSliderValue
    ? String(answer)
    : isNoPrefill
    ? sliderMessages.unselected
    : String(min);

  const handleSliderEvent = (e: Event) => {
    const val = Number(getEventTargetValue(e));
    if (!Number.isNaN(val)) {
      onChange(val);
    }
  };

  return (
    <div className="space-y-6 pt-2">
      {/* Score display card */}
      <div className="flex flex-col items-center justify-center p-6 bg-[var(--md-sys-color-surface-container-low)] rounded-3xl">
        <div className="flex items-baseline gap-1.5 my-1">
          <span
            className={`font-extrabold ${
              showNumericValue
                ? 'text-5xl text-[var(--md-sys-color-tertiary)] font-mono'
                : 'text-2xl text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            {displayValue}
          </span>
          {showNumericValue && (
            <span className="text-base font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              {sliderMessages.maxScoreSuffix(max)}
            </span>
          )}
        </div>
        <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] mt-1">
          {showNumericValue ? sliderMessages.currentScoreHint : sliderMessages.dragHint}
        </span>
        {isNoPrefill && hasSliderValue && (
          <div className="mt-3">
            <TertiaryButton
              label={messages.common.clear}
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
          min={min}
          max={max}
          step={question.step ?? 1}
          value={hasSliderValue ? answer : min}
          labeled
          ticks
          className={`w-full ${!hasSliderValue && isNoPrefill ? 'opacity-65' : ''}`}
          style={SLIDER_TERTIARY_STYLE}
          onInput={handleSliderEvent}
          onChange={handleSliderEvent}
        ></md-slider>

        {/* Boundary labels */}
        <div className="flex justify-between items-center px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
          <span className="max-w-[45%] truncate">{question.minLabel || sliderMessages.scoreUnit(min)}</span>
          <span className="max-w-[45%] truncate text-right">{question.maxLabel || sliderMessages.scoreUnit(max)}</span>
        </div>
      </div>
    </div>
  );
};
