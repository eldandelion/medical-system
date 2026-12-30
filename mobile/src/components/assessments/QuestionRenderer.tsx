import React from 'react';
import { m, AnimatePresence } from 'motion/react';
import type {
  ScaleAnswerValue,
  ScaleOption,
  ScaleQuestion,
} from '../../api/intakeApi';
import { DateQuestionField } from './DateQuestionField';
import { SingleChoiceQuestion } from './renderers/SingleChoiceQuestion';
import { MultipleChoiceQuestion } from './renderers/MultipleChoiceQuestion';
import { SliderQuestion } from './renderers/SliderQuestion';
import { MatrixSingleQuestion, MatrixSingleRowQuestion } from './renderers/MatrixSingleQuestion';
import { NumberQuestion } from './renderers/NumberQuestion';
import { TextQuestion } from './renderers/TextQuestion';

export interface QuestionRendererProps {
  screenKey: string;
  question: ScaleQuestion;
  questionType: string;
  row?: NonNullable<ScaleQuestion['matrixRows']>[number];
  answer: ScaleAnswerValue | undefined;
  noPrefill: boolean;
  isValid: boolean;
  validationError?: string;
  isMultiOptionSelected: (opt: ScaleOption) => boolean;
  getMultiOptionText: (opt: ScaleOption) => string;
  onSelectOption: (opt: ScaleOption) => void;
  onOptionTextInput: (opt: ScaleOption, text: string) => void;
  onToggleMultipleChoice: (opt: ScaleOption) => void;
  onMultiOptionTextInput: (opt: ScaleOption, text: string) => void;
  onSliderChange: (val: number) => void;
  onMatrixRowSelect: (rowKey: string, optionValue: string) => void;
  onNumberInput: (val: string) => void;
  onZeroOptionClick: () => void;
  onDateChange: (isoDate: string) => void;
  onTextInput: (val: string) => void;
  onClear: () => void;
  onEnterNext: () => void;
}

export const QuestionRenderer: React.FC<QuestionRendererProps> = ({
  screenKey,
  question,
  questionType,
  row,
  answer,
  noPrefill,
  isValid,
  validationError,
  isMultiOptionSelected,
  getMultiOptionText,
  onSelectOption,
  onOptionTextInput,
  onToggleMultipleChoice,
  onMultiOptionTextInput,
  onSliderChange,
  onMatrixRowSelect,
  onNumberInput,
  onZeroOptionClick,
  onDateChange,
  onTextInput,
  onClear,
  onEnterNext,
}) => (
  <AnimatePresence mode="wait">
    <m.div
      key={screenKey}
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="flex flex-col flex-1"
    >
      <div className="mb-6">
        <h3 className="text-lg sm:text-xl font-semibold text-[var(--md-sys-color-on-surface)] leading-relaxed">
          {question.text}
        </h3>
        {question.required === false && (
          <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
            选填，可跳过
          </span>
        )}
      </div>

      {questionType === 'single_choice' && (
        <SingleChoiceQuestion
          question={question}
          answer={answer}
          isValid={isValid}
          validationError={validationError}
          onSelectOption={onSelectOption}
          onOptionTextInput={onOptionTextInput}
          onClear={onClear}
          onEnterNext={onEnterNext}
        />
      )}

      {questionType === 'multiple_choice' && (
        <MultipleChoiceQuestion
          question={question}
          answer={answer}
          isValid={isValid}
          isOptionSelected={isMultiOptionSelected}
          getOptionText={getMultiOptionText}
          onToggleOption={onToggleMultipleChoice}
          onOptionTextInput={onMultiOptionTextInput}
        />
      )}

      {questionType === 'slider' && (
        <SliderQuestion
          question={question}
          answer={answer}
          noPrefill={noPrefill}
          onChange={onSliderChange}
          onClear={onClear}
        />
      )}

      {row && (
        <MatrixSingleRowQuestion
          question={question}
          row={row}
          answer={answer}
          onSelectRowOption={onMatrixRowSelect}
        />
      )}

      {questionType === 'matrix_single' && !row && (
        <MatrixSingleQuestion
          question={question}
          answer={answer}
          onSelectRowOption={onMatrixRowSelect}
        />
      )}

      {questionType === 'number' && (
        <NumberQuestion
          question={question}
          answer={answer}
          isValid={isValid}
          validationError={validationError}
          onInput={onNumberInput}
          onZeroOptionClick={onZeroOptionClick}
          onEnterNext={onEnterNext}
        />
      )}

      {questionType === 'date' && (
        <DateQuestionField
          question={question}
          value={typeof answer === 'string' ? answer : ''}
          error={answer ? validationError : undefined}
          onChange={onDateChange}
          onEnterPress={() => {
            if (isValid) onEnterNext();
          }}
        />
      )}

      {questionType !== 'single_choice' &&
        questionType !== 'multiple_choice' &&
        questionType !== 'slider' &&
        questionType !== 'number' &&
        questionType !== 'date' &&
        questionType !== 'matrix_single' && (
          <TextQuestion
            question={question}
            answer={answer}
            isValid={isValid}
            validationError={validationError}
            onInput={onTextInput}
            onEnterNext={onEnterNext}
          />
        )}
    </m.div>
  </AnimatePresence>
);
