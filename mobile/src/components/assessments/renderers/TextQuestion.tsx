import React from 'react';
import '@material/web/textfield/outlined-text-field.js';
import type { ScaleAnswerValue, ScaleQuestion } from '../../../api/intakeApi';
import { getEventTargetValue } from '../../../utils/errorMessage';
import { getFieldLeadingIcon } from '../questionFieldIcons';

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
}) => (
  <div className="space-y-4 pt-2">
    {question.multiline ? (
      <md-outlined-text-field
        type="textarea"
        rows={5}
        maxLength={2000}
        label={question.required === false ? '填写回答（选填）' : '填写回答'}
        value={typeof answer === 'string' ? answer : ''}
        placeholder={question.placeholder || '请输入（选填，最多 2000 字）...'}
        className="w-full"
        error={Boolean(answer !== undefined && answer !== '' && !isValid)}
        error-text={validationError}
        supporting-text={`${typeof answer === 'string' ? answer.length : 0} / 2000 字`}
        onInput={(e: Event) => onInput(getEventTargetValue(e))}
      ></md-outlined-text-field>
    ) : (
      <md-outlined-text-field
        type="text"
        label="填写回答"
        value={typeof answer === 'string' || typeof answer === 'number' ? String(answer) : ''}
        placeholder={question.placeholder || '请输入...'}
        className="w-full"
        error={Boolean(answer !== undefined && answer !== '' && !isValid)}
        error-text={validationError}
        supporting-text="输入完成后点击下方“下一题”即可继续作答"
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
