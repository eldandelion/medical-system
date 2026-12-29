import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useSnackbar } from '../contexts/SnackbarContext';
import { intakeApi, ApiError, StudentDto, StudentProfileDto, UserProfileDto } from '../api/intakeApi';
import { OutlinedButton, TextButton } from '../components/common/Buttons';
import { DestructiveButton } from '../components/common/DestructiveButton';
import { ProfileAvatar, getProfileAvatarInitial } from '../components/common/ProfileAvatar';
import { StaffContactDialog } from '../components/profile/StaffContactDialog';
import { setCenteredDialogAnimation } from '../utils/dialogAnimation';
import { formatStaffContact } from '../utils/staffContact';
import { clearTrialLocalStorage } from '../utils/trialDevStorage';
import type { MdDialog } from '@material/web/dialog/dialog';

interface ProfileInfoRow {
  id: string;
  icon: string;
  title: string;
  value?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
}

const ICON_22_STYLE = { '--md-icon-size': '22px', fontSize: '22px', width: '22px', height: '22px' } as React.CSSProperties;
const ICON_20_STYLE = { '--md-icon-size': '20px', fontSize: '20px', width: '20px', height: '20px' } as React.CSSProperties;
const ICON_18_STYLE = { '--md-icon-size': '18px', fontSize: '18px', width: '18px', height: '18px' } as React.CSSProperties;
const LOGOUT_DIALOG_STYLE = {
  maxWidth: 'min(420px, calc(100vw - 32px))',
  minWidth: '300px',
  '--md-dialog-container-shape': '28px',
} as React.CSSProperties;

function formatBirthday(birthday?: string | null): string {
  if (!birthday) return '未填报';
  const trimmed = String(birthday).trim();
  if (trimmed.endsWith('周岁') || trimmed.endsWith('岁')) {
    return trimmed;
  }
  const match = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) {
    return `${match[1]}年${parseInt(match[2], 10)}月${parseInt(match[3], 10)}日`;
  }
  return trimmed || '未填报';
}

function getItemCornerRadius(index: number, total: number): string {
  if (total <= 1) return 'rounded-[20px]';
  if (index === 0) return 'rounded-t-[20px] rounded-b-[4px]';
  if (index === total - 1) return 'rounded-t-[4px] rounded-b-[20px]';
  return 'rounded-[4px]';
}

function buildStudentInfoRows(
  student: StudentDto,
  profile: StudentProfileDto | null,
  firstLetter: string,
  onSelectStaff: (role: 'headCounsellor' | 'assignedTeacher') => void,
): ProfileInfoRow[] {
  return [
    { id: 'photo', icon: 'photo_camera', title: '个人资料照片', trailing: <ProfileAvatar initial={firstLetter} /> },
    { id: 'name', icon: 'badge', title: '姓名', value: profile?.fullName || student.fullName },
    { id: 'studentNumber', icon: 'tag', title: '学号', value: profile?.studentNumber || student.studentNumber },
    { id: 'headCounsellor', icon: 'supervisor_account', title: '主任辅导员', value: formatStaffContact(profile?.headCounsellor), onClick: () => onSelectStaff('headCounsellor') },
    { id: 'assignedTeacher', icon: 'assignment_ind', title: '负责教师', value: formatStaffContact(profile?.assignedTeacher), onClick: () => onSelectStaff('assignedTeacher') },
    { id: 'gender', icon: 'person', title: '性别', value: profile?.demographics?.gender || '未填报' },
    { id: 'ethnicity', icon: 'groups', title: '民族', value: profile?.demographics?.ethnicity || '未填报' },
    { id: 'phone', icon: 'call', title: '电话', value: profile?.phone || student.phone },
    { id: 'email', icon: 'mail', title: '邮箱', value: profile?.demographics?.email || '未填报' },
    { id: 'birthday', icon: 'cake', title: '生日', value: formatBirthday(profile?.demographics?.birthday) },
    { id: 'major', icon: 'school', title: '院系专业', value: profile?.demographics?.major || '未填报' },
    { id: 'address', icon: 'home', title: '住址', value: profile?.demographics?.homeAddress || '未填报' },
  ];
}

function buildStaffInfoRows(
  student: StudentDto,
  staffUserProfile: UserProfileDto | null,
  firstLetter: string,
): ProfileInfoRow[] {
  const sp = staffUserProfile?.staffProfile;
  return [
    { id: 'photo', icon: 'photo_camera', title: '个人资料照片', trailing: <ProfileAvatar initial={firstLetter} /> },
    { id: 'name', icon: 'badge', title: '姓名', value: staffUserProfile?.name || student.fullName },
    { id: 'employeeNumber', icon: 'tag', title: '工号', value: sp?.employeeNumber || student.studentNumber || '未填报' },
    { id: 'organization', icon: 'apartment', title: '所属机构', value: sp?.organization || '未填报' },
    { id: 'department', icon: 'school', title: '所属部门', value: sp?.department || '未填报' },
    { id: 'title', icon: 'work', title: '职务', value: sp?.title || '未填报' },
    { id: 'phone', icon: 'call', title: '电话', value: sp?.contactNumber || student.phone || '未填报' },
    { id: 'email', icon: 'mail', title: '邮箱', value: staffUserProfile?.email || '未填报' },
  ];
}

function ProfileInfoRowItem({ row, index, total }: { row: ProfileInfoRow; index: number; total: number }) {
  const cornerRadius = getItemCornerRadius(index, total);
  const isInteractive = Boolean(row.onClick);
  const interactiveClasses = isInteractive
    ? 'cursor-pointer hover:bg-[var(--md-sys-color-surface-container)] active:bg-[var(--md-sys-color-surface-container-high)] transition-colors'
    : '';
  const handleKeyDown = isInteractive
    ? (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          row.onClick?.();
        }
      }
    : undefined;

  return (
    <div
      onClick={row.onClick}
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      onKeyDown={handleKeyDown}
      className={`px-4 py-3.5 flex items-center gap-4 min-h-[56px] bg-[var(--md-sys-color-surface-container-low)] ${cornerRadius} ${interactiveClasses}`}
    >
      <md-icon className="text-[var(--md-sys-color-on-surface-variant)] shrink-0" style={ICON_22_STYLE}>
        {row.icon}
      </md-icon>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-[var(--md-sys-color-on-surface)] leading-snug">{row.title}</div>
        {row.value && (
          <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5 truncate font-normal">
            {row.value}
          </div>
        )}
      </div>
      {row.trailing}
      {isInteractive && (
        <md-icon className="text-[var(--md-sys-color-on-surface-variant)] shrink-0" style={ICON_20_STYLE}>
          chevron_right
        </md-icon>
      )}
    </div>
  );
}

function PrivacyStatementCard() {
  return (
    <div className="p-5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]">
      <div className="flex items-center gap-2 text-[var(--md-sys-color-primary)] mb-2">
        <md-icon style={ICON_18_STYLE}>shield</md-icon>
        <h4 className="text-xs font-bold uppercase tracking-wider">医疗与数据安全须知</h4>
      </div>
      <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
        1. 本系统为心理健康测评与沟通训练研究专用通道，所有测试题目与回答均经过端到端加密传输。<br />
        2. 为避免给您带来不必要的心理压力，移动端不展示临床量化评分或诊断性标签；数据导入后由专业心理咨询师或校医院精神科医师进行综合评定。<br />
        3. 如遇突发情绪困扰或紧急求助，请拨打研究团队心理求助热线或联系您的辅导员老师。
      </p>
    </div>
  );
}

function DevToolsCard({ onOpenResetDialog }: { onOpenResetDialog: () => void }) {
  return (
    <div className="p-5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
      <div className="flex items-center gap-2">
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-wider bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
          DEV
        </span>
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface)]">
          开发调试工具
        </h4>
      </div>
      <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
        仅在开发模式下可见。将当前账号的试验进度完全重置回知情同意前状态，便于重新测试完整入组与训练流程。
      </p>
      <OutlinedButton
        label="重置学习进度"
        icon="restart_alt"
        className="w-full h-11 text-sm"
        onClick={onOpenResetDialog}
      />
    </div>
  );
}

function ResetProgressConfirmationDialog({
  dialogRefCallback,
  isSubmitting,
  onCancel,
  onConfirm,
}: {
  dialogRefCallback: (node: MdDialog | null) => void;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <md-dialog ref={dialogRefCallback} style={LOGOUT_DIALOG_STYLE}>
      <div slot="headline" className="px-6 pt-6 pb-2 text-xl font-bold text-[var(--md-sys-color-on-surface)]">
        确认重置全部试验进度？
      </div>
      <div slot="content" className="px-6 py-2 text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        此操作将清空当前账号的知情同意、筛选基线、随机分组、全部练习记录与报告、每日简短测评、行为任务、课后/终点问卷以及本地草稿与计时器，并将账号退回至知情同意前的入组引导状态。当前登录状态与主题设置将会保留。
      </div>
      <div slot="actions" className="px-6 pb-6 pt-3 flex items-center justify-end gap-3">
        <TextButton
          label="取消"
          className="min-h-[44px] px-5 text-sm"
          disabled={isSubmitting}
          onClick={onCancel}
        />
        <DestructiveButton
          label={isSubmitting ? '重置中...' : '确认重置'}
          icon="restart_alt"
          className="min-h-[44px] px-5 text-sm"
          disabled={isSubmitting}
          onClick={onConfirm}
        />
      </div>
    </md-dialog>,
    document.body
  );
}

function LogoutConfirmationDialog({
  dialogRefCallback,
  isStudentProfile,
  onCancel,
  onConfirm,
}: {
  dialogRefCallback: (node: MdDialog | null) => void;
  isStudentProfile: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (typeof document === 'undefined') return null;
  const identifierLabel = isStudentProfile ? '学号' : '工号';
  return createPortal(
    <md-dialog ref={dialogRefCallback} style={LOGOUT_DIALOG_STYLE}>
      <div slot="headline" className="px-6 pt-6 pb-2 text-xl font-bold text-[var(--md-sys-color-on-surface)]">
        确认退出登录？
      </div>
      <div slot="content" className="px-6 py-2 text-sm leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
        {`退出登录后，再次进入需输入${identifierLabel}与密码重新验证。`}
      </div>
      <div slot="actions" className="px-6 pb-6 pt-3 flex items-center justify-end gap-3">
        <TextButton label="取消" className="min-h-[44px] px-5 text-sm" onClick={onCancel} />
        <DestructiveButton label="确认退出" icon="logout" className="min-h-[44px] px-5 text-sm" onClick={onConfirm} />
      </div>
    </md-dialog>,
    document.body
  );
}

function useProfileData(
  studentNumber: string | undefined,
  token: string | null,
  hasStudent: boolean,
  isStudentProfile: boolean,
) {
  const { showSnackbar } = useSnackbar();
  const [profile, setProfile] = useState<StudentProfileDto | null>(null);
  const [staffUserProfile, setStaffUserProfile] = useState<UserProfileDto | null>(null);
  // The effect runs once before AuthProvider resolves getMe (token set, student not yet
  // loaded) and again once it does; only reset cached profile data when the identity
  // (token) actually changes, otherwise the just-loaded profile flickers back to 暂未分配.
  const loadedForTokenRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let isMounted = true;
    if (loadedForTokenRef.current !== token) {
      loadedForTokenRef.current = token;
      setProfile(null);
      setStaffUserProfile(null);
    }
    if (!token && !hasStudent) {
      return () => {
        isMounted = false;
      };
    }

    const requestPromise = isStudentProfile
      ? intakeApi.getMyProfile().then((data) => {
          if (isMounted && data) setProfile(data);
        })
      : intakeApi.getUserProfile().then((data) => {
          if (isMounted && data) setStaffUserProfile(data);
        });

    requestPromise.catch((err) => {
      console.warn('Failed to load profile:', err);
      if (isMounted) {
        showSnackbar({
          message: isStudentProfile ? '无法加载个人资料，请稍后重试' : '无法加载教职工资料，请稍后重试',
          variant: 'error',
        });
      }
    });

    return () => {
      isMounted = false;
    };
  }, [studentNumber, token, hasStudent, isStudentProfile, showSnackbar]);

  return { profile, staffUserProfile };
}

function useLogoutDialog(logout: () => void) {
  const logoutDialogRef = useRef<MdDialog>(null);
  const setLogoutDialogRef = useCallback((node: MdDialog | null) => {
    (logoutDialogRef as React.MutableRefObject<MdDialog | null>).current = node;
    if (node) setCenteredDialogAnimation(node);
  }, []);
  const openDialog = useCallback(() => logoutDialogRef.current?.show(), []);
  const closeDialog = useCallback(() => logoutDialogRef.current?.close(), []);
  const confirmLogout = useCallback(() => {
    logoutDialogRef.current?.close();
    logout();
  }, [logout]);
  return { setLogoutDialogRef, openDialog, closeDialog, confirmLogout };
}

function getResetProgressErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 404) return '后端未启用开发调试重置接口';
    if (err.status === 403) return '仅学生账号支持重置学习进度';
  }
  return '重置学习进度失败，请稍后重试';
}

function useResetProgressDialog(onTrialProgressReset?: () => void) {
  const { showSnackbar } = useSnackbar();
  const dialogRef = useRef<MdDialog>(null);
  const [isResetting, setIsResetting] = useState(false);

  const setDialogRef = useCallback((node: MdDialog | null) => {
    (dialogRef as React.MutableRefObject<MdDialog | null>).current = node;
    if (node) setCenteredDialogAnimation(node);
  }, []);

  const openDialog = useCallback(() => dialogRef.current?.show(), []);
  const closeDialog = useCallback(() => {
    if (!isResetting) dialogRef.current?.close();
  }, [isResetting]);

  const confirmReset = useCallback(async () => {
    if (isResetting) return;
    setIsResetting(true);
    try {
      await intakeApi.resetTrialProgressDev();
      clearTrialLocalStorage();
      dialogRef.current?.close();
      showSnackbar({
        message: '学习进度已重置，可重新开始入组流程',
        variant: 'default',
        icon: 'check_circle',
      });
      onTrialProgressReset?.();
    } catch (err) {
      console.warn('Failed to reset trial progress:', err);
      showSnackbar({
        message: getResetProgressErrorMessage(err),
        variant: 'error',
      });
    } finally {
      setIsResetting(false);
    }
  }, [isResetting, onTrialProgressReset, showSnackbar]);

  return { setDialogRef, openDialog, closeDialog, confirmReset, isResetting };
}

export interface ProfilePageProps {
  onClose?: () => void;
  onTrialProgressReset?: () => void;
  devToolsEnabled?: boolean;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  onClose,
  onTrialProgressReset,
  devToolsEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_TRIAL_DEV_TOOLS === 'true',
}) => {
  const { student, token, role, logout } = useAuth();
  const [selectedStaffRole, setSelectedStaffRole] = useState<'headCounsellor' | 'assignedTeacher' | null>(null);
  const handleCloseStaffContact = useCallback(() => setSelectedStaffRole(null), []);
  const { setLogoutDialogRef, openDialog, closeDialog, confirmLogout } = useLogoutDialog(logout);
  const {
    setDialogRef: setResetDialogRef,
    openDialog: openResetDialog,
    closeDialog: closeResetDialog,
    confirmReset,
    isResetting,
  } = useResetProgressDialog(onTrialProgressReset);

  const normalizedRole = role?.trim().toUpperCase();
  const isStudentProfile = !normalizedRole || normalizedRole === 'STUDENT';
  const showDevTools = (import.meta.env.DEV || import.meta.env.VITE_ENABLE_TRIAL_DEV_TOOLS === 'true') && devToolsEnabled && isStudentProfile;
  const { profile, staffUserProfile } = useProfileData(student?.studentNumber, token, Boolean(student), isStudentProfile);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || selectedStaffRole !== null) return;
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, selectedStaffRole]);

  if (!student) return null;

  const displayName = isStudentProfile ? (profile?.fullName || student.fullName) : (staffUserProfile?.name || student.fullName);
  const firstLetter = getProfileAvatarInitial(displayName);
  const infoRows = isStudentProfile
    ? buildStudentInfoRows(student, profile, firstLetter, setSelectedStaffRole)
    : buildStaffInfoRows(student, staffUserProfile, firstLetter);
  const selectedContact =
    selectedStaffRole === 'headCounsellor' ? profile?.headCounsellor
      : selectedStaffRole === 'assignedTeacher' ? profile?.assignedTeacher : null;

  const pageContent = (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="个人信息"
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 28 }}
      transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
      className="fixed inset-0 z-50 bg-[var(--md-sys-color-surface)] flex flex-col justify-between overflow-hidden overscroll-contain"
    >
      <header
        className="shrink-0 w-full bg-[var(--md-sys-color-surface)]"
        style={{ paddingTop: 'var(--md-sys-safe-area-top)' }}
      >
        <div className="w-full px-4 sm:px-8 py-2.5 flex items-center gap-1 sm:gap-2">
          <md-icon-button onClick={onClose} aria-label="返回">
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
          <h2 className="text-sm sm:text-base font-bold text-[var(--md-sys-color-on-surface)] truncate leading-tight">
            个人信息
          </h2>
        </div>
      </header>

      <main className="flex-1 w-full overflow-y-auto overscroll-contain flex justify-center">
        <div
          className="w-full max-w-md p-4 sm:p-5 space-y-4"
          style={{ paddingBottom: 'calc(2rem + var(--md-sys-safe-area-bottom))' }}
        >
          <div className="flex flex-col gap-[2px]">
            {infoRows.map((row, index) => (
              <ProfileInfoRowItem key={row.id} row={row} index={index} total={infoRows.length} />
            ))}
          </div>
          <StaffContactDialog
            open={selectedStaffRole !== null}
            title={selectedStaffRole === 'headCounsellor' ? '主任辅导员' : '负责教师'}
            contact={selectedContact}
            onClose={handleCloseStaffContact}
          />
          <PrivacyStatementCard />
          {showDevTools && <DevToolsCard onOpenResetDialog={openResetDialog} />}
          <div className="pt-2 pb-6">
            <DestructiveButton label="退出登录" icon="logout" className="w-full h-12 text-sm" onClick={openDialog} />
          </div>
          {showDevTools && (
            <ResetProgressConfirmationDialog
              dialogRefCallback={setResetDialogRef}
              isSubmitting={isResetting}
              onCancel={closeResetDialog}
              onConfirm={confirmReset}
            />
          )}
          <LogoutConfirmationDialog
            dialogRefCallback={setLogoutDialogRef}
            isStudentProfile={isStudentProfile}
            onCancel={closeDialog}
            onConfirm={confirmLogout}
          />
        </div>
      </main>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(pageContent, document.body) : pageContent;
};
