import React from 'react';
import '@material/web/radio/radio.js';
import '@material/web/ripple/ripple.js';
import '@material/web/textfield/outlined-text-field.js';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
import { getMessages } from '../../../i18n';
import { getEventTargetValue } from '../../../utils/errorMessage';
import { getFieldLeadingIcon } from '../questionFieldIcons';

export interface NumberQuestionProps {
  question: ScaleQuestion;
  answer: ScaleAnswerValue | undefined;
  isValid: boolean;
  validationError?: string;
  onInput: (val: string) => void;
  onZeroOptionClick: () => void;
  onEnterNext: () => void;
}

export const NumberQuestion: React.FC<NumberQuestionProps> = ({
  question,
  answer,
  isValid,
  validationError,
  onInput,
  onZeroOptionClick,
  onEnterNext,
}) => {
  const messages = getMessages();
  const numberMessages = messages.assessments.number;
  const zeroOptionLabel =
    question.zeroOptionLabel || (question.id === 'G17a' ? numberMessages.zeroOptionFallback : undefined);
  const isZeroSelected = Boolean(zeroOptionLabel && (answer === 0 || answer === '0'));
  const hasValue = answer !== undefined && answer !== '';
  const effectiveMin = zeroOptionLabel && question.min === 0 ? 1 : question.min;
  const defaultPlaceholder = question.placeholder || numberMessages.valuePlaceholder;

  let supportingText = defaultPlaceholder;
  if (isZeroSelected && zeroOptionLabel) {
    supportingText = numberMessages.selectedOptionEditHint(zeroOptionLabel);
  } else if (effectiveMin !== undefined && question.max !== undefined) {
    supportingText = numberMessages.validRange(effectiveMin, question.max, question.unit);
  }

  return (
    <div className="space-y-4 pt-2">
      <md-outlined-text-field
        type="number"
        label={zeroOptionLabel ? numberMessages.zeroOptionAgeLabel : numberMessages.valueLabel}
        value={isZeroSelected ? '' : hasValue ? String(answer) : ''}
        placeholder={
          isZeroSelected && zeroOptionLabel
            ? numberMessages.selectedOption(zeroOptionLabel)
            : defaultPlaceholder
        }
        min={effectiveMin}
        max={question.max}
        step={question.step ?? 1}
        inputmode={question.step && question.step < 1 ? 'decimal' : 'numeric'}
        className="w-full"
        error={Boolean(!isZeroSelected && hasValue && !isValid)}
        error-text={validationError}
        supporting-text={supportingText}
        onInput={(e: Event) => onInput(getEventTargetValue(e))}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.key === 'Enter' && isValid) {
            onEnterNext();
          }
        }}
      >
        <md-icon slot="leading-icon">{getFieldLeadingIcon(question)}</md-icon>
        {question.unit && (
          <span
            slot="trailing-icon"
            className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] pr-3 select-none"
          >
            {question.unit}
          </span>
        )}
      </md-outlined-text-field>

      {zeroOptionLabel && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center gap-3 py-1">
            <div className="h-[1px] flex-1 bg-[var(--md-sys-color-outline-variant)]" />
            <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] select-none">
              {messages.common.or}
            </span>
            <div className="h-[1px] flex-1 bg-[var(--md-sys-color-outline-variant)]" />
          </div>

          <div
            className={`w-full transition-all duration-200 relative overflow-hidden rounded-2xl ${
              isZeroSelected
                ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                : 'bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]'
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              aria-pressed={isZeroSelected}
              data-testid="zero-option-button"
              onClick={onZeroOptionClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onZeroOptionClick();
                }
              }}
              className="w-full min-h-[56px] px-5 py-4 text-left flex items-center justify-between cursor-pointer select-none relative active:scale-[0.99] transition-transform"
            >
              <md-ripple></md-ripple>
              <span className={`text-base leading-snug pr-4 ${isZeroSelected ? 'font-semibold' : 'font-medium'}`}>
                {zeroOptionLabel}
              </span>

              <md-radio
                checked={isZeroSelected}
                name={`question_${question.id}_zero`}
                value="0"
                tabIndex={-1}
                className="pointer-events-none shrink-0"
              ></md-radio>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
