import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchDoctors, DoctorSummaryDto } from '../../api/doctors';
import { useAuth } from '../../contexts/AuthContext';
import { DataTable, ColumnDefinition } from '../common/DataTable';
import { StatusBadge } from '../common/StatusBadge';
import { ACCOUNT_STATUS_LABELS, ACCOUNT_STATUS_TONES } from '../../config/styleConstants';
import { AvatarBadge } from '../common/AvatarBadge';
import { FilterChipSet } from '../common/FilterChip';
import { ExpandableSearchBar } from '../common/ExpandableSearchBar';
import { SecondaryButton } from '../common/Buttons';

interface MedicalStaffManagementViewProps {
  onStaffSelect?: (doctor: DoctorSummaryDto) => void;
  selectedStaffId?: string | number;
  resetToken?: number;
}

interface MedicalStaffListBodyProps {
  isLoading: boolean;
  isError: boolean;
  totalCount: number;
  filteredDoctors: DoctorSummaryDto[];
  onRetry: () => void;
  onStaffSelect?: (doctor: DoctorSummaryDto) => void;
  selectedStaffId?: string | number;
}

const MEDICAL_STAFF_COLUMNS: ColumnDefinition<DoctorSummaryDto>[] = [
  {
    key: 'name',
    label: '医生姓名',
    width: 'w-[34%]',
    overflowVisible: true,
    render: (item, isSelected) => (
      <div className="flex items-center gap-3">
        <AvatarBadge name={item.name} isSelected={isSelected} size="sm" className="uppercase" />
        <div className="flex flex-col min-w-0">
          <span className="text-[14px] font-medium truncate">{item.name}</span>
          <span className="text-[12px] opacity-70 truncate">
            工号: {item.employeeNumber || '未登记'}
          </span>
        </div>
      </div>
    ),
  },
  {
    key: 'departmentName',
    label: '所属科室',
    width: 'w-[28%]',
    render: (item) => (
      <span className="text-[14px] truncate">{item.departmentName || '未分配科室'}</span>
    ),
  },
  {
    key: 'activeReferralCount',
    label: '在办转诊',
    width: 'flex-1',
    render: (item) => (
      <span className="text-[14px] font-medium">{item.activeReferralCount} 例在办转诊</span>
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

function filterDoctors(
  doctors: DoctorSummaryDto[],
  searchQuery: string,
  statusFilter?: string
): DoctorSummaryDto[] {
  const q = searchQuery.trim().toLowerCase();
  return doctors.filter((doctor) => {
    if (statusFilter && ACCOUNT_STATUS_LABELS[doctor.status] !== statusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      doctor.name.toLowerCase().includes(q) ||
      doctor.employeeNumber.toLowerCase().includes(q) ||
      doctor.departmentName.toLowerCase().includes(q) ||
      (doctor.hospitalName ?? '').toLowerCase().includes(q)
    );
  });
}

function MedicalStaffErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
      <span aria-hidden="true" className="material-symbols-outlined text-[40px] text-[var(--md-sys-color-error)]">
        error_outline
      </span>
      <p className="text-[14px] text-[var(--md-sys-color-on-surface-variant)]">
        无法加载医护人员列表，请检查网络或权限后重试
      </p>
      <SecondaryButton label="重试" icon="refresh" noCollapse onClick={onRetry} />
    </div>
  );
}

function MedicalStaffListBody({
  isLoading, isError, totalCount, filteredDoctors, onRetry, onStaffSelect, selectedStaffId,
}: MedicalStaffListBodyProps) {
  if (isLoading && totalCount === 0) {
    return <div className="flex-1 min-h-[200px]" role="status" aria-busy="true" aria-label="正在加载医护人员列表" />;
  }
  if (isError && totalCount === 0) {
    return <MedicalStaffErrorState onRetry={onRetry} />;
  }
  if (filteredDoctors.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center text-[var(--md-sys-color-on-surface-variant)]">
        <span aria-hidden="true" className="material-symbols-outlined text-[40px] opacity-60">engineering</span>
        <p className="text-[14px]">暂无符合条件的医护人员记录</p>
      </div>
    );
  }
  return (
    <DataTable
      columns={MEDICAL_STAFF_COLUMNS}
      data={filteredDoctors}
      onRowClick={onStaffSelect}
      selectedId={selectedStaffId}
      minWidth="560px"
    />
  );
}

export function MedicalStaffManagementView({ onStaffSelect, selectedStaffId, resetToken }: MedicalStaffManagementViewProps) {
  const { session } = useAuth();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [activeFilters, setActiveFilters] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (resetToken) {
      setSearchQuery('');
      setActiveFilters({});
    }
  }, [resetToken]);

  const canViewMedicalStaff = session?.role === 'trial-admin' || session?.role === 'admin';
  const { data: doctors = [], isLoading, isError, refetch } = useQuery<DoctorSummaryDto[]>({
    queryKey: ['/api/doctors', session?.token],
    queryFn: () => fetchDoctors(session?.token),
    enabled: Boolean(session?.token) && canViewMedicalStaff,
  });

  const filteredDoctors = React.useMemo(
    () => filterDoctors(doctors, searchQuery, activeFilters['状态']),
    [doctors, searchQuery, activeFilters]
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
          <ExpandableSearchBar value={searchQuery} onChange={setSearchQuery} placeholder="搜索医生姓名、工号或科室..." />
        </FilterChipSet>
      </div>
      <div className="flex-1 min-h-0 flex flex-col relative">
        <MedicalStaffListBody
          isLoading={isLoading}
          isError={isError}
          totalCount={doctors.length}
          filteredDoctors={filteredDoctors}
          onRetry={() => refetch()}
          onStaffSelect={onStaffSelect}
          selectedStaffId={selectedStaffId}
        />
      </div>
    </div>
  );
}
