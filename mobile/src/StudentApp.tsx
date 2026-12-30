import React, { useState, useRef, useEffect, useCallback, Suspense, useTransition } from 'react';
import { LazyMotion, m, AnimatePresence, MotionConfig } from 'motion/react';
import { LoadingState } from './components/common/AsyncStates';
import {
  AssessmentsTabSkeleton,
  NotificationsTabSkeleton,
  ReferralsTabSkeleton,
  TeacherDispatchTabSkeleton,
  TrialHubTabSkeleton,
} from './components/common/TabSkeletons';
import { ChunkErrorBoundary } from './components/common/ChunkErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import {
  AssessmentProvider,
  useAssessments,
  ASSESSMENT_FILTER_ITEMS,
  AssessmentFilterType,
} from './contexts/AssessmentContext';
import {
  ReferralProvider,
  useReferrals,
} from './contexts/ReferralContext';
import {
  NotificationProvider,
  useOptionalNotifications,
} from './contexts/NotificationContext';
import {
  REFERRAL_FILTER_ITEMS,
  ReferralFilter,
} from './utils/referralConstants';
import { lazyNamed } from './utils/lazyWithRetry';
import { SnackbarProvider } from './contexts/SnackbarContext';
import { SegmentedButton } from './components/common/Buttons';
import { ProfileAvatar, getProfileAvatarInitial } from './components/common/ProfileAvatar';

const AuthPage = lazyNamed(() => import('./pages/AuthPage'), 'AuthPage');
const AssessmentsPage = lazyNamed(() => import('./pages/AssessmentsPage'), 'AssessmentsPage');
const TrialHubPage = lazyNamed(() => import('./pages/TrialHubPage'), 'TrialHubPage');
const NotificationsPage = lazyNamed(() => import('./pages/NotificationsPage'), 'NotificationsPage');
const ReferralsPage = lazyNamed(() => import('./pages/ReferralsPage'), 'ReferralsPage');
const ProfilePage = lazyNamed(() => import('./pages/ProfilePage'), 'ProfilePage');
const TeacherDispatchPage = lazyNamed(
  () => import('./pages/TeacherDispatchPage'),
  'TeacherDispatchPage',
);

const loadMotionFeatures = () => import('./utils/motionFeatures').then((mod) => mod.default);

type NavigationBarChangeEvent = Event & {
  target: (EventTarget & { activeIndex?: number }) | null;
  detail?: { activeIndex?: number };
};

export function AppContent() {
  const { student, loading, role } = useAuth();
  const {
    totalCount,
    completedCount,
    remainingCount,
    isAllCompleted,
    loading: scalesLoading,
    filter: assessmentFilter,
    setFilter: setAssessmentFilter,
    isScrolled: isAssessmentScrolled,
    setIsScrolled: setIsAssessmentScrolled,
    scales,
    refreshScales,
  } = useAssessments();
  const {
    totalCount: referralTotalCount,
    inProgressCount: referralInProgressCount,
    filter: referralFilter,
    setFilter: setReferralFilter,
    isScrolled: isReferralScrolled,
    setIsScrolled: setIsReferralScrolled,
    loading: referralsLoading,
  } = useReferrals();

  const notificationCtx = useOptionalNotifications();
  const unreadCount = notificationCtx?.unreadCount ?? 0;

  const { isDark, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState(0);
  const [visitedTabs, setVisitedTabs] = useState<Set<number>>(() => new Set([0]));
  const [isTabPending, startTabTransition] = useTransition();
  const [dailyMeasureDeepLinkOpen, setDailyMeasureDeepLinkOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [trialResetNonce, setTrialResetNonce] = useState(0);
  const mainRef = useRef<HTMLElement>(null);
  const navBarRef = useRef<HTMLElement | null>(null);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const tabScrollTopsRef = useRef<Record<number, number>>({});

  const isTeacher = role === 'TEACHER' || role === 'HEAD_COUNSELLOR';
  const tabCount = isTeacher ? 3 : 4;
  const maxTab = tabCount - 1;
  const referralTabIndex = 2;
  const notificationsTabIndex = 3;

  useEffect(() => {
    if (activeTab >= tabCount) {
      setActiveTab(tabCount - 1);
    }
  }, [tabCount, activeTab]);

  useEffect(() => {
    if (!student) {
      setProfileOpen(false);
      setActiveTab(0);
      setVisitedTabs(new Set([0]));
      tabScrollTopsRef.current = {};
    } else {
      void import('./pages/AssessmentsPage');
    }
  }, [student]);

  useEffect(() => {
    setVisitedTabs((prev) => (prev.size === 1 && prev.has(0) ? prev : new Set([0])));
    tabScrollTopsRef.current = {};
  }, [role]);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const restoredTop = tabScrollTopsRef.current[activeTab] ?? 0;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: restoredTop });
    } else {
      el.scrollTop = restoredTop;
    }
    setIsAssessmentScrolled(activeTab === 0 && restoredTop > 35);
    setIsReferralScrolled(activeTab === referralTabIndex && restoredTop > 35);
  }, [activeTab, referralTabIndex, setIsAssessmentScrolled, setIsReferralScrolled]);

  const handleTabChange = useCallback(
    (tab: number) => {
      if (tab >= tabCount || tab === activeTabRef.current) return;
      if (mainRef.current) {
        tabScrollTopsRef.current[activeTabRef.current] = mainRef.current.scrollTop;
      }
      startTabTransition(() => {
        setVisitedTabs((prev) => {
          if (prev.has(tab)) return prev;
          const next = new Set(prev);
          next.add(tab);
          return next;
        });
        setActiveTab(tab);
      });
      setHelpModalOpen(false);
    },
    [tabCount],
  );

  useEffect(() => {
    const el = navBarRef.current;
    if (!el) return;
    const handler = (e: Event) => {
      const navEvent = e as NavigationBarChangeEvent;
      const newIndex = navEvent.target?.activeIndex ?? navEvent.detail?.activeIndex;
      if (typeof newIndex === 'number' && newIndex >= 0 && newIndex <= maxTab) {
        handleTabChange(newIndex);
      }
    };
    el.addEventListener('navigation-bar-change', handler);
    return () => el.removeEventListener('navigation-bar-change', handler);
  }, [handleTabChange, maxTab]);

  const showAssessmentHeaderFilter = activeTab === 0 && isAssessmentScrolled && totalCount > 1;
  const showReferralHeaderFilter = activeTab === referralTabIndex && isReferralScrolled && referralTotalCount > 0;

  if (loading) {
    return (
      <div className="w-full min-h-[100dvh] bg-[var(--md-sys-color-surface)] flex items-center justify-center p-6">
        <LoadingState message="正在初始化普查系统..." className="py-0" />
      </div>
    );
  }

  if (!student) {
    return (
      <ChunkErrorBoundary fallbackMessage="登录页面加载失败，请重试">
        <Suspense
          fallback={
            <div className="w-full min-h-[100dvh] bg-[var(--md-sys-color-surface)] flex items-center justify-center p-6">
              <LoadingState message="正在加载登录页面..." className="py-0" />
            </div>
          }
        >
          <AuthPage />
        </Suspense>
      </ChunkErrorBoundary>
    );
  }

  const singleScale = totalCount === 1 ? scales[0] : null;
  const progressValue = singleScale
    ? singleScale.status === 'COMPLETED'
      ? singleScale.questionCount
      : singleScale.answeredCount || 0
    : completedCount;
  const progressMax = singleScale ? singleScale.questionCount || 1 : totalCount || 1;

  return (
    <div className="w-full h-[100dvh] min-h-[100dvh] bg-[var(--md-sys-color-surface)] flex flex-col items-center overflow-hidden">
      {/* MD3 Top Navigation Bar - spans full width on wider screens */}
      <header
        className="sticky top-0 inset-x-0 w-full bg-[var(--md-sys-color-surface)] z-20 shrink-0"
        style={{ paddingTop: 'var(--md-sys-safe-area-top)' }}
      >
        {/* Progress bar placed at the top of the top bar with no separation line */}
        {(activeTab === 0 || isTabPending) && (
          <md-linear-progress
            indeterminate={isTabPending || undefined}
            value={isTabPending ? undefined : progressValue}
            max={isTabPending ? undefined : progressMax}
            style={{
              width: '100%',
              '--md-linear-progress-track-height': '3px',
              '--md-linear-progress-active-indicator-height': '3px',
              display: 'block',
            } as React.CSSProperties}
          />
        )}

        <div className="w-full px-4 sm:px-8 py-3 flex items-center justify-between">
          <div className="flex-1 min-w-0 pr-2 overflow-hidden min-h-[44px] flex items-center">
            <AnimatePresence mode="wait" initial={false}>
              {showAssessmentHeaderFilter ? (
                <m.div
                  key="header-assessment-filter"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="flex items-center"
                >
                  <SegmentedButton
                    items={ASSESSMENT_FILTER_ITEMS}
                    selectedValue={assessmentFilter}
                    onChange={(val) => setAssessmentFilter(val as AssessmentFilterType)}
                  />
                </m.div>
              ) : showReferralHeaderFilter ? (
                <m.div
                  key="header-referral-filter"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="flex items-center"
                >
                  <SegmentedButton
                    items={REFERRAL_FILTER_ITEMS}
                    selectedValue={referralFilter}
                    onChange={(val) => setReferralFilter(val as ReferralFilter)}
                  />
                </m.div>
              ) : (
                <m.div
                  key={`header-text-${activeTab}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="flex flex-col justify-center"
                >
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--md-sys-color-primary)] block leading-tight">
                    {activeTab === 0
                      ? 'MIST 沟通训练研究 · 心理普查'
                      : isTeacher && activeTab === 1
                      ? 'MIST 沟通训练研究 · 问卷分发'
                      : !isTeacher && activeTab === 1
                      ? 'MIST 沟通训练研究 · 自主训练'
                      : activeTab === referralTabIndex
                      ? 'MIST 沟通训练研究 · 医疗转诊'
                      : 'MIST 沟通训练研究 · 消息通知'}
                  </span>
                  <h1 className="text-base sm:text-lg font-bold text-[var(--md-sys-color-on-surface)] leading-none mt-0.5 truncate">
                    {activeTab === 0 ? (
                      scalesLoading
                        ? '正在获取测评任务...'
                        : singleScale?.status === 'SKIPPED'
                        ? '已跳过'
                        : isAllCompleted
                        ? '全部测评任务已完成'
                        : remainingCount === 0 && totalCount > 0
                        ? '全部测评任务已处理'
                        : singleScale && singleScale.status === 'IN_PROGRESS'
                        ? `已完成 ${singleScale.answeredCount || 0} / ${singleScale.questionCount} 题 (${singleScale.completionPercentage || 0}%)`
                        : singleScale
                        ? '心身健康普查问卷待填报'
                        : `还有 ${remainingCount} 项任务待完成`
                    ) : isTeacher && activeTab === 1 ? (
                      '发放普查问卷'
                    ) : !isTeacher && activeTab === 1 ? (
                      'MIST 7天社交沟通训练'
                    ) : activeTab === referralTabIndex ? (
                      referralsLoading
                        ? '正在获取转诊记录...'
                        : referralInProgressCount > 0
                        ? `还有 ${referralInProgressCount} 项转诊进行中`
                        : '就医转诊服务'
                    ) : unreadCount > 0 ? (
                      `还有 ${unreadCount} 条未读消息`
                    ) : (
                      '消息通知'
                    )}
                  </h1>
                </m.div>
              )}
            </AnimatePresence>
          </div>
          {student && (
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] hidden sm:inline">
                {student.fullName} ({student.studentNumber})
              </span>
              {activeTab === 1 && !isTeacher && (
                <md-outlined-icon-button
                  onClick={() => setHelpModalOpen(true)}
                  aria-label="人工求助"
                  title="人工求助"
                  className="cursor-pointer"
                >
                  <md-icon>support_agent</md-icon>
                </md-outlined-icon-button>
              )}
              <md-outlined-icon-button
                onClick={toggleTheme}
                aria-label={isDark ? '切换为浅色模式' : '切换为深色模式'}
                title={isDark ? '切换为浅色模式' : '切换为深色模式'}
                className="cursor-pointer"
              >
                <md-icon>{isDark ? 'light_mode' : 'dark_mode'}</md-icon>
              </md-outlined-icon-button>
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                aria-label="个人中心"
                title="个人中心"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-sys-color-primary)]"
              >
                <ProfileAvatar initial={getProfileAvatarInitial(student.fullName)} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Body Content */}
      <main
        ref={mainRef}
        className={`w-full max-w-md flex-1 p-4 sm:p-5 pb-24 overflow-y-auto ${
          activeTab === 0 || activeTab === referralTabIndex ? 'pt-0 -mt-[2px]' : 'pt-6 sm:pt-8'
        }`}
        onScroll={(e) => {
          const top = e.currentTarget.scrollTop;
          if (activeTab === 0) {
            if (!isAssessmentScrolled && top > 35) {
              setIsAssessmentScrolled(true);
            } else if (isAssessmentScrolled && top <= 10) {
              setIsAssessmentScrolled(false);
            }
          } else if (activeTab === referralTabIndex) {
            if (!isReferralScrolled && top > 35) {
              setIsReferralScrolled(true);
            } else if (isReferralScrolled && top <= 10) {
              setIsReferralScrolled(false);
            }
          }
        }}
      >
        <div hidden={activeTab !== 0}>
          <ChunkErrorBoundary fallbackMessage="测评页面加载失败，请重试">
            <Suspense
              fallback={
                <AssessmentsTabSkeleton includeChrome showHeroBanner={!isTeacher} />
              }
            >
              <AssessmentsPage onNavigateToTrialHub={() => handleTabChange(1)} />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
        {isTeacher && visitedTabs.has(1) && (
          <div hidden={activeTab !== 1}>
            <ChunkErrorBoundary fallbackMessage="问卷分发页面加载失败，请重试">
              <Suspense fallback={<TeacherDispatchTabSkeleton includeChrome />}>
                <TeacherDispatchPage />
              </Suspense>
            </ChunkErrorBoundary>
          </div>
        )}
        {!isTeacher && visitedTabs.has(1) && (
          <div hidden={activeTab !== 1}>
            <ChunkErrorBoundary fallbackMessage="训练页面加载失败，请重试">
              <Suspense fallback={<TrialHubTabSkeleton />}>
                <TrialHubPage
                  key={`trial-hub-${trialResetNonce}`}
                  openDailyMeasureOnMount={dailyMeasureDeepLinkOpen}
                  onDailyMeasureHandled={() => setDailyMeasureDeepLinkOpen(false)}
                  onNavigateToAssessments={() => handleTabChange(0)}
                  helpModalOpen={helpModalOpen}
                  onHelpModalClose={() => setHelpModalOpen(false)}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </div>
        )}
        {visitedTabs.has(referralTabIndex) && (
          <div hidden={activeTab !== referralTabIndex}>
            <ChunkErrorBoundary fallbackMessage="转诊页面加载失败，请重试">
              <Suspense fallback={<ReferralsTabSkeleton includeChrome />}>
                <ReferralsPage />
              </Suspense>
            </ChunkErrorBoundary>
          </div>
        )}
        {!isTeacher && visitedTabs.has(notificationsTabIndex) && (
          <div hidden={activeTab !== notificationsTabIndex}>
            <ChunkErrorBoundary fallbackMessage="消息页面加载失败，请重试">
              <Suspense fallback={<NotificationsTabSkeleton includeChrome />}>
                <NotificationsPage
                  onOpenDailyMeasure={() => {
                    setDailyMeasureDeepLinkOpen(true);
                    handleTabChange(1);
                  }}
                  onNavigateTab={handleTabChange}
                />
              </Suspense>
            </ChunkErrorBoundary>
          </div>
        )}
      </main>

      <ChunkErrorBoundary fallbackMessage="个人信息页面加载失败，请重试">
        <Suspense fallback={null}>
          <AnimatePresence>
            {profileOpen && (
              <ProfilePage
                key="profile-fullscreen"
                onClose={() => setProfileOpen(false)}
                onTrialProgressReset={() => {
                  setTrialResetNonce((prev) => prev + 1);
                  setDailyMeasureDeepLinkOpen(false);
                  setHelpModalOpen(false);
                  void refreshScales();
                  void notificationCtx?.refreshNotifications();
                  setProfileOpen(false);
                }}
              />
            )}
          </AnimatePresence>
        </Suspense>
      </ChunkErrorBoundary>

      {/* MD3 Bottom Navigation Bar - spans full width on wider screens with zero bottom gap */}
      <nav
        className="fixed bottom-0 inset-x-0 w-full bg-[var(--md-sys-color-surface-container)] z-20 flex justify-center"
        style={{
          paddingBottom: 'var(--md-sys-safe-area-bottom)',
        }}
      >
        <md-navigation-bar
          ref={navBarRef as React.RefObject<HTMLElement | null>}
          active-index={activeTab}
          className="w-full flex"
          style={{
            '--md-navigation-bar-container-elevation': '0',
            '--md-elevation-level': '0',
            width: '100%',
          } as React.CSSProperties}
        >
          <md-navigation-tab
            label="问卷测评"
            onClick={() => handleTabChange(0)}
          >
            <md-icon slot="active-icon" filled style={{ fontVariationSettings: "'FILL' 1" } as React.CSSProperties}>
              assignment
            </md-icon>
            <md-icon slot="inactive-icon">assignment</md-icon>
          </md-navigation-tab>
          {isTeacher ? (
            <md-navigation-tab
              label="发放问卷"
              onClick={() => handleTabChange(1)}
            >
              <md-icon slot="active-icon" filled style={{ fontVariationSettings: "'FILL' 1" } as React.CSSProperties}>
                send
              </md-icon>
              <md-icon slot="inactive-icon">send</md-icon>
            </md-navigation-tab>
          ) : (
            <md-navigation-tab
              label="自主训练"
              onClick={() => handleTabChange(1)}
            >
              <md-icon slot="active-icon" filled style={{ fontVariationSettings: "'FILL' 1" } as React.CSSProperties}>
                psychology
              </md-icon>
              <md-icon slot="inactive-icon">psychology</md-icon>
            </md-navigation-tab>
          )}
          <md-navigation-tab
            label={isTeacher ? "转诊进度" : "就医转诊"}
            onClick={() => handleTabChange(referralTabIndex)}
          >
            <md-icon slot="active-icon" filled style={{ fontVariationSettings: "'FILL' 1" } as React.CSSProperties}>
              medical_services
            </md-icon>
            <md-icon slot="inactive-icon">medical_services</md-icon>
          </md-navigation-tab>
          {!isTeacher && (
            <md-navigation-tab
              label="消息通知"
              show-badge={unreadCount > 0}
              badge-value={unreadCount > 99 ? '99+' : String(unreadCount)}
              onClick={() => handleTabChange(notificationsTabIndex)}
            >
              <md-icon slot="active-icon" filled style={{ fontVariationSettings: "'FILL' 1" } as React.CSSProperties}>
                notifications
              </md-icon>
              <md-icon slot="inactive-icon">notifications</md-icon>
            </md-navigation-tab>
          )}
        </md-navigation-bar>
      </nav>
    </div>
  );
}

export function StudentApp() {
  return (
    <ChunkErrorBoundary fallbackMessage="应用加载失败，请重试">
      <MotionConfig reducedMotion="user">
        <LazyMotion features={loadMotionFeatures} strict>
          <ThemeProvider>
            <SnackbarProvider>
              <AuthProvider>
                <AssessmentProvider>
                  <ReferralProvider>
                    <NotificationProvider>
                      <AppContent />
                    </NotificationProvider>
                  </ReferralProvider>
                </AssessmentProvider>
              </AuthProvider>
            </SnackbarProvider>
          </ThemeProvider>
        </LazyMotion>
      </MotionConfig>
    </ChunkErrorBoundary>
  );
}
