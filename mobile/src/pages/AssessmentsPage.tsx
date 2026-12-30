import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  intakeApi,
  ScaleSubmissionDto,
  ScaleSummaryDto,
  TrialOnboardingStatusDto,
} from '../api/intakeApi';
import { getErrorMessage } from '../utils/errorMessage';
import { AssessmentCard, formatTrialTimepointLabel } from '../components/assessments/AssessmentCard';
import { useAuth } from '../contexts/AuthContext';
import { useEverOpened } from '../hooks/useEverOpened';
import { lazyNamed } from '../utils/lazyWithRetry';
import { AppDialog } from '../components/common/AppDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/common/AsyncStates';
import { AssessmentsTabSkeleton } from '../components/common/TabSkeletons';
import { ChunkErrorBoundary } from '../components/common/ChunkErrorBoundary';
import { HeroBannerCard } from '../components/common/HeroBannerCard';
import { PrimaryButton, SegmentedButton, TextButton } from '../components/common/Buttons';
import type { MdDialog } from '@material/web/dialog/dialog';

const QuestionnairePlayerPage = lazyNamed(
  () => import('./QuestionnairePlayerPage'),
  'QuestionnairePlayerPage',
);
const TrialOnboardingWizard = lazyNamed(
  () => import('../components/trial/TrialOnboardingWizard'),
  'TrialOnboardingWizard',
);

import { useContext } from 'react';
import {
  AssessmentContext,
  AssessmentFilterType,
  ASSESSMENT_FILTER_ITEMS,
} from '../contexts/AssessmentContext';

export interface AssessmentsPageProps {
  onNavigateToTrialHub?: () => void;
}

const NAIVE_ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

const formatSubmissionTimestamp = (iso: string): string => {
  const normalized = NAIVE_ISO_DATETIME_RE.test(iso) ? `${iso}Z` : iso;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${date.toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
  })}（北京时间）`;
};

export const AssessmentsPage: React.FC<AssessmentsPageProps> = ({
  onNavigateToTrialHub,
}) => {
  const { student, role } = useAuth();
  const context = useContext(AssessmentContext);
  const [localScales, setLocalScales] = useState<ScaleSummaryDto[]>([]);
  const [localLoading, setLocalLoading] = useState<boolean>(!context);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localFilter, setLocalFilter] = useState<AssessmentFilterType>('all');
  const [onboardingStatus, setOnboardingStatus] = useState<TrialOnboardingStatusDto | null>(null);
  const [trialWizardOpen, setTrialWizardOpen] = useState<boolean>(false);
  const trialWizardEverOpened = useEverOpened(trialWizardOpen);

  const selectedFilter = context ? context.filter : localFilter;
  const setSelectedFilter = context ? context.setFilter : setLocalFilter;
  const isScrolled = context ? context.isScrolled : false;

  // Active scale being taken in questionnaire player
  const [activeScaleCode, setActiveScaleCode] = useState<string | null>(null);

  // View completed submission detail modal
  const [viewingScaleCode, setViewingScaleCode] = useState<string | null>(null);
  const [viewingTimepoint, setViewingTimepoint] = useState<string | null | undefined>(undefined);
  const [submissionData, setSubmissionData] = useState<ScaleSubmissionDto | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [loadingSubmission, setLoadingSubmission] = useState<boolean>(false);
  const viewDialogRef = React.useRef<MdDialog>(null);
  const setViewDialogRef = useCallback((node: MdDialog | null) => {
    (viewDialogRef as React.MutableRefObject<MdDialog | null>).current = node;
  }, []);

  const fetchLocalScales = useCallback(async () => {
    try {
      setLocalLoading(true);
      setLocalError(null);
      const list = await intakeApi.getScales();
      setLocalScales(list);
    } catch (err: unknown) {
      console.error('Failed to load scales:', err);
      setLocalError(getErrorMessage(err, '获取问卷列表失败'));
    } finally {
      setLocalLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!context) {
      fetchLocalScales();
    }
  }, [context, fetchLocalScales]);

  const isStaffRole = role === 'TEACHER' || role === 'HEAD_COUNSELLOR';

  useEffect(() => {
    if (isStaffRole) return;
    let isMounted = true;
    Promise.resolve(intakeApi.getOnboardingStatus?.())
      .catch(() => null)
      .then((status) => {
        if (isMounted && status) {
          setOnboardingStatus(status);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [isStaffRole]);

  const scales = context ? context.scales : localScales;
  const loading = context ? context.loading : localLoading;
  const error = context ? context.error : localError;
  const fetchScales = context ? context.refreshScales : fetchLocalScales;

  const filteredScales = scales.filter((scale) => {
    if (selectedFilter === 'all') return true;
    if (selectedFilter === 'unfinished') return scale.status !== 'COMPLETED' && scale.status !== 'SKIPPED';
    if (selectedFilter === 'completed') return scale.status === 'COMPLETED';
    return true;
  });

  const handleStartScale = (code: string) => {
    setActiveScaleCode(code);
  };

  const handlePlayerClose = (_completed: boolean) => {
    setActiveScaleCode(null);
    fetchScales();
  };

  const handleViewSubmission = async (code: string, timepoint?: string | null) => {
    setViewingScaleCode(code);
    setViewingTimepoint(timepoint);
    setSubmissionError(null);
    setLoadingSubmission(true);
    viewDialogRef.current?.show();
    try {
      const data = await intakeApi.getSubmission(code, timepoint);
      setSubmissionData(data);
    } catch (err: unknown) {
      console.warn('Failed to get submission details:', err);
      setSubmissionData(null);
      setSubmissionError(getErrorMessage(err, '获取提交记录失败，请稍后重试'));
    } finally {
      setLoadingSubmission(false);
    }
  };

  const getTrialBannerContent = () => {
    if (onboardingStatus?.trialArm) {
      const armLabel =
        onboardingStatus.trialArm === 'MIST'
          ? 'MIST AI 沟通训练组'
          : '静态阅读对照组';
      return {
        subtitle: `已入组 · ${armLabel}`,
        actionLabel: onNavigateToTrialHub ? '进入自主训练' : '查看分组详情',
        onAction: () => {
          if (onNavigateToTrialHub) {
            onNavigateToTrialHub();
          } else {
            setTrialWizardOpen(true);
          }
        },
      };
    }
    if (onboardingStatus?.consentAccepted) {
      return {
        subtitle: '入组流程进行中，点击继续完成基线问卷与情景任务',
        actionLabel: '继续入组',
        onAction: () => setTrialWizardOpen(true),
      };
    }
    return {
      subtitle: '完成知情同意、LSAS-SR 筛查与基线任务即可参与 7 天随机分组训练',
      actionLabel: '了解并参与',
      onAction: () => setTrialWizardOpen(true),
    };
  };

  const trialBanner = getTrialBannerContent();

  return (
    <>
      {/* If taking a scale, render Questionnaire Player as takeover */}
      <ChunkErrorBoundary fallbackMessage="问卷加载失败，请重试">
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
              <LoadingState message="正在加载问卷..." />
            </div>
          }
        >
          <AnimatePresence>
            {activeScaleCode && student && (
              <QuestionnairePlayerPage
                key={activeScaleCode}
                scaleCode={activeScaleCode}
                studentNumber={student.studentNumber}
                onClose={handlePlayerClose}
              />
            )}
          </AnimatePresence>
        </Suspense>
      </ChunkErrorBoundary>

      {/* Trial Onboarding Wizard Overlay */}
      {trialWizardEverOpened && (
        <ChunkErrorBoundary fallbackMessage="引导流程加载失败，请重试">
          <Suspense fallback={null}>
            <TrialOnboardingWizard
              open={trialWizardOpen}
              studentNumber={student?.studentNumber ?? ''}
              initialStatus={onboardingStatus}
              onClose={() => setTrialWizardOpen(false)}
              onEnterTraining={onNavigateToTrialHub}
              onStatusChange={setOnboardingStatus}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}

      <div className="space-y-4">
        {/* Segmented Filter */}
        <div
          className={`-mx-4 sm:-mx-5 px-4 sm:px-5 pt-5 sm:pt-6 pb-3 bg-[var(--md-sys-color-surface)] flex justify-start transition-opacity duration-200 ${
            isScrolled ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <SegmentedButton
            items={ASSESSMENT_FILTER_ITEMS}
            selectedValue={selectedFilter}
            onChange={(val) => setSelectedFilter(val as AssessmentFilterType)}
          />
        </div>

        {/* MIST Trial Banner Card */}
        {!isStaffRole && (
          <HeroBannerCard
            ariaLabel="7天社交沟通自主训练研究"
            title="7天社交沟通自主训练研究"
            subtitle={trialBanner.subtitle}
            action={
              <PrimaryButton
                label={trialBanner.actionLabel}
                icon="arrow_forward"
                trailingIcon
                className="min-h-[44px] px-4 text-xs font-semibold rounded-full"
                iconSize="16px"
                onClick={trialBanner.onAction}
              />
            }
          />
        )}

      {/* Scales List */}
      {loading ? (
        <AssessmentsTabSkeleton includeChrome={false} />
      ) : error ? (
        <ErrorState message={error} onRetry={fetchScales} />
      ) : filteredScales.length === 0 ? (
        <EmptyState
          icon={selectedFilter === 'completed' ? 'task_alt' : 'assignment_turned_in'}
          message={
            selectedFilter === 'unfinished'
              ? '暂无未完成测评'
              : selectedFilter === 'completed'
              ? '暂无已完成测评'
              : '暂无测评任务'
          }
        />
      ) : (
        <div className="space-y-3.5">
          {filteredScales.map((scale) => (
            <AssessmentCard
              key={scale.trialTimepoint ? `${scale.code}:${scale.trialTimepoint}` : scale.code}
              scale={scale}
              onStart={handleStartScale}
              onView={handleViewSubmission}
            />
          ))}
        </div>
      )}

      {/* Submission Detail Modal (Portalled to body to cover full screen including top/bottom bars) */}
      <AppDialog
        dialogRef={setViewDialogRef}
        headline={`问卷提交状态 ${viewingScaleCode ? `· ${viewingScaleCode}` : ''}`}
        contentClassName="text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)] space-y-2"
        actions={
          <TextButton
            label="关闭"
            className="min-h-[44px] px-5 text-sm"
            onClick={() => viewDialogRef.current?.close()}
          />
        }
      >
        {loadingSubmission ? (
          <LoadingState className="py-4" />
        ) : submissionError ? (
          <ErrorState
            message={submissionError}
            retryLabel="重试"
            onRetry={
              viewingScaleCode
                ? () => handleViewSubmission(viewingScaleCode, viewingTimepoint)
                : undefined
            }
            className="p-4 text-left rounded-2xl"
          />
        ) : submissionData ? (
          <>
            <p>
              <span className="font-semibold text-[var(--md-sys-color-on-surface)]">问卷标识：</span>{' '}
              {submissionData.scaleCode}
            </p>
            {formatTrialTimepointLabel(submissionData.trialTimepoint) && (
              <p>
                <span className="font-semibold text-[var(--md-sys-color-on-surface)]">测量时点：</span>{' '}
                {formatTrialTimepointLabel(submissionData.trialTimepoint)}
              </p>
            )}
            <p>
              <span className="font-semibold text-[var(--md-sys-color-on-surface)]">提交状态：</span>{' '}
              <span className="text-[var(--md-sys-color-primary)] font-medium">已完成</span>
            </p>
            <p>
              <span className="font-semibold text-[var(--md-sys-color-on-surface)]">完成时间：</span>{' '}
              {submissionData.completedAt ? formatSubmissionTimestamp(submissionData.completedAt) : '已记录'}
            </p>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] pt-2">
              作答内容已加密上传并保存，本终端不展示临床分值以保护学生心理状态。
            </p>
          </>
        ) : (
          <p>已成功提交作答记录。</p>
        )}
      </AppDialog>

      </div>
    </>
  );
};
