import React from 'react';
import '@material/web/textfield/outlined-text-field.js';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
import { getMessages } from '../../../i18n';
import { getEventTargetValue } from '../../../utils/errorMessage';
import { getFieldLeadingIcon } from '../questionFieldIcons';

const MAX_TEXT_LENGTH = 2000;

export interface TextQuestionProps {
  question: ScaleQuestion;
  answer: ScaleAnswerValue | undefined;
  isValid: boolean;
  validationError?: string;
  onInput: (val: string) => void;
  onEnterNext: () => void;
}

export const TextQuestion: React.FC<TextQuestionProps> = ({
  question,
  answer,
  isValid,
  validationError,
  onInput,
  onEnterNext,
}) => {
  const textMessages = getMessages().assessments.text;
  const hasError = Boolean(answer !== undefined && answer !== '' && !isValid);
  const textLength = typeof answer === 'string' ? answer.length : 0;

  return (
    <div className="space-y-4 pt-2">
      {question.multiline ? (
        <md-outlined-text-field
          type="textarea"
          rows={5}
          maxLength={MAX_TEXT_LENGTH}
          label={
            question.required === false
              ? textMessages.optionalAnswerLabel
              : textMessages.answerLabel
          }
          value={typeof answer === 'string' ? answer : ''}
          placeholder={question.placeholder || textMessages.multilinePlaceholder(MAX_TEXT_LENGTH)}
          className="w-full"
          error={hasError}
          error-text={validationError}
          supporting-text={textMessages.charCount(textLength, MAX_TEXT_LENGTH)}
          onInput={(e: Event) => onInput(getEventTargetValue(e))}
        ></md-outlined-text-field>
      ) : (
        <md-outlined-text-field
          type="text"
          label={textMessages.answerLabel}
          value={typeof answer === 'string' || typeof answer === 'number' ? String(answer) : ''}
          placeholder={question.placeholder || textMessages.placeholder}
          className="w-full"
          error={hasError}
          error-text={validationError}
          supporting-text={textMessages.nextHint}
          onInput={(e: Event) => onInput(getEventTargetValue(e))}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key === 'Enter' && isValid) {
              onEnterNext();
            }
          }}
        >
          <md-icon slot="leading-icon">{getFieldLeadingIcon(question)}</md-icon>
        </md-outlined-text-field>
      )}
    </div>
  );
};
