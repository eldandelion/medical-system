import React from 'react';
import '@material/web/radio/radio.js';
import '@material/web/ripple/ripple.js';
import '@material/web/textfield/outlined-text-field.js';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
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
  const zeroOptionLabel = question.zeroOptionLabel || (question.id === 'G17a' ? '从未喝过酒' : undefined);
  const isZeroSelected = Boolean(zeroOptionLabel && (answer === 0 || answer === '0'));

  return (
    <div className="space-y-4 pt-2">
      <md-outlined-text-field
        type="number"
        label={zeroOptionLabel ? '开始饮酒年龄' : '数值'}
        value={isZeroSelected ? '' : (answer !== undefined && answer !== '' ? String(answer) : '')}
        placeholder={isZeroSelected ? `已选择“${zeroOptionLabel}”` : (question.placeholder || '请输入数值')}
        min={zeroOptionLabel && question.min === 0 ? 1 : question.min}
        max={question.max}
        step={question.step ?? 1}
        inputmode={question.step && question.step < 1 ? 'decimal' : 'numeric'}
        className="w-full"
        error={Boolean(!isZeroSelected && answer !== undefined && answer !== '' && !isValid)}
        error-text={validationError}
        supporting-text={
          isZeroSelected
            ? `已选择“${zeroOptionLabel}”，若需修改请在此直接输入开始饮酒年龄`
            : question.min !== undefined && question.max !== undefined
            ? `有效范围：${zeroOptionLabel && question.min === 0 ? 1 : question.min} ~ ${question.max} ${question.unit || ''}`
            : question.placeholder || '请输入数值'
        }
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
              或者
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
