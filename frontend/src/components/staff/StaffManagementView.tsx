import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchTeachers, TeacherSummaryDto } from '../../api/teachers';
import { useAuth } from '../../contexts/AuthContext';
import { DataTable, ColumnDefinition } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';
import { ACCOUNT_STATUS_LABELS, ACCOUNT_STATUS_TONES } from '../../config/styleConstants';
import { AvatarBadge } from '../common/AvatarBadge';
import { FilterChipSet } from '../common/FilterChip';
import { ExpandableSearchBar } from '../common/ExpandableSearchBar';
import { SecondaryButton } from '../common/Buttons';

interface StaffManagementViewProps {
  onStaffSelect?: (staff: TeacherSummaryDto) => void;
  selectedStaffId?: string | number;
  resetToken?: number;
}

interface TeacherListBodyProps {
  isLoading: boolean;
  isError: boolean;
  totalCount: number;
  filteredTeachers: TeacherSummaryDto[];
  onRetry: () => void;
  onStaffSelect?: (staff: TeacherSummaryDto) => void;
  selectedStaffId?: string | number;
}

const TEACHER_STAFF_COLUMNS: ColumnDefinition<TeacherSummaryDto>[] = [
  {
    key: 'name',
    label: '教师姓名',
    width: 'w-[34%]',
    overflowVisible: true,
    render: (item, isSelected) => (
      <div className="flex items-center gap-3">
        <AvatarBadge name={item.name} isSelected={isSelected} size="sm" className="uppercase" />
        <div className="flex flex-col min-w-0">
          <span className="text-[14px] font-medium truncate">{item.name}</span>
          <span className="text-[12px] opacity-70 truncate">工号: {item.employeeNumber}</span>
        </div>
      </div>
    ),
  },
  {
    key: 'collegeName',
    label: '所属学院',
    width: 'w-[28%]',
    render: (item) => <span className="text-[14px] truncate">{item.collegeName}</span>,
  },
  {
    key: 'assignedStudentCount',
    label: '负责学生',
    width: 'flex-1',
    render: (item) => (
      <span className="text-[14px] font-medium">{item.assignedStudentCount} 名负责学生</span>
    ),
  },
  {
    key: 'status',
    label: '账号状态',
    width: 'w-[120px]',
    render: (item, isSelected) => {
      const tone = ACCOUNT_STATUS_TONES[item.status] || ACCOUNT_STATUS_TONES.DISABLED;
      return (
        <StatusBadge
          containerClassName={tone.container}
          dotColorClass={tone.dot}
          label={ACCOUNT_STATUS_LABELS[item.status] || item.status}
          isSelected={isSelected}
        />
      );
    },
  },
];

function filterTeachers(
  teachers: TeacherSummaryDto[],
  searchQuery: string,
  statusFilter?: string
): TeacherSummaryDto[] {
  const q = searchQuery.trim().toLowerCase();
  return teachers.filter((teacher) => {
    if (statusFilter && ACCOUNT_STATUS_LABELS[teacher.status] !== statusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      teacher.name.toLowerCase().includes(q) ||
      teacher.employeeNumber.toLowerCase().includes(q) ||
      teacher.collegeName.toLowerCase().includes(q)
    );
  });
}

function TeacherListErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
      <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-[var(--md-sys-color-error)]">
        error_outline
      </span>
      <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
        无法加载教师列表，请检查网络或权限后重试
      </p>
      <SecondaryButton label="重试" icon="refresh" noCollapse onClick={onRetry} />
    </div>
  );
}

function TeacherListBody({
  isLoading, isError, totalCount, filteredTeachers, onRetry, onStaffSelect, selectedStaffId,
}: TeacherListBodyProps) {
  if (isLoading && totalCount === 0) {
    return <div className="flex-1 min-h-[200px]" role="status" aria-busy="true" aria-label="正在加载教师列表" />;
  }
  if (isError && totalCount === 0) {
    return <TeacherListErrorState onRetry={onRetry} />;
  }
  if (filteredTeachers.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center text-[var(--md-sys-color-on-surface-variant)]">
        <span aria-hidden="true" className="material-symbols-outlined text-[40px] opacity-60">engineering</span>
        <p className="text-[14px]">暂无符合条件的教师记录</p>
      </div>
    );
  }
  return (
    <DataTable
      columns={TEACHER_STAFF_COLUMNS}
      data={filteredTeachers}
      onRowClick={onStaffSelect}
      selectedId={selectedStaffId}
      minWidth="560px"
    />
  );
}

export function StaffManagementView({ onStaffSelect, selectedStaffId, resetToken }: StaffManagementViewProps) {
  const { session } = useAuth();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [activeFilters, setActiveFilters] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (resetToken) {
      setSearchQuery('');
      setActiveFilters({});
    }
  }, [resetToken]);

  const { data: teachers = [], isLoading, isError, refetch } = useQuery<TeacherSummaryDto[]>({
    queryKey: ['/api/teachers', session?.token],
    queryFn: () => fetchTeachers(session?.token),
    enabled: Boolean(session?.token) && (session?.role === 'head-councillor' || session?.role === 'admin'),
  });

  const filteredTeachers = React.useMemo(
    () => filterTeachers(teachers, searchQuery, activeFilters['状态']),
    [teachers, searchQuery, activeFilters]
  );

  return (
    <div className="w-full h-full flex flex-col pt-5 overflow-hidden relative">
      <div className="shrink-0 z-30 bg-[var(--md-sys-color-surface)] pb-2 -mt-5 pt-5 px-6 mb-6 flex items-center gap-4">
        <FilterChipSet
          className="flex flex-wrap items-center gap-2 relative z-20"
          chips={[{ label: '状态', options: ['已启用', '待审核', '已禁用'] }]}
          initialFilters={activeFilters}
          onFilterChange={setActiveFilters}
        >
          <ExpandableSearchBar value={searchQuery} onChange={setSearchQuery} placeholder="搜索教师姓名、工号或学院..." />
        </FilterChipSet>
      </div>
      <div className="flex-1 min-h-0 flex flex-col relative">
        <TeacherListBody
          isLoading={isLoading}
          isError={isError}
          totalCount={teachers.length}
          filteredTeachers={filteredTeachers}
          onRetry={() => refetch()}
          onStaffSelect={onStaffSelect}
          selectedStaffId={selectedStaffId}
        />
      </div>
    </div>
  );
}
