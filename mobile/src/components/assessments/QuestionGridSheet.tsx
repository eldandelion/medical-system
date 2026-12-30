import React from 'react';
import type { ScaleAnswers, ScaleAnswerValue, ScaleQuestion } from '../../api/intakeApi';
import { validateQuestionAnswer } from '../../domain/validators';
import { ModalBottomSheet } from '../common/ModalBottomSheet';

export interface QuestionGridSheetProps {
  isOpen: boolean;
  totalQuestions: number;
  currentIndex: number;
  answers: ScaleAnswers;
  questions: ScaleQuestion[];
  onSelectQuestion: (index: number) => void;
  onClose: () => void;
}

export const isQuestionAnswered = (
  val: ScaleAnswerValue | undefined,
  q?: ScaleQuestion
): boolean => {
  if (val === undefined || val === null || val === '') return false;
  if (typeof val === 'string' && q?.type === 'text' && !val.trim()) return false;
  if (Array.isArray(val)) return val.length > 0;
  if (q?.type === 'matrix_single' && typeof val === 'object') {
    return Object.values(val).some((v) => v !== undefined && v !== null && v !== '');
  }
  if (typeof val === 'object') {
    if ('value' in val) {
      return val.value !== undefined && val.value !== null && val.value !== '';
    }
    return false;
  }
  if (q) {
    return validateQuestionAnswer(q, val).isValid;
  }
  return true;
};

export const QuestionGridSheet: React.FC<QuestionGridSheetProps> = ({
  isOpen,
  totalQuestions,
  currentIndex,
  answers,
  questions,
  onSelectQuestion,
  onClose,
}) => {
  const answeredCount = questions.filter((q) => isQuestionAnswered(answers[q.id], q)).length;

  return (
    <ModalBottomSheet
      open={isOpen}
      onClose={onClose}
      ariaLabel="题目列表"
      title="题目列表"
      scrimKey="scrim"
      sheetKey="sheet"
      headerExtra={
        <>
          <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
            已作答 <span className="font-semibold text-[var(--md-sys-color-primary)] font-mono">{answeredCount}</span> / {totalQuestions} 题
          </p>
          {/* Status Legend (No separation line) */}
          <div className="pt-2 flex items-center gap-4 text-xs text-[var(--md-sys-color-on-surface-variant)]">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md bg-[var(--md-sys-color-primary)] shrink-0" />
              <span>当前</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md bg-[var(--md-sys-color-primary-container)] shrink-0" />
              <span>已完成</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-md bg-[var(--md-sys-color-surface-container-high)] shrink-0" />
              <span>未完成</span>
            </div>
          </div>
        </>
      }
    >
      <div className="grid grid-cols-5 sm:grid-cols-6 gap-3">
        {questions.map((q, idx) => {
          const isCurrent = idx === currentIndex;
          const isAnswered = isQuestionAnswered(answers[q.id], q);
          const isOptional = q.required === false;

          let buttonStyles =
            'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]';

          if (isCurrent) {
            buttonStyles =
              'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] font-bold shadow-xs';
          } else if (isAnswered) {
            buttonStyles =
              'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-semibold hover:brightness-95';
          }

          const statusLabel = isCurrent
            ? isOptional && !isAnswered
              ? '（当前作答中，选填）'
              : '（当前作答中）'
            : isAnswered
            ? '（已作答）'
            : isOptional
            ? '（选填）'
            : '（未作答）';

          return (
            <button
              key={q.id || idx}
              type="button"
              onClick={() => onSelectQuestion(idx)}
              aria-label={`跳转至第 ${idx + 1} 题${statusLabel}`}
              className={`h-11 min-h-[44px] rounded-xl flex flex-col items-center justify-center text-sm transition-all duration-150 cursor-pointer select-none active:scale-95 ${buttonStyles}`}
            >
              <span className="font-mono text-sm leading-none">{idx + 1}</span>
              {isAnswered && !isCurrent && (
                <span className="text-[11px] leading-none opacity-80 mt-0.5">✓</span>
              )}
              {!isAnswered && isOptional && !isCurrent && (
                <span className="text-[11px] leading-none opacity-70 mt-0.5">选填</span>
              )}
            </button>
          );
        })}
      </div>
    </ModalBottomSheet>
  );
};
