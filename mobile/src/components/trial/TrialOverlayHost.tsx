import React, { Suspense } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type {
  BehavioralTaskTimepoint,
  TrialDailyLogDto,
  TrialOnboardingStatusDto,
  TrialPracticeSessionDto,
  TrialTimelineDto,
  TrialTimelinePracticeSlotDto,
} from '../../api/intakeApi';
import { LoadingState } from '../common/AsyncStates';
import { ChunkErrorBoundary } from '../common/ChunkErrorBoundary';
import { SubmissionBlockingOverlay } from '../common/SubmissionBlockingOverlay';
import { TrialIntroScreen } from './TrialIntroScreen';
import { lazyNamed } from '../../utils/lazyWithRetry';

const BehavioralTaskPlayer = lazyNamed(
  () => import('./BehavioralTaskPlayer'),
  'BehavioralTaskPlayer',
);
const ControlTrainingWorkspace = lazyNamed(
  () => import('./ControlTrainingWorkspace'),
  'ControlTrainingWorkspace',
);
const DailyShortMeasureSheet = lazyNamed(
  () => import('./DailyShortMeasureSheet'),
  'DailyShortMeasureSheet',
);
const MistTrainingWorkspace = lazyNamed(
  () => import('./MistTrainingWorkspace'),
  'MistTrainingWorkspace',
);
const TrialHelpModal = lazyNamed(
  () => import('./TrialHelpModal'),
  'TrialHelpModal',
);
const TrialOnboardingWizard = lazyNamed(
  () => import('./TrialOnboardingWizard'),
  'TrialOnboardingWizard',
);
const TrialPostSessionSurveyScreen = lazyNamed(
  () => import('./TrialPostSessionFlow'),
  'TrialPostSessionSurveyScreen',
);
const QuestionnairePlayerPage = lazyNamed(
  () => import('../../pages/QuestionnairePlayerPage'),
  'QuestionnairePlayerPage',
);

export interface TrialOverlayHostProps {
  studentNumber?: string;
  timeline: TrialTimelineDto | null;
  onboarding: TrialOnboardingStatusDto | null;
  todayMeasure: TrialDailyLogDto | null;
  effectiveArm: string | null;
  activeSlot: TrialTimelinePracticeSlotDto | null;

  dailyMeasureOpen: boolean;
  dailyMeasureEverOpened: boolean;
  onDailyMeasureClose: () => void;
  onDailyMeasureSubmitted: (saved: TrialDailyLogDto) => void;

  helpModalOpen: boolean;
  helpModalEverOpened: boolean;
  onHelpModalClose?: () => void;

  introSlot: TrialTimelinePracticeSlotDto | null;
  startingSlotDay: number | null;
  onConfirmStartFromIntro: (slot: TrialTimelinePracticeSlotDto) => void;
  onCloseIntro: () => void;

  activeSession: TrialPracticeSessionDto | null;
  onSessionUpdated: (updated: TrialPracticeSessionDto) => void;
  onCloseSession: () => void;

  activePostSessionDay: number | null;
  onClosePostSession: () => void;
  onCompletePostSession: () => void;

  activeBehavioralTimepoint: BehavioralTaskTimepoint | null;
  onCloseBehavioralTask: () => void;
  onCompleteBehavioralTask: () => void;

  activeTrialScale: {
    scaleCode: string;
    timepoint: 'BASELINE' | 'ENDPOINT' | 'DAY_2' | 'DAY_4' | 'DAY_6';
  } | null;
  onCloseTrialScale: (completed: boolean) => void;

  wizardOpen: boolean;
  wizardEverOpened: boolean;
  onCloseWizard: () => void;
  onOnboardingStatusChange: (next: TrialOnboardingStatusDto) => void;

  onRefresh: () => void;
}

export const TrialOverlayHost: React.FC<TrialOverlayHostProps> = ({
  studentNumber,
  timeline,
  onboarding,
  todayMeasure,
  effectiveArm,
  activeSlot,
  dailyMeasureOpen,
  dailyMeasureEverOpened,
  onDailyMeasureClose,
  onDailyMeasureSubmitted,
  helpModalOpen,
  helpModalEverOpened,
  onHelpModalClose,
  introSlot,
  startingSlotDay,
  onConfirmStartFromIntro,
  onCloseIntro,
  activeSession,
  onSessionUpdated,
  onCloseSession,
  activePostSessionDay,
  onClosePostSession,
  onCompletePostSession,
  activeBehavioralTimepoint,
  onCloseBehavioralTask,
  onCompleteBehavioralTask,
  activeTrialScale,
  onCloseTrialScale,
  wizardOpen,
  wizardEverOpened,
  onCloseWizard,
  onOnboardingStatusChange,
  onRefresh,
}) => (
  <>
    {/* Daily Short Measure Sheet */}
    {dailyMeasureEverOpened && (
      <ChunkErrorBoundary fallbackMessage="每日短测加载失败，请重试">
        <Suspense fallback={null}>
          <DailyShortMeasureSheet
            open={dailyMeasureOpen}
            measure={todayMeasure}
            onClose={onDailyMeasureClose}
            onSubmitted={onDailyMeasureSubmitted}
          />
        </Suspense>
      </ChunkErrorBoundary>
    )}

    {/* Separated Help Modal */}
    {helpModalEverOpened && (
      <ChunkErrorBoundary fallbackMessage="求助页面加载失败，请重试">
        <Suspense fallback={null}>
          <TrialHelpModal
            open={helpModalOpen}
            trialDay={timeline?.currentTrialDay ?? 1}
            onClose={() => onHelpModalClose?.()}
            onWithdrawn={onRefresh}
          />
        </Suspense>
      </ChunkErrorBoundary>
    )}

    {/* Pre-Practice Intro Screen */}
    <AnimatePresence>
      {introSlot && !activeSession && (
        <m.div
          key="trial-intro"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50"
        >
          <ChunkErrorBoundary
            fallbackMessage="练习说明加载失败，请重试"
            onReset={onCloseIntro}
          >
            <TrialIntroScreen
              slot={introSlot}
              isResuming={introSlot.session?.state === 'PAUSED'}
              starting={startingSlotDay === introSlot.dayNumber}
              onStart={() => onConfirmStartFromIntro(introSlot)}
              onBack={onCloseIntro}
            />
          </ChunkErrorBoundary>
        </m.div>
      )}
    </AnimatePresence>

    {/* Active MIST or Control Workspace */}
    <AnimatePresence>
      {activeSession && effectiveArm === 'MIST' && (
        <m.div
          key="mist-workspace"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50"
        >
          <ChunkErrorBoundary fallbackMessage="训练页面加载失败，请重试">
            <Suspense
              fallback={
                <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                  <LoadingState message="正在加载训练页面..." />
                </div>
              }
            >
              <MistTrainingWorkspace
                session={activeSession}
                studentNumber={studentNumber}
                fixedChecklist={
                  activeSlot?.fixedChecklist?.length
                    ? activeSlot.fixedChecklist
                    : activeSlot?.session?.controlScript?.fixedChecklist
                }
                initialPostCheckCompleted={
                  activeSlot?.postSessionAssessment?.status === 'COMPLETED' ||
                  activeSlot?.postSessionAssessment?.status === 'SKIPPED'
                }
                onBack={onCloseSession}
                onSessionUpdated={onSessionUpdated}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </m.div>
      )}

      {activeSession && effectiveArm === 'CONTROL' && (
        <m.div
          key="control-workspace"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50"
        >
          <ChunkErrorBoundary fallbackMessage="阅读页面加载失败，请重试">
            <Suspense
              fallback={
                <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                  <LoadingState message="正在加载阅读页面..." />
                </div>
              }
            >
              <ControlTrainingWorkspace
                session={activeSession}
                studentNumber={studentNumber}
                initialPostCheckCompleted={
                  activeSlot?.postSessionAssessment?.status === 'COMPLETED' ||
                  activeSlot?.postSessionAssessment?.status === 'SKIPPED'
                }
                onBack={onCloseSession}
                onSessionUpdated={onSessionUpdated}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </m.div>
      )}
    </AnimatePresence>

    {/* Unified Post-Session Survey Overlay */}
    <AnimatePresence>
      {activePostSessionDay !== null && (
        <m.div
          key="post-session-survey"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden"
        >
          <ChunkErrorBoundary fallbackMessage="活动后问卷加载失败，请重试">
            <Suspense fallback={<LoadingState message="正在加载问卷..." className="py-16" />}>
              <TrialPostSessionSurveyScreen
                trialDay={activePostSessionDay}
                onCancel={onClosePostSession}
                onComplete={onCompletePostSession}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </m.div>
      )}
    </AnimatePresence>

    {/* Behavioral Task Overlay */}
    <AnimatePresence>
      {activeBehavioralTimepoint && (
        <m.div
          key="behavioral-task"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50"
        >
          <ChunkErrorBoundary fallbackMessage="行为任务加载失败，请重试">
            <Suspense
              fallback={
                <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                  <LoadingState message="正在加载行为任务..." />
                </div>
              }
            >
              <BehavioralTaskPlayer
                timepoint={activeBehavioralTimepoint}
                onBack={onCloseBehavioralTask}
                onComplete={onCompleteBehavioralTask}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </m.div>
      )}
    </AnimatePresence>

    {/* Trial Questionnaire Overlay */}
    <AnimatePresence>
      {activeTrialScale && (
        <m.div
          key="trial-scale"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50"
        >
          <ChunkErrorBoundary fallbackMessage="问卷加载失败，请重试">
            <Suspense
              fallback={
                <div className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex items-center justify-center">
                  <LoadingState message="正在加载问卷..." />
                </div>
              }
            >
              <QuestionnairePlayerPage
                key={`${activeTrialScale.scaleCode}_${activeTrialScale.timepoint}`}
                scaleCode={activeTrialScale.scaleCode}
                studentNumber={studentNumber || ''}
                trialTimepoint={activeTrialScale.timepoint}
                onClose={onCloseTrialScale}
              />
            </Suspense>
          </ChunkErrorBoundary>
        </m.div>
      )}
    </AnimatePresence>

    {/* Onboarding Wizard Overlay */}
    {wizardEverOpened && (
      <ChunkErrorBoundary fallbackMessage="引导流程加载失败，请重试">
        <Suspense fallback={null}>
          <TrialOnboardingWizard
            open={wizardOpen}
            studentNumber={studentNumber || ''}
            initialStatus={onboarding}
            onClose={onCloseWizard}
            onStatusChange={onOnboardingStatusChange}
          />
        </Suspense>
      </ChunkErrorBoundary>
    )}

    <SubmissionBlockingOverlay open={startingSlotDay !== null} />
  </>
);
