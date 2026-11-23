import { describe, it, expect } from 'vitest';
import {
  buildStaffContactItems,
  formatStaffContact,
  normalizeStaffContact,
  UNASSIGNED_STAFF_LABEL,
} from './staffContact';

describe('staffContact utilities', () => {
  it('exposes the unassigned display constant', () => {
    expect(UNASSIGNED_STAFF_LABEL).toBe('暂未分配');
  });

  it('formatStaffContact returns 暂未分配 for null, undefined, or blank name', () => {
    expect(formatStaffContact(null)).toBe('暂未分配');
    expect(formatStaffContact(undefined)).toBe('暂未分配');
    expect(formatStaffContact({ name: '   ', phone: '13800138003', email: 'a@b.cn' })).toBe('暂未分配');
  });

  it('formatStaffContact returns only the trimmed name without inline phone or email', () => {
    expect(
      formatStaffContact({
        name: ' 王主任 ',
        phone: '13800138003',
        email: 'wang_head@univ.edu.cn',
      })
    ).toBe('王主任');

    expect(
      formatStaffContact({
        name: ' 艾米丽·沃森 ',
        phone: null,
        email: 'emily@univ.edu.cn',
      })
    ).toBe('艾米丽·沃森');
  });

  it('normalizeStaffContact trims fields and converts empty contact values to null', () => {
    expect(normalizeStaffContact(null)).toBeNull();
    expect(normalizeStaffContact({ name: '  ', phone: '13800138003' })).toBeNull();
    expect(
      normalizeStaffContact({
        name: ' 王主任 ',
        phone: ' 13800138003 ',
        email: ' wang_head@univ.edu.cn ',
      })
    ).toEqual({
      name: '王主任',
      phone: '13800138003',
      email: 'wang_head@univ.edu.cn',
    });
    expect(
      normalizeStaffContact({
        name: '艾米丽·沃森',
        phone: '   ',
        email: '   ',
      })
    ).toEqual({
      name: '艾米丽·沃森',
      phone: null,
      email: null,
    });
  });

  it('buildStaffContactItems returns copyable rows and disables copy for empty fields', () => {
    expect(
      buildStaffContactItems({
        name: '王主任',
        phone: '13800138003',
        email: null,
      })
    ).toEqual([
      { id: 'name', icon: 'badge', label: '姓名', value: '王主任', copyable: true },
      { id: 'phone', icon: 'call', label: '手机号码', value: '13800138003', copyable: true },
      { id: 'email', icon: 'mail', label: '电子邮箱', value: null, copyable: false },
    ]);
  });
});
