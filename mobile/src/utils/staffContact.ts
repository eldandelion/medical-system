export interface StaffContactValue {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export const UNASSIGNED_STAFF_LABEL = '暂未分配';

export function formatStaffContact(contact?: StaffContactValue | null): string {
  if (!contact) return UNASSIGNED_STAFF_LABEL;
  const name = contact.name?.trim();
  if (!name) return UNASSIGNED_STAFF_LABEL;

  const phone = contact.phone?.trim();
  if (phone) return `${name} · ${phone}`;

  const email = contact.email?.trim();
  if (email) return `${name} · ${email}`;

  return name;
}
