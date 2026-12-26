import * as React from 'react';
import { Sidebar } from '../components/layout/Sidebar';
import { Header } from '../components/layout/Header';
import { MainContent } from '../components/layout/MainContent';
import { NavItem } from '../components/layout/NavItem';
import { CanvasHeader } from '../components/layout/CanvasHeader';
import { NotificationsView } from '../components/notifications/NotificationsView';
import { SecurityConsentView } from '../components/security/SecurityConsentView';
import { DashboardView } from '../components/dashboard/DashboardView';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../hooks/useNotifications';
import { useNavigation } from '../contexts/NavigationContext';
import { useTrialAdminProfileSummary } from '../hooks/useProfileSummary';
import { ProfileDetailsView } from '../components/profile/ProfileDetailsView';
import { roleTranslations } from '../utils/roleTranslations';

import { TRIAL_ADMIN_METRICS_CONFIG } from '../config/dashboardConfig';
import { DashboardResponseDto, TrialAdminMetricsDto } from '../types';
import { useDashboardActivity } from '../hooks/useDashboardActivity';
import { mapActivityTypeToUI } from '../utils/activityMapper';
import { resolveActivityNavigation } from '../utils/activityNavigation';
import { TrialCohortView } from '../components/trial/TrialCohortView';
import { TrialProgressAndSupportView } from '../components/trial/TrialProgressAndSupportView';
import { BlindBehavioralRatingView } from '../components/trial/BlindBehavioralRatingView';
import { MistFeedbackAuditAndExportView } from '../components/trial/MistFeedbackAuditAndExportView';

export const TrialAdminTabs = {
  DASHBOARD: 'Dashboard',
  NOTIFICATIONS: 'Notifications',
  TRIAL_COHORT: 'Trial Cohort',
  TRIAL_PROGRESS: 'Trial Progress',
  BLIND_RATING: 'Blind Rating',
  MIST_AUDIT_EXPORT: 'Mist Audit Export',
  SECURITY: 'Security & Consent',
} as const;

export type TrialAdminPageName = typeof TrialAdminTabs[keyof typeof TrialAdminTabs];

const TRIAL_ADMIN_TAB_TITLES: Record<TrialAdminPageName, string> = {
  [TrialAdminTabs.DASHBOARD]: '控制面板',
  [TrialAdminTabs.NOTIFICATIONS]: '通知中心',
  [TrialAdminTabs.TRIAL_COHORT]: '试验入组与随机',
  [TrialAdminTabs.TRIAL_PROGRESS]: '试验进度与支持',
  [TrialAdminTabs.BLIND_RATING]: '盲法评分队列',
  [TrialAdminTabs.MIST_AUDIT_EXPORT]: 'MIST审计与导出',
  [TrialAdminTabs.SECURITY]: '隐私安全'
};

export function TrialAdminPage() {
  const [activePage, setActivePage] = React.useState<TrialAdminPageName>(TrialAdminTabs.DASHBOARD);
  const [showProfileDetails, setShowProfileDetails] = React.useState(false);

  const { session } = useAuth();
  const { unreadCount } = useNotifications(session?.token);
  const { lastEvent, navigateToTab, setCurrentTab } = useNavigation();

  React.useEffect(() => {
    setCurrentTab(activePage);
  }, [activePage, setCurrentTab]);

  React.useEffect(() => {
    if (!lastEvent) return;
    const tabMatch = Object.values(TrialAdminTabs).find(
      (t) => t.toLowerCase() === lastEvent.tab.toLowerCase()
    );
    if (tabMatch) {
      setActivePage(tabMatch as TrialAdminPageName);
    }
  }, [lastEvent]);
  const { data: profileSummaryData, isLoading: isProfileLoading, isError: isProfileError, refetch: refetchProfile } = useTrialAdminProfileSummary(session?.token);

  const { data: dashboardData, isLoading: dashboardLoading } = useQuery<DashboardResponseDto<TrialAdminMetricsDto>>({
    queryKey: ['/api/dashboard/trial-admin', session?.token],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}/api/dashboard/trial-admin`.replace('//api', '/api'), {
        headers: {
          'Authorization': `Bearer ${session?.token || ''}`
        }
      });
      if (!res.ok) throw new Error('Failed to fetch dashboard');
      return res.json();
    },
    enabled: activePage === TrialAdminTabs.DASHBOARD && !!session?.token
  });
  const { data: activityData } = useDashboardActivity();

  const handlePageChange = (page: TrialAdminPageName) => {
    setActivePage(page);
  };

  const renderActiveContent = () => {
    switch (activePage) {
      case TrialAdminTabs.NOTIFICATIONS:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <NotificationsView
              onViewTrialHelp={() => handlePageChange(TrialAdminTabs.TRIAL_PROGRESS)}
            />
          </>
        );
      case TrialAdminTabs.TRIAL_COHORT:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <TrialCohortView />
          </>
        );
      case TrialAdminTabs.TRIAL_PROGRESS:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <TrialProgressAndSupportView />
          </>
        );
      case TrialAdminTabs.BLIND_RATING:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <BlindBehavioralRatingView />
          </>
        );
      case TrialAdminTabs.MIST_AUDIT_EXPORT:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <MistFeedbackAuditAndExportView />
          </>
        );
      case TrialAdminTabs.SECURITY:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <SecurityConsentView />
          </>
        );
      case TrialAdminTabs.DASHBOARD:
        if (dashboardLoading && !dashboardData) {
          return (
            <>
              <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} isLoading={true} />
              <div className="flex-1 flex flex-col items-center justify-center min-h-[200px]">
                {/* @ts-ignore */}
                <md-circular-progress indeterminate></md-circular-progress>
              </div>
            </>
          );
        }
        return dashboardData ? (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} isLoading={dashboardLoading} />
            <DashboardView
              isProfileLoading={isProfileLoading}
              isProfileError={isProfileError}
              onProfileRetry={refetchProfile}
              onProfileClick={() => setShowProfileDetails(true)}
              profileSummary={profileSummaryData ? {
                avatarUrl: profileSummaryData.avatarUrl,
                name: profileSummaryData.name,
                role: roleTranslations[profileSummaryData.role] || profileSummaryData.role,
                metadata: [
                  { icon: "badge", value: profileSummaryData.employeeId || "" },
                  { icon: "local_hospital", value: profileSummaryData.hospital || "" }
                ]
              } : undefined}
            actionMetrics={TRIAL_ADMIN_METRICS_CONFIG.map((metric) => ({
              icon: metric.icon,
              numericValue: dashboardData.metrics[metric.metricKey as keyof TrialAdminMetricsDto] || 0,
              label: metric.label,
              containerColorClass: metric.containerColorClass,
              onClick: () => handlePageChange(metric.targetPage as TrialAdminPageName)
            }))}
            activityTitle="近期动态"
            activities={activityData?.activities?.map(a => {
              const ui = mapActivityTypeToUI(a);
              return {
                id: ui.id,
                title: ui.title,
                timestamp: new Date(ui.timestamp).toLocaleString(),
                statusText: ui.statusText,
                statusType: ui.statusType
              };
            }) ?? []}
            onActivityClick={item => {
              const raw = activityData?.activities?.find(a => String(a.id) === item.id);
              if (!raw) return;
              const target = resolveActivityNavigation(raw, 'trial-admin');
              navigateToTab(target.tab, target.entityId != null ? String(target.entityId) : undefined);
            }}
          />
        </>) : null;
      default:
        return (
          <div className="flex-1 flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] pt-20">
            请从侧边栏选择一项
          </div>
        );
    }
  };

  return (
    <div
      className="flex h-screen overflow-hidden transition-colors duration-300"
      style={{
        backgroundColor: 'var(--md-sys-color-surface-container)',
        color: 'var(--md-sys-color-on-background)',
        fontFamily: "'Roboto', sans-serif"
      }}
    >
      <Sidebar>
        <NavItem icon="dashboard" label="控制面板" active={activePage === TrialAdminTabs.DASHBOARD} onClick={() => handlePageChange(TrialAdminTabs.DASHBOARD)} />
        <NavItem icon="notifications" label="通知中心" active={activePage === TrialAdminTabs.NOTIFICATIONS} onClick={() => handlePageChange(TrialAdminTabs.NOTIFICATIONS)} badge={unreadCount > 0} />

        {/* Note: Student, Staff, and Referral Management tabs are omitted for Trial Admin */}
        <NavItem icon="science" label="试验入组与随机" active={activePage === TrialAdminTabs.TRIAL_COHORT} onClick={() => handlePageChange(TrialAdminTabs.TRIAL_COHORT)} />
        <NavItem icon="monitoring" label="试验进度与支持" active={activePage === TrialAdminTabs.TRIAL_PROGRESS} onClick={() => handlePageChange(TrialAdminTabs.TRIAL_PROGRESS)} />
        <NavItem icon="rate_review" label="盲法评分队列" active={activePage === TrialAdminTabs.BLIND_RATING} onClick={() => handlePageChange(TrialAdminTabs.BLIND_RATING)} />
        <NavItem icon="download" label="MIST审计与导出" active={activePage === TrialAdminTabs.MIST_AUDIT_EXPORT} onClick={() => handlePageChange(TrialAdminTabs.MIST_AUDIT_EXPORT)} />
        {/* <NavItem icon="security" label="隐私安全" active={activePage === TrialAdminTabs.SECURITY} onClick={() => handlePageChange(TrialAdminTabs.SECURITY)} /> */}
      </Sidebar>

      <div className="flex-1 flex flex-col min-w-0 bg-transparent">
        <Header searchPlaceholder="搜索试验与通知" onProfileClick={() => setShowProfileDetails(true)} />
        <MainContent>
          {renderActiveContent()}
        </MainContent>
      </div>

      <ProfileDetailsView
        isOpen={showProfileDetails}
        onBack={() => setShowProfileDetails(false)}
      />
    </div>
  );
}
