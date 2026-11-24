import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignStudentsToTeacher,
  fetchTeachers,
  invalidateTeacherAssignmentQueries,
  TeacherSummaryDto,
} from '../../api/teachers';
import { ApiError } from '../../api/client';
import { Student } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { AvatarBadge } from '../common/AvatarBadge';
import { getGroupedItemCornerRadius } from '../common/GroupedInfoList';
import { PrimaryButton, SecondaryButton } from '../common/Buttons';
import { GenericDialog } from '../common/GenericDialog';

export type AssignTeacherTargetStudent = Pick<
  Student,
  'id' | 'name' | 'studentNumber' | 'assignedTeacherId' | 'assignedTeacherName' | 'assignedTeacherEmployeeNumber'
>;

interface AssignTeacherBottomSheetProps {
  student: AssignTeacherTargetStudent;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AssignTeacherBottomSheet({
  student,
  onClose,
  onSuccess,
}: AssignTeacherBottomSheetProps) {
  const { session } = useAuth();
  const { showSnackbar } = useSnackbar();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [selectedTeacherId, setSelectedTeacherId] = React.useState<number | null>(null);
  const [isConfirmReassignOpen, setIsConfirmReassignOpen] = React.useState(false);
  const submitLockRef = React.useRef(false);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    data: teachers = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<TeacherSummaryDto[]>({
    queryKey: ['/api/teachers', 'ACTIVE', session?.token],
    queryFn: () => fetchTeachers(session?.token, { status: 'ACTIVE' }),
  });

  const activeTeachers = React.useMemo(
    () => teachers.filter((t) => t.status === 'ACTIVE'),
    [teachers]
  );

  const filteredTeachers = React.useMemo(() => {
    if (!debouncedQuery) return activeTeachers;
    return activeTeachers.filter((t) => {
      const nameMatch = t.name.toLowerCase().includes(debouncedQuery);
      const empMatch = (t.employeeNumber || '').toLowerCase().includes(debouncedQuery);
      const collegeMatch = (t.collegeName || '').toLowerCase().includes(debouncedQuery);
      return nameMatch || empMatch || collegeMatch;
    });
  }, [activeTeachers, debouncedQuery]);

  const selectedTeacher = React.useMemo(
    () => activeTeachers.find((t) => t.id === selectedTeacherId) ?? null,
    [activeTeachers, selectedTeacherId]
  );

  const assignMutation = useMutation({
    mutationFn: (teacherId: number) =>
      assignStudentsToTeacher(teacherId, [Number(student.id)], session?.token),
    onSuccess: (_res, targetTeacherId) => {
      invalidateTeacherAssignmentQueries(queryClient);
      const targetName =
        activeTeachers.find((t) => t.id === targetTeacherId)?.name || '所选教师';
      showSnackbar({
        message:
          student.assignedTeacherId != null
            ? `已将 ${student.name} 的负责教师更换为 ${targetName}`
            : `已成功为 ${student.name} 分配负责教师 ${targetName}`,
      });
      setIsConfirmReassignOpen(false);
      onSuccess?.();
      onClose();
    },
    onError: (err: unknown) => {
      setIsConfirmReassignOpen(false);
      if (err instanceof ApiError && err.status === 409) {
        invalidateTeacherAssignmentQueries(queryClient);
      }
      showSnackbar({
        message: err instanceof Error ? err.message : '分配负责教师失败，请重试',
      });
    },
    onSettled: () => {
      submitLockRef.current = false;
    },
  });

  const isReassignMode = student.assignedTeacherId != null;

  const triggerAssign = (teacherId: number) => {
    if (submitLockRef.current || assignMutation.isPending) return;
    const numericStudentId = Number(student.id);
    if (!Number.isInteger(numericStudentId) || numericStudentId <= 0) {
      showSnackbar({ message: '学生信息无效，无法分配教师' });
      return;
    }
    submitLockRef.current = true;
    assignMutation.mutate(teacherId);
  };

  const handleSelectTeacher = (teacher: TeacherSummaryDto) => {
    if (teacher.id === student.assignedTeacherId || assignMutation.isPending) return;
    setSelectedTeacherId(teacher.id);
  };

  const handleConfirmClick = () => {
    if (!selectedTeacher || submitLockRef.current || assignMutation.isPending) return;
    if (isReassignMode) {
      setIsConfirmReassignOpen(true);
      return;
    }
    triggerAssign(selectedTeacher.id);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="px-6 pt-4 pb-3 border-b border-[var(--md-sys-color-outline-variant)] flex flex-col gap-3 shrink-0">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
            目标学生：<span className="font-medium text-[var(--md-sys-color-on-surface)]">{student.name}</span>
            {student.studentNumber ? `（${student.studentNumber}）` : ''}
          </div>
          {isReassignMode && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--md-sys-color-tertiary)] shrink-0" />
              当前导师：{student.assignedTeacherName || `#${student.assignedTeacherId}`}
            </span>
          )}
        </div>

        {/* @ts-ignore */}
        <md-outlined-text-field
          class="w-full"
          label="搜索教师"
          placeholder="输入教师姓名、工号或所属学院"
          value={searchInput}
          onInput={(e: React.FormEvent<HTMLElement>) => {
            setSearchInput((e.target as HTMLInputElement).value ?? '');
          }}
        >
          {/* @ts-ignore */}
          <md-icon slot="leading-icon">search</md-icon>
          {/* @ts-ignore */}
        </md-outlined-text-field>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-[var(--md-sys-color-on-surface-variant)]">
            {/* @ts-ignore */}
            <md-circular-progress indeterminate></md-circular-progress>
            <span className="text-[13px]">正在加载教师列表...</span>
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
            <span className="material-symbols-outlined text-[36px] text-[var(--md-sys-color-error)]">
              error_outline
            </span>
            <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
              无法加载教师列表，请检查网络后重试
            </p>
            <SecondaryButton label="重试" icon="refresh" noCollapse onClick={() => refetch()} />
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="p-8 rounded-[20px] bg-[var(--md-sys-color-surface-container-low)] flex flex-col items-center justify-center gap-2 text-center text-[var(--md-sys-color-on-surface-variant)]">
            <span className="material-symbols-outlined text-[36px] opacity-60">person_search</span>
            <p className="text-[14px]">未找到符合条件的已启用教师</p>
          </div>
        ) : (
          <div className="flex flex-col gap-[2px] w-full" role="radiogroup" aria-label="选择负责教师">
            {filteredTeachers.map((teacher, index) => {
              const isCurrentTeacher = teacher.id === student.assignedTeacherId;
              const isSelected = selectedTeacherId === teacher.id;
              const cornerRadius = getGroupedItemCornerRadius(index, filteredTeachers.length);

              return (
                <div
                  key={teacher.id}
                  role="radio"
                  aria-checked={isSelected}
                  aria-disabled={isCurrentTeacher || undefined}
                  tabIndex={isCurrentTeacher ? -1 : 0}
                  onClick={() => handleSelectTeacher(teacher)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectTeacher(teacher);
                    }
                  }}
                  className={`px-4 py-3.5 flex items-center justify-between gap-4 min-h-[56px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--md-sys-color-primary)] ${cornerRadius} ${
                    isCurrentTeacher
                      ? 'opacity-65 cursor-not-allowed bg-[var(--md-sys-color-surface-container-low)]'
                      : isSelected
                        ? 'cursor-pointer bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                        : 'cursor-pointer bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container)]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    {/* @ts-ignore */}
                    <md-radio
                      name="assigned-teacher"
                      aria-hidden="true"
                      tabIndex={-1}
                      checked={isSelected ? true : undefined}
                      disabled={isCurrentTeacher ? true : undefined}
                      style={{ pointerEvents: 'none' }}
                    />
                    <AvatarBadge name={teacher.name} isSelected={isSelected} size="sm" />
                    <div className="flex flex-col min-w-0">
                      <span
                        className={`text-sm font-medium leading-snug truncate ${
                          isSelected
                            ? 'text-[var(--md-sys-color-on-secondary-container)]'
                            : 'text-[var(--md-sys-color-on-surface)]'
                        }`}
                      >
                        {teacher.name}
                      </span>
                      <span
                        className={`text-xs mt-0.5 truncate font-normal ${
                          isSelected
                            ? 'text-[var(--md-sys-color-on-secondary-container)]/80'
                            : 'text-[var(--md-sys-color-on-surface-variant)]'
                        }`}
                      >
                        {teacher.employeeNumber || `EMP-${teacher.id}`} · {teacher.collegeName || '未分配学院'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                    {isCurrentTeacher && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                        当前负责
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface-variant)]">
                      {teacher.assignedStudentCount} 名负责学生
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-6 py-4 border-t border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] flex items-center justify-between flex-wrap gap-3 shrink-0">
        <span className="text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
          {selectedTeacher
            ? `已选择：${selectedTeacher.name}${selectedTeacher.employeeNumber ? ` (${selectedTeacher.employeeNumber})` : ''}`
            : '请选择一名已启用的教师'}
        </span>
        <div className="flex items-center gap-2">
          <SecondaryButton label="取消" noCollapse onClick={onClose} disabled={assignMutation.isPending} />
          <PrimaryButton
            label={isReassignMode ? '确认更换' : '确认分配'}
            icon="check"
            noCollapse
            disabled={!selectedTeacher || assignMutation.isPending}
            onClick={handleConfirmClick}
          />
        </div>
      </div>

      <GenericDialog
        open={isConfirmReassignOpen && !!selectedTeacher}
        onClose={() => {
          if (!assignMutation.isPending) setIsConfirmReassignOpen(false);
        }}
        title="更换负责教师确认"
        isLoading={assignMutation.isPending}
        actions={
          <>
            <SecondaryButton
              label="返回修改"
              noCollapse
              onClick={() => {
                if (!assignMutation.isPending) setIsConfirmReassignOpen(false);
              }}
              disabled={assignMutation.isPending}
            />
            <PrimaryButton
              label="确认更换教师"
              noCollapse
              disabled={assignMutation.isPending}
              onClick={() => {
                if (selectedTeacher) {
                  triggerAssign(selectedTeacher.id);
                }
              }}
            />
          </>
        }
      >
        <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
          学生 <strong className="text-[var(--md-sys-color-on-surface)]">{student.name}</strong> 当前由{' '}
          <strong className="text-[var(--md-sys-color-on-surface)]">
            {student.assignedTeacherName || `#${student.assignedTeacherId}`}
          </strong>{' '}
          负责，确定更换为 <strong className="text-[var(--md-sys-color-on-surface)]">{selectedTeacher?.name}</strong> 吗？
        </p>
      </GenericDialog>
    </div>
  );
}
