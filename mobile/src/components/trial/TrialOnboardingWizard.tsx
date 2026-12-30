import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import '@material/web/iconbutton/icon-button.js';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  intakeApi,
  TrialOnboardingStatusDto,
} from '../../api/intakeApi';
import { getErrorMessage } from '../../utils/errorMessage';
import { lazyNamed } from '../../utils/lazyWithRetry';
import { ErrorState, LoadingState } from '../common/AsyncStates';
import { ChunkErrorBoundary } from '../common/ChunkErrorBoundary';
import { PrimaryButton, OutlinedButton } from '../common/Buttons';
import type { GroupedInfoItemProps } from '../common/GroupedInfoList';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { useSubmissionErrorSnackbar } from '../../hooks/useSubmissionErrorSnackbar';
import {
  BaselineStepView,
  BehavioralTaskStepView,
  ConsentStepView,
  RandomizationRevealStepView,
  ScreeningStepView,
} from './onboarding/OnboardingStepViews';

const QuestionnairePlayer = lazyNamed(
  () => import('../assessments/QuestionnairePlayer'),
  'QuestionnairePlayer',
);

export interface TrialOnboardingWizardProps {
  open?: boolean;
  studentNumber: string;
  initialStatus?: TrialOnboardingStatusDto | null;
  onClose: () => void;
  onEnterTraining?: () => void;
  onStatusChange?: (status: TrialOnboardingStatusDto) => void;
}

type OnboardingStep = 1 | 2 | 3 | 4 | 5;
type BaselineScaleCode = 'comm_self_efficacy' | 'bfne_12' | 'trial_baseline_covariates';

const BASELINE_SCALE_CODES: BaselineScaleCode[] = [
  'comm_self_efficacy',
  'bfne_12',
  'trial_baseline_covariates',
];

function hasLocalBaselineDraft(studentNumber: string, scaleCode: BaselineScaleCode): boolean {
  if (typeof localStorage === 'undefined' || !studentNumber) return false;
  try {
    const raw = localStorage.getItem(`intake_draft_${studentNumber}_${scaleCode}_BASELINE`);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const answers = parsed && typeof parsed === 'object' ? (parsed.answers ?? parsed) : null;
    return Boolean(answers && typeof answers === 'object' && Object.keys(answers).length > 0);
  } catch {
    return false;
  }
}

function deriveInitialStep(status?: TrialOnboardingStatusDto | null): OnboardingStep {
  if (!status || !status.consentAccepted) return 1;
  const lsasCompleted = status.meetsLsasThreshold != null || typeof status.lsasTotalScore === 'number';
  if (!lsasCompleted) return 2;
  if (!status.baselineCovariatesCompleted) return 3;
  if (!status.day1BehavioralTaskCompleted) return 4;
  return 5;
}

function isScreeningIneligible(_status?: TrialOnboardingStatusDto | null): boolean {
  return false;
}

function isScreeningEligible(status?: TrialOnboardingStatusDto | null): boolean {
  if (!status) return false;
  return status.meetsLsasThreshold != null || typeof status.lsasTotalScore === 'number';
}

const STEP_TITLES: Record<OnboardingStep, string> = {
  1: '知情同意书',
  2: '社交焦虑筛查 (LSAS-SR)',
  3: '基线协变量与沟通效能',
  4: 'Day 1 基线行为任务',
  5: '随机分组揭晓',
};

export const TrialOnboardingWizard: React.FC<TrialOnboardingWizardProps> = ({
  open = true,
  studentNumber,
  initialStatus = null,
  onClose,
  onEnterTraining,
  onStatusChange,
}) => {
  const { showSnackbar } = useSnackbar();
  const { showSubmitError, clearSubmitError } = useSubmissionErrorSnackbar();
  const latestSubmitConsentRef = useRef<() => Promise<void>>(async () => {});
  const [status, setStatus] = useState<TrialOnboardingStatusDto | null>(initialStatus);
  const [step, setStep] = useState<OnboardingStep>(() => deriveInitialStep(initialStatus));
  const [skippedScreening, setSkippedScreening] = useState<boolean>(
    () =>
      initialStatus?.meetsLsasThreshold != null ||
      typeof initialStatus?.lsasTotalScore === 'number'
  );
  const [loadingStatus, setLoadingStatus] = useState<boolean>(!initialStatus);

  // Step 1 state
  const [consentChecked, setConsentChecked] = useState<boolean>(
    Boolean(initialStatus?.consentAccepted)
  );
  const [submittingConsent, setSubmittingConsent] = useState<boolean>(false);

  // Step 2 & 3 questionnaire player state
  const [activePlayerScale, setActivePlayerScale] = useState<string | null>(null);
  const [syncingScreening, setSyncingScreening] = useState<boolean>(false);
  const [lsasSyncError, setLsasSyncError] = useState<boolean>(false);

  // Step 3 sub-scale tracking
  const [baselineDone, setBaselineDone] = useState<Record<BaselineScaleCode, boolean>>({
    comm_self_efficacy: Boolean(
      initialStatus?.commSelfEfficacyCompleted || initialStatus?.baselineCovariatesCompleted
    ),
    bfne_12: Boolean(initialStatus?.bfne12Completed),
    trial_baseline_covariates: Boolean(initialStatus?.baselineCovariatesCompleted),
  });
  const [baselineHasDraft, setBaselineHasDraft] = useState<Record<BaselineScaleCode, boolean>>(
    () => ({
      comm_self_efficacy: hasLocalBaselineDraft(studentNumber, 'comm_self_efficacy'),
      bfne_12: hasLocalBaselineDraft(studentNumber, 'bfne_12'),
      trial_baseline_covariates: hasLocalBaselineDraft(studentNumber, 'trial_baseline_covariates'),
    })
  );

  // Step 4 state
  const [behavioralDone, setBehavioralDone] = useState<boolean>(
    Boolean(initialStatus?.day1BehavioralTaskCompleted)
  );

  // Step 5 state
  const [randomizing, setRandomizing] = useState<boolean>(false);
  const [randomizeError, setRandomizeError] = useState<string | null>(null);
  const [statusLoadError, setStatusLoadError] = useState<string | null>(null);
  const [statusRetryNonce, setStatusRetryNonce] = useState<number>(0);

  const updateStatus = useCallback(
    (next: TrialOnboardingStatusDto) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange]
  );

  // Sync status on mount if initialStatus wasn't supplied
  useEffect(() => {
    if (!open) return;
    if (initialStatus) {
      setStatus(initialStatus);
      setConsentChecked(Boolean(initialStatus.consentAccepted));
      setBaselineDone({
        comm_self_efficacy: Boolean(
          initialStatus.commSelfEfficacyCompleted || initialStatus.baselineCovariatesCompleted
        ),
        bfne_12: Boolean(initialStatus.bfne12Completed),
        trial_baseline_covariates: Boolean(initialStatus.baselineCovariatesCompleted),
      });
      setBehavioralDone(Boolean(initialStatus.day1BehavioralTaskCompleted));
      setSkippedScreening(
        initialStatus.meetsLsasThreshold != null ||
          typeof initialStatus.lsasTotalScore === 'number'
      );
      setStep(deriveInitialStep(initialStatus));
      setLoadingStatus(false);
      return;
    }

    let isMounted = true;
    setLoadingStatus(true);
    setStatusLoadError(null);
    Promise.resolve(intakeApi.getOnboardingStatus?.())
      .then((res) => {
        if (!isMounted || !res) return;
        setStatus(res);
        setConsentChecked(Boolean(res.consentAccepted));
        setBaselineDone({
          comm_self_efficacy: Boolean(
            res.commSelfEfficacyCompleted || res.baselineCovariatesCompleted
          ),
          bfne_12: Boolean(res.bfne12Completed),
          trial_baseline_covariates: Boolean(res.baselineCovariatesCompleted),
        });
        setBehavioralDone(Boolean(res.day1BehavioralTaskCompleted));
        setSkippedScreening(
          res.meetsLsasThreshold != null || typeof res.lsasTotalScore === 'number'
        );
        setStep(deriveInitialStep(res));
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        const statusCode =
          typeof err === 'object' && err !== null && 'status' in err
            ? (err as { status?: unknown }).status
            : undefined;
        if (statusCode === 404) {
          // Fresh participant with no candidate record yet: stay at Step 1
          return;
        }
        const msg = err instanceof Error ? err.message : '加载入组进度失败，请重试';
        setStatusLoadError(msg);
      })
      .finally(() => {
        if (isMounted) setLoadingStatus(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, initialStatus, statusRetryNonce]);

  // Step 5: automatically trigger randomization when entering Step 5 if not yet randomized
  const performRandomization = useCallback(async () => {
    setRandomizing(true);
    setRandomizeError(null);
    try {
      const updated = await intakeApi.randomizeTrial();
      updateStatus(updated);
    } catch (err: unknown) {
      setRandomizeError(getErrorMessage(err, '随机分组失败，请重试'));
    } finally {
      setRandomizing(false);
    }
  }, [updateStatus]);

  useEffect(() => {
    if (!open || step !== 5 || loadingStatus) return;
    if (status?.trialArm) return;
    performRandomization();
  }, [open, step, loadingStatus, status?.trialArm, performRandomization]);

  const handleSubmitConsent = async () => {
    if (!consentChecked || submittingConsent) return;
    clearSubmitError();
    setSubmittingConsent(true);
    try {
      const updated = await intakeApi.recordTrialConsent(true);
      updateStatus(updated);
      setStep(deriveInitialStep(updated) === 1 ? 2 : deriveInitialStep(updated));
    } catch (err: unknown) {
      showSubmitError(getErrorMessage(err, '提交知情同意失败，请重试'), () => {
        void latestSubmitConsentRef.current();
      });
    } finally {
      setSubmittingConsent(false);
    }
  };
  latestSubmitConsentRef.current = handleSubmitConsent;

  const refreshBaselineDrafts = useCallback(() => {
    setBaselineHasDraft({
      comm_self_efficacy: hasLocalBaselineDraft(studentNumber, 'comm_self_efficacy'),
      bfne_12: hasLocalBaselineDraft(studentNumber, 'bfne_12'),
      trial_baseline_covariates: hasLocalBaselineDraft(studentNumber, 'trial_baseline_covariates'),
    });

    BASELINE_SCALE_CODES.forEach((code) => {
      if (baselineDone[code]) return;
      if (typeof intakeApi.getDraft !== 'function') return;
      Promise.resolve(intakeApi.getDraft(code))
        .then((draft) => {
          if (draft?.answers && Object.keys(draft.answers).length > 0) {
            setBaselineHasDraft((prev) => (prev[code] ? prev : { ...prev, [code]: true }));
          }
        })
        .catch(() => null);
    });
  }, [studentNumber, baselineDone]);

  useEffect(() => {
    if (!open || step !== 3) return;
    refreshBaselineDrafts();
  }, [open, step, refreshBaselineDrafts]);

  const ineligible = isScreeningIneligible(status);
  const effectivePlayerScale =
    activePlayerScale ?? (step === 2 && !ineligible && !syncingScreening && !lsasSyncError ? 'lsas_sr' : null);

  const syncLsasScreeningResult = async () => {
    setSyncingScreening(true);
    setLsasSyncError(false);
    try {
      const synced = await intakeApi.syncTrialScreening();
      updateStatus(synced);
      if (isScreeningEligible(synced) && !isScreeningIneligible(synced)) {
        setStep(3);
      } else if (!isScreeningIneligible(synced)) {
        setLsasSyncError(true);
        showSnackbar({
          message: '暂未获取到有效的筛查结果，请重试同步',
          variant: 'error',
          icon: 'error',
        });
      }
    } catch (err: unknown) {
      setLsasSyncError(true);
      showSnackbar({
        message: getErrorMessage(err, '同步筛查结果失败，请重试'),
        variant: 'error',
        icon: 'error',
      });
    } finally {
      setSyncingScreening(false);
    }
  };

  const handlePlayerClose = async (completed: boolean) => {
    const scale = effectivePlayerScale;
    setActivePlayerScale(null);
    if (!scale) return;

    if (!completed) {
      if (scale === 'lsas_sr') {
        onClose();
        return;
      }
      if (
        scale === 'comm_self_efficacy' ||
        scale === 'bfne_12' ||
        scale === 'trial_baseline_covariates'
      ) {
        refreshBaselineDrafts();
      }
      return;
    }

    if (scale === 'lsas_sr') {
      await syncLsasScreeningResult();
      return;
    }

    if (
      scale === 'comm_self_efficacy' ||
      scale === 'bfne_12' ||
      scale === 'trial_baseline_covariates'
    ) {
      setBaselineDone((prev) => ({ ...prev, [scale]: true }));
      setBaselineHasDraft((prev) => ({ ...prev, [scale]: false }));
      if (scale === 'trial_baseline_covariates' || scale === 'bfne_12') {
        Promise.resolve(intakeApi.getOnboardingStatus?.())
          .then((res) => {
            if (res) updateStatus(res);
          })
          .catch(() => null);
      }
    }
  };

  const handleBehavioralComplete = () => {
    setBehavioralDone(true);
    Promise.resolve(intakeApi.getOnboardingStatus?.())
      .then((res) => {
        if (res) updateStatus(res);
      })
      .catch(() => null);
  };

  const allBaselineScalesDone =
    baselineDone.comm_self_efficacy &&
    baselineDone.bfne_12 &&
    baselineDone.trial_baseline_covariates;

  const totalSteps = skippedScreening ? 4 : 5;
  const displayStep = skippedScreening && step > 1 ? step - 1 : step;

  const renderBaselineAction = (scaleCode: BaselineScaleCode, locked = false) => {
    if (baselineDone[scaleCode]) {
      return (
        <OutlinedButton
          label="已完成"
          disabled
          className="h-8 min-h-[32px] px-3 text-xs rounded-full shrink-0"
        />
      );
    }
    return (
      <PrimaryButton
        label={baselineHasDraft[scaleCode] ? '继续' : '开始填写'}
        className="h-8 min-h-[32px] px-3 text-xs rounded-full shrink-0"
        disabled={locked}
        onClick={() => setActivePlayerScale(scaleCode)}
      />
    );
  };

  const baselineItems: GroupedInfoItemProps[] = [
    {
      id: 'comm_self_efficacy',
      icon: 'record_voice_over',
      label: '沟通自我效能量表',
      value: baselineDone.comm_self_efficacy
        ? '已完成'
        : '评估日常沟通信心与自我效能感',
      valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
      trailing: renderBaselineAction('comm_self_efficacy'),
    },
    {
      id: 'bfne_12',
      icon: 'psychology',
      label: 'BFNE-12 简版负面评价恐惧量表',
      value: baselineDone.bfne_12
        ? '已完成'
        : '评估对他人负面评价的担心程度',
      valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
      trailing: renderBaselineAction('bfne_12', !baselineDone.comm_self_efficacy),
    },
    {
      id: 'trial_baseline_covariates',
      icon: 'assignment',
      label: '基线协变量问卷',
      value: baselineDone.trial_baseline_covariates
        ? '已完成'
        : '采集沟通练习背景与基线特征',
      valueClassName: 'whitespace-normal leading-relaxed overflow-visible text-clip',
      trailing: renderBaselineAction(
        'trial_baseline_covariates',
        !baselineDone.comm_self_efficacy || !baselineDone.bfne_12
      ),
    },
  ];

  const wizardContent = (
    <AnimatePresence>
      {open && (
        <m.div
          key="trial-onboarding-wizard"
          role="dialog"
          aria-modal="true"
          aria-label="7天社交沟通自主训练研究入组向导"
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
          className="fixed inset-0 z-40 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
        >
          {/* Top App Bar */}
          <header className="shrink-0 w-full bg-[var(--md-sys-color-surface)]">
            <md-linear-progress
              value={displayStep}
              max={totalSteps}
              style={{
                width: '100%',
                '--md-linear-progress-track-height': '4px',
                display: 'block',
              } as React.CSSProperties}
            ></md-linear-progress>
            <div className="w-full px-4 sm:px-8 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 min-w-0">
                <md-icon-button onClick={onClose} aria-label="关闭入组向导">
                  <md-icon>close</md-icon>
                </md-icon-button>
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-[var(--md-sys-color-primary)] block leading-tight">
                    7天社交沟通自主训练研究
                  </span>
                  <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate leading-tight">
                    {STEP_TITLES[step]}
                  </h2>
                </div>
              </div>

              <span className="px-3 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-xs font-semibold shrink-0">
                步骤 {displayStep} / {totalSteps}
              </span>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 w-full overflow-y-auto flex justify-center">
            <div
              className={`w-full max-w-md p-5 ${
                (step === 1 || step === 3 || step === 4) && !loadingStatus
                  ? 'min-h-full flex flex-col pb-6'
                  : 'pb-12 space-y-5'
              }`}
            >
              {loadingStatus ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3">
                  <md-circular-progress indeterminate></md-circular-progress>
                  <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
                    正在同步研究入组进度...
                  </span>
                </div>
              ) : statusLoadError ? (
                <ErrorState
                  message={statusLoadError}
                  onRetry={() => setStatusRetryNonce((n) => n + 1)}
                  className="py-10"
                />
              ) : step === 1 ? (
                <ConsentStepView
                  consentChecked={consentChecked}
                  submittingConsent={submittingConsent}
                  onToggleConsent={() => setConsentChecked((prev) => !prev)}
                  onSubmitConsent={handleSubmitConsent}
                />
              ) : step === 2 ? (
                <ScreeningStepView
                  ineligible={ineligible}
                  syncingScreening={syncingScreening}
                  lsasSyncError={lsasSyncError}
                  lsasTotalScore={status?.lsasTotalScore}
                  onClose={onClose}
                  onRetrySync={() => void syncLsasScreeningResult()}
                />
              ) : step === 3 ? (
                <BaselineStepView
                  baselineItems={baselineItems}
                  allBaselineScalesDone={allBaselineScalesDone}
                  onContinue={() => setStep(4)}
                />
              ) : step === 4 ? (
                <BehavioralTaskStepView
                  behavioralDone={behavioralDone}
                  onComplete={handleBehavioralComplete}
                  onAlreadySubmitted={() => setBehavioralDone(true)}
                  onContinue={() => setStep(5)}
                />
              ) : (
                <RandomizationRevealStepView
                  status={status}
                  randomizing={randomizing}
                  randomizeError={randomizeError}
                  onRetry={performRandomization}
                  onEnterTraining={() => {
                    onEnterTraining?.();
                    onClose();
                  }}
                />
              )}
            </div>
          </main>

          {/* Nested Questionnaire Player for LSAS-SR / Baseline Scales */}
          <ChunkErrorBoundary fallbackMessage="问卷加载失败，请重试">
            <Suspense
              fallback={
                <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                  <LoadingState message="正在加载问卷..." />
                </div>
              }
            >
              <AnimatePresence>
                {effectivePlayerScale && (
                  <QuestionnairePlayer
                    key={`${effectivePlayerScale}_BASELINE`}
                    scaleCode={effectivePlayerScale}
                    studentNumber={studentNumber}
                    trialTimepoint="BASELINE"
                    onClose={handlePlayerClose}
                  />
                )}
              </AnimatePresence>
            </Suspense>
          </ChunkErrorBoundary>

          <SubmissionBlockingOverlay open={submittingConsent} />
        </m.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(wizardContent, document.body) : wizardContent;
};
