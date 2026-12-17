import { useSnackbar } from "../contexts/SnackbarContext";
import * as React from 'react';
import { Sidebar } from '../components/layout/Sidebar';
import { Header } from '../components/layout/Header';
import { MainContent } from '../components/layout/MainContent';
import { NavItem } from '../components/layout/NavItem';
import { CanvasHeader } from '../components/layout/CanvasHeader';
import { NotificationsView } from '../components/notifications/NotificationsView';
import { ReferralManagementView } from '../components/records/ReferralManagementView';
import { SecurityConsentView } from '../components/security/SecurityConsentView';
import { DetailsPanel } from '../components/common/DetailsPanel';
import { DashboardView } from '../components/dashboard/DashboardView';
import { ReferralDetailsView, REFERRAL_DETAILS_TABS } from '../components/records/ReferralDetailsView';
import { REFERRAL_TYPE_LABELS } from '../config/styleConstants';
import { MedicalStaffManagementView } from '../components/staff/MedicalStaffManagementView';
import { MedicalStaffDetailsView } from '../components/staff/MedicalStaffDetailsView';
import { DoctorSummaryDto } from '../api/doctors';
import { queryClient } from '../utils/queryClient';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../hooks/useNotifications';
import { useNavigation } from '../contexts/NavigationContext';
import { useTrialAdminProfileSummary } from '../hooks/useProfileSummary';
import { ProfileDetailsView } from '../components/profile/ProfileDetailsView';
import { roleTranslations } from '../utils/roleTranslations';

import { TRIAL_ADMIN_METRICS_CONFIG } from '../config/dashboardConfig';
import { DashboardResponseDto, Referral, TrialAdminMetricsDto } from '../types';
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
  STAFF: 'Staff',
  REFERRAL_MANAGEMENT: 'Referral Management',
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
  [TrialAdminTabs.STAFF]: '人员管理',
  [TrialAdminTabs.REFERRAL_MANAGEMENT]: '转诊管理',
  [TrialAdminTabs.TRIAL_COHORT]: '试验入组与随机',
  [TrialAdminTabs.TRIAL_PROGRESS]: '试验进度与支持',
  [TrialAdminTabs.BLIND_RATING]: '盲法评分队列',
  [TrialAdminTabs.MIST_AUDIT_EXPORT]: 'MIST审计与导出',
  [TrialAdminTabs.SECURITY]: '隐私安全'
};

function isDoctorSummary(item: DoctorSummaryDto | Referral | null): item is DoctorSummaryDto {
  return item !== null && 'employeeNumber' in item && 'activeReferralCount' in item;
}

function getDetailsPanelTitle(
  activePage: TrialAdminPageName,
  selectedItem: DoctorSummaryDto | Referral | null
): string {
  if (activePage === TrialAdminTabs.STAFF) return '医护详情';
  if (!selectedItem || isDoctorSummary(selectedItem)) return '转诊详情';
  return selectedItem.type ? (REFERRAL_TYPE_LABELS[selectedItem.type] || selectedItem.type) : '转诊详情';
}

function getDetailsPanelSubtitle(
  activePage: TrialAdminPageName,
  selectedItem: DoctorSummaryDto | Referral | null
): string {
  if (!selectedItem) return '';
  if (activePage === TrialAdminTabs.STAFF && isDoctorSummary(selectedItem)) {
    return [selectedItem.employeeNumber, selectedItem.departmentName].filter(Boolean).join(' • ');
  }
  if (isDoctorSummary(selectedItem)) return '';
  return (
    selectedItem.studentNumber ||
    (selectedItem.studentId ? String(selectedItem.studentId) : '') ||
    (selectedItem.type ? (REFERRAL_TYPE_LABELS[selectedItem.type] || selectedItem.type) : '')
  );
}

function getDetailsDisplayName(item: DoctorSummaryDto | Referral | null): string {
  if (!item) return '';
  return isDoctorSummary(item) ? item.name : item.studentName;
}

export function TrialAdminPage() {
  const [activePage, setActivePage] = React.useState<TrialAdminPageName>(TrialAdminTabs.DASHBOARD);
  const [selectedItem, setSelectedItem] = React.useState<DoctorSummaryDto | Referral | null>(null);
  const [showProfileDetails, setShowProfileDetails] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState('overview');

  const { session } = useAuth();
  const { unreadCount } = useNotifications(session?.token);
  const { lastEvent, navigateToTab, setCurrentTab } = useNavigation();
  const { showSnackbar } = useSnackbar();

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
      
      if (lastEvent.entityId && tabMatch === TrialAdminTabs.REFERRAL_MANAGEMENT) {
        let isMounted = true;
        const fetchEntity = async () => {
          try {
            const endpoint = `/api/referrals/${lastEvent.entityId}`;
            const queryKey = [endpoint, lastEvent.entityId, 'details'];
            const data = await queryClient.fetchQuery<Record<string, unknown>>({
              queryKey,
              queryFn: async ({ signal }) => {
                const url = `${import.meta.env.BASE_URL}${endpoint.substring(1)}`.replace('//api', '/api');
                const res = await fetch(url, {
                  signal,
                  headers: { 'Authorization': `Bearer ${session?.token || ''}` }
                });
                if (!res.ok) throw new Error('Failed to fetch referral for selection');
                return res.json();
              }
            });
            
            if (isMounted) {
              setActiveTab('overview');
              setSelectedItem((data.baseInfo ? data.baseInfo : data) as Referral);
            }
          } catch (e: unknown) {
            if (isMounted) {
              if (e instanceof Error && e.name === 'AbortError') return;
              console.error('Error fetching referral', e);
              showSnackbar({ message: '无法加载数据详情，请重试' });
              setSelectedItem(null);
            }
          }
        };
        fetchEntity();
        return () => {
          isMounted = false;
        };
      } else {
        setSelectedItem(null);
      }
    }
  }, [lastEvent, session?.token, showSnackbar]);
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
    setSelectedItem(null);
  };


  // Define tabs configuration for different detail views
  const getTabsForPage = () => {
    switch (activePage) {
      case TrialAdminTabs.REFERRAL_MANAGEMENT:
        return REFERRAL_DETAILS_TABS;
      default:
        return [];
    }
  };

  const tabs = getTabsForPage();

  // Ensure activeTab is always valid for the current set of tabs
  React.useEffect(() => {
    if (tabs.length > 0 && !tabs.find(t => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs, activeTab]);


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
      case TrialAdminTabs.STAFF:
        return (
          <>
            <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} />
            <MedicalStaffManagementView
              resetToken={lastEvent?.timestamp}
              onStaffSelect={setSelectedItem}
              selectedStaffId={isDoctorSummary(selectedItem) ? selectedItem.id : undefined}
            />
          </>
        );
      case TrialAdminTabs.REFERRAL_MANAGEMENT:
        return (
          <ReferralManagementView
            resetToken={lastEvent?.timestamp}
            userRole="trial-admin"
            onReferralSelect={setSelectedItem}
            selectedReferralId={selectedItem && !isDoctorSummary(selectedItem) ? selectedItem.id : undefined}
            header={(loading) => <CanvasHeader title={TRIAL_ADMIN_TAB_TITLES[activePage]} isLoading={loading} />}
          />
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

        {/* Note: Student Management is removed for Trial Admin */}
        <NavItem icon="engineering" label="人员管理" active={activePage === TrialAdminTabs.STAFF} onClick={() => handlePageChange(TrialAdminTabs.STAFF)} />
        <NavItem icon="assignment_turned_in" label="转诊管理" active={activePage === TrialAdminTabs.REFERRAL_MANAGEMENT} onClick={() => handlePageChange(TrialAdminTabs.REFERRAL_MANAGEMENT)} />
        <NavItem icon="science" label="试验入组与随机" active={activePage === TrialAdminTabs.TRIAL_COHORT} onClick={() => handlePageChange(TrialAdminTabs.TRIAL_COHORT)} />
        <NavItem icon="monitoring" label="试验进度与支持" active={activePage === TrialAdminTabs.TRIAL_PROGRESS} onClick={() => handlePageChange(TrialAdminTabs.TRIAL_PROGRESS)} />
        <NavItem icon="rate_review" label="盲法评分队列" active={activePage === TrialAdminTabs.BLIND_RATING} onClick={() => handlePageChange(TrialAdminTabs.BLIND_RATING)} />
        <NavItem icon="download" label="MIST审计与导出" active={activePage === TrialAdminTabs.MIST_AUDIT_EXPORT} onClick={() => handlePageChange(TrialAdminTabs.MIST_AUDIT_EXPORT)} />
        {/* <NavItem icon="security" label="隐私安全" active={activePage === TrialAdminTabs.SECURITY} onClick={() => handlePageChange(TrialAdminTabs.SECURITY)} /> */}
      </Sidebar>

      <div className="flex-1 flex flex-col min-w-0 bg-transparent">
        <Header searchPlaceholder="搜索转诊与人员" onProfileClick={() => setShowProfileDetails(true)} />
        <MainContent
          isSidePanelOpen={!!selectedItem}
          sidePanel={
            <DetailsPanel
              isOpen={!!selectedItem}
              onClose={() => setSelectedItem(null)}
              title={getDetailsPanelTitle(activePage, selectedItem)}
              subtitle={getDetailsPanelSubtitle(activePage, selectedItem)}
              headerAvatar={
                getDetailsDisplayName(selectedItem) ? (
                  <div className="w-8 h-8 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center text-[14px] font-medium">
                    {getDetailsDisplayName(selectedItem).charAt(0)}
                  </div>
                ) : null
              }
              icon={isDoctorSummary(selectedItem) ? 'person' : 'description'}
              tabs={tabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            >
              {selectedItem && (
                <>
                  {activePage === TrialAdminTabs.STAFF && isDoctorSummary(selectedItem) && (
                    <MedicalStaffDetailsView doctor={selectedItem} />
                  )}
                  {activePage === TrialAdminTabs.REFERRAL_MANAGEMENT && !isDoctorSummary(selectedItem) && (
                    <ReferralDetailsView 
                      referral={selectedItem} 
                      userRole="trial-admin" 
                      activeTab={activeTab} 
                      onTabChange={setActiveTab} 
                      onUpdate={() => queryClient.invalidateQueries({ queryKey: ['/api/referrals'] })}
                    />
                  )}
                </>
              )}
            </DetailsPanel>
          }>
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
