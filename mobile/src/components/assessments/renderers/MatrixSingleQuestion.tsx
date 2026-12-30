import React from 'react';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
import { getMessages } from '../../../i18n';
import { SelectionList } from '../../common/SelectionList';

type MatrixRow = NonNullable<ScaleQuestion['matrixRows']>[number];

const toSelectedMap = (answer: ScaleAnswerValue | undefined): Record<string, string> =>
  answer && typeof answer === 'object' && !Array.isArray(answer) && !('value' in answer)
    ? (answer as Record<string, string>)
    : {};

interface ClearSelectionButtonProps {
  onClear: () => void;
}

/** Relies on parent toggling off when the currently selected option value is re-selected. */
const ClearSelectionButton: React.FC<ClearSelectionButtonProps> = ({ onClear }) => (
  <button
    type="button"
    onClick={onClear}
    className="min-h-[44px] inline-flex items-center text-xs text-[var(--md-sys-color-primary)] font-medium px-3 rounded-full hover:bg-[var(--md-sys-color-surface-container)] cursor-pointer"
  >
    {getMessages().common.clear}
  </button>
);

export interface MatrixSingleRowQuestionProps {
  question: ScaleQuestion;
  row: MatrixRow;
  answer: ScaleAnswerValue | undefined;
  onSelectRowOption: (rowKey: string, optionValue: string) => void;
}

export const MatrixSingleRowQuestion: React.FC<MatrixSingleRowQuestionProps> = ({
  question,
  row,
  answer,
  onSelectRowOption,
}) => {
  const rowSelected = toSelectedMap(answer)[row.key];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-base font-semibold">{row.label}</h4>
        {rowSelected !== undefined && question.required === false && (
          <ClearSelectionButton onClear={() => onSelectRowOption(row.key, rowSelected)} />
        )}
      </div>
      <SelectionList
        label={row.label}
        options={(question.options ?? []).map((opt) => ({
          label: opt.label,
          value: String(opt.value),
        }))}
        selectedValue={rowSelected}
        onSelect={(value) => onSelectRowOption(row.key, String(value))}
      />
    </div>
  );
};

export interface MatrixSingleQuestionProps {
  question: ScaleQuestion;
  answer: ScaleAnswerValue | undefined;
  onSelectRowOption: (rowKey: string, optionValue: string) => void;
}

export const MatrixSingleQuestion: React.FC<MatrixSingleQuestionProps> = ({
  question,
  answer,
  onSelectRowOption,
}) => {
  const selectedMap = toSelectedMap(answer);

  return (
    <div className="flex flex-col gap-3">
      {(question.matrixRows || []).map((row) => {
        const rowValue = selectedMap[row.key];
        return (
          <div
            key={row.key}
            data-testid={`matrix-row-${row.key}`}
            className="rounded-2xl bg-[var(--md-sys-color-surface-container-low)] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold text-[var(--md-sys-color-on-surface)]">
                {row.label}
              </span>
              {rowValue !== undefined && question.required === false && (
                <ClearSelectionButton onClear={() => onSelectRowOption(row.key, rowValue)} />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {(question.options ?? []).map((opt) => {
                const isSelected = String(rowValue ?? '') === String(opt.value);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    data-option={String(opt.value)}
                    aria-pressed={isSelected}
                    onClick={() => onSelectRowOption(row.key, String(opt.value))}
                    className={`px-3.5 py-2 rounded-full text-sm font-medium transition-all cursor-pointer select-none border ${
                      isSelected
                        ? 'bg-[var(--md-sys-color-secondary-container)] border-[var(--md-sys-color-secondary)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                        : 'bg-[var(--md-sys-color-surface)] border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
