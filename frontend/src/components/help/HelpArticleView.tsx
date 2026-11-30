import * as React from 'react';
import { loadHelpArticle } from '../../docs/loader';
import {
  HELP_CATEGORY_ICONS,
  type HelpArticleModule,
} from '../../docs/schema';
import { useHelp } from '../../contexts/HelpContext';
import { useHelpDocs } from '../../hooks/useHelpDocs';
import { HastRenderer } from './HastRenderer';

export interface HelpArticleViewProps {
  articleId: string;
  onSelectArticle: (id: string) => void;
  onActionComplete?: () => void;
}

export function HelpArticleView({
  articleId,
  onSelectArticle,
  onActionComplete,
}: HelpArticleViewProps) {
  const { role, locale, strings, categoryLabels, visibleArticles, getArticleById } = useHelpDocs();
  const { showAllRolesForAdmin } = useHelp();

  const entry = getArticleById(articleId);
  const [articleModule, setArticleModule] = React.useState<HelpArticleModule | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!entry) {
      setArticleModule(null);
      setIsLoading(false);
      setLoadError(strings.notAvailableForRole);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);

    loadHelpArticle(entry.slug, locale)
      .then((loaded) => {
        if (!cancelled) {
          setArticleModule(loaded);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : strings.loadErrorFallback);
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [entry, locale, strings.notAvailableForRole, strings.loadErrorFallback]);

  const relatedArticles = React.useMemo(() => {
    if (!entry) return [];
    return visibleArticles
      .filter((item) => item.id !== entry.id && item.category === entry.category)
      .slice(0, 3);
  }, [entry, visibleArticles]);

  if (!entry) {
    return (
      <div className="p-6 text-center text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
        {loadError ?? strings.articleNotFound}
      </div>
    );
  }

  const categoryIcon = HELP_CATEGORY_ICONS[entry.category] ?? 'article';
  const categoryLabel = categoryLabels[entry.category] ?? entry.category;

  return (
    <div className="px-5 py-4">
      <div className="mb-3">
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary-container)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--md-sys-color-on-primary-container)]">
          <span className="material-symbols-outlined text-[14px] leading-none">
            {categoryIcon}
          </span>
          <span>{categoryLabel}</span>
        </div>
        <h2 className="text-[18px] font-medium leading-snug text-[var(--md-sys-color-on-surface)]">
          {entry.title}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
          {entry.summary}
        </p>
      </div>

      <div className="my-3 border-t border-[var(--md-sys-color-outline-variant)]/30" />

      {isLoading ? (
        <div className="flex flex-col items-center justify-center py-10 gap-3 text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
          <md-circular-progress indeterminate />
          <span>{strings.loadingGuide}</span>
        </div>
      ) : loadError || !articleModule ? (
        <div className="rounded-2xl bg-[var(--md-sys-color-error-container)]/50 p-4 text-[13px] text-[var(--md-sys-color-on-error-container)]">
          {loadError || strings.loadErrorFallback}
        </div>
      ) : (
        <HastRenderer
          hast={articleModule.hast}
          role={role}
          locale={locale}
          showAllRolesForAdmin={showAllRolesForAdmin}
          onActionComplete={onActionComplete}
        />
      )}

      {relatedArticles.length > 0 && (
        <div className="mt-6 border-t border-[var(--md-sys-color-outline-variant)]/30 pt-4">
          <div className="mb-2 text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
            {strings.relatedGuides}
          </div>
          <div className="flex flex-col gap-1">
            {relatedArticles.map((related) => (
              <button
                key={related.id}
                type="button"
                onClick={() => onSelectArticle(related.id)}
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-variant)]/50 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px] text-[var(--md-sys-color-primary)] shrink-0">
                  {related.icon || 'article'}
                </span>
                <span className="truncate">{related.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
