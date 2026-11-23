export interface StaffContactValue {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface NormalizedStaffContact {
  name: string;
  phone: string | null;
  email: string | null;
}

export const UNASSIGNED_STAFF_LABEL = '暂未分配';

/** Normalizes optional staff contact fields, returning null when unassigned or nameless. */
export function normalizeStaffContact(
  contact?: StaffContactValue | null
): NormalizedStaffContact | null {
  const cleanName = contact?.name?.trim();
  if (!cleanName) return null;

  const cleanPhone = contact?.phone?.trim() || null;
  const cleanEmail = contact?.email?.trim() || null;

  return {
    name: cleanName,
    phone: cleanPhone,
    email: cleanEmail,
  };
}

/** Formats a summary label for the profile list row (name only, or unassigned). */
export function formatStaffContact(contact?: StaffContactValue | null): string {
  return normalizeStaffContact(contact)?.name ?? UNASSIGNED_STAFF_LABEL;
}

export interface StaffContactDetailItem {
  id: string;
  icon: string;
  label: string;
  value: string | null;
  copyable: boolean;
}

/** Builds copyable detail rows for display inside the staff contact dialog. */
export function buildStaffContactItems(
  contact: NormalizedStaffContact
): StaffContactDetailItem[] {
  return [
    {
      id: 'name',
      icon: 'badge',
      label: '姓名',
      value: contact.name,
      copyable: true,
    },
    {
      id: 'phone',
      icon: 'call',
      label: '手机号码',
      value: contact.phone,
      copyable: Boolean(contact.phone),
    },
    {
      id: 'email',
      icon: 'mail',
      label: '电子邮箱',
      value: contact.email,
      copyable: Boolean(contact.email),
    },
  ];
}
