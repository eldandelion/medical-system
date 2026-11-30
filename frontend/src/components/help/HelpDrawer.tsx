import * as React from 'react';
import { useHelp } from '../../contexts/HelpContext';
import { useHelpDocs } from '../../hooks/useHelpDocs';
import { HelpArticleView } from './HelpArticleView';
import { HelpResourceList, HelpSearchFooter, HelpToolbar } from './HelpPopover';

export function HelpDrawer() {
  const {
    mode,
    activeArticleId,
    query,
    locale,
    showAllRolesForAdmin,
    closeHelp,
    openArticle,
    backToHome,
    unpinToPopover,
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

  if (mode !== 'drawer') {
    return null;
  }

  const activeEntry = getArticleById(activeArticleId);

  return (
    <aside
      role="complementary"
      aria-label="Pinned Help"
      className="fixed top-16 right-3 bottom-3 w-[420px] max-w-[calc(100vw-24px)] z-[130] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] rounded-[28px] shadow-2xl border border-[var(--md-sys-color-outline-variant)]/40 flex flex-col overflow-hidden"
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between px-3 pt-3 pb-2 border-b border-[var(--md-sys-color-outline-variant)]/20 shrink-0 min-h-[52px]">
        {activeEntry ? (
          <md-icon-button
            aria-label={strings.backLabel}
            title={strings.backLabel}
            onClick={backToHome}
          >
            <md-icon>arrow_back</md-icon>
          </md-icon-button>
        ) : (
          <div className="w-10 shrink-0 flex items-center justify-center text-[var(--md-sys-color-primary)]">
            <span className="material-symbols-outlined text-[20px]">help</span>
          </div>
        )}

        <div className="min-w-0 flex-1 px-1 text-center text-[16px] font-medium truncate">
          {activeEntry ? activeEntry.title : strings.helpTitle}
        </div>

        <div className="flex items-center shrink-0">
          <md-icon-button
            aria-label={strings.unpinLabel}
            title={strings.unpinLabel}
            onClick={unpinToPopover}
          >
            <md-icon>close_fullscreen</md-icon>
          </md-icon-button>
          <md-icon-button
            aria-label={strings.closeHelpLabel}
            title={strings.closeTitle}
            onClick={closeHelp}
          >
            <md-icon>close</md-icon>
          </md-icon-button>
        </div>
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

      {/* Scrollable Body — keep drawer open after app:// actions so steps stay visible */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
        {activeEntry ? (
          <HelpArticleView
            articleId={activeEntry.id}
            onSelectArticle={openArticle}
          />
        ) : (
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
        )}
      </div>

      {/* Bottom Search Bar */}
      {!activeEntry && (
        <HelpSearchFooter query={query} onChange={setQuery} strings={strings} />
      )}
    </aside>
  );
}
