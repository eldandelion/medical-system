import * as React from 'react';
import { DoctorSummaryDto } from '../../api/doctors';
import { useDetails } from '../../contexts/DetailsContext';
import { ACCOUNT_STATUS_LABELS, ACCOUNT_STATUS_TONES } from '../../config/styleConstants';
import { ScrollableDetailsLayout, DetailsSection } from '../common/DetailsPanel';
import { GroupedInfoList } from '../common/GroupedInfoList';

interface MedicalStaffDetailsViewProps {
  doctor: DoctorSummaryDto;
}

function buildMedicalStaffInfoItems(doctor: DoctorSummaryDto) {
  return [
    {
      label: '工号',
      value: doctor.employeeNumber || undefined,
      icon: 'badge',
      copyable: Boolean(doctor.employeeNumber),
    },
    {
      label: '所属医院',
      value: doctor.hospitalName || undefined,
      icon: 'local_hospital',
    },
    {
      label: '所属科室',
      value: doctor.departmentName || undefined,
      icon: 'medical_services',
    },
    {
      label: '在办转诊',
      value: `${doctor.activeReferralCount} 例`,
      icon: 'assignment_turned_in',
    },
    {
      label: '联系电话',
      value: doctor.phone || undefined,
      icon: 'call',
      copyable: Boolean(doctor.phone),
    },
    {
      label: '电子邮箱',
      value: doctor.email || undefined,
      icon: 'mail',
      copyable: Boolean(doctor.email),
    },
  ];
}

function buildDoctorHeaderOverride(doctor: DoctorSummaryDto, headerSubtitle: string) {
  const statusTone = ACCOUNT_STATUS_TONES[doctor.status] || ACCOUNT_STATUS_TONES.ACTIVE;
  const statusLabel = ACCOUNT_STATUS_LABELS[doctor.status] || doctor.status;
  return {
    avatar: (
      <div className="w-8 h-8 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center text-[14px] font-medium shrink-0 uppercase">
        {doctor.name ? doctor.name.charAt(0) : '?'}
      </div>
    ),
    title: doctor.name,
    subtitle: headerSubtitle,
    badge: (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 whitespace-nowrap ${statusTone.container}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${statusTone.dot}`}></span>
        {statusLabel}
      </span>
    ),
  };
}

export function MedicalStaffDetailsView({ doctor }: MedicalStaffDetailsViewProps) {
  const { setHeaderOverride, setTabsOverride } = useDetails();
  const headerSubtitle = [doctor.employeeNumber, doctor.departmentName].filter(Boolean).join(' • ') || '未登记';

  React.useEffect(() => {
    setTabsOverride?.(null);
    return () => {
      setTabsOverride?.(null);
    };
  }, [setTabsOverride]);

  React.useEffect(() => {
    if (setHeaderOverride && doctor) {
      setHeaderOverride(buildDoctorHeaderOverride(doctor, headerSubtitle));
    }
    return () => {
      setHeaderOverride?.(null);
    };
  }, [setHeaderOverride, doctor, headerSubtitle]);

  return (
    <ScrollableDetailsLayout title={doctor.name} disableTitleOverride={true}>
      <DetailsSection title="机构与联系信息">
        <GroupedInfoList
          fallbackText="未登记"
          items={buildMedicalStaffInfoItems(doctor)}
        />
      </DetailsSection>
    </ScrollableDetailsLayout>
  );
}
