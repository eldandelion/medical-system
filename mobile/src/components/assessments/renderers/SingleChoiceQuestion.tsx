import React from 'react';
import '@material/web/radio/radio.js';
import '@material/web/ripple/ripple.js';
import '@material/web/textfield/outlined-text-field.js';
import type { ScaleAnswerValue, ScaleOption, ScaleQuestion } from '../../../api/intakeApi';
import { getMessages } from '../../../i18n';
import { getEventTargetValue } from '../../../utils/errorMessage';
import { getGroupedItemCornerRadius } from '../../../utils/groupedListRadius';
import { TertiaryButton } from '../../common/Buttons';

export interface SingleChoiceQuestionProps {
  question: ScaleQuestion;
  answer: ScaleAnswerValue | undefined;
  isValid: boolean;
  validationError?: string;
  onSelectOption: (opt: ScaleOption) => void;
  onOptionTextInput: (opt: ScaleOption, text: string) => void;
  onClear: () => void;
  onEnterNext: () => void;
}

export const SingleChoiceQuestion: React.FC<SingleChoiceQuestionProps> = ({
  question,
  answer,
  isValid,
  validationError,
  onSelectOption,
  onOptionTextInput,
  onClear,
  onEnterNext,
}) => {
  const singleChoiceMessages = getMessages().assessments.singleChoice;
  const optionAnswer =
    answer !== null && typeof answer === 'object' && !Array.isArray(answer) && 'value' in answer
      ? answer
      : undefined;
  const selectedVal = optionAnswer ? optionAnswer.value : answer;
  const selectedText = optionAnswer?.text || '';

  return (
    <div className="flex flex-col gap-[2px]">
      {question.options.map((opt, optIndex) => {
        const isSelected = selectedVal === opt.value;
        const cornerRadius = getGroupedItemCornerRadius(optIndex, question.options.length);
        return (
          <div
            key={String(opt.value)}
            className={`w-full transition-colors duration-150 relative overflow-hidden ${cornerRadius} ${
              isSelected
                ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                : 'bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)]'
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => onSelectOption(opt)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectOption(opt);
                }
              }}
              className="w-full min-h-[56px] px-5 py-4 text-left flex items-center justify-between cursor-pointer select-none relative"
            >
              <md-ripple></md-ripple>
              <span className={`text-base leading-snug pr-4 ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                {opt.label}
              </span>

              <md-radio
                checked={isSelected}
                name={`question_${question.id}`}
                value={String(opt.value)}
                tabIndex={-1}
                className="pointer-events-none shrink-0"
              ></md-radio>
            </div>

            {isSelected && opt.hasTextInput && (
              <div className="px-5 pb-4 pt-1" onClick={(e) => e.stopPropagation()}>
                <md-outlined-text-field
                  label={opt.textInputLabel || singleChoiceMessages.detailLabel}
                  placeholder={opt.textInputPlaceholder || singleChoiceMessages.detailPlaceholder}
                  value={selectedText}
                  className="w-full bg-[var(--md-sys-color-surface)] rounded-xl"
                  error={!isValid}
                  error-text={validationError}
                  onInput={(e: Event) => onOptionTextInput(opt, getEventTargetValue(e))}
                  onKeyDown={(e: React.KeyboardEvent) => {
                    if (e.key === 'Enter' && isValid) {
                      onEnterNext();
                    }
                  }}
                >
                  <md-icon slot="leading-icon">edit</md-icon>
                </md-outlined-text-field>
              </div>
            )}
          </div>
        );
      })}
      {question.required === false && answer !== undefined && answer !== null && answer !== '' && (
        <div className="pt-3 flex justify-end">
          <TertiaryButton
            label={singleChoiceMessages.clearSelection}
            icon="close"
            className="min-h-[44px] px-3 text-xs"
            onClick={onClear}
          />
        </div>
      )}
    </div>
  );
};
