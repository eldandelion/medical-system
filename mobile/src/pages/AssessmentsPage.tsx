import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { intakeApi, ScaleSummaryDto, TrialOnboardingStatusDto } from '../api/intakeApi';
import { AssessmentCard, formatTrialTimepointLabel } from '../components/assessments/AssessmentCard';
import { QuestionnairePlayerPage } from './QuestionnairePlayerPage';
import { TrialOnboardingWizard } from '../components/trial/TrialOnboardingWizard';
import { useAuth } from '../contexts/AuthContext';
import { PrimaryButton, SegmentedButton, TextButton } from '../components/common/Buttons';
import { setCenteredDialogAnimation } from '../utils/dialogAnimation';
import type { MdDialog } from '@material/web/dialog/dialog';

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

export const formatSubmissionTimestamp = (iso: string): string => {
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

  const selectedFilter = context ? context.filter : localFilter;
  const setSelectedFilter = context ? context.setFilter : setLocalFilter;
  const isScrolled = context ? context.isScrolled : false;

  // Active scale being taken in questionnaire player
  const [activeScaleCode, setActiveScaleCode] = useState<string | null>(null);

  // View completed submission detail modal
  const [viewingScaleCode, setViewingScaleCode] = useState<string | null>(null);
  const [viewingTimepoint, setViewingTimepoint] = useState<string | null | undefined>(undefined);
  const [submissionData, setSubmissionData] = useState<any | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [loadingSubmission, setLoadingSubmission] = useState<boolean>(false);
  const viewDialogRef = React.useRef<MdDialog>(null);
  const setViewDialogRef = useCallback((node: MdDialog | null) => {
    (viewDialogRef as React.MutableRefObject<MdDialog | null>).current = node;
    if (node) {
      setCenteredDialogAnimation(node);
    }
  }, []);

  const fetchLocalScales = useCallback(async () => {
    try {
      setLocalLoading(true);
      setLocalError(null);
      const list = await intakeApi.getScales();
      setLocalScales(list);
    } catch (err: any) {
      console.error('Failed to load scales:', err);
      setLocalError(err.message || '获取问卷列表失败');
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
    } catch (err: any) {
      console.warn('Failed to get submission details:', err);
      setSubmissionData(null);
      setSubmissionError(err?.message || '获取提交记录失败，请稍后重试');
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

      {/* Trial Onboarding Wizard Overlay */}
      <TrialOnboardingWizard
        open={trialWizardOpen}
        studentNumber={student?.studentNumber ?? ''}
        initialStatus={onboardingStatus}
        onClose={() => setTrialWizardOpen(false)}
        onEnterTraining={onNavigateToTrialHub}
        onStatusChange={setOnboardingStatus}
      />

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
          <section
            aria-label="7天社交沟通自主训练研究"
            className="relative rounded-2xl p-4 sm:p-5 bg-[var(--md-sys-color-secondary-container)]/70 text-[var(--md-sys-color-on-secondary-container)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <md-elevation style={{ '--md-elevation-level': '1' } as React.CSSProperties} />
            <div className="min-w-0">
              <h3 className="text-balance text-xl leading-7 font-medium text-[var(--md-sys-color-on-surface)]">
                7天社交沟通自主训练研究
              </h3>
              <p className="text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                {trialBanner.subtitle}
              </p>
            </div>

            <div className="flex justify-end shrink-0">
              <PrimaryButton
                label={trialBanner.actionLabel}
                icon="arrow_forward"
                trailingIcon
                className="min-h-[44px] px-4 text-xs font-semibold rounded-full"
                iconSize="16px"
                onClick={trialBanner.onAction}
              />
            </div>
          </section>
        )}

      {/* Scales List */}
      {loading ? (
        <div role="status" aria-live="polite" className="flex flex-col items-center justify-center py-12">
          <md-circular-progress indeterminate></md-circular-progress>
          <span className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-3">
            加载问卷列表中...
          </span>
        </div>
      ) : error ? (
        <div role="alert" className="p-6 text-center rounded-2xl bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]">
          <p className="text-sm font-medium">{error}</p>
          <div className="mt-3">
            <PrimaryButton label="重新加载" icon="refresh" onClick={fetchScales} />
          </div>
        </div>
      ) : filteredScales.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center text-center text-[var(--md-sys-color-on-surface-variant)]">
          <md-icon style={{ '--md-icon-size': '48px', fontSize: '48px', opacity: 0.5 } as React.CSSProperties}>
            {selectedFilter === 'completed' ? 'task_alt' : 'assignment_turned_in'}
          </md-icon>
          <p className="text-sm mt-3">
            {selectedFilter === 'unfinished'
              ? '暂无未完成测评'
              : selectedFilter === 'completed'
              ? '暂无已完成测评'
              : '暂无测评任务'}
          </p>
        </div>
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
      {typeof document !== 'undefined'
        ? createPortal(
            <md-dialog
              ref={setViewDialogRef}
              style={{
                maxWidth: 'min(420px, calc(100vw - 32px))',
                minWidth: '300px',
                '--md-dialog-container-shape': '28px',
              } as React.CSSProperties}
            >
              <div slot="headline" className="px-6 pt-6 pb-2 text-xl font-bold text-[var(--md-sys-color-on-surface)]">
                问卷提交状态 {viewingScaleCode ? `· ${viewingScaleCode}` : ''}
              </div>
              <div slot="content" className="px-6 py-2 text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)] space-y-2">
                {loadingSubmission ? (
                  <div role="status" aria-live="polite" className="py-4 text-center">
                    <md-circular-progress indeterminate></md-circular-progress>
                  </div>
                ) : submissionError ? (
                  <div role="alert" className="space-y-3 py-2">
                    <p className="text-[var(--md-sys-color-error)] font-medium">{submissionError}</p>
                    {viewingScaleCode && (
                      <PrimaryButton
                        label="重试"
                        icon="refresh"
                        className="min-h-[44px] px-4 text-xs font-medium rounded-full"
                        onClick={() => handleViewSubmission(viewingScaleCode, viewingTimepoint)}
                      />
                    )}
                  </div>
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
              </div>
              <div slot="actions" className="px-6 pb-6 pt-3 flex items-center justify-end gap-3">
                <TextButton
                  label="关闭"
                  className="min-h-[44px] px-5 text-sm"
                  onClick={() => viewDialogRef.current?.close()}
                />
              </div>
            </md-dialog>,
            document.body
          )
        : null}

      </div>
    </>
  );
};
