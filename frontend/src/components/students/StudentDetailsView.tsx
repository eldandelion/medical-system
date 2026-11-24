import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'motion/react';
import { DetailsSection, ScrollableDetailsLayout } from '../common/DetailsPanel';
import { GroupedInfoList, GroupedInfoItemProps } from '../common/GroupedInfoList';
import { OutlinedButton, PrimaryButton, SecondaryButton } from '../common/Buttons';
import { ActionFooter } from '../common/ActionFooter';
import { AvatarBadge } from '../common/AvatarBadge';
import { GenericDialog } from '../common/GenericDialog';
import { RISK_LEVEL_STYLES, RISK_LEVEL_LABELS } from '../../config/styleConstants';
import { useCreationOverlay } from '../../contexts/CreationContext';
import { ACADEMIC_YEAR_LABELS } from '../../config/referralConstants';
import { useDetails } from '../../contexts/DetailsContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { SecondaryTabs } from '../common/Tabs';
import { PsychometricsTabContent } from '../assessments/PsychometricsTabContent';
import { AssessmentAssignmentCreationForm } from '../assessments/AssessmentAssignmentCreationForm';
import { ReferralCreationForm } from '../records/ReferralCreationForm';
import { Student } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { invalidateTeacherAssignmentQueries, unassignStudentFromTeacher } from '../../api/teachers';
import { ApiError } from '../../api/client';
import { AssignTeacherBottomSheet } from './AssignTeacherBottomSheet';
import AssessmentHistoryTab from './AssessmentHistoryTab';

export interface StudentDetailsViewProps {
  student: Student;
  hideHeader?: boolean;
  defaultTab?: TabType;
  activeTab?: TabType | string;
  onTabChange?: (tabId: TabType | string) => void;
  footer?: React.ReactNode;
  onTeacherClick?: (teacherId: number) => void;
}

export const StudentDetailsTabs = {
  OVERVIEW: 'overview',
  PSYCHOMETRICS: 'psychometrics',
  HISTORY: 'history',
} as const;

export type TabType = typeof StudentDetailsTabs[keyof typeof StudentDetailsTabs];

export const STUDENT_DETAILS_TABS = [
  { id: StudentDetailsTabs.OVERVIEW, label: '临床概览', icon: 'clinical_notes' },
  { id: StudentDetailsTabs.PSYCHOMETRICS, label: '量表数据', icon: 'analytics' },
  { id: StudentDetailsTabs.HISTORY, label: '档案记录', icon: 'history_edu' },
];

function getStudentDemographicItems(student: Student): GroupedInfoItemProps[] {
  const demographics = student.demographics;
  const genderMap: Record<string, string> = {
    MALE: '男',
    FEMALE: '女',
    OTHER: '其他',
  };

  return [
    {
      id: 'gender',
      icon: 'wc',
      label: '性别',
      value: demographics?.gender ? (genderMap[demographics.gender] || demographics.gender) : undefined,
    },
    {
      id: 'age',
      icon: 'cake',
      label: '年龄',
      value: demographics?.age !== undefined && demographics?.age !== null ? `${demographics.age} 岁` : undefined,
    },
    {
      id: 'ethnicity',
      icon: 'public',
      label: '民族',
      value: demographics?.ethnicity,
    },
    {
      id: 'idCardNumber',
      icon: 'badge',
      label: '身份证号',
      value: demographics?.idCardNumber,
      copyable: Boolean(demographics?.idCardNumber),
    },
  ];
}

function getStudentAcademicItems(student: Student): GroupedInfoItemProps[] {
  return [
    {
      id: 'studentNumber',
      icon: 'numbers',
      label: '学号',
      value: student.studentNumber,
      copyable: Boolean(student.studentNumber),
    },
    {
      id: 'year',
      icon: 'school',
      label: '年级',
      value: student.year ? (ACADEMIC_YEAR_LABELS[student.year] || student.year) : undefined,
    },
    {
      id: 'school',
      icon: 'account_balance',
      label: '学校',
      value: student.demographics?.school,
    },
    {
      id: 'major',
      icon: 'menu_book',
      label: '就读专业',
      value: student.major,
    },
  ];
}

function getStudentContactItems(student: Student): GroupedInfoItemProps[] {
  const demographics = student.demographics;
  const emergencyDisplay =
    demographics?.emergencyContactName || demographics?.emergencyContactPhone
      ? `${demographics?.emergencyContactName || '未登记'} (${demographics?.emergencyContactPhone || '未登记'})`
      : undefined;

  return [
    {
      id: 'contactNumber',
      icon: 'phone_iphone',
      label: '联系电话',
      value: demographics?.contactNumber,
      copyable: Boolean(demographics?.contactNumber),
    },
    {
      id: 'email',
      icon: 'mail',
      label: '电子邮箱',
      value: demographics?.email,
      copyable: Boolean(demographics?.email),
    },
    {
      id: 'homeAddress',
      icon: 'home_pin',
      label: '家庭住址',
      value: demographics?.homeAddress,
      copyable: Boolean(demographics?.homeAddress),
    },
    {
      id: 'emergencyContact',
      icon: 'contact_emergency',
      label: '紧急联系人',
      value: emergencyDisplay,
      copyable: Boolean(demographics?.emergencyContactPhone),
      copyValue: demographics?.emergencyContactPhone,
    },
  ];
}

export function StudentDetailsView({
  student: initialStudent,
  hideHeader,
  defaultTab = StudentDetailsTabs.OVERVIEW,
  activeTab: propsActiveTab,
  onTabChange,
  footer,
  onTeacherClick,
}: StudentDetailsViewProps) {
  const { session } = useAuth();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();
  const [internalActiveTab, setInternalActiveTab] = React.useState<TabType>(defaultTab || StudentDetailsTabs.OVERVIEW);
  const [isUnassignDialogOpen, setIsUnassignDialogOpen] = React.useState(false);
  const unassignLockRef = React.useRef(false);

  React.useEffect(() => {
    if (defaultTab && !propsActiveTab) {
      setInternalActiveTab(defaultTab);
    }
  }, [defaultTab, propsActiveTab]);

  const activeTab = (propsActiveTab || internalActiveTab) as TabType;

  const setActiveTab = (tab: TabType) => {
    setInternalActiveTab(tab);
    onTabChange?.(tab);
  };

  const { openCreation, closeCreation } = useCreationOverlay();
  const { isFullScreen, setHeaderOverride } = useDetails();
  const tabs = STUDENT_DETAILS_TABS;

  const studentQuery = useQuery<Student>({
    queryKey: ['/api/students', initialStudent?.id, session.token],
    queryFn: async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}/api/students/${initialStudent?.id}`.replace('//api', '/api'), {
        headers: { 'Authorization': `Bearer ${session.token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch student details');
      return res.json();
    },
    enabled: !!initialStudent?.id,
    placeholderData: initialStudent
  });

  const {
    data: studentData,
    isPlaceholderData,
    isFetching,
    isError,
  } = studentQuery;

  const student = studentData || initialStudent;
  const studentNumber = student?.studentNumber || 'N/A';
  const canManageTeacher = session.role === 'head-councillor' || session.role === 'admin';
  const isTeacherHydrating = isPlaceholderData && isFetching && student?.assignedTeacherId === undefined;
  const isTeacherFetchError = isError && studentData === undefined && initialStudent?.assignedTeacherId === undefined;

  const unassignMutation = useMutation({
    mutationFn: (teacherId: number) =>
      unassignStudentFromTeacher(teacherId, student.id, session.token),
    onSuccess: () => {
      invalidateTeacherAssignmentQueries(queryClient);
      setIsUnassignDialogOpen(false);
      showSnackbar({ message: '已取消负责教师分配' });
    },
    onError: (err: unknown) => {
      setIsUnassignDialogOpen(false);
      if (err instanceof ApiError && err.status === 409) {
        invalidateTeacherAssignmentQueries(queryClient);
      }
      showSnackbar({
        message: err instanceof Error ? err.message : '取消分配失败，请重试',
      });
    },
    onSettled: () => {
      unassignLockRef.current = false;
    },
  });

  const handleOpenAssignTeacher = React.useCallback(() => {
    if (!student || !canManageTeacher || isTeacherHydrating || isTeacherFetchError) return;
    openCreation(
      student.assignedTeacherId != null ? '更换负责教师' : '分配负责教师',
      <AssignTeacherBottomSheet
        key={`assign-teacher-${student.id}-${student.assignedTeacherId ?? 'unassigned'}`}
        student={student}
        onClose={closeCreation}
      />
    );
  }, [student, canManageTeacher, isTeacherHydrating, isTeacherFetchError, openCreation, closeCreation]);

  const handleConfirmUnassign = () => {
    if (student?.assignedTeacherId == null || unassignLockRef.current || unassignMutation.isPending) {
      return;
    }
    unassignLockRef.current = true;
    unassignMutation.mutate(student.assignedTeacherId);
  };

  React.useEffect(() => {
    if (setHeaderOverride && student) {
      setHeaderOverride({
        avatar: (
          <div className="w-8 h-8 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center text-[14px] font-medium shrink-0">
            {student.name ? student.name.charAt(0) : '?'}
          </div>
        ),
        title: student.name,
        subtitle: studentNumber,
        badge: (
          <div className={`px-2.5 py-0.5 rounded-full flex items-center font-bold text-[11px] uppercase tracking-[0.5px] shrink-0 whitespace-nowrap ${RISK_LEVEL_STYLES[student.riskLevel || 'LOW'] || ''}`}>
            <span>{RISK_LEVEL_LABELS[student.riskLevel || 'LOW'] || student.riskLevel || 'LOW'}</span>
          </div>
        ),
      });
    }
    return () => {
      setHeaderOverride?.(null);
    };
  }, [setHeaderOverride, student, student?.name, studentNumber, student?.riskLevel]);

  if (!student) return null;

  const demographicItems = getStudentDemographicItems(student);
  const academicItems = getStudentAcademicItems(student);
  const contactItems = getStudentContactItems(student);

  return (
    <ScrollableDetailsLayout
      title={student.name}
      disableTitleOverride={true}
      className="min-w-[350px]"
      tabs={!isFullScreen ? (
        <SecondaryTabs
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={(id) => setActiveTab(id as TabType)}
        />
      ) : undefined}
      footer={
        footer !== undefined ? (
          footer
        ) : (
          <ActionFooter>
            <OutlinedButton
              icon="send_time_extension"
              label="发起转诊"
              onClick={() =>
                openCreation(
                  '拟稿：新转诊',
                  <ReferralCreationForm
                    key={String(student.id)}
                    onClose={closeCreation}
                    initialData={{ studentId: String(student.id) }}
                  />
                )
              }
            />
            <OutlinedButton
              icon="assignment"
              label="分配问卷"
              onClick={() =>
                openCreation(
                  `为 ${student.name} 指派心理测评`,
                  <AssessmentAssignmentCreationForm
                    initialStudent={student}
                    initialTargetType="INDIVIDUAL"
                    onClose={closeCreation}
                  />,
                  { initialViewState: 'FULLSCREEN', allowStandardView: false }
                )
              }
            />
            {canManageTeacher && (
              student.assignedTeacherId != null && !isTeacherHydrating && !isTeacherFetchError ? (
                <>
                  <OutlinedButton
                    icon="swap_horiz"
                    label="更换教师"
                    onClick={handleOpenAssignTeacher}
                    disabled={unassignMutation.isPending}
                  />
                  <OutlinedButton
                    icon="person_remove"
                    label="取消分配"
                    onClick={() => setIsUnassignDialogOpen(true)}
                    disabled={unassignMutation.isPending}
                  />
                </>
              ) : (
                <OutlinedButton
                  icon="person_add"
                  label="分配教师"
                  onClick={handleOpenAssignTeacher}
                  disabled={isTeacherHydrating || isTeacherFetchError}
                />
              )
            )}
          </ActionFooter>
        )
      }
    >
      <AnimatePresence mode="wait">
            {activeTab === StudentDetailsTabs.OVERVIEW && (
              <motion.div
                key="overview"
                initial={{ opacity: 0, x: isFullScreen ? 0 : 10, y: isFullScreen ? 10 : 0 }}
                animate={{ opacity: 1, x: 0, y: 0 }}
                exit={{ opacity: 0, x: isFullScreen ? 0 : -10, y: isFullScreen ? -10 : 0 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col gap-1"
              >
                {/* 基本特征 */}
                <DetailsSection title="基本特征" className="border-t-0">
                  <GroupedInfoList items={demographicItems} fallbackText="N/A" />
                </DetailsSection>

                {/* 学籍信息 */}
                <DetailsSection title="学籍信息" className="border-t-0">
                  <GroupedInfoList items={academicItems} fallbackText="N/A" />
                </DetailsSection>

                {/* 负责教师 */}
                <DetailsSection title="负责教师" className="border-t-0">
                  {isTeacherHydrating ? (
                    <div className="p-5 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] flex items-center gap-3 text-[var(--md-sys-color-on-surface-variant)]">
                      {/* @ts-ignore */}
                      <md-circular-progress indeterminate class="shrink-0"></md-circular-progress>
                      <span className="text-[14px]">正在加载负责教师信息...</span>
                    </div>
                  ) : isTeacherFetchError ? (
                    <div className="p-5 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-3 text-[var(--md-sys-color-error)]">
                        <span className="material-symbols-outlined text-[22px] shrink-0">error_outline</span>
                        <span className="text-[14px]">无法加载负责教师信息</span>
                      </div>
                      <SecondaryButton label="重试" icon="refresh" noCollapse onClick={() => void studentQuery.refetch()} />
                    </div>
                  ) : student.assignedTeacherId != null ? (
                    <div className="rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] overflow-hidden">
                      {(() => {
                        const teacherDisplayName = student.assignedTeacherName?.trim() || `#${student.assignedTeacherId}`;
                        const teacherEmployeeText = student.assignedTeacherEmployeeNumber?.trim()
                          ? `工号：${student.assignedTeacherEmployeeNumber.trim()}`
                          : '工号未登记';
                        const assignedTeacherId = student.assignedTeacherId as number;
                        const rowBody = (
                          <>
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                              <AvatarBadge name={teacherDisplayName} size="md" />
                              <div className="flex flex-col min-w-0 text-left">
                                <span className="text-sm font-medium text-[var(--md-sys-color-on-surface)] leading-snug truncate">
                                  {teacherDisplayName}
                                </span>
                                <span className="text-xs font-mono text-[var(--md-sys-color-on-surface-variant)] mt-0.5 truncate">
                                  {teacherEmployeeText}
                                </span>
                              </div>
                            </div>
                            <span
                              className="material-symbols-outlined text-[20px] text-[var(--md-sys-color-on-surface-variant)] shrink-0"
                              aria-hidden="true"
                            >
                              chevron_right
                            </span>
                          </>
                        );

                        return onTeacherClick ? (
                          <button
                            type="button"
                            onClick={() => onTeacherClick(assignedTeacherId)}
                            aria-label={`查看负责教师 ${teacherDisplayName}`}
                            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--md-sys-color-surface-container)] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-sys-color-primary)]"
                          >
                            {rowBody}
                          </button>
                        ) : (
                          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                            {rowBody}
                          </div>
                        );
                      })()}

                      {canManageTeacher && (
                        <div className="px-4 py-3 border-t border-[var(--md-sys-color-outline-variant)]/40 flex items-center justify-end gap-2 flex-wrap">
                          <OutlinedButton
                            icon="swap_horiz"
                            label="更换教师"
                            noCollapse
                            onClick={handleOpenAssignTeacher}
                            disabled={unassignMutation.isPending}
                          />
                          <OutlinedButton
                            icon="person_remove"
                            label="取消分配"
                            noCollapse
                            onClick={() => setIsUnassignDialogOpen(true)}
                            disabled={unassignMutation.isPending}
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-5 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-3 text-[var(--md-sys-color-on-surface-variant)]">
                        <span className="material-symbols-outlined text-[22px] opacity-70 shrink-0">
                          assignment_ind
                        </span>
                        <span className="text-[14px]">暂未分配负责教师</span>
                      </div>
                      {canManageTeacher && (
                        <OutlinedButton
                          icon="person_add"
                          label="分配教师"
                          noCollapse
                          onClick={handleOpenAssignTeacher}
                        />
                      )}
                    </div>
                  )}
                </DetailsSection>

                {/* 联系方式 */}
                <DetailsSection title="联系方式" className="border-t-0">
                  <GroupedInfoList items={contactItems} fallbackText="N/A" />
                </DetailsSection>

                {student.referralReason && (
                  <DetailsSection title="当前转诊原因" className="border-t-0 pt-0 mt-0">
                    <div className="p-4 rounded-2xl bg-[var(--md-sys-color-primary-container)] bg-opacity-10 border-l-4 border-[var(--md-sys-color-primary)]">
                      <p className="text-[14px] text-[var(--md-sys-color-on-surface)] leading-relaxed italic">
                        "{student.referralReason}"
                      </p>
                    </div>
                  </DetailsSection>
                )}
              </motion.div>
            )}

            {activeTab === StudentDetailsTabs.PSYCHOMETRICS && (
              <motion.div
                key="psychometrics"
                initial={{ opacity: 0, x: isFullScreen ? 0 : 10, y: isFullScreen ? 10 : 0 }}
                animate={{ opacity: 1, x: 0, y: 0 }}
                exit={{ opacity: 0, x: isFullScreen ? 0 : -10, y: isFullScreen ? -10 : 0 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col gap-8"
              >
                {/* The psychometrics tab has been extracted to a standalone reusable component */}
                <PsychometricsTabContent student={student} />
              </motion.div>
            )}

            {activeTab === StudentDetailsTabs.HISTORY && (
              <motion.div
                key="history"
                initial={{ opacity: 0, x: isFullScreen ? 0 : 10, y: isFullScreen ? 10 : 0 }}
                animate={{ opacity: 1, x: 0, y: 0 }}
                exit={{ opacity: 0, x: isFullScreen ? 0 : -10, y: isFullScreen ? -10 : 0 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col gap-6"
              >
                <div className="mb-6">
                  <h3 className="text-lg font-bold mb-4 text-[var(--md-sys-color-on-surface)]">测评记录</h3>
                  <AssessmentHistoryTab studentId={student.id} />
                </div>
                

              </motion.div>
            )}
          </AnimatePresence>

      <GenericDialog
        open={isUnassignDialogOpen && student.assignedTeacherId != null}
        onClose={() => {
          if (!unassignMutation.isPending) setIsUnassignDialogOpen(false);
        }}
        title="取消分配确认"
        isLoading={unassignMutation.isPending}
        actions={
          <>
            <SecondaryButton
              label="取消"
              noCollapse
              onClick={() => {
                if (!unassignMutation.isPending) setIsUnassignDialogOpen(false);
              }}
              disabled={unassignMutation.isPending}
            />
            <PrimaryButton
              label="确认取消分配"
              noCollapse
              onClick={handleConfirmUnassign}
              disabled={unassignMutation.isPending}
            />
          </>
        }
      >
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          确定取消 <strong className="text-[var(--md-sys-color-on-surface)]">{student.assignedTeacherName || `#${student.assignedTeacherId}`}</strong>
          {student.assignedTeacherEmployeeNumber ? `（工号：${student.assignedTeacherEmployeeNumber}）` : ''} 对学生{' '}
          <strong className="text-[var(--md-sys-color-on-surface)]">{student.name}</strong>（{studentNumber}）的负责关系吗？
        </p>
      </GenericDialog>
    </ScrollableDetailsLayout>
  );
}

