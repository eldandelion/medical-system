import type { Role } from '../contexts/AuthContext';
import {
  DEFAULT_HELP_LOCALE,
  isArticleVisibleForRole,
  type HelpIndexEntry,
  type HelpLocale,
} from './schema';

const CJK_CHAR_REGEX = /[\u4e00-\u9fff]/;

function scoreSingleEntry(entry: HelpIndexEntry, tokens: string[], currentTab: string): number {
  const titleLower = entry.title.toLowerCase();
  const summaryLower = entry.summary.toLowerCase();
  const headingsLower = entry.headings.map((h) => h.toLowerCase());
  const keywordsLower = entry.keywords.map((k) => k.toLowerCase());
  const searchTextLower = entry.searchText.toLowerCase();

  let score = 0;

  for (const token of tokens) {
    let tokenMatched = false;

    if (titleLower.includes(token)) {
      score += 10;
      if (titleLower.startsWith(token)) {
        score += 6;
      }
      tokenMatched = true;
    }

    if (keywordsLower.some((kw) => kw.includes(token))) {
      score += 8;
      tokenMatched = true;
    }

    if (headingsLower.some((h) => h.includes(token))) {
      score += 5;
      tokenMatched = true;
    }

    if (summaryLower.includes(token)) {
      score += 4;
      tokenMatched = true;
    }

    if (searchTextLower.includes(token)) {
      score += 2;
      tokenMatched = true;
    }

    if (!tokenMatched) {
      return 0;
    }
  }

  if (entry.tabs.some((tab) => tab.toLowerCase() === currentTab.toLowerCase())) {
    score += 3;
  }

  return score;
}

export interface SearchHelpOptions {
  entries: readonly HelpIndexEntry[];
  query: string;
  role: Role;
  currentTab?: string;
  preferredLocale?: HelpLocale;
  includeAllRoles?: boolean;
  preferQueryLocale?: boolean;
  limit?: number;
}

/**
 * Searches role-visible help entries across both English and Chinese translations,
 * returning at most one deduplicated article entry per guide `id`.
 */
export function searchHelpEntries({
  entries,
  query,
  role,
  currentTab = 'Dashboard',
  preferredLocale = DEFAULT_HELP_LOCALE,
  includeAllRoles = false,
  preferQueryLocale = false,
  limit,
}: SearchHelpOptions): HelpIndexEntry[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return [];
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [];
  }

  const allowAllRoles = role === 'admin' && includeAllRoles;
  const byId = new Map<string, Partial<Record<HelpLocale, HelpIndexEntry>>>();

  for (const entry of entries) {
    if (!allowAllRoles && !isArticleVisibleForRole(entry.roles, role)) {
      continue;
    }
    const existing = byId.get(entry.id) ?? {};
    existing[entry.locale] = entry;
    byId.set(entry.id, existing);
  }

  const hasCjkQuery = CJK_CHAR_REGEX.test(query);
  const scored: { entry: HelpIndexEntry; score: number }[] = [];

  for (const variants of byId.values()) {
    const enEntry = variants.en;
    const zhEntry = variants['zh-CN'];

    const enScore = enEntry ? scoreSingleEntry(enEntry, tokens, currentTab) : 0;
    const zhScore = zhEntry ? scoreSingleEntry(zhEntry, tokens, currentTab) : 0;
    const bestScore = Math.max(enScore, zhScore);

    if (bestScore <= 0) {
      continue;
    }

    let selected: HelpIndexEntry | undefined;
    if (preferQueryLocale) {
      if (hasCjkQuery) {
        selected = zhEntry ?? enEntry;
      } else if (zhScore > enScore && zhEntry) {
        selected = zhEntry;
      } else {
        selected = variants[preferredLocale] ?? enEntry ?? zhEntry;
      }
    } else {
      selected = variants[preferredLocale] ?? enEntry ?? zhEntry;
    }

    if (selected) {
      scored.push({ entry: selected, score: bestScore });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.entry.priority ?? 0) - (a.entry.priority ?? 0);
  });

  const mapped = scored.map((item) => item.entry);
  return typeof limit === 'number' && limit > 0 ? mapped.slice(0, limit) : mapped;
}
