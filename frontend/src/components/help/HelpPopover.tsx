import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Role } from '../../contexts/AuthContext';
import { useHelp } from '../../contexts/HelpContext';
import { useHelpDocs } from '../../hooks/useHelpDocs';
import {
  HELP_CATEGORY_LABELS_BY_LOCALE,
  type HelpIndexEntry,
  type HelpLocale,
  type HelpUIStrings,
} from '../../docs/schema';
import { HelpArticleView } from './HelpArticleView';
import { HelpSearchField } from './HelpSearchField';

interface HelpToolbarProps {
  locale: HelpLocale;
  onLocaleChange: (locale: HelpLocale) => void;
  role: Role;
  showScopeSwitch: boolean;
  showAllRolesForAdmin: boolean;
  onShowAllRolesChange: (showAll: boolean) => void;
  strings: HelpUIStrings;
}

export function HelpToolbar({
  locale,
  onLocaleChange,
  role,
  showScopeSwitch,
  showAllRolesForAdmin,
  onShowAllRolesChange,
  strings,
}: HelpToolbarProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-1.5 bg-[var(--md-sys-color-surface-container)]/70 border-b border-[var(--md-sys-color-outline-variant)]/20 text-[12px] shrink-0">
      <div
        role="group"
        aria-label={strings.languageSwitchLabel}
        className="inline-flex items-center gap-1 rounded-full bg-[var(--md-sys-color-surface-container-highest)]/70 p-0.5"
      >
        <button
          type="button"
          aria-pressed={locale === 'en'}
          onClick={() => onLocaleChange('en')}
          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
            locale === 'en'
              ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
              : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-variant)]/50'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          aria-pressed={locale === 'zh-CN'}
          onClick={() => onLocaleChange('zh-CN')}
          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
            locale === 'zh-CN'
              ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
              : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-variant)]/50'
          }`}
        >
          中文
        </button>
      </div>

      {showScopeSwitch && role === 'admin' && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onShowAllRolesChange(false)}
            className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
              !showAllRolesForAdmin
                ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-variant)]/50'
            }`}
          >
            {strings.currentRole}
          </button>
          <button
            type="button"
            onClick={() => onShowAllRolesChange(true)}
            className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
              showAllRolesForAdmin
                ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-variant)]/50'
            }`}
          >
            {strings.allRoles}
          </button>
        </div>
      )}
    </div>
  );
}

interface HelpResourceListProps {
  query: string;
  locale: HelpLocale;
  strings: HelpUIStrings;
  popularArticles: HelpIndexEntry[];
  searchResults: HelpIndexEntry[];
  groupedCategories: { category: string; label: string; articles: HelpIndexEntry[] }[];
  isTabSuggested: (entry: HelpIndexEntry) => boolean;
  onSelectArticle: (id: string) => void;
}

export function HelpResourceList({
  query,
  locale,
  strings,
  popularArticles,
  searchResults,
  groupedCategories,
  isTabSuggested,
  onSelectArticle,
}: HelpResourceListProps) {
  const [showAllBrowse, setShowAllBrowse] = React.useState(false);
  const trimmedQuery = query.trim();
  const categoryLabels = HELP_CATEGORY_LABELS_BY_LOCALE[locale];

  if (trimmedQuery.length > 0) {
    return (
      <div className="px-4 py-3">
        <div className="mb-2 px-1 text-[13px] font-medium text-[var(--md-sys-color-on-surface)]">
          {strings.searchResults(searchResults.length)}
        </div>
        {searchResults.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
            {strings.noSearchResults(trimmedQuery)}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {searchResults.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelectArticle(entry.id)}
                className="flex items-start gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--md-sys-color-surface-variant)]/50 transition-colors"
              >
                <span className="material-symbols-outlined text-[20px] text-[var(--md-sys-color-primary)] shrink-0 mt-0.5">
                  {entry.icon || 'article'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-medium leading-snug text-[var(--md-sys-color-on-surface)]">
                      {entry.title}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-[var(--md-sys-color-on-surface-variant)] line-clamp-2">
                    {entry.summary}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-[var(--md-sys-color-primary)]">
                    {categoryLabels[entry.category]}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="px-4 py-3">
      <div className="mb-2 px-1 text-[14px] font-semibold text-[var(--md-sys-color-on-surface)]">
        {strings.popularResources}
      </div>
      <div className="flex flex-col gap-1">
        {popularArticles.map((entry) => {
          const suggested = isTabSuggested(entry);
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => onSelectArticle(entry.id)}
              className="flex items-center gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--md-sys-color-surface-variant)]/50 transition-colors"
            >
              <span className="material-symbols-outlined text-[20px] text-[var(--md-sys-color-primary)] shrink-0">
                {entry.icon || 'article'}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-normal leading-snug text-[var(--md-sys-color-on-surface)]">
                  {entry.title}
                </div>
                {suggested && (
                  <span className="mt-1 inline-block rounded-full bg-[var(--md-sys-color-secondary-container)] px-2 py-0.5 text-[11px] font-medium text-[var(--md-sys-color-on-secondary-container)]">
                    {strings.suggestedForThisPage}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {groupedCategories.length > 0 && (
        <div className="mt-3 pt-2 border-t border-[var(--md-sys-color-outline-variant)]/25">
          <button
            type="button"
            onClick={() => setShowAllBrowse((prev) => !prev)}
            className="w-full flex items-center justify-between rounded-xl px-2 py-2 text-[13px] font-medium text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-surface-variant)]/40 transition-colors"
          >
            <span>{strings.browseAllGuides}</span>
            <span className="material-symbols-outlined text-[18px]">
              {showAllBrowse ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {showAllBrowse && (
            <div className="mt-1 space-y-3 pb-1">
              {groupedCategories.map((group) => (
                <div key={group.category}>
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                    {group.label}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {group.articles.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onSelectArticle(entry.id)}
                        className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[13px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-variant)]/45 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                          {entry.icon || 'article'}
                        </span>
                        <span className="truncate">{entry.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function HelpSearchFooter({
  query,
  onChange,
  strings,
}: {
  query: string;
  onChange: (value: string) => void;
  strings: HelpUIStrings;
}) {
  return (
    <div className="px-4 pt-2 pb-4 border-t border-[var(--md-sys-color-outline-variant)]/20 bg-[var(--md-sys-color-surface-container-high)] shrink-0">
      <div className="rounded-full overflow-hidden bg-[var(--md-sys-color-surface-container-highest)]/70">
        <HelpSearchField
          value={query}
          onChange={onChange}
          placeholder={strings.searchPlaceholder}
          clearLabel={strings.clearSearchLabel}
        />
      </div>
    </div>
  );
}

export function HelpPopover() {
  const {
    mode,
    activeArticleId,
    query,
    locale,
    showAllRolesForAdmin,
    closeHelp,
    openArticle,
    backToHome,
    pinToDrawer,
    setQuery,
    setLocale,
    setShowAllRolesForAdmin,
  } = useHelp();

  const {
    role,
    strings,
    popularArticles,
    searchResults,
    groupedCategories,
    getArticleById,
    isTabSuggested,
  } = useHelpDocs();

  if (mode !== 'popover') {
    return null;
  }

  const activeEntry = getArticleById(activeArticleId);

  return (
    <>
      {/* Click-away backdrop */}
      <div className="fixed inset-0 z-40" onClick={closeHelp} aria-hidden="true" />

      <div
        role="dialog"
        aria-label={strings.helpTitle}
        className="absolute top-12 right-0 w-[400px] max-w-[calc(100vw-24px)] max-h-[min(640px,calc(100vh-88px))] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] rounded-[28px] shadow-2xl border border-[var(--md-sys-color-outline-variant)]/30 z-50 flex flex-col overflow-hidden"
      >
        {/* Popover Header */}
        <div className="flex items-center justify-between px-3 pt-3 pb-2 border-b border-[var(--md-sys-color-outline-variant)]/20 shrink-0 min-h-[52px]">
          {activeEntry ? (
            <>
              <md-icon-button
                aria-label={strings.backLabel}
                title={strings.backLabel}
                onClick={backToHome}
              >
                <md-icon>arrow_back</md-icon>
              </md-icon-button>
              <div className="min-w-0 flex-1 px-1 text-center text-[15px] font-medium truncate">
                {activeEntry.title}
              </div>
              <div className="flex items-center shrink-0">
                <md-icon-button
                  aria-label={strings.pinToSideLabel}
                  title={strings.pinToSideLabel}
                  onClick={pinToDrawer}
                >
                  <md-icon>dock_to_right</md-icon>
                </md-icon-button>
                <md-icon-button
                  aria-label={strings.closeHelpLabel}
                  title={strings.closeTitle}
                  onClick={closeHelp}
                >
                  <md-icon>close</md-icon>
                </md-icon-button>
              </div>
            </>
          ) : (
            <>
              <div className="w-10 shrink-0" />
              <div className="flex-1 text-center text-[20px] font-normal text-[var(--md-sys-color-on-surface)]">
                {strings.helpTitle}
              </div>
              <md-icon-button
                aria-label={strings.closeHelpLabel}
                title={strings.closeTitle}
                onClick={closeHelp}
              >
                <md-icon>close</md-icon>
              </md-icon-button>
            </>
          )}
        </div>

        {/* Language & optional Admin scope switch */}
        <HelpToolbar
          locale={locale}
          onLocaleChange={setLocale}
          role={role}
          showScopeSwitch={!activeEntry}
          showAllRolesForAdmin={showAllRolesForAdmin}
          onShowAllRolesChange={setShowAllRolesForAdmin}
          strings={strings}
        />

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          <AnimatePresence mode="wait" initial={false}>
            {activeEntry ? (
              <motion.div
                key={`article-${activeEntry.id}-${locale}`}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.15 }}
              >
                <HelpArticleView
                  articleId={activeEntry.id}
                  onSelectArticle={openArticle}
                  onActionComplete={closeHelp}
                />
              </motion.div>
            ) : (
              <motion.div
                key={`help-home-${locale}`}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.15 }}
              >
                <HelpResourceList
                  query={query}
                  locale={locale}
                  strings={strings}
                  popularArticles={popularArticles}
                  searchResults={searchResults}
                  groupedCategories={groupedCategories}
                  isTabSuggested={isTabSuggested}
                  onSelectArticle={openArticle}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom-docked Search Bar matching Google Help Popover */}
        {!activeEntry && (
          <HelpSearchFooter query={query} onChange={setQuery} strings={strings} />
        )}
      </div>
    </>
  );
}
