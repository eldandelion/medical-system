import React from 'react';
import type { MdDialog } from '@material/web/dialog/dialog';
import type { ScaleAnswers, ScaleQuestion } from '../../api/intakeApi';
import {
  PARTIAL_UNANSWERED_DIALOG_COPY,
  SKIP_SURVEY_DIALOG_COPY,
} from '../../domain/surveyCompleteness';
import { AppDialog } from '../common/AppDialog';
import { OutlinedButton, PrimaryButton } from '../common/Buttons';
import { ConfirmAlertDialog } from '../common/ConfirmAlertDialog';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { QuestionGridSheet } from './QuestionGridSheet';

export interface QuestionnairePlayerDialogsProps {
  dialogRef: React.RefObject<MdDialog | null>;
  setDialogRef: (node: MdDialog | null) => void;
  incompleteDialogRef: React.RefObject<MdDialog | null>;
  setIncompleteDialogRef: (node: MdDialog | null) => void;
  answeredCount: number;
  totalQuestions: number;
  currentIndex: number;
  unansweredCount: number;
  firstUnansweredIndex: number;
  localSaveError: boolean;
  syncStatus: string;
  isQuestionSheetOpen: boolean;
  gridAnswers: ScaleAnswers;
  gridQuestions: ScaleQuestion[];
  skipDialogMode: 'partial' | 'skip' | null;
  submitting: boolean;
  flushDraft: () => Promise<void>;
  onClose: (completed: boolean) => void;
  onJumpToQuestion: (index: number) => void;
  onCloseQuestionSheet: () => void;
  onCancelSkipDialog: () => void;
  onConfirmPartialSubmit: () => void;
  onConfirmSkipSubmit: () => void;
}

export const QuestionnairePlayerDialogs: React.FC<QuestionnairePlayerDialogsProps> = ({
  dialogRef,
  setDialogRef,
  incompleteDialogRef,
  setIncompleteDialogRef,
  answeredCount,
  totalQuestions,
  currentIndex,
  unansweredCount,
  firstUnansweredIndex,
  localSaveError,
  syncStatus,
  isQuestionSheetOpen,
  gridAnswers,
  gridQuestions,
  skipDialogMode,
  submitting,
  flushDraft,
  onClose,
  onJumpToQuestion,
  onCloseQuestionSheet,
  onCancelSkipDialog,
  onConfirmPartialSubmit,
  onConfirmSkipSubmit,
}) => (
  <>
    {/* Exit Confirmation Dialog */}
    <AppDialog
      dialogRef={setDialogRef}
      headline="退出问卷作答？"
      actions={
        <>
          <OutlinedButton
            label="退出"
            className="h-10 min-h-[40px] px-5 text-sm"
            onClick={async () => {
              await flushDraft();
              dialogRef.current?.close();
              onClose(false);
            }}
          />
          <PrimaryButton
            label="继续作答"
            className="h-10 min-h-[40px] px-5 text-sm"
            onClick={() => dialogRef.current?.close()}
          />
        </>
      }
    >
      当前已作答 <span className="font-semibold text-[var(--md-sys-color-primary)] font-mono">{answeredCount}</span> 道题目。
      {localSaveError
        ? syncStatus === 'SAVED'
          ? '本地存储写入失败，但最新作答已同步至云端。'
          : '警告：本地存储写入失败，且当前作答尚未确认同步至云端，退出可能会导致进度丢失。'
        : '您的作答内容已保存在本地设备中，稍后可随时进入继续完成。'}
    </AppDialog>

    {/* Incomplete / Unanswered Questions Dialog */}
    <AppDialog
      dialogRef={setIncompleteDialogRef}
      headline="还有题目尚未作答"
      actions={
        <>
          <OutlinedButton
            label="取消"
            className="h-10 min-h-[40px] px-5 text-sm"
            onClick={() => incompleteDialogRef.current?.close()}
          />
          <PrimaryButton
            label="前往作答"
            className="h-10 min-h-[40px] px-5 text-sm"
            onClick={() => {
              incompleteDialogRef.current?.close();
              if (firstUnansweredIndex >= 0) {
                onJumpToQuestion(firstUnansweredIndex);
              }
            }}
          />
        </>
      }
    >
      当前问卷共有 <span className="font-semibold text-[var(--md-sys-color-on-surface)] font-mono">{totalQuestions}</span> 道题目，您还有 <span className="font-semibold text-[var(--md-sys-color-error)] font-mono">{unansweredCount}</span> 道题目尚未作答。请完整回答所有题目后再提交。
    </AppDialog>

    {/* Question Navigation Grid Bottom Sheet */}
    <QuestionGridSheet
      isOpen={isQuestionSheetOpen}
      totalQuestions={totalQuestions}
      currentIndex={currentIndex}
      answers={gridAnswers}
      questions={gridQuestions}
      onSelectQuestion={(index) => {
        onJumpToQuestion(index);
        onCloseQuestionSheet();
      }}
      onClose={onCloseQuestionSheet}
    />

    <ConfirmAlertDialog
      open={skipDialogMode === 'partial'}
      ariaLabel={PARTIAL_UNANSWERED_DIALOG_COPY.ariaLabel}
      title={PARTIAL_UNANSWERED_DIALOG_COPY.title}
      icon={PARTIAL_UNANSWERED_DIALOG_COPY.icon}
      description={PARTIAL_UNANSWERED_DIALOG_COPY.getDescription(unansweredCount)}
      cancelLabel={PARTIAL_UNANSWERED_DIALOG_COPY.cancelLabel}
      confirmLabel={PARTIAL_UNANSWERED_DIALOG_COPY.confirmLabel}
      confirmVariant={PARTIAL_UNANSWERED_DIALOG_COPY.confirmVariant}
      disabled={submitting}
      onCancel={onCancelSkipDialog}
      onConfirm={onConfirmPartialSubmit}
    />

    <ConfirmAlertDialog
      open={skipDialogMode === 'skip'}
      ariaLabel={SKIP_SURVEY_DIALOG_COPY.ariaLabel}
      title={SKIP_SURVEY_DIALOG_COPY.title}
      icon={SKIP_SURVEY_DIALOG_COPY.icon}
      description={SKIP_SURVEY_DIALOG_COPY.description}
      cancelLabel={SKIP_SURVEY_DIALOG_COPY.cancelLabel}
      confirmLabel={SKIP_SURVEY_DIALOG_COPY.confirmLabel}
      confirmVariant={SKIP_SURVEY_DIALOG_COPY.confirmVariant}
      disabled={submitting}
      onCancel={onCancelSkipDialog}
      onConfirm={onConfirmSkipSubmit}
    />

    <SubmissionBlockingOverlay open={submitting} />
  </>
);
