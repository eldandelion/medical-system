import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FullScreenView } from '../common/FullScreenView';
import { PrimaryButton, SecondaryButton, TertiaryButton } from '../common/Buttons';
import { GenericDialog } from '../common/GenericDialog';
import { motion, AnimatePresence } from 'motion/react';
import { Header } from '../layout/Header';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { useAuth } from '../../contexts/AuthContext';
import { AssessmentSection, Question, QuestionOption } from './AssessmentData';
import { useRecordProgress } from '../../hooks/useRecordProgress';
import { useAssessmentPosition } from '../../hooks/useAssessmentPosition';

const DEFAULT_OPTIONS: QuestionOption[] = [
  { value: 0, label: '完全不会' },
  { value: 1, label: '好几天' },
  { value: 2, label: '一半以上时间' },
  { value: 3, label: '几乎每天' }
];

const INCOMPLETE_ASSESSMENT_MSG = '请先完成所有题目后再提交';

function normalizeQuestionType(rawType?: string): string {
  switch (rawType) {
    case 'scale':
      return 'slider';
    case 'single':
      return 'single_choice';
    case 'multiple':
      return 'multiple_choice';
    default:
      return rawType || 'single_choice';
  }
}

export function isQuestionAnswered(question: Question | undefined, answers: Record<string, any>): boolean {
  if (!question || !question.id) return false;
  const val = answers[question.id];
  if (val === undefined || val === null) return false;
  const qType = normalizeQuestionType(question.type);

  if (qType === 'text' || qType === 'date') {
    return String(val).trim().length > 0;
  }
  if (qType === 'number') {
    if (val === '') return false;
    return !Number.isNaN(Number(val));
  }
  if (qType === 'slider') {
    return typeof val === 'number' || (val !== '' && !Number.isNaN(Number(val)));
  }
  if (qType === 'matrix_single') {
    if (typeof val !== 'object' || Array.isArray(val)) return false;
    const entries = Object.values(val);
    return entries.length > 0 && entries.some((v) => v !== undefined && v !== null && v !== '');
  }
  if (qType === 'multiple_choice') {
    if (!Array.isArray(val) || val.length === 0) return false;
    const opts = question.options || [];
    for (const opt of opts) {
      if (opt.hasTextInput && val.some((v: any) => String(v) === String(opt.value))) {
        const noteKey = `__note_${question.id}_${opt.value}`;
        if (!String(answers[noteKey] ?? '').trim()) return false;
      }
    }
    return true;
  }
  // single_choice or default
  if (val === '') return false;
  const opts = question.options && question.options.length > 0 ? question.options : DEFAULT_OPTIONS;
  const selectedOpt = opts.find(o => String(o.value) === String(val));
  if (selectedOpt?.hasTextInput) {
    const noteKey = `__note_${question.id}_${selectedOpt.value}`;
    if (!String(answers[noteKey] ?? '').trim()) return false;
  }
  return true;
}

export function isQuestionValidForSubmit(question: Question | undefined, answers: Record<string, any>): boolean {
  if (!question || !question.id) return false;
  if (isQuestionAnswered(question, answers)) {
    const val = answers[question.id];
    const qType = normalizeQuestionType(question.type);
    if (qType === 'multiple_choice' && Array.isArray(val) && question.exclusiveOptions?.length) {
      const exclusiveSet = new Set(question.exclusiveOptions.map(String));
      const hasExclusive = val.some((v) => exclusiveSet.has(String(v)));
      if (hasExclusive && val.length > 1) return false;
    }
    if (qType === 'text' && typeof val === 'string') {
      const maxLen = question.multiline ? 2000 : 200;
      if (val.trim().length > maxLen) return false;
    }
    return true;
  }
  return question.required === false;
}

interface AssessmentFlowProps {
  isOpen: boolean;
  onClose: () => void;
  assessmentId?: string;
  assessmentTitle: string;
  assessmentSubtitle?: string;
  sections: AssessmentSection[];
  noPrefill?: boolean;
}

type AppState = 'intro' | 'assessment' | 'outro';

export function AssessmentFlow({ isOpen, onClose, assessmentId, assessmentTitle, assessmentSubtitle, sections, noPrefill = false }: AssessmentFlowProps) {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { showSnackbar } = useSnackbar();
  const [appState, setAppState] = React.useState<AppState>('intro');
  const [currentSectionIdx, setCurrentSectionIdx] = React.useState(0);
  const [currentQuestionIdx, setCurrentQuestionIdx] = React.useState(0);
  const [answers, setAnswers] = React.useState<Record<string, any>>({});
  const [loadedSections, setLoadedSections] = React.useState<AssessmentSection[]>(sections);
  const [loadedNoPrefill, setLoadedNoPrefill] = React.useState<boolean>(noPrefill);
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  useRecordProgress(assessmentId, answers as any);
  const { getPosition, hasSavedPosition, savePosition, clearPosition } = useAssessmentPosition(session?.token, assessmentId);

  const prevIsOpen = React.useRef(false);

  // Fetch sections from API dynamically if assessmentId is provided
  React.useEffect(() => {
    if (isOpen && !prevIsOpen.current) {
      setCurrentSectionIdx(0);
      setCurrentQuestionIdx(0);
      setAnswers({});
      setLoadedSections(sections);
      setIsUIVisible(false);

      if (assessmentId) {
        setLoading(true);
        const detailsPromise = fetch(`${import.meta.env.BASE_URL}/api/assessments/${assessmentId}`.replace('//api', '/api'), {
          headers: {
            'Authorization': `Bearer ${session.token}`
          }
        }).then((res) => {
          if (!res.ok) throw new Error('Failed to fetch assessment');
          return res.json();
        });

        const draftPromise = fetch(`${import.meta.env.BASE_URL}/api/assessments/${assessmentId}/draft`.replace('//api', '/api'), {
          headers: {
            'Authorization': `Bearer ${session.token}`
          }
        })
          .then((res) => (res && res.ok ? res.json() : null))
          .catch(() => null);

        Promise.all([detailsPromise, draftPromise])
          .then(([data, draftData]) => {
            let hasAnswers = false;
            if (data && data.sections) {
              setLoadedSections(data.sections);
            }
            if (typeof data?.noPrefill === 'boolean') {
              setLoadedNoPrefill(data.noPrefill);
            }
            const mergedAnswers: Record<string, any> = {
              ...(data?.savedAnswers || {}),
              ...(draftData?.answers || {})
            };
            if (Object.keys(mergedAnswers).length > 0) {
              setAnswers(mergedAnswers);
              hasAnswers = true;
            }

            if (hasAnswers || hasSavedPosition()) {
              setAppState('assessment');
              setIsUIVisible(true);
              const pos = getPosition(data?.sections || sections);
              setCurrentSectionIdx(pos.sectionIdx);
              setCurrentQuestionIdx(pos.questionIdx);
            } else {
              setAppState('intro');
            }
            setLoading(false);
          })
          .catch((err) => {
            console.error('Failed to fetch assessment sections:', err);
            setAppState('intro');
            setLoading(false);
          });
      } else {
        setAppState('intro');
      }
    }
    prevIsOpen.current = isOpen;
  }, [isOpen, assessmentId, sections, session.token, getPosition, hasSavedPosition]);

  // Sync current question to localStorage position hook
  React.useEffect(() => {
    if (appState === 'assessment') {
      savePosition(currentSectionIdx, currentQuestionIdx);
    }
  }, [currentSectionIdx, currentQuestionIdx, appState, savePosition]);

  const activeSections = loadedSections || [];

  const currentSection = activeSections[currentSectionIdx];
  const currentQuestion = currentSection?.questions[currentQuestionIdx];
  const questionKey = currentQuestion?.id || '';
  const questionType = normalizeQuestionType(currentQuestion?.type);

  const questionText = currentQuestion?.text || '';
  const questionOptions =
    currentQuestion?.options && currentQuestion.options.length > 0
      ? currentQuestion.options
      : questionType === 'single_choice'
        ? DEFAULT_OPTIONS
        : [];

  const allQuestions = React.useMemo(
    () => activeSections.flatMap(sec => sec.questions),
    [activeSections]
  );
  const totalQuestions = allQuestions.length;
  const answeredCount = React.useMemo(
    () => allQuestions.filter(q => isQuestionAnswered(q, answers)).length,
    [allQuestions, answers]
  );
  const allValidForSubmit = React.useMemo(
    () => allQuestions.every(q => isQuestionValidForSubmit(q, answers)),
    [allQuestions, answers]
  );
  const progress = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;

  const handleSelect = (val: any) => {
    setAnswers(prev => ({ ...prev, [questionKey]: val }));
  };

  const handleClearCurrent = () => {
    setAnswers(prev => {
      const next = { ...prev };
      delete next[questionKey];
      return next;
    });
  };

  const handleMultiToggle = (optValue: number | string) => {
    setAnswers(prev => {
      const currentArr = Array.isArray(prev[questionKey]) ? [...prev[questionKey]] : [];
      const existsIdx = currentArr.findIndex(v => String(v) === String(optValue));
      let nextArr: (number | string)[];
      if (existsIdx >= 0) {
        nextArr = currentArr.filter((_, idx) => idx !== existsIdx);
      } else {
        const exclusiveSet = new Set((currentQuestion?.exclusiveOptions || []).map(String));
        if (exclusiveSet.has(String(optValue))) {
          nextArr = [optValue];
        } else {
          nextArr = [...currentArr.filter(v => !exclusiveSet.has(String(v))), optValue];
        }
      }
      return { ...prev, [questionKey]: nextArr };
    });
  };

  const handleMatrixSelect = (rowKey: string, optValue: number | string) => {
    setAnswers(prev => {
      const currentMap =
        prev[questionKey] && typeof prev[questionKey] === 'object' && !Array.isArray(prev[questionKey])
          ? { ...prev[questionKey] }
          : {};
      if (String(currentMap[rowKey] ?? '') === String(optValue) && currentQuestion?.required === false) {
        delete currentMap[rowKey];
      } else {
        currentMap[rowKey] = String(optValue);
      }
      if (Object.keys(currentMap).length === 0) {
        const next = { ...prev };
        delete next[questionKey];
        return next;
      }
      return { ...prev, [questionKey]: currentMap };
    });
  };

  const handleNoteChange = (optValue: number | string, text: string) => {
    const noteKey = `__note_${questionKey}_${optValue}`;
    setAnswers(prev => ({ ...prev, [noteKey]: text }));
  };

  const submitAssessment = async (finalAnswers: Record<string, any>) => {
    setSubmitting(true);
    try {
      if (assessmentId) {
        const answersList = Object.entries(finalAnswers)
          .filter(([k]) => !k.startsWith('__note_'))
          .map(([k, v]) => ({ questionId: k, selectedValue: v }));
        const res = await fetch(`${import.meta.env.BASE_URL}/api/assessments/${assessmentId}/submit`.replace('//api', '/api'), {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${session.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ answers: answersList })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (errData.missingKeys && errData.missingKeys.length > 0) {
            throw new Error(`问卷未全部完成，缺失条目: ${errData.missingKeys.join(', ')}`);
          }
          if (errData.invalidKeys && errData.invalidKeys.length > 0) {
            throw new Error(`答题内容无效，问题条目: ${errData.invalidKeys.join(', ')}`);
          }
          throw new Error(errData.error || '提交测评失败');
        }
      }
      queryClient.invalidateQueries({ queryKey: ['/api/assessments'] });
      queryClient.invalidateQueries({ queryKey: ['/api/students'] });
      queryClient.invalidateQueries({ queryKey: ['/api/dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['/api/referrals'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['psychometrics'] });
      clearPosition();
      setAppState('outro');
      showSnackbar({ message: '评估已顺利完成并提交', duration: 3000 });
    } catch (err: any) {
      console.error('Failed to submit assessment:', err);
      showSnackbar({ message: err.message || '提交测评失败，请重试', duration: 4000 });
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    if (!currentSection) return;
    if (currentQuestionIdx < currentSection.questions.length - 1) {
      setCurrentQuestionIdx(prev => prev + 1);
    } else if (currentSectionIdx < activeSections.length - 1) {
      setCurrentSectionIdx(prev => prev + 1);
      setCurrentQuestionIdx(0);
    } else {
      if (!allValidForSubmit) {
        showSnackbar({ message: INCOMPLETE_ASSESSMENT_MSG, duration: 3000 });
        return;
      }
      submitAssessment(answers);
    }
  };

  const handleBack = () => {
    if (currentQuestionIdx > 0) {
      setCurrentQuestionIdx(prev => prev - 1);
    } else if (currentSectionIdx > 0 && activeSections[currentSectionIdx - 1]) {
      setCurrentSectionIdx(prev => prev - 1);
      setCurrentQuestionIdx(activeSections[currentSectionIdx - 1].questions.length - 1);
    }
  };

  const startAssessment = () => {
    setIsUIVisible(true);
    setAppState('assessment');
    setCurrentSectionIdx(0);
    setCurrentQuestionIdx(0);
  };

  const isCurrentQuestionAnswered = isQuestionValidForSubmit(currentQuestion, answers);

  // Detailed sidebar content showing all sections and questions
  const sidebar = (
    <div className="flex flex-col py-6 gap-6">
      {activeSections.map((section, sIdx) => (
        <div key={section.id} className="flex flex-col gap-2 px-4">
          <h4 className="text-[11px] font-bold text-[var(--md-sys-color-primary)] uppercase tracking-[0.1em] px-4 mb-1">
            {section.subtitle || section.title}
          </h4>
          <div className="flex flex-col gap-1">
            {section.questions.map((q, qIdx) => {
              const qObj = typeof q === 'string' ? { id: '', text: q } : (q as Question);
              const isAnswered = isQuestionAnswered(qObj, answers);
              const isActive = currentSectionIdx === sIdx && currentQuestionIdx === qIdx;

              return (
                <button
                  key={qIdx}
                  onClick={() => {
                    if (appState === 'intro') {
                      setIsUIVisible(true);
                      setAppState('assessment');
                    }
                    setCurrentSectionIdx(sIdx);
                    setCurrentQuestionIdx(qIdx);
                  }}
                  className={`w-full text-left px-4 py-3 rounded-xl transition-colors flex items-center justify-between group ${isActive
                    ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-medium'
                    : 'bg-transparent hover:bg-[var(--md-sys-color-surface-container-high)]'
                    }`}
                >
                  <span className={`truncate pr-4 flex-1 text-[13px] transition-opacity duration-200 ${isActive || isAnswered ? 'text-[var(--md-sys-color-on-surface)] opacity-100' : 'text-[var(--md-sys-color-on-surface-variant)] opacity-60 group-hover:opacity-100'
                    }`}>
                    {qIdx + 1}. {qObj.text || ''}
                  </span>
                  <div className={`w-2 h-2 rounded-full shrink-0 transition-all ${isActive ? 'bg-[var(--md-sys-color-primary)] ring-4 ring-[var(--md-sys-color-primary)] ring-opacity-20' :
                    isAnswered ? 'bg-[var(--md-sys-color-primary)]' :
                      'border border-[var(--md-sys-color-outline)]'
                    }`} />
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* Submit bypass button if completed */}
      {totalQuestions > 0 && answeredCount === totalQuestions && (
        <div className="px-6 mt-4">
          <PrimaryButton
            onClick={() => submitAssessment(answers)}
            label="完成并提交"
            icon="done_all"
            className="w-full h-12"
            noCollapse
          />
        </div>
      )}
    </div>
  );

  // Pill-shaped tonal indicator with dot for the question counter
  const questionActions = (
    <div className="bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] px-3.5 py-1.5 rounded-full text-sm font-medium inline-flex items-center gap-2 animate-in fade-in zoom-in duration-300">
      <span className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] shrink-0" aria-hidden="true" />
      <span>
        {activeSections.slice(0, currentSectionIdx).reduce((acc, section) => acc + section.questions.length, 0) + currentQuestionIdx + 1} / {totalQuestions}
      </span>
    </div>
  );

  const [isUIVisible, setIsUIVisible] = React.useState(false);
  const [showExitConfirm, setShowExitConfirm] = React.useState(false);

  // Reset UI visibility when returning to intro
  React.useEffect(() => {
    if (appState === 'intro') {
      setIsUIVisible(false);
    }
  }, [appState]);

  const handleCloseAttempt = () => {
    if (appState === 'assessment') {
      setShowExitConfirm(true);
    } else {
      queryClient.invalidateQueries({ queryKey: ['/api/assessments'] });
      onClose();
    }
  };

  const sectionsSummary = `本评估包括 ${activeSections.length} 个部分（${activeSections.map(s => s.subtitle || s.title).join(' 与 ')}），旨在全面了解您近期的健康状况。`;

  return (
    <>
      <FullScreenView
        isOpen={isOpen}
        onClose={handleCloseAttempt}
        title={appState === 'assessment' && isUIVisible ? (currentSection?.title || '') : assessmentTitle}
        subtitle={appState === 'assessment' && isUIVisible ? currentSection?.description : undefined}
        sidebar={appState === 'assessment' && isUIVisible ? sidebar : undefined}
        actions={appState === 'assessment' && isUIVisible ? questionActions : undefined}
        progress={appState === 'assessment' && isUIVisible ? (answeredCount / totalQuestions) : undefined}
        activeTab={currentSection?.id}
        onTabChange={(id) => {
          const idx = activeSections.findIndex(s => s.id === id);
          if (idx !== -1) {
            setCurrentSectionIdx(idx);
            setCurrentQuestionIdx(0);
          }
        }}
      >
        <div className="flex flex-col h-full relative">
          <div className="flex-1 flex flex-col items-center justify-center py-8">
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-4 py-20 text-[var(--md-sys-color-primary)]">
                <md-icon style={{ fontSize: '36px' }} className="animate-spin">progress_activity</md-icon>
                <span className="text-sm font-medium text-[var(--md-sys-color-on-surface-variant)]">加载测评中...</span>
              </div>
            ) : (
              <AnimatePresence>
              {appState === 'intro' && (
                <motion.div
                  key="intro"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  className="w-full max-w-3xl text-center px-4"
                >
                  <div className="py-8">
                    <div className="mb-10">
                      <h2 className="text-3xl font-semibold text-[var(--md-sys-color-on-surface)] leading-tight">{assessmentTitle}</h2>
                      <p className="text-[var(--md-sys-color-on-surface-variant)] mt-3 text-lg opacity-80">
                        {assessmentSubtitle || '健康状况评估'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2 mb-12 text-left">
                      {[
                        {
                          icon: 'assignment',
                          title: '评估内容',
                          description: sectionsSummary
                        },
                        {
                          icon: 'volunteer_activism',
                          title: '客观作答',
                          description: '所有问题的答案没有对错之分，您的第一反应往往最准确，请按照您的实际感受放心填写'
                        },
                        {
                          icon: 'lock',
                          title: '隐私保密',
                          description: '您的个人信息及答题数据将被严格保密，仅用于健康状况分析，请您安心作答'
                        }
                      ].map((info, idx) => (
                        <div key={idx} className="bg-[var(--md-sys-color-surface-container-low)] p-6 rounded-[24px] flex items-start gap-4">
                          <div className="text-[var(--md-sys-color-primary)] w-7 h-7 flex items-center justify-center shrink-0">
                            <md-icon style={{ fontSize: '26px' }}>{info.icon}</md-icon>
                          </div>
                          <div className="flex flex-col gap-1">
                            <h3 className="text-xl font-medium text-[var(--md-sys-color-on-surface)] leading-7 tracking-[0.01em]">{info.title}</h3>
                            <p className="text-[var(--md-sys-color-on-surface-variant)] leading-relaxed text-[15px]">{info.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <PrimaryButton
                      onClick={startAssessment}
                      label="开始评估"
                      className="h-16 px-12 text-xl rounded-full"
                      noCollapse
                    />
                  </div>
                </motion.div>
              )}

              {appState === 'assessment' && (
                <motion.div
                  key={`${questionKey}`}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.2 }}
                  className="w-full max-w-2xl px-4 flex flex-col h-full"
                >
                  <div className="flex flex-col flex-1">
                    <h3 className="text-2xl sm:text-3xl font-medium text-[var(--md-sys-color-on-surface)] mb-10 leading-snug">
                      {questionText}
                    </h3>

                    <div className="space-y-4 mb-12">
                      {questionType === 'text' && (
                        <div className="flex flex-col gap-3">
                          <md-outlined-text-field
                            data-testid={`text-input-${questionKey}`}
                            type={currentQuestion?.multiline ? 'textarea' : 'text'}
                            rows={currentQuestion?.multiline ? 5 : undefined}
                            maxlength={currentQuestion?.multiline ? 2000 : undefined}
                            label={currentQuestion?.placeholder || (currentQuestion?.required === false ? '请输入内容（选填）' : '请输入内容')}
                            placeholder={currentQuestion?.placeholder || (currentQuestion?.multiline ? '请输入（最多 2000 字）' : '请输入您的回答')}
                            value={answers[questionKey] !== undefined && answers[questionKey] !== null ? String(answers[questionKey]) : ''}
                            onInput={(e: any) => handleSelect(e.target.value)}
                            className="w-full"
                          />
                        </div>
                      )}

                      {questionType === 'date' && (
                        <div className="flex flex-col gap-3">
                          <md-outlined-text-field
                            data-testid={`date-input-${questionKey}`}
                            type="date"
                            label={currentQuestion?.placeholder || '请选择日期'}
                            value={answers[questionKey] !== undefined && answers[questionKey] !== null ? String(answers[questionKey]) : ''}
                            onInput={(e: any) => handleSelect(e.target.value)}
                            className="w-full"
                          />
                        </div>
                      )}

                      {questionType === 'number' && (
                        <div className="flex flex-col gap-4">
                          <md-outlined-text-field
                            data-testid={`number-input-${questionKey}`}
                            type="number"
                            label={currentQuestion?.placeholder || '请输入数值'}
                            placeholder={currentQuestion?.placeholder || '请输入数值'}
                            min={currentQuestion?.min !== undefined && currentQuestion?.min !== null ? String(currentQuestion.min) : undefined}
                            max={currentQuestion?.max !== undefined && currentQuestion?.max !== null ? String(currentQuestion.max) : undefined}
                            step={currentQuestion?.step !== undefined && currentQuestion?.step !== null ? String(currentQuestion.step) : undefined}
                            suffix-text={currentQuestion?.unit || undefined}
                            value={answers[questionKey] !== undefined && answers[questionKey] !== null ? String(answers[questionKey]) : ''}
                            onInput={(e: any) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                handleSelect('');
                              } else {
                                const num = Number(raw);
                                handleSelect(Number.isNaN(num) ? raw : num);
                              }
                            }}
                            className="w-full"
                          />

                          {currentQuestion?.zeroOptionLabel && (
                            <button
                              type="button"
                              onClick={() => handleSelect(0)}
                              className={`w-full flex items-center justify-between p-4 rounded-xl border text-left transition-all duration-200 ${
                                answers[questionKey] === 0 || answers[questionKey] === '0'
                                  ? 'bg-[var(--md-sys-color-secondary-container)] border-[var(--md-sys-color-secondary)] text-[var(--md-sys-color-on-secondary-container)] font-medium'
                                  : 'bg-transparent border-[var(--md-sys-color-outline-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                              }`}
                            >
                              <span>{currentQuestion.zeroOptionLabel}</span>
                              <md-checkbox
                                checked={answers[questionKey] === 0 || answers[questionKey] === '0' || undefined}
                                style={{ pointerEvents: 'none' }}
                              />
                            </button>
                          )}
                        </div>
                      )}

                      {questionType === 'slider' && (() => {
                        const minVal = currentQuestion?.min ?? 0;
                        const maxVal = currentQuestion?.max ?? 100;
                        const stepVal = currentQuestion?.step ?? 1;
                        const hasValue =
                          answers[questionKey] !== undefined &&
                          answers[questionKey] !== null &&
                          answers[questionKey] !== '';
                        const isNoPrefill = Boolean(loadedNoPrefill || currentSection?.noPrefill || currentQuestion?.required === false);
                        const currentVal = hasValue ? Number(answers[questionKey]) : Math.round((minVal + maxVal) / 2);

                        return (
                          <div className="flex flex-col gap-6 bg-[var(--md-sys-color-surface-container-low)] p-6 rounded-2xl border border-[var(--md-sys-color-outline-variant)]">
                            <div className="flex items-baseline justify-center gap-2">
                              <span className={`font-bold ${hasValue ? 'text-4xl text-[var(--md-sys-color-primary)]' : 'text-2xl text-[var(--md-sys-color-on-surface-variant)]'}`}>
                                {hasValue ? answers[questionKey] : isNoPrefill ? '未选择' : '--'}
                              </span>
                              {hasValue && currentQuestion?.unit && (
                                <span className="text-base text-[var(--md-sys-color-on-surface-variant)]">{currentQuestion.unit}</span>
                              )}
                            </div>

                            {isNoPrefill && hasValue && (
                              <div className="flex justify-center">
                                <TertiaryButton label="清除" icon="close" onClick={handleClearCurrent} className="h-9 px-3 text-xs" />
                              </div>
                            )}

                            <md-slider
                              data-testid={`slider-input-${questionKey}`}
                              min={minVal}
                              max={maxVal}
                              step={stepVal}
                              value={hasValue ? currentVal : minVal}
                              labeled={true}
                              onInput={(e: any) => handleSelect(Number(e.target.value))}
                              onChange={(e: any) => handleSelect(Number(e.target.value))}
                              className={`w-full ${!hasValue && isNoPrefill ? 'opacity-65' : ''}`}
                            />

                            {(currentQuestion?.minLabel || currentQuestion?.maxLabel) && (
                              <div className="flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)] px-1">
                                <span>{currentQuestion?.minLabel || minVal}</span>
                                <span>{currentQuestion?.maxLabel || maxVal}</span>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {questionType === 'matrix_single' && (
                        <div className="flex flex-col gap-4">
                          {(currentQuestion?.matrixRows || []).map((row) => {
                            const selectedMap =
                              answers[questionKey] && typeof answers[questionKey] === 'object' && !Array.isArray(answers[questionKey])
                                ? answers[questionKey]
                                : {};
                            const rowVal = selectedMap[row.key];
                            return (
                              <div
                                key={row.key}
                                data-testid={`matrix-row-${row.key}`}
                                className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4 flex flex-col gap-3"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-base font-medium text-[var(--md-sys-color-on-surface)]">{row.label}</span>
                                  {rowVal && currentQuestion?.required === false && (
                                    <button
                                      type="button"
                                      onClick={() => handleMatrixSelect(row.key, rowVal)}
                                      className="text-xs text-[var(--md-sys-color-primary)] font-medium px-2 py-0.5 rounded-full"
                                    >
                                      清除
                                    </button>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {questionOptions.map((option) => {
                                    const isSelected = String(rowVal ?? '') === String(option.value);
                                    return (
                                      <button
                                        key={String(option.value)}
                                        type="button"
                                        data-option={String(option.value)}
                                        aria-pressed={isSelected}
                                        onClick={() => handleMatrixSelect(row.key, option.value)}
                                        className={`px-3.5 py-2 rounded-full text-sm font-medium border transition-colors ${
                                          isSelected
                                            ? 'bg-[var(--md-sys-color-secondary-container)] border-[var(--md-sys-color-secondary)] text-[var(--md-sys-color-on-secondary-container)]'
                                            : 'bg-[var(--md-sys-color-surface)] border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface-variant)]'
                                        }`}
                                      >
                                        {option.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {questionType === 'multiple_choice' &&
                        questionOptions.map((option) => {
                          const selectedArr = Array.isArray(answers[questionKey]) ? answers[questionKey] : [];
                          const isSelected = selectedArr.some((v: any) => String(v) === String(option.value));
                          const noteKey = `__note_${questionKey}_${option.value}`;
                          return (
                            <div key={String(option.value)} className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => handleMultiToggle(option.value)}
                                className={`w-full flex items-center justify-between p-5 rounded-lg border text-left transition-all duration-200 group ${isSelected
                                  ? 'bg-[var(--md-sys-color-secondary-container)] border-[var(--md-sys-color-secondary)] border-opacity-50 text-[var(--md-sys-color-on-secondary-container)] shadow-sm'
                                  : 'bg-transparent border-[var(--md-sys-color-outline-variant)] hover:border-[var(--md-sys-color-outline)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                                  }`}
                              >
                                <span className={`text-lg font-medium ${isSelected ? 'text-[var(--md-sys-color-on-secondary-container)]' : ''}`}>
                                  {option.label}
                                </span>
                                <md-checkbox
                                  checked={isSelected || undefined}
                                  style={{ pointerEvents: 'none' }}
                                />
                              </button>

                              {isSelected && option.hasTextInput && (
                                <div className="pl-4 pr-1 pt-1">
                                  <md-outlined-text-field
                                    data-testid={`option-note-${questionKey}-${option.value}`}
                                    type="text"
                                    label={option.textInputLabel || '请补充说明'}
                                    placeholder={option.textInputPlaceholder || '请输入具体情况'}
                                    value={answers[noteKey] || ''}
                                    onInput={(e: any) => handleNoteChange(option.value, e.target.value)}
                                    className="w-full"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}

                      {questionType === 'single_choice' &&
                        questionOptions.map((option) => {
                          const isSelected =
                            answers[questionKey] !== undefined &&
                            answers[questionKey] !== null &&
                            String(answers[questionKey]) === String(option.value);
                          const noteKey = `__note_${questionKey}_${option.value}`;
                          return (
                            <div key={String(option.value)} className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => handleSelect(option.value)}
                                className={`w-full flex items-center justify-between p-5 rounded-lg border text-left transition-all duration-200 group ${isSelected
                                  ? 'bg-[var(--md-sys-color-secondary-container)] border-[var(--md-sys-color-secondary)] border-opacity-50 text-[var(--md-sys-color-on-secondary-container)] shadow-sm'
                                  : 'bg-transparent border-[var(--md-sys-color-outline-variant)] hover:border-[var(--md-sys-color-outline)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                                  }`}
                              >
                                <span className={`text-lg font-medium ${isSelected ? 'text-[var(--md-sys-color-on-secondary-container)]' : ''}`}>{option.label}</span>

                                <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${isSelected ? 'border-[var(--md-sys-color-secondary)]' : 'border-[var(--md-sys-color-outline)] group-hover:border-[var(--md-sys-color-on-surface-variant)]'
                                  }`}>
                                  {isSelected && <div className="w-3 h-3 bg-[var(--md-sys-color-secondary)] rounded-full animate-in zoom-in duration-200" />}
                                </div>
                              </button>

                              {isSelected && option.hasTextInput && (
                                <div className="pl-4 pr-1 pt-1">
                                  <md-outlined-text-field
                                    data-testid={`option-note-${questionKey}-${option.value}`}
                                    type="text"
                                    label={option.textInputLabel || '请补充说明'}
                                    placeholder={option.textInputPlaceholder || '请输入具体情况'}
                                    value={answers[noteKey] || ''}
                                    onInput={(e: any) => handleNoteChange(option.value, e.target.value)}
                                    className="w-full"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>

                    <div className="flex items-center justify-between pt-6 mt-auto">
                      <TertiaryButton
                        onClick={handleBack}
                        label="上一题"
                        icon="chevron_left"
                        className="h-12"
                        noCollapse
                        style={currentSectionIdx === 0 && currentQuestionIdx === 0 ? { opacity: 0.3, pointerEvents: 'none' } : {}}
                      />

                      <PrimaryButton
                        onClick={handleNext}
                        label={
                          submitting
                            ? '提交中...'
                            : currentSectionIdx === activeSections.length - 1 && currentQuestionIdx === currentSection.questions.length - 1
                              ? '完成'
                              : '下一题'
                        }
                        icon={currentSectionIdx === activeSections.length - 1 && currentQuestionIdx === currentSection.questions.length - 1 ? 'check' : 'chevron_right'}
                        trailingIcon={true}
                        className="h-12 px-8"
                        noCollapse
                        disabled={submitting}
                        style={!isCurrentQuestionAnswered || submitting ? { opacity: 0.5, pointerEvents: 'none' } : {}}
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {appState === 'outro' && (
                <motion.div
                  key="outro"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="w-full max-w-2xl text-center px-4"
                >
                  <div className="bg-transparent p-8 sm:p-12 rounded-[32px]">
                    <div className="w-24 h-24 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] rounded-full flex items-center justify-center mx-auto mb-8">
                      <md-icon style={{ '--md-icon-size': '36px' } as React.CSSProperties}>celebration</md-icon>
                    </div>
                    <h2 className="text-3xl font-semibold mb-6 text-[var(--md-sys-color-on-surface)]">感谢您的参与</h2>
                    <div className="bg-[var(--md-sys-color-surface-container-low)] p-6 rounded-[24px] flex items-start gap-4 text-left max-w-xl mx-auto mb-10">
                      <div className="text-[var(--md-sys-color-primary)] w-7 h-7 flex items-center justify-center shrink-0">
                        <md-icon style={{ '--md-icon-size': '26px' } as React.CSSProperties}>task_alt</md-icon>
                      </div>
                      <div className="flex flex-col gap-1">
                        <h3 className="text-xl font-medium text-[var(--md-sys-color-on-surface)] leading-7 tracking-[0.01em]">评估已完成</h3>
                        <p className="text-[var(--md-sys-color-on-surface-variant)] leading-relaxed text-[15px]">
                          您的评估已完成。这些信息将帮助我们更好地了解您的健康状况。您已完成 {totalQuestions} 项问题的回答。
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                      <PrimaryButton
                        onClick={onClose}
                        label="返回首页"
                        icon="home"
                        iconSize="22px"
                        className="h-14 px-10 text-lg w-full sm:w-auto"
                        noCollapse
                      />
                      <TertiaryButton
                        onClick={() => {
                          setAnswers({});
                          clearPosition();
                          setAppState('intro');
                        }}
                        label="重新开始"
                        icon="refresh"
                        iconSize="22px"
                        className="h-14 px-8 text-lg w-full sm:w-auto"
                        noCollapse
                      />
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            )}
          </div>
        </div>
      </FullScreenView>

      <GenericDialog
        open={showExitConfirm}
        onClose={() => setShowExitConfirm(false)}
        title="暂停评估？"
        actions={
          <>
            <TertiaryButton
              label="继续评估"
              onClick={() => setShowExitConfirm(false)}
            />
            <PrimaryButton
              label="保存并退出"
              onClick={() => {
                setShowExitConfirm(false);
                queryClient.invalidateQueries({ queryKey: ['/api/assessments'] });
                onClose();
                showSnackbar({
                  message: '评估进度已保存，您可以稍后继续',
                  actionLabel: '了解',
                  duration: 4000
                });
              }}
            />
          </>
        }
      >
        <p className="text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
          您的答题进度将被自动保存，您可以随时返回继续完成评估
        </p>
      </GenericDialog>
    </>
  );
}
