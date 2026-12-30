import React from 'react';
import '@material/web/checkbox/checkbox.js';
import '@material/web/ripple/ripple.js';
import '@material/web/textfield/outlined-text-field.js';
import type { ScaleAnswerValue, ScaleOption, ScaleQuestion } from '../../../api/intakeApi';
import { getEventTargetValue } from '../../../utils/errorMessage';
import { getGroupedItemCornerRadius } from '../../../utils/groupedListRadius';

export interface MultipleChoiceQuestionProps {
  question: ScaleQuestion;
  answer: ScaleAnswerValue | undefined;
  isValid: boolean;
  isOptionSelected: (opt: ScaleOption) => boolean;
  getOptionText: (opt: ScaleOption) => string;
  onToggleOption: (opt: ScaleOption) => void;
  onOptionTextInput: (opt: ScaleOption, text: string) => void;
}

export const MultipleChoiceQuestion: React.FC<MultipleChoiceQuestionProps> = ({
  question,
  isValid,
  isOptionSelected,
  getOptionText,
  onToggleOption,
  onOptionTextInput,
}) => (
  <div className="flex flex-col gap-[2px]">
    <div className="mb-2 px-1 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] flex items-center gap-1.5">
      <md-icon style={{ fontSize: '16px', width: '16px', height: '16px' } as React.CSSProperties}>check_box</md-icon>
      <span>本题为多选题，可选择多项（完成后点击下方“下一题”）</span>
    </div>
    {question.options.map((opt, optIndex) => {
      const isSelected = isOptionSelected(opt);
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
            onClick={() => onToggleOption(opt)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggleOption(opt);
              }
            }}
            className="w-full min-h-[56px] px-5 py-4 text-left flex items-center justify-between cursor-pointer select-none relative"
          >
            <md-ripple></md-ripple>
            <span className={`text-base leading-snug pr-4 ${isSelected ? 'font-semibold' : 'font-medium'}`}>
              {opt.label}
            </span>

            <md-checkbox
              checked={isSelected}
              tabIndex={-1}
              className="pointer-events-none shrink-0"
            ></md-checkbox>
          </div>

          {isSelected && opt.hasTextInput && (
            <div className="px-5 pb-4 pt-1" onClick={(e) => e.stopPropagation()}>
              <md-outlined-text-field
                label={opt.textInputLabel || '请详细说明'}
                placeholder={opt.textInputPlaceholder || '请输入补充内容...'}
                value={getOptionText(opt)}
                className="w-full bg-[var(--md-sys-color-surface)] rounded-xl"
                error={!getOptionText(opt).trim() && !isValid}
                error-text={!getOptionText(opt).trim() ? '请补充填写具体说明' : undefined}
                onInput={(e: Event) => onOptionTextInput(opt, getEventTargetValue(e))}
              >
                <md-icon slot="leading-icon">edit</md-icon>
              </md-outlined-text-field>
            </div>
          )}
        </div>
      );
    })}
  </div>
);
