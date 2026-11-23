import { describe, it, expect } from 'vitest';
import { formatStaffContact, UNASSIGNED_STAFF_LABEL } from './staffContact';

describe('formatStaffContact (mobile)', () => {
  it('exposes the unassigned display constant', () => {
    expect(UNASSIGNED_STAFF_LABEL).toBe('暂未分配');
  });

  it('returns 暂未分配 for null, undefined, or blank name', () => {
    expect(formatStaffContact(null)).toBe('暂未分配');
    expect(formatStaffContact(undefined)).toBe('暂未分配');
    expect(formatStaffContact({ name: '  ', phone: '13800138003', email: 'a@b.cn' })).toBe('暂未分配');
  });

  it('prefers trimmed phone over email when phone is non-blank', () => {
    expect(
      formatStaffContact({
        name: ' 王主任 ',
        phone: ' 13800138003 ',
        email: 'wang_head@univ.edu.cn',
      })
    ).toBe('王主任 · 13800138003');
  });

  it('falls back to email when phone is missing or blank', () => {
    expect(
      formatStaffContact({
        name: '艾米丽·沃森',
        phone: null,
        email: 'emily@univ.edu.cn',
      })
    ).toBe('艾米丽·沃森 · emily@univ.edu.cn');

    expect(
      formatStaffContact({
        name: '艾米丽·沃森',
        phone: '  ',
        email: ' emily@univ.edu.cn ',
      })
    ).toBe('艾米丽·沃森 · emily@univ.edu.cn');
  });

  it('returns only the name when neither phone nor email is present', () => {
    expect(formatStaffContact({ name: '张老师', phone: '', email: '   ' })).toBe('张老师');
    expect(formatStaffContact({ name: '张老师' })).toBe('张老师');
  });
});
