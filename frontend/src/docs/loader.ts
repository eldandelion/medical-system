import { DEFAULT_HELP_LOCALE, type HelpArticleModule, type HelpLocale } from './schema';

const articleModules = import.meta.glob<HelpArticleModule>('./articles/*/*.md');
const articleCache = new Map<string, HelpArticleModule>();

export async function loadHelpArticle(
  slug: string,
  locale: HelpLocale = DEFAULT_HELP_LOCALE
): Promise<HelpArticleModule> {
  const cacheKey = `${locale}/${slug}`;
  const cached = articleCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const localizedKey = `./articles/${locale}/${slug}.md`;
  const fallbackKey = `./articles/${DEFAULT_HELP_LOCALE}/${slug}.md`;
  const importer = articleModules[localizedKey] ?? articleModules[fallbackKey];

  if (!importer) {
    throw new Error(`Help article not found for "${locale}/${slug}"`);
  }

  const loaded = await importer();
  articleCache.set(cacheKey, loaded);
  return loaded;
}

export function clearHelpArticleCache(): void {
  articleCache.clear();
}
