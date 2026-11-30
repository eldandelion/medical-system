import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { renderHook, act, cleanup } from '@testing-library/react';
import { AuthContext, type Role } from '../contexts/AuthContext';
import { NavigationProvider, useNavigation } from '../contexts/NavigationContext';
import { HelpProvider, useHelp } from '../contexts/HelpContext';
import { useHelpDocs } from './useHelpDocs';

function createWrapper(initialRole: Role = 'student') {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    const [role] = React.useState<Role>(initialRole);
    return (
      <AuthContext.Provider
        value={{
          session: { role, token: `token-${role}` },
          setRole: () => {},
          loginWithSession: () => {},
        }}
      >
        <NavigationProvider>
          <HelpProvider>{children}</HelpProvider>
        </NavigationProvider>
      </AuthContext.Provider>
    );
  };
}

describe('useHelpDocs hook', () => {
  afterEach(() => {
    cleanup();
    try {
      localStorage.removeItem('app-help-locale');
    } catch {
      // ignore
    }
  });

  it('strictly scopes visible articles per role (preventing cross-role exposure)', () => {
    const { result: studentResult } = renderHook(() => useHelpDocs(), {
      wrapper: createWrapper('student'),
    });
    const studentIds = studentResult.current.visibleArticles.map((a) => a.id);
    expect(studentIds).toContain('getting-started');
    expect(studentIds).toContain('student-assessments');
    expect(studentIds).toContain('student-records-profile');
    expect(studentIds).toContain('referral-lifecycle');
    expect(studentIds).not.toContain('admin-users-essentials');
    expect(studentIds).not.toContain('doctor-schedule-feedback');
    expect(studentIds).not.toContain('trial-admin-triage-staff');
    expect(studentIds).not.toContain('create-referral');

    const { result: doctorResult } = renderHook(() => useHelpDocs(), {
      wrapper: createWrapper('doctor'),
    });
    const doctorIds = doctorResult.current.visibleArticles.map((a) => a.id);
    expect(doctorIds).toContain('doctor-schedule-feedback');
    expect(doctorIds).toContain('getting-started');
    expect(doctorIds).not.toContain('student-assessments');
    expect(doctorIds).not.toContain('admin-users-essentials');
  });

  it('switches visible articles and UI strings cleanly between EN and zh-CN while keeping role scoping', () => {
    const { result } = renderHook(
      () => ({
        docs: useHelpDocs(),
        help: useHelp(),
      }),
      { wrapper: createWrapper('student') }
    );

    expect(result.current.docs.locale).toBe('en');
    expect(result.current.docs.strings.helpTitle).toBe('Help');
    expect(result.current.docs.visibleArticles.every((a) => a.locale === 'en')).toBe(true);

    act(() => {
      result.current.help.setLocale('zh-CN');
    });

    expect(result.current.docs.locale).toBe('zh-CN');
    expect(result.current.docs.strings.helpTitle).toBe('帮助');
    expect(result.current.docs.visibleArticles.every((a) => a.locale === 'zh-CN')).toBe(true);
    expect(result.current.docs.visibleArticles.map((a) => a.id)).not.toContain('admin-users-essentials');
  });

  it('prioritizes articles matching the current active tab in suggestedForPage and popularArticles', () => {
    const { result } = renderHook(
      () => ({
        docs: useHelpDocs(),
        nav: useNavigation(),
      }),
      { wrapper: createWrapper('student') }
    );

    act(() => {
      result.current.nav.setCurrentTab('My Records');
    });

    expect(result.current.docs.suggestedForPage.map((a) => a.id)).toContain('student-records-profile');
    expect(result.current.docs.popularArticles[0].tabs).toContain('My Records');
  });

  it('supports cross-language English and Chinese keyword search cleanly', () => {
    const { result } = renderHook(
      () => ({
        docs: useHelpDocs(),
        help: useHelp(),
      }),
      { wrapper: createWrapper('teacher') }
    );

    act(() => {
      result.current.help.setQuery('PHQ-9');
    });
    expect(result.current.docs.searchResults.map((a) => a.id)).toContain('assessment-catalog-dispatch');

    // Searching Chinese while locale is English still finds the guide in English
    act(() => {
      result.current.help.setQuery('批量导入');
    });
    expect(result.current.docs.searchResults.map((a) => a.id)).toContain('teacher-students-management');
    expect(result.current.docs.searchResults[0].locale).toBe('en');

    // Switching locale to zh-CN returns Chinese article for the same query
    act(() => {
      result.current.help.setLocale('zh-CN');
    });
    expect(result.current.docs.searchResults[0].locale).toBe('zh-CN');
    expect(result.current.docs.searchResults[0].title).toContain('批量导入');
  });

  it('allows showAllRolesForAdmin only when authenticated role is admin', () => {
    const { result: adminHook } = renderHook(
      () => ({
        docs: useHelpDocs(),
        help: useHelp(),
      }),
      { wrapper: createWrapper('admin') }
    );

    const scopedCount = adminHook.current.docs.visibleArticles.length;
    act(() => {
      adminHook.current.help.setShowAllRolesForAdmin(true);
    });
    expect(adminHook.current.docs.visibleArticles.length).toBeGreaterThan(scopedCount);
    expect(adminHook.current.docs.visibleArticles.map((a) => a.id)).toContain('doctor-schedule-feedback');

    const { result: teacherHook } = renderHook(
      () => ({
        docs: useHelpDocs(),
        help: useHelp(),
      }),
      { wrapper: createWrapper('teacher') }
    );
    const teacherScopedCount = teacherHook.current.docs.visibleArticles.length;
    act(() => {
      teacherHook.current.help.setShowAllRolesForAdmin(true);
    });
    expect(teacherHook.current.docs.visibleArticles.length).toBe(teacherScopedCount);
    expect(teacherHook.current.docs.visibleArticles.map((a) => a.id)).not.toContain('doctor-schedule-feedback');
  });
});
