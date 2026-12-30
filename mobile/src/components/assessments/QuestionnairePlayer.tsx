import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { m, AnimatePresence } from 'motion/react';
import {
  intakeApi,
  type ScaleAnswers,
  type ScaleDetail,
  type ScaleOption,
  type ScaleOptionValue,
  type ScaleQuestion,
  type ScaleTextChoiceAnswer,
  type TrialAnswerValue,
} from '../../api/intakeApi';
import { getErrorMessage } from '../../utils/errorMessage';
import { PrimaryButton, TertiaryButton } from '../common/Buttons';
import { isQuestionAnswered } from './QuestionGridSheet';
import { QuestionnaireIntroScaffold } from './QuestionnaireIntroScaffold';
import { QuestionRenderer } from './QuestionRenderer';
import { QuestionnairePlayerHeader } from './QuestionnairePlayerHeader';
import { QuestionnairePlayerDialogs } from './QuestionnairePlayerDialogs';
import {
  PlayerCompletedView,
  PlayerErrorView,
  PlayerLoadingView,
} from './QuestionnairePlayerStateViews';
import { useAssessmentDraft } from '../../hooks/useAssessmentDraft';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { useMdMenu } from '../../hooks/useMdMenu';
import {
  evaluateTrialScaleCompleteness,
  isSkippableTrialScale,
} from '../../domain/surveyCompleteness';
import { normalizeQuestionType, validateQuestionAnswer } from '../../domain/validators';
import type { MdDialog } from '@material/web/dialog/dialog';

const ERROR_SCALE_ALREADY_COMPLETED = 'SCALE_ALREADY_COMPLETED';

const inFlightPrepareRequests = new Map<string, Promise<unknown>>();

const prepareTrialAssessmentOnce = (
  studentNumber: string,
  trialTimepoint: string,
  scaleCode: string
): Promise<unknown> => {
  const key = `${studentNumber || 'anon'}::${trialTimepoint}::${scaleCode}`;
  const existing = inFlightPrepareRequests.get(key);
  if (existing) {
    return existing;
  }
  const request = intakeApi.prepareTrialAssessment(trialTimepoint, scaleCode).finally(() => {
    inFlightPrepareRequests.delete(key);
  });
  inFlightPrepareRequests.set(key, request);
  return request;
};

const toTrialAnswers = (source: ScaleAnswers): Record<string, TrialAnswerValue> => {
  const mapped: Record<string, TrialAnswerValue> = {};
  for (const [k, v] of Object.entries(source)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      mapped[k] = v.map((item) =>
        item && typeof item === 'object' ? String(item.value) : String(item)
      );
    } else if (v !== null && typeof v === 'object' && 'value' in v) {
      mapped[k] = String(v.value);
    } else {
      mapped[k] = v as TrialAnswerValue;
    }
  }
  return mapped;
};

export interface QuestionnairePlayerProps {
  scaleCode: string;
  studentNumber: string;
  trialTimepoint?: string;
  disableExit?: boolean;
  alwaysShowIntro?: boolean;
  onClose: (completed: boolean) => void;
}

export const QuestionnairePlayer: React.FC<QuestionnairePlayerProps> = ({
  scaleCode,
  studentNumber,
  trialTimepoint,
  disableExit = false,
  alwaysShowIntro = false,
  onClose,
}) => {
  const [scale, setScale] = useState<ScaleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [isAlreadyCompleted, setIsAlreadyCompleted] = useState<boolean>(false);
  const [isQuestionSheetOpen, setIsQuestionSheetOpen] = useState<boolean>(false);
  const [showIntro, setShowIntro] = useState<boolean>(false);

  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const dialogRef = useRef<MdDialog | null>(null);
  const setDialogRef = useCallback((node: MdDialog | null) => {
    dialogRef.current = node;
  }, []);

  const incompleteDialogRef = useRef<MdDialog | null>(null);
  const setIncompleteDialogRef = useCallback((node: MdDialog | null) => {
    incompleteDialogRef.current = node;
  }, []);

  const [unansweredCount, setUnansweredCount] = useState<number>(0);
  const [firstUnansweredIndex, setFirstUnansweredIndex] = useState<number>(0);
  const [skipDialogMode, setSkipDialogMode] = useState<'partial' | 'skip' | null>(null);
  const isSkippable = isSkippableTrialScale(scaleCode);

  const {
    menuRef,
    anchorRef: menuAnchorRef,
    isOpen: isMenuOpen,
    toggle: handleToggleMenu,
    close: closeMenu,
  } = useMdMenu();

  const handleOpenAboutTest = () => {
    closeMenu();
    setShowIntro(true);
  };

  const { showSnackbar } = useSnackbar();
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const latestSubmitRef = useRef<() => Promise<void>>(async () => {});

  const {
    answers,
    recordAnswer,
    flushDraft,
    clearDraft,
    syncStatus,
    localSaveError,
    isInitialized,
  } = useAssessmentDraft({
    scaleCode,
    studentNumber,
    trialTimepoint,
  });

  const auth = useOptionalAuth();
  const student = auth?.student;

  useEffect(() => {
    if (scaleCode === 'demographics_survey' && student && isInitialized) {
      if ((answers['demo_name'] === undefined || answers['demo_name'] === '') && student.fullName) {
        recordAnswer('demo_name', student.fullName);
      }
      if ((answers['demo_phone'] === undefined || answers['demo_phone'] === '') && student.phone) {
        recordAnswer('demo_phone', student.phone);
      }
      if ((answers['demo_student_number'] === undefined || answers['demo_student_number'] === '') && student.studentNumber) {
        recordAnswer('demo_student_number', student.studentNumber);
      }
    }
  }, [scaleCode, student, isInitialized, answers, recordAnswer]);

  useEffect(() => {
    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    setError(null);
    setIsAlreadyCompleted(false);

    const loadScale = async () => {
      let alreadyCompleted = false;
      if (trialTimepoint) {
        try {
          await prepareTrialAssessmentOnce(studentNumber, trialTimepoint, scaleCode);
        } catch (err: unknown) {
          const msg = getErrorMessage(err, '');
          if (!disableExit && msg.includes(ERROR_SCALE_ALREADY_COMPLETED)) {
            alreadyCompleted = true;
          } else {
            throw err;
          }
        }
      }
      if (alreadyCompleted && isMounted) {
        setIsAlreadyCompleted(true);
      }
      return intakeApi.getScaleDetail(scaleCode);
    };

    loadScale()
      .then((data) => {
        if (!isMounted) return;
        setScale(data);
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        setError(getErrorMessage(err, '加载问卷失败'));
        setIsReady(true);
      });

    return () => {
      isMounted = false;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
    };
  }, [scaleCode, trialTimepoint, reloadKey, disableExit, studentNumber]);

  const screens = useMemo(() => {
    const result: { question: ScaleQuestion; row?: NonNullable<ScaleQuestion['matrixRows']>[number] }[] = [];
    for (const question of scale?.questions ?? []) {
      if (
        scaleCode === 'trial_endpoint_feedback' &&
        question.id === 'support_change' &&
        question.type === 'matrix_single' &&
        question.matrixRows?.length
      ) {
        for (const row of question.matrixRows) result.push({ question, row });
      } else {
        result.push({ question });
      }
    }
    return result;
  }, [scale, scaleCode]);

  useEffect(() => {
    if (scale && isInitialized && !isReady) {
      const hasAnswers = Object.keys(answers).some(
        (k) => answers[k] !== undefined && answers[k] !== null && answers[k] !== ''
      );
      if (hasAnswers) {
        const firstUnanswered = screens.findIndex(
          ({ question }) => !validateQuestionAnswer(question, answers[question.id]).isValid
        );
        if (firstUnanswered > 0) {
          setCurrentIndex(firstUnanswered);
        }
      }
      if (isAlreadyCompleted || alwaysShowIntro || !hasAnswers) {
        setShowIntro(true);
      }
      setIsReady(true);
    }
  }, [scale, screens, isInitialized, isReady, answers, alwaysShowIntro, isAlreadyCompleted]);

  const loading = !isReady;
  const questions: ScaleQuestion[] = scale?.questions || [];
  const totalQuestions = screens.length;
  const currentQuestion: ScaleQuestion | undefined = screens[currentIndex]?.question;
  const currentRow = screens[currentIndex]?.row;
  const gridQuestions = screens.map(({ question, row }) =>
    row ? { ...question, id: `${question.id}.${row.key}`, type: 'single_choice' } : question
  );
  const gridAnswers: ScaleAnswers = Object.fromEntries(screens.map(({ question, row }, index) => {
    const raw = answers[question.id];
    const rowValue =
      raw && typeof raw === 'object' && !Array.isArray(raw) && !('value' in raw)
        ? (raw as Record<string, string>)[row!.key]
        : undefined;
    return [gridQuestions[index].id, row ? rowValue : raw];
  }));
  const currentQuestionType = currentQuestion ? normalizeQuestionType(currentQuestion.type) : 'single_choice';
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const currentCategory = currentQuestion?.sectionTitle || scale?.subtitle;
  const answeredCount = gridQuestions.filter((q) =>
    isQuestionAnswered(gridAnswers[q.id], q)
  ).length;
  const currentValidation = currentQuestion
    ? validateQuestionAnswer(currentQuestion, currentAnswer)
    : { isValid: false };
  const isCurrentValid = currentValidation.isValid;
  const isCurrentAnswered = isCurrentValid;

  const cancelAutoAdvance = () => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
    }
  };

  const handleSelectOption = (opt: ScaleOption) => {
    if (!currentQuestion) return;
    if (opt.hasTextInput) {
      const existingText =
        currentAnswer !== null &&
        typeof currentAnswer === 'object' &&
        !Array.isArray(currentAnswer) &&
        'value' in currentAnswer &&
        currentAnswer.value === opt.value
          ? currentAnswer.text || ''
          : '';
      recordAnswer(currentQuestion.id, { value: opt.value, text: existingText });
      cancelAutoAdvance();
      return;
    }

    recordAnswer(currentQuestion.id, opt.value);
    cancelAutoAdvance();
    if (currentIndex < totalQuestions - 1) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        setCurrentIndex((prev) => prev + 1);
      }, 200);
    }
  };

  const handleOptionTextInput = (opt: ScaleOption, text: string) => {
    if (!currentQuestion) return;
    recordAnswer(currentQuestion.id, { value: opt.value, text });
  };

  const isMultiOptionSelected = (opt: ScaleOption): boolean => {
    if (!Array.isArray(currentAnswer)) return false;
    return currentAnswer.some((item) => {
      const val = item && typeof item === 'object' ? item.value : item;
      return val === opt.value;
    });
  };

  const getMultiOptionText = (opt: ScaleOption): string => {
    if (!Array.isArray(currentAnswer)) return '';
    const found = currentAnswer.find(
      (item): item is ScaleTextChoiceAnswer =>
        typeof item === 'object' && item !== null && 'value' in item && item.value === opt.value
    );
    return found ? found.text || '' : '';
  };

  const handleToggleMultipleChoice = (opt: ScaleOption) => {
    if (!currentQuestion) return;
    const currentList: Array<ScaleOptionValue | ScaleTextChoiceAnswer> = Array.isArray(currentAnswer)
      ? [...currentAnswer]
      : [];
    const existingIdx = currentList.findIndex((item) => {
      const val = item && typeof item === 'object' ? item.value : item;
      return val === opt.value;
    });

    if (existingIdx >= 0) {
      currentList.splice(existingIdx, 1);
      recordAnswer(currentQuestion.id, currentList);
      return;
    }

    const exclusiveSet = new Set((currentQuestion.exclusiveOptions || []).map(String));
    const isOptExclusive = exclusiveSet.has(String(opt.value));
    const nextItem: ScaleOptionValue | ScaleTextChoiceAnswer = opt.hasTextInput
      ? { value: opt.value, text: '' }
      : opt.value;

    if (isOptExclusive) {
      recordAnswer(currentQuestion.id, [nextItem]);
    } else {
      const filtered = currentList.filter((item) => {
        const val = item && typeof item === 'object' ? item.value : item;
        return !exclusiveSet.has(String(val));
      });
      recordAnswer(currentQuestion.id, [...filtered, nextItem]);
    }
  };

  const handleClearCurrentAnswer = () => {
    if (!currentQuestion) return;
    cancelAutoAdvance();
    recordAnswer(currentQuestion.id, undefined);
  };

  const handleMatrixRowSelect = (rowKey: string, optionValue: string) => {
    if (!currentQuestion) return;
    const currentMap: Record<string, string> =
      currentAnswer &&
      typeof currentAnswer === 'object' &&
      !Array.isArray(currentAnswer) &&
      !('value' in currentAnswer)
        ? { ...(currentAnswer as Record<string, string>) }
        : {};
    if (currentMap[rowKey] === optionValue && currentQuestion.required === false) {
      delete currentMap[rowKey];
    } else {
      currentMap[rowKey] = optionValue;
    }
    recordAnswer(currentQuestion.id, Object.keys(currentMap).length > 0 ? currentMap : undefined);
  };

  const handleMultiOptionTextInput = (opt: ScaleOption, text: string) => {
    if (!currentQuestion) return;
    const currentList: Array<ScaleOptionValue | ScaleTextChoiceAnswer> = Array.isArray(currentAnswer)
      ? [...currentAnswer]
      : [];
    const existingIdx = currentList.findIndex((item) => {
      const val = item && typeof item === 'object' ? item.value : item;
      return val === opt.value;
    });
    if (existingIdx >= 0) {
      currentList[existingIdx] = { value: opt.value, text };
    } else {
      currentList.push({ value: opt.value, text });
    }
    recordAnswer(currentQuestion.id, currentList);
  };

  const handleNumberInput = (val: string) => {
    if (!currentQuestion) return;
    cancelAutoAdvance();
    if (val === '') {
      recordAnswer(currentQuestion.id, '');
    } else {
      const num = Number(val);
      recordAnswer(currentQuestion.id, isNaN(num) ? val : num);
    }
  };

  const handleZeroOptionClick = () => {
    if (!currentQuestion) return;
    cancelAutoAdvance();
    if (currentAnswer === 0 || currentAnswer === '0') {
      recordAnswer(currentQuestion.id, '');
      return;
    }
    recordAnswer(currentQuestion.id, 0);
    if (currentIndex < totalQuestions - 1) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        setCurrentIndex((prev) => prev + 1);
      }, 200);
    }
  };

  const handlePrev = () => {
    cancelAutoAdvance();
    if (currentIndex > 0) setCurrentIndex((prev) => prev - 1);
  };

  const handleNext = () => {
    cancelAutoAdvance();
    if (!isSkippable && !isCurrentValid) return;
    if (currentIndex < totalQuestions - 1) setCurrentIndex((prev) => prev + 1);
  };

  const buildSanitizedAnswers = (): ScaleAnswers => {
    const sanitizedAnswers: ScaleAnswers = {};
    for (const [k, v] of Object.entries(answers)) {
      if (v !== undefined) sanitizedAnswers[k] = v;
    }
    return sanitizedAnswers;
  };

  const performSubmit = async (sanitizedAnswers: ScaleAnswers, isSkip: boolean) => {
    if (submitting) return;
    latestSubmitRef.current = () => performSubmit(sanitizedAnswers, isSkip);
    setSkipDialogMode(null);
    clearSubmitError();
    setSubmitting(true);
    try {
      if (trialTimepoint) {
        await intakeApi.submitTrialAssessment(trialTimepoint, scaleCode, toTrialAnswers(sanitizedAnswers));
      } else {
        await intakeApi.submitScale(scaleCode, sanitizedAnswers);
      }
      clearDraft();
      if (isSkip) {
        showSnackbar({ message: '已记录为跳过', icon: 'skip_next' });
      }
      setIsCompleted(true);
    } catch (err: unknown) {
      console.error('Submit error:', err);
      showSubmitError(getErrorMessage(err, '提交测评问卷失败，请重试'), () => {
        void latestSubmitRef.current();
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (isSkippable) {
      const completeness = evaluateTrialScaleCompleteness(questions, answers);
      const unanswered = questions[completeness.firstUnansweredIndex];
      setFirstUnansweredIndex(screens.findIndex(({ question, row }) => {
        if (question !== unanswered) return false;
        if (!row) return true;
        const val = answers[question.id];
        if (val && typeof val === 'object' && !Array.isArray(val) && !('value' in val)) {
          return !(val as Record<string, string>)[row.key];
        }
        return true;
      }));
      if (completeness.state === 'all_empty') {
        setSkipDialogMode('skip');
        return;
      }
      if (completeness.state === 'partial') {
        setUnansweredCount(completeness.unansweredCount);
        setSkipDialogMode('partial');
        return;
      }
      await performSubmit(buildSanitizedAnswers(), false);
      return;
    }

    const invalidQuestions = questions.filter((q) => !validateQuestionAnswer(q, answers[q.id]).isValid);
    if (invalidQuestions.length > 0) {
      const firstInvalidIdx = questions.findIndex((q) => q.id === invalidQuestions[0].id);
      setUnansweredCount(invalidQuestions.length);
      setFirstUnansweredIndex(firstInvalidIdx !== -1 ? firstInvalidIdx : 0);
      incompleteDialogRef.current?.show();
      return;
    }
    await performSubmit(buildSanitizedAnswers(), false);
  };

  const handleAttemptClose = async () => {
    if (disableExit && !isCompleted) return;
    await flushDraft();
    if (isCompleted || answeredCount === 0) {
      onClose(isCompleted);
    } else {
      dialogRef.current?.show();
    }
  };

  const handleRetryLoad = () => {
    setError(null);
    setScale(null);
    setIsReady(false);
    setReloadKey((prev) => prev + 1);
  };

  const pageContent = (
    <m.div
      key="player-shell"
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 28 }}
      transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
      className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex flex-col justify-between overflow-hidden overscroll-contain"
    >
      <AnimatePresence mode="wait">
        {loading ? (
          <PlayerLoadingView key="loading" disableExit={disableExit} onExit={() => onClose(false)} />
        ) : error || !scale ? (
          <PlayerErrorView
            key="error"
            error={error}
            disableExit={disableExit}
            isAlreadyCompletedError={Boolean(error && error.includes(ERROR_SCALE_ALREADY_COMPLETED))}
            onRetry={handleRetryLoad}
            onClose={onClose}
          />
        ) : isCompleted ? (
          <PlayerCompletedView
            key="completed"
            scale={scale}
            trialTimepoint={trialTimepoint}
            onContinue={() => onClose(true)}
          />
        ) : showIntro ? (
          <m.div
            key="intro"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="w-full h-full flex flex-col justify-between overflow-hidden"
          >
            <QuestionnaireIntroScaffold
              scale={scale}
              totalQuestions={totalQuestions}
              hasExistingDraft={answeredCount > 0}
              answeredCount={answeredCount}
              hideBackButton={disableExit}
              isAlreadyCompleted={isAlreadyCompleted}
              onStart={() => (isAlreadyCompleted ? onClose(true) : setShowIntro(false))}
              onClose={() => {
                if (disableExit) return;
                if (isAlreadyCompleted || answeredCount === 0) onClose(false);
                else setShowIntro(false);
              }}
            />
          </m.div>
        ) : (
          <m.div
            key="questionnaire"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="w-full h-full flex flex-col justify-between overflow-hidden"
          >
            <QuestionnairePlayerHeader
              title={scale.title}
              currentCategory={currentCategory}
              answeredCount={answeredCount}
              currentIndex={currentIndex}
              totalQuestions={totalQuestions}
              disableExit={disableExit}
              isMenuOpen={isMenuOpen}
              menuRef={menuRef}
              menuAnchorRef={menuAnchorRef}
              onAttemptClose={() => void handleAttemptClose()}
              onOpenQuestionSheet={() => {
                void flushDraft();
                setIsQuestionSheetOpen(true);
              }}
              onToggleMenu={handleToggleMenu}
              onCloseMenu={closeMenu}
              onOpenAboutTest={handleOpenAboutTest}
            />

            <main className="flex-1 w-full overflow-y-auto overscroll-contain flex justify-center">
              <div className="w-full max-w-md p-5 pb-8 sm:p-6 sm:pb-8 flex flex-col justify-start">
                {currentQuestion && (
                  <QuestionRenderer
                    screenKey={gridQuestions[currentIndex].id}
                    question={currentQuestion}
                    questionType={currentQuestionType}
                    row={currentRow}
                    answer={currentAnswer}
                    noPrefill={Boolean(scale.noPrefill)}
                    isValid={isCurrentValid}
                    validationError={currentValidation.error}
                    isMultiOptionSelected={isMultiOptionSelected}
                    getMultiOptionText={getMultiOptionText}
                    onSelectOption={handleSelectOption}
                    onOptionTextInput={handleOptionTextInput}
                    onToggleMultipleChoice={handleToggleMultipleChoice}
                    onMultiOptionTextInput={handleMultiOptionTextInput}
                    onSliderChange={(val) => recordAnswer(currentQuestion.id, val)}
                    onMatrixRowSelect={handleMatrixRowSelect}
                    onNumberInput={handleNumberInput}
                    onZeroOptionClick={handleZeroOptionClick}
                    onDateChange={(isoDate) => recordAnswer(currentQuestion.id, isoDate)}
                    onTextInput={(val) => recordAnswer(currentQuestion.id, val)}
                    onClear={handleClearCurrentAnswer}
                    onEnterNext={handleNext}
                  />
                )}
              </div>
            </main>

            <footer
              className="shrink-0 w-full bg-transparent px-4 sm:px-8 py-3.5 flex justify-center z-10"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.875rem)' }}
            >
              <div className="w-full max-w-md flex items-center justify-between gap-3">
                <TertiaryButton
                  label="上一题"
                  icon="chevron_left"
                  className="h-11 px-4"
                  disabled={currentIndex === 0}
                  onClick={handlePrev}
                />
                {currentIndex === totalQuestions - 1 ? (
                  <PrimaryButton
                    label={submitting ? '提交中...' : '完成并提交'}
                    icon="check"
                    className="h-11 min-w-[140px]"
                    disabled={submitting || (!isSkippable && !isCurrentAnswered)}
                    onClick={handleSubmit}
                  />
                ) : (
                  <PrimaryButton
                    label="下一题"
                    icon="chevron_right"
                    trailingIcon
                    className="h-11 min-w-[120px]"
                    disabled={!isSkippable && !isCurrentAnswered}
                    onClick={handleNext}
                  />
                )}
              </div>
            </footer>
          </m.div>
        )}
      </AnimatePresence>

      <QuestionnairePlayerDialogs
        dialogRef={dialogRef}
        setDialogRef={setDialogRef}
        incompleteDialogRef={incompleteDialogRef}
        setIncompleteDialogRef={setIncompleteDialogRef}
        answeredCount={answeredCount}
        totalQuestions={totalQuestions}
        currentIndex={currentIndex}
        unansweredCount={unansweredCount}
        firstUnansweredIndex={firstUnansweredIndex}
        localSaveError={localSaveError}
        syncStatus={syncStatus}
        isQuestionSheetOpen={isQuestionSheetOpen}
        gridAnswers={gridAnswers}
        gridQuestions={gridQuestions}
        skipDialogMode={skipDialogMode}
        submitting={submitting}
        flushDraft={flushDraft}
        onClose={onClose}
        onJumpToQuestion={setCurrentIndex}
        onCloseQuestionSheet={() => setIsQuestionSheetOpen(false)}
        onCancelSkipDialog={() => {
          const jumpIndex = firstUnansweredIndex;
          setSkipDialogMode(null);
          if (skipDialogMode === 'skip' || jumpIndex >= 0) {
            setCurrentIndex(jumpIndex);
          }
        }}
        onConfirmPartialSubmit={() => void performSubmit(buildSanitizedAnswers(), false)}
        onConfirmSkipSubmit={() => void performSubmit({}, true)}
      />
    </m.div>
  );

  return typeof document !== 'undefined' ? createPortal(pageContent, document.body) : pageContent;
};
