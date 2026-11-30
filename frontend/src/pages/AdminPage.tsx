import { useSnackbar } from "../contexts/SnackbarContext";
import * as React from 'react';
import { Sidebar } from '../components/layout/Sidebar';
import { Header } from '../components/layout/Header';
import { MainContent } from '../components/layout/MainContent';
import { NavItem } from '../components/layout/NavItem';
import { CanvasHeader } from '../components/layout/CanvasHeader';
import { NotificationsView } from '../components/notifications/NotificationsView';
import { StudentsView } from '../components/students/StudentsView';
import { ReferralManagementView } from '../components/records/ReferralManagementView';
import { SecurityConsentView } from '../components/security/SecurityConsentView';
import { DetailsPanel } from '../components/common/DetailsPanel';
import { DashboardView } from '../components/dashboard/DashboardView';
import { ProfileDetailsView } from '../components/profile/ProfileDetailsView';
import { StudentDetailsView, STUDENT_DETAILS_TABS, StudentDetailsTabs } from '../components/students/StudentDetailsView';
import { ReferralDetailsView, REFERRAL_DETAILS_TABS } from '../components/records/ReferralDetailsView';
import { UserManagementView } from '../components/admin/UserManagementView';
import { UserDetailsView } from '../components/admin/UserDetailsView';
import { UserGovernanceFooter } from '../components/admin/UserGovernanceFooter';
import { AssessmentCatalogManagementView } from '../components/admin/AssessmentCatalogManagementView';
import {
  getAssessmentCatalogProps,
  getAssessmentDetailsPanelProps,
  renderAssessmentDetailsPanelContent,
} from '../components/assessments/assessmentPanelConfig';
import { EssentialsManagementView } from '../components/admin/EssentialsManagementView';
import { REFERRAL_TYPE_LABELS } from '../config/styleConstants';
import { useCreationOverlay } from '../contexts/CreationContext';
import { ReferralCreationForm } from '../components/records/ReferralCreationForm';
import { TertiaryFab } from '../components/common/Buttons';
import { useAdminDashboard } from '../hooks/useAdminDashboard';
import { useAdminProfileSummary } from '../hooks/useProfileSummary';
import { useAuth } from '../contexts/AuthContext';
import { useNavigation } from '../contexts/NavigationContext';
import { useNotifications } from '../hooks/useNotifications';
import { roleTranslations } from '../utils/roleTranslations';
import { ADMIN_METRICS_CONFIG } from '../config/dashboardConfig';
import { queryClient } from '../utils/queryClient';
import { useDashboardActivity } from '../hooks/useDashboardActivity';
import { mapActivityTypeToUI } from '../utils/activityMapper';
import { resolveActivityNavigation } from '../utils/activityNavigation';

export const AdminTabs = {
  DASHBOARD: 'Dashboard',
  USERS: 'User Management',
  REFERRALS: 'Referral Management',
  ASSESSMENTS: 'Assessments',
  STUDENTS: 'Students',
  ESSENTIALS: 'Essentials',
  NOTIFICATIONS: 'Notifications',
  SECURITY: 'Security & Consent',
} as const;

export type AdminPageName = typeof AdminTabs[keyof typeof AdminTabs];

const ADMIN_TAB_TITLES: Record<AdminPageName, string> = {
  [AdminTabs.DASHBOARD]: '控制面板',
  [AdminTabs.USERS]: '用户管理',
  [AdminTabs.REFERRALS]: '转诊管理',
  [AdminTabs.ASSESSMENTS]: '测评量表',
  [AdminTabs.STUDENTS]: '学生管理',
  [AdminTabs.ESSENTIALS]: '基础数据',
  [AdminTabs.NOTIFICATIONS]: '通知中心',
  [AdminTabs.SECURITY]: '隐私安全',
};

export function AdminPage() {
  const [activePage, setActivePage] = React.useState<AdminPageName>(AdminTabs.DASHBOARD);
  const [selectedItem, setSelectedItem] = React.useState<any>(null);
  const [showProfileDetails, setShowProfileDetails] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<string>(StudentDetailsTabs.OVERVIEW);

  const { session } = useAuth();
  const { unreadCount } = useNotifications(session?.token);
  const { lastEvent, navigateToTab, setCurrentTab } = useNavigation();
  const { showSnackbar } = useSnackbar();

  React.useEffect(() => {
    setCurrentTab(activePage);
  }, [activePage, setCurrentTab]);

  React.useEffect(() => {
    if (!lastEvent) return;
    const tabMatch = Object.values(AdminTabs).find(
      (t) => t.toLowerCase() === lastEvent.tab.toLowerCase()
    );
    if (tabMatch) {
      setActivePage(tabMatch as AdminPageName);
      
      if (lastEvent.entityId) {
        let isMounted = true;
        const fetchEntity = async () => {
          try {
            let endpoint = '';
            if (tabMatch === AdminTabs.USERS) {
              endpoint = `/api/users/${lastEvent.entityId}`;
            } else if (tabMatch === AdminTabs.ASSESSMENTS) {
              endpoint = `/api/assessments/${lastEvent.entityId}`;
            } else if (tabMatch === AdminTabs.REFERRALS) {
              endpoint = `/api/referrals/${lastEvent.entityId}`;
            } else if (tabMatch === AdminTabs.STUDENTS) {
              endpoint = `/api/students/${lastEvent.entityId}`;
            }
            
            if (endpoint) {
              const queryKey = [endpoint, lastEvent.entityId, 'details'];
              const data = await queryClient.fetchQuery<Record<string, unknown>>({
                queryKey,
                queryFn: async ({ signal }) => {
                  const url = `${import.meta.env.BASE_URL}${endpoint.substring(1)}`.replace('//api', '/api');
                  const res = await fetch(url, {
                    signal,
                    headers: { 'Authorization': `Bearer ${session?.token || ''}` }
                  });
                  if (!res.ok) throw new Error('Failed to fetch entity for selection');
                  return res.json();
                }
              });
              
              if (isMounted) {
                setActiveTab(StudentDetailsTabs.OVERVIEW);
                setSelectedItem(data.baseInfo ? data.baseInfo : data);
              }
            } else {
              if (isMounted) setSelectedItem(null);
            }
          } catch (e: unknown) {
            if (isMounted) {
              if (e instanceof Error && e.name === 'AbortError') return;
              console.error('Error fetching entity', e);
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
  const { data: profileSummaryData, isLoading: isProfileLoading, isError: isProfileError, refetch: refetchProfile } = useAdminProfileSummary(session?.token);
  const { data: dashboardData, isLoading: dashboardLoading } = useAdminDashboard();
  const { openCreation, closeCreation, expandToFullscreen } = useCreationOverlay();
  const { data: activityData } = useDashboardActivity();


  const handlePageChange = (page: AdminPageName) => {
    setActivePage(page);
    setSelectedItem(null);
    setActiveTab(page === AdminTabs.ASSESSMENTS ? StudentDetailsTabs.HISTORY : StudentDetailsTabs.OVERVIEW);
  };

  const handleCompose = () => {
    openCreation(
      '发起转诊',
      <ReferralCreationForm onClose={closeCreation} />
    );
    setTimeout(expandToFullscreen, 10);
  };

  const composeButton = (
    <TertiaryFab
      onClick={handleCompose}
      icon="add"
      label="新建转诊"
    />
  );

  const getTabsForPage = () => {
    switch (activePage) {
      case AdminTabs.USERS:
        if (selectedItem?.role === 'STUDENT') {
          return STUDENT_DETAILS_TABS;
        }
        return [];
      case AdminTabs.STUDENTS:
        return STUDENT_DETAILS_TABS;
      case AdminTabs.ASSESSMENTS:
        return getAssessmentDetailsPanelProps(selectedItem).tabs;
      case AdminTabs.REFERRALS:
        return REFERRAL_DETAILS_TABS;
      default:
        return [];
    }
  };

  const tabs = getTabsForPage();

  React.useEffect(() => {
    if (tabs.length > 0 && !tabs.find(t => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs, activeTab]);

  const renderActiveContent = () => {
    switch (activePage) {
      case AdminTabs.DASHBOARD:
        if (dashboardLoading && !dashboardData) {
          return (
            <>
              <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} isLoading={true} />
              <div className="flex-1 flex flex-col items-center justify-center min-h-[200px]">
                {/* @ts-ignore */}
                <md-circular-progress indeterminate></md-circular-progress>
              </div>
            </>
          );
        }
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} isLoading={dashboardLoading} />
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
                  { icon: "apartment", value: profileSummaryData.department || "" }
                ]
              } : undefined}
              actionMetrics={ADMIN_METRICS_CONFIG.map((metric) => ({
                icon: metric.icon,
                numericValue: (dashboardData?.metrics as any)?.[metric.metricKey] || 0,
                label: metric.label,
                containerColorClass: metric.containerColorClass,
                onClick: () => {
                  const match = Object.values(AdminTabs).find(tab => tab === metric.targetPage);
                  if (match) handlePageChange(match);
                }
              }))}
              activityTitle={dashboardData?.activityTitle || "近期动态"}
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
                const target = resolveActivityNavigation(raw, 'admin');
                navigateToTab(target.tab, target.entityId != null ? String(target.entityId) : undefined);
              }}
            />
          </>
        );

      case AdminTabs.USERS:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <UserManagementView
              onSelectUser={(user) => setSelectedItem(user)}
              selectedUserId={selectedItem?.id}
            />
          </>
        );

      case AdminTabs.REFERRALS:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <ReferralManagementView
              resetToken={lastEvent?.timestamp}
              onReferralSelect={(ref) => setSelectedItem(ref)}
              selectedReferralId={selectedItem?.id}
              userRole="head-councillor"
            />
          </>
        );

      case AdminTabs.ASSESSMENTS:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <AssessmentCatalogManagementView
              {...getAssessmentCatalogProps(selectedItem, setSelectedItem, setActiveTab)}
            />
          </>
        );

      case AdminTabs.STUDENTS:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <StudentsView
              resetToken={lastEvent?.timestamp}
              onStudentSelect={(stu) => {
                setSelectedItem(stu);
                setActiveTab(StudentDetailsTabs.OVERVIEW);
              }}
              selectedStudentId={selectedItem?.id}
            />
          </>
        );

      case AdminTabs.ESSENTIALS:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <EssentialsManagementView />
          </>
        );

      case AdminTabs.NOTIFICATIONS:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <NotificationsView />
          </>
        );

      case AdminTabs.SECURITY:
        return (
          <>
            <CanvasHeader title={ADMIN_TAB_TITLES[activePage]} />
            <SecurityConsentView />
          </>
        );

      default:
        return (
          <div className="flex-1 flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] pt-20">
            请从侧边栏选择一项
          </div>
        );
    }
  };

  const assessmentsPanelProps =
    activePage === AdminTabs.ASSESSMENTS && selectedItem
      ? getAssessmentDetailsPanelProps(selectedItem)
      : null;

  return (
    <div
      className="flex h-screen overflow-hidden transition-colors duration-300"
      style={{
        backgroundColor: 'var(--md-sys-color-surface-container)',
        color: 'var(--md-sys-color-on-background)',
        fontFamily: "'Roboto', sans-serif"
      }}
    >
      <Sidebar composeButton={composeButton}>
        <NavItem
          icon="dashboard"
          label={ADMIN_TAB_TITLES[AdminTabs.DASHBOARD]}
          active={activePage === AdminTabs.DASHBOARD}
          onClick={() => handlePageChange(AdminTabs.DASHBOARD)}
        />
        <NavItem
          icon="manage_accounts"
          label={ADMIN_TAB_TITLES[AdminTabs.USERS]}
          active={activePage === AdminTabs.USERS}
          onClick={() => handlePageChange(AdminTabs.USERS)}
        />
        <NavItem
          icon="assignment_turned_in"
          label={ADMIN_TAB_TITLES[AdminTabs.REFERRALS]}
          active={activePage === AdminTabs.REFERRALS}
          onClick={() => handlePageChange(AdminTabs.REFERRALS)}
        />
        <NavItem
          icon="fact_check"
          label={ADMIN_TAB_TITLES[AdminTabs.ASSESSMENTS]}
          active={activePage === AdminTabs.ASSESSMENTS}
          onClick={() => handlePageChange(AdminTabs.ASSESSMENTS)}
        />
        <NavItem
          icon="group"
          label={ADMIN_TAB_TITLES[AdminTabs.STUDENTS]}
          active={activePage === AdminTabs.STUDENTS}
          onClick={() => handlePageChange(AdminTabs.STUDENTS)}
        />
        <NavItem
          icon="category"
          label={ADMIN_TAB_TITLES[AdminTabs.ESSENTIALS]}
          active={activePage === AdminTabs.ESSENTIALS}
          onClick={() => handlePageChange(AdminTabs.ESSENTIALS)}
        />
        <NavItem
          icon="notifications"
          label={ADMIN_TAB_TITLES[AdminTabs.NOTIFICATIONS]}
          badge={unreadCount > 0}
          active={activePage === AdminTabs.NOTIFICATIONS}
          onClick={() => handlePageChange(AdminTabs.NOTIFICATIONS)}
        />
        {/* <NavItem
          icon="security"
          label={ADMIN_TAB_TITLES[AdminTabs.SECURITY]}
          active={activePage === AdminTabs.SECURITY}
          onClick={() => handlePageChange(AdminTabs.SECURITY)}
        /> */}
      </Sidebar>

      <div className="flex-1 flex flex-col min-w-0 bg-transparent">
        <Header searchPlaceholder="全局搜索用户、学生与转诊" onProfileClick={() => setShowProfileDetails(true)} />
        <MainContent
          isSidePanelOpen={!!selectedItem}
          sidePanel={
            <DetailsPanel
              isOpen={!!selectedItem}
              onClose={() => setSelectedItem(null)}
              title={
                assessmentsPanelProps
                  ? assessmentsPanelProps.title
                  : activePage === AdminTabs.USERS
                  ? selectedItem?.name || (selectedItem?.role === 'STUDENT' ? '学生详情' : '用户详情')
                  : activePage === AdminTabs.STUDENTS
                  ? selectedItem?.name || '学生详情'
                  : selectedItem?.title || (selectedItem?.type ? REFERRAL_TYPE_LABELS[selectedItem.type] : '转诊详情')
              }
              subtitle={
                assessmentsPanelProps
                  ? assessmentsPanelProps.subtitle
                  : activePage === AdminTabs.USERS
                  ? selectedItem?.role === 'STUDENT'
                    ? selectedItem?.employeeOrStudentId || selectedItem?.studentNumber || selectedItem?.studentId || selectedItem?.departmentOrCollege || selectedItem?.email || ''
                    : selectedItem?.email || selectedItem?.departmentOrCollege || ''
                  : activePage === AdminTabs.STUDENTS
                  ? selectedItem?.studentNumber || selectedItem?.studentId || selectedItem?.major || ''
                  : selectedItem?.studentNumber || (selectedItem?.studentId ? String(selectedItem.studentId) : '') || selectedItem?.studentName || ''
              }
              headerAvatar={
                assessmentsPanelProps
                  ? assessmentsPanelProps.headerAvatar
                  : selectedItem?.name || selectedItem?.studentName ? (
                      <div className="w-8 h-8 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center text-[14px] font-medium">
                        {(selectedItem?.name || selectedItem?.studentName || '?').charAt(0)}
                      </div>
                    ) : null
              }
              icon={
                assessmentsPanelProps
                  ? assessmentsPanelProps.icon
                  : activePage === AdminTabs.USERS
                  ? selectedItem?.role === 'STUDENT'
                    ? 'person'
                    : 'manage_accounts'
                  : activePage === AdminTabs.STUDENTS
                  ? 'person'
                  : 'description'
              }
              tabs={tabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            >
              {selectedItem && (
                <>
                  {activePage === AdminTabs.USERS && (
                    selectedItem?.role === 'STUDENT' ? (
                      <StudentDetailsView
                        key={`user-student-${String(selectedItem.id)}`}
                        student={{
                          id: String(selectedItem.id),
                          studentNumber: selectedItem.employeeOrStudentId || '',
                          name: selectedItem.name,
                          major: selectedItem.departmentOrCollege || '',
                          riskLevel: 'LOW',
                          status: 'Active',
                          demographics: {
                            email: selectedItem.email || '',
                          }
                        }}
                        activeTab={activeTab}
                        onTabChange={setActiveTab}
                        footer={
                          <UserGovernanceFooter
                            user={selectedItem}
                            onStatusUpdated={(newStatus) => {
                              setSelectedItem((prev: any) => prev ? { ...prev, status: newStatus } : prev);
                            }}
                          />
                        }
                      />
                    ) : (
                      <UserDetailsView
                        user={selectedItem}
                        activeTab={activeTab}
                        onTabChange={setActiveTab}
                        footer={
                          <UserGovernanceFooter
                            user={selectedItem}
                            onStatusUpdated={(newStatus) => {
                              setSelectedItem((prev: any) => prev ? { ...prev, status: newStatus } : prev);
                            }}
                          />
                        }
                      />
                    )
                  )}
                  {activePage === AdminTabs.STUDENTS && (
                    <StudentDetailsView
                      key={String(selectedItem.id)}
                      student={selectedItem}
                      defaultTab={StudentDetailsTabs.OVERVIEW}
                      activeTab={activeTab}
                      onTabChange={setActiveTab}
                    />
                  )}
                  {activePage === AdminTabs.ASSESSMENTS &&
                    renderAssessmentDetailsPanelContent(
                      selectedItem,
                      activeTab,
                      setActiveTab,
                      setSelectedItem
                    )}
                  {activePage === AdminTabs.REFERRALS && (
                    <ReferralDetailsView
                      referral={selectedItem}
                      userRole="head-councillor"
                      activeTab={activeTab}
                      onTabChange={setActiveTab}
                      onUpdate={() => queryClient.invalidateQueries({ queryKey: ['/api/referrals'] })}
                    />
                  )}
                </>
              )}
            </DetailsPanel>
          }
        >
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
