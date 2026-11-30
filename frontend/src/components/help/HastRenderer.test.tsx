import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { compileHelpMarkdown } from '../../../vite-plugin-help-docs';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { NavigationProvider, useNavigation } from '../../contexts/NavigationContext';
import { GlobalSearchProvider, useGlobalSearch } from '../../contexts/GlobalSearchContext';
import { HastRenderer } from './HastRenderer';
import type { Role } from '../../contexts/AuthContext';

const sampleDoc = compileHelpMarkdown(
  `---
id: renderer-test
title: Renderer Test
summary: Testing AST rendering
category: referrals
roles: "*"
tabs:
  - Dashboard
keywords:
  - test
---

Use shortcut :kbd[⌘K].

:::tip[Helpful Tip]
Always check risk flags.
:::

:::for-roles[admin]
Admin-only reset action is visible here.
:::

:::for-roles[student]
Student-only reminder is visible here.
:::

[Go to Referrals](app://tab/Referral%20Management)

[Open Palette](app://action/open-search)

[Unsafe](javascript:alert(1))

<script>window.__evil = 1;</script>
`,
  'renderer-test.md'
);

function renderWithProviders(
  role: Role,
  showAllRolesForAdmin = false,
  onNavigate?: (tab: string) => void,
  onSearchOpen?: () => void
) {
  function Observers() {
    const { lastEvent } = useNavigation();
    const { isOpen } = useGlobalSearch();
    React.useEffect(() => {
      if (lastEvent && onNavigate) onNavigate(lastEvent.tab);
    }, [lastEvent]);
    React.useEffect(() => {
      if (isOpen && onSearchOpen) onSearchOpen();
    }, [isOpen]);
    return null;
  }

  return render(
    <ThemeProvider>
      <NavigationProvider>
        <GlobalSearchProvider>
          <Observers />
          <HastRenderer
            hast={sampleDoc.hast}
            role={role}
            showAllRolesForAdmin={showAllRolesForAdmin}
          />
        </GlobalSearchProvider>
      </NavigationProvider>
    </ThemeProvider>
  );
}

describe('HastRenderer component', () => {
  afterEach(() => {
    cleanup();
  });

  it('filters :::for-roles blocks according to active role', () => {
    renderWithProviders('student');

    expect(screen.getByText(/Student-only reminder is visible here/)).toBeDefined();
    expect(screen.queryByText(/Admin-only reset action is visible here/)).toBeNull();

    cleanup();
    renderWithProviders('admin');
    expect(screen.getByText(/Admin-only reset action is visible here/)).toBeDefined();
    expect(screen.queryByText(/Student-only reminder is visible here/)).toBeNull();
  });

  it('renders callouts and kbd shortcuts safely without script tags or javascript: hrefs', () => {
    const { container } = renderWithProviders('teacher');

    expect(screen.getByText('Helpful Tip')).toBeDefined();
    expect(screen.getByText('Always check risk flags.')).toBeDefined();
    expect(container.querySelector('kbd')?.textContent).toBe('⌘K');
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
  });

  it('renders interactive app://tab chips only when target tab is allowed for the role', () => {
    const onNavigate = vi.fn();
    const { container: studentContainer } = renderWithProviders('student', false, onNavigate);

    // Referral Management is NOT an allowed tab for students
    const studentChips = Array.from(studentContainer.querySelectorAll('md-assist-chip'));
    expect(studentChips.some((el) => el.getAttribute('label') === 'Go to Referrals')).toBe(false);

    cleanup();
    const { container: teacherContainer } = renderWithProviders('teacher', false, onNavigate);
    const referralChip = Array.from(teacherContainer.querySelectorAll('md-assist-chip')).find(
      (el) => el.getAttribute('label') === 'Go to Referrals'
    );
    expect(referralChip).toBeDefined();
    if (referralChip) {
      fireEvent.click(referralChip);
    }
    expect(onNavigate).toHaveBeenCalledWith('Referral Management');
  });

  it('triggers app://action/open-search chip cleanly', () => {
    const onSearchOpen = vi.fn();
    const { container } = renderWithProviders('student', false, undefined, onSearchOpen);

    const searchChip = Array.from(container.querySelectorAll('md-assist-chip')).find(
      (el) => el.getAttribute('label') === 'Open Palette'
    );
    expect(searchChip).toBeDefined();
    if (searchChip) {
      fireEvent.click(searchChip);
    }
    expect(onSearchOpen).toHaveBeenCalled();
  });
});
