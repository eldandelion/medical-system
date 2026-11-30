import * as React from 'react';
import { helpIndex } from 'virtual:help-index';
import { useAuth, type Role } from '../contexts/AuthContext';
import { useNavigation } from '../contexts/NavigationContext';
import { useHelp } from '../contexts/HelpContext';
import {
  HELP_CATEGORY_LABELS_BY_LOCALE,
  HELP_CATEGORY_ORDER,
  HELP_UI_STRINGS,
  isArticleVisibleForRole,
  type HelpCategory,
  type HelpIndexEntry,
} from '../docs/schema';
import { searchHelpEntries } from '../docs/search';

export interface HelpCategoryGroup {
  category: HelpCategory;
  label: string;
  articles: HelpIndexEntry[];
}

export function useHelpDocs() {
  const { session } = useAuth();
  const role: Role = session.role;
  const { currentTab } = useNavigation();
  const { query, locale, showAllRolesForAdmin } = useHelp();

  const includeAllRoles = role === 'admin' && showAllRolesForAdmin;
  const strings = HELP_UI_STRINGS[locale];
  const categoryLabels = HELP_CATEGORY_LABELS_BY_LOCALE[locale];

  const visibleArticles = React.useMemo(() => {
    const localized = helpIndex.filter((entry) => entry.locale === locale);
    const pool = localized.length > 0 ? localized : helpIndex.filter((entry) => entry.locale === 'en');
    if (includeAllRoles) {
      return pool;
    }
    return pool.filter((entry) => isArticleVisibleForRole(entry.roles, role));
  }, [includeAllRoles, locale, role]);

  const suggestedForPage = React.useMemo(() => {
    const normalizedTab = currentTab.toLowerCase();
    return visibleArticles
      .filter((entry) => entry.tabs.some((tab) => tab.toLowerCase() === normalizedTab))
      .slice(0, 3);
  }, [visibleArticles, currentTab]);

  const popularArticles = React.useMemo(() => {
    const pickedIds = new Set<string>();
    const combined: HelpIndexEntry[] = [];

    for (const entry of suggestedForPage) {
      pickedIds.add(entry.id);
      combined.push(entry);
    }

    for (const entry of visibleArticles) {
      if (combined.length >= 5) break;
      if (!pickedIds.has(entry.id)) {
        pickedIds.add(entry.id);
        combined.push(entry);
      }
    }

    return combined;
  }, [suggestedForPage, visibleArticles]);

  const groupedCategories = React.useMemo<HelpCategoryGroup[]>(() => {
    const map = new Map<HelpCategory, HelpIndexEntry[]>();
    for (const entry of visibleArticles) {
      const list = map.get(entry.category) ?? [];
      list.push(entry);
      map.set(entry.category, list);
    }

    const groups: HelpCategoryGroup[] = [];
    for (const category of HELP_CATEGORY_ORDER) {
      const articles = map.get(category);
      if (articles && articles.length > 0) {
        groups.push({
          category,
          label: categoryLabels[category],
          articles,
        });
      }
    }
    return groups;
  }, [visibleArticles, categoryLabels]);

  const searchResults = React.useMemo(
    () =>
      searchHelpEntries({
        entries: helpIndex,
        query,
        role,
        currentTab,
        preferredLocale: locale,
        includeAllRoles,
        preferQueryLocale: false,
      }),
    [query, role, currentTab, locale, includeAllRoles]
  );

  const getArticleById = React.useCallback(
    (id: string | null | undefined): HelpIndexEntry | undefined => {
      if (!id) return undefined;
      return visibleArticles.find((entry) => entry.id === id);
    },
    [visibleArticles]
  );

  const isTabSuggested = React.useCallback(
    (entry: HelpIndexEntry): boolean => {
      const normalizedTab = currentTab.toLowerCase();
      return entry.tabs.some((tab) => tab.toLowerCase() === normalizedTab);
    },
    [currentTab]
  );

  return {
    role,
    locale,
    strings,
    categoryLabels,
    currentTab,
    includeAllRoles,
    visibleArticles,
    suggestedForPage,
    popularArticles,
    groupedCategories,
    searchResults,
    getArticleById,
    isTabSuggested,
  };
}
