declare module 'virtual:help-index' {
  import type { HelpIndexEntry } from '../docs/schema';
  export const helpIndex: HelpIndexEntry[];
}

declare module '*.md' {
  import type { Root } from 'hast';
  import type { HelpArticleMeta, HelpArticleModule } from '../docs/schema';

  export const meta: HelpArticleMeta;
  export const hast: Root;
  const mod: HelpArticleModule;
  export default mod;
}
