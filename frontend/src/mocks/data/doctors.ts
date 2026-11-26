import { DoctorSummaryDto } from '../../api/doctors';
import { FALLBACK_HOSPITALS, FALLBACK_HOSPITAL_DEPARTMENTS } from '../../hooks/useAffiliations';
import { mockAdminUsersDb } from './admin';
import { mockReferralsDb } from './referrals';

interface ReferralWithExtendedData {
  extendedData?: {
    destination?: {
      doctor?: string;
      doctorId?: string | number;
    };
    appointment?: {
      doctorId?: string | number;
    };
  };
}

const EXCLUDED_ACTIVE_REFERRAL_STATUSES = new Set(['CLOSED', 'REJECTED', 'RECALLED', 'ERROR']);

export function getMockDoctorsSummary(params?: {
  keyword?: string;
  status?: string;
  hospitalName?: string;
}): DoctorSummaryDto[] {
  const keyword = params?.keyword?.trim().toLowerCase();
  const status = params?.status;
  const hospitalName = params?.hospitalName;

  return mockAdminUsersDb
    .filter((u) => u.role === 'DOCTOR')
    .filter((u) => (hospitalName ? (u.hospital || '') === hospitalName : true))
    .filter((u) => {
      if (status === 'DELETED') return u.status === 'DELETED';
      if (status) return u.status === status;
      return u.status !== 'DELETED';
    })
    .map((u) => {
      const departmentName = u.departmentOrCollege || '';
      const hospName = u.hospital || null;
      const hospMatch = FALLBACK_HOSPITALS.find((h) => h.name === hospName);
      const deptMatch = FALLBACK_HOSPITAL_DEPARTMENTS.find((d) => d.name === departmentName);
      const activeReferralCount = mockReferralsDb.filter((r) => {
        if (EXCLUDED_ACTIVE_REFERRAL_STATUSES.has(r.status)) {
          return false;
        }
        const ext = (r as ReferralWithExtendedData).extendedData;
        const doctorIdStr = String(u.id);
        return (
          ext?.destination?.doctor === u.name ||
          (ext?.destination?.doctorId != null && String(ext.destination.doctorId) === doctorIdStr) ||
          (ext?.appointment?.doctorId != null && String(ext.appointment.doctorId) === doctorIdStr)
        );
      }).length;

      return {
        id: u.id,
        name: u.name,
        employeeNumber: u.employeeOrStudentId || `DOC-${u.id}`,
        departmentId: deptMatch?.id ?? null,
        departmentName,
        hospitalId: hospMatch?.id ?? null,
        hospitalName: hospName,
        status: u.status,
        phone: u.contactNumber ?? null,
        email: u.email,
        activeReferralCount,
      };
    })
    .filter((doc) => {
      if (!keyword) return true;
      return (
        doc.name.toLowerCase().includes(keyword) ||
        doc.employeeNumber.toLowerCase().includes(keyword) ||
        doc.departmentName.toLowerCase().includes(keyword) ||
        (doc.hospitalName ?? '').toLowerCase().includes(keyword)
      );
    });
}
