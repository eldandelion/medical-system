import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import remarkRehype from 'remark-rehype';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import type { Element as HastElement, Root as HastRoot, RootContent as HastContent } from 'hast';
import type { Plugin } from 'vite';
import {
  DEFAULT_HELP_LOCALE,
  HELP_LOCALES,
  type HelpArticleMeta,
  type HelpCategory,
  type HelpIndexEntry,
  type HelpLocale,
} from './src/docs/schema';

const VIRTUAL_INDEX_ID = 'virtual:help-index';
const RESOLVED_VIRTUAL_INDEX_ID = '\0virtual:help-index';

const VALID_CATEGORIES = new Set<HelpCategory>([
  'getting-started',
  'assessments',
  'referrals',
  'students',
  'staff',
  'admin',
]);

interface MdastNodeLike {
  type: string;
  name?: string;
  value?: string;
  attributes?: Record<string, string | null | undefined>;
  data?: {
    directiveLabel?: boolean;
    hName?: string;
    hProperties?: Record<string, string>;
  };
  children?: MdastNodeLike[];
}

function collectMdastText(node: MdastNodeLike | undefined): string {
  if (!node) return '';
  if (typeof node.value === 'string') return node.value;
  if (!Array.isArray(node.children)) return '';
  return node.children.map((child) => collectMdastText(child)).join('');
}

function remarkHelpDirectives() {
  return (tree: MdastNodeLike) => {
    const walk = (node: MdastNodeLike) => {
      if (!Array.isArray(node.children)) return;

      for (const child of node.children) {
        if (child.type === 'containerDirective' && child.name) {
          if (child.name === 'tip' || child.name === 'warning' || child.name === 'info') {
            let title = '';
            const first = child.children?.[0];
            if (first?.data?.directiveLabel === true) {
              title = collectMdastText(first).trim();
              child.children?.shift();
            }
            child.data = {
              ...(child.data ?? {}),
              hName: 'div',
              hProperties: {
                'data-callout': child.name,
                ...(title ? { 'data-title': title } : {}),
              },
            };
          } else if (child.name === 'for-roles') {
            let roles = String(child.attributes?.roles ?? '');
            const first = child.children?.[0];
            if (first?.data?.directiveLabel === true) {
              roles = collectMdastText(first).trim();
              child.children?.shift();
            }
            const normalizedRoles = roles
              .split(',')
              .map((r) => r.trim().toLowerCase())
              .filter(Boolean)
              .join(',');
            child.data = {
              ...(child.data ?? {}),
              hName: 'div',
              hProperties: {
                'data-roles': normalizedRoles,
              },
            };
          }
        } else if (child.type === 'textDirective' && child.name === 'kbd') {
          child.data = {
            ...(child.data ?? {}),
            hName: 'kbd',
          };
        }

        walk(child);
      }
    };

    walk(tree);
  };
}

const HELP_SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: Array.from(new Set([...(defaultSchema.tagNames ?? []), 'kbd'])),
  protocols: {
    ...(defaultSchema.protocols ?? {}),
    href: Array.from(new Set([...(defaultSchema.protocols?.href ?? []), 'app'])),
  },
  attributes: {
    ...(defaultSchema.attributes ?? {}),
    div: Array.from(
      new Set([
        ...(defaultSchema.attributes?.div ?? []),
        'data-callout',
        'data-title',
        'data-roles',
      ])
    ),
  },
};

const markdownProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkDirective)
  .use(remarkHelpDirectives)
  .use(remarkRehype)
  .use(rehypeSanitize, HELP_SANITIZE_SCHEMA);

function stripPositions(node: HastRoot): HastRoot;
function stripPositions(node: HastContent): HastContent;
function stripPositions(node: HastRoot | HastContent): HastRoot | HastContent {
  if (node.type === 'root') {
    return {
      type: 'root',
      children: node.children.map((child) => stripPositions(child)),
    };
  }
  if (node.type === 'element') {
    const cleaned: HastElement = {
      type: 'element',
      tagName: node.tagName,
      properties: node.properties ?? {},
      children: node.children.map((child) => stripPositions(child)) as HastElement['children'],
    };
    return cleaned;
  }
  if (node.type === 'text') {
    return {
      type: 'text',
      value: node.value,
    };
  }
  return node;
}

function collectHastPlainText(node: HastRoot | HastContent, skipRoleBlocks: boolean): string {
  if (node.type === 'text') {
    return node.value;
  }
  if (node.type === 'element') {
    if (skipRoleBlocks && node.tagName === 'div' && node.properties?.['data-roles']) {
      return '';
    }
    return node.children.map((child) => collectHastPlainText(child, skipRoleBlocks)).join(' ');
  }
  if (node.type === 'root') {
    return node.children.map((child) => collectHastPlainText(child, skipRoleBlocks)).join(' ');
  }
  return '';
}

function extractHeadings(root: HastRoot): string[] {
  const headings: string[] = [];
  const visit = (node: HastRoot | HastContent) => {
    if (node.type === 'element') {
      if (node.tagName === 'h1' || node.tagName === 'h2' || node.tagName === 'h3') {
        const text = collectHastPlainText(node, false).replace(/\s+/g, ' ').trim();
        if (text) {
          headings.push(text);
        }
      }
      for (const child of node.children) {
        visit(child);
      }
    } else if (node.type === 'root') {
      for (const child of node.children) {
        visit(child);
      }
    }
  };
  visit(root);
  return headings;
}

function normalizeStringArray(value: unknown, field: string, filename: string, allowEmpty = false): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`[help-docs] "${filename}" frontmatter field "${field}" must be a string array.`);
  }
  const items = value
    .map((v) => String(v).trim())
    .filter(Boolean);
  if (!allowEmpty && items.length === 0) {
    throw new Error(`[help-docs] "${filename}" frontmatter field "${field}" must not be empty.`);
  }
  return items;
}

function resolveLocaleFromPath(filePath: string): HelpLocale {
  const normalized = filePath.replace(/\\/g, '/');
  for (const locale of HELP_LOCALES) {
    if (normalized.includes(`/${locale}/`)) {
      return locale;
    }
  }
  return DEFAULT_HELP_LOCALE;
}

function validateFrontmatter(
  data: Record<string, unknown>,
  filename: string,
  locale?: HelpLocale
): HelpArticleMeta {
  const id = typeof data.id === 'string' ? data.id.trim() : '';
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const summary = typeof data.summary === 'string' ? data.summary.trim() : '';
  const category = typeof data.category === 'string' ? (data.category.trim() as HelpCategory) : ('' as HelpCategory);

  if (!id) throw new Error(`[help-docs] "${filename}" is missing required frontmatter "id".`);
  if (!title) throw new Error(`[help-docs] "${filename}" is missing required frontmatter "title".`);
  if (!summary) throw new Error(`[help-docs] "${filename}" is missing required frontmatter "summary".`);
  if (!VALID_CATEGORIES.has(category)) {
    throw new Error(`[help-docs] "${filename}" has invalid category "${String(data.category)}".`);
  }

  let roles: HelpArticleMeta['roles'];
  if (data.roles === '*') {
    roles = '*';
  } else {
    roles = normalizeStringArray(data.roles, 'roles', filename, false).map((r) => r.toLowerCase());
  }

  const tabs = data.tabs === undefined ? [] : normalizeStringArray(data.tabs, 'tabs', filename, true);
  const keywords =
    data.keywords === undefined ? [] : normalizeStringArray(data.keywords, 'keywords', filename, true);

  const icon = typeof data.icon === 'string' && data.icon.trim() ? data.icon.trim() : undefined;
  const priority = typeof data.priority === 'number' && Number.isFinite(data.priority) ? data.priority : 0;

  return {
    id,
    title,
    summary,
    category,
    ...(icon ? { icon } : {}),
    ...(locale ? { locale } : {}),
    roles,
    tabs,
    keywords,
    priority,
  };
}

export interface CompiledHelpArticle {
  meta: HelpArticleMeta;
  hast: HastRoot;
  headings: string[];
  searchText: string;
}

export function compileHelpMarkdown(
  rawSource: string,
  filename: string,
  locale?: HelpLocale
): CompiledHelpArticle {
  const parsed = matter(rawSource);
  const meta = validateFrontmatter(parsed.data as Record<string, unknown>, filename, locale);

  const mdast = markdownProcessor.parse(parsed.content);
  const rawHast = markdownProcessor.runSync(mdast) as HastRoot;
  const hast = stripPositions(rawHast);
  const headings = extractHeadings(hast);
  const searchText = collectHastPlainText(hast, meta.roles === '*').replace(/\s+/g, ' ').trim();

  return {
    meta,
    hast,
    headings,
    searchText,
  };
}

function buildHelpIndex(articlesDir: string): HelpIndexEntry[] {
  if (!fs.existsSync(articlesDir)) {
    return [];
  }

  const seenLocaleIds = new Set<string>();
  const entries: HelpIndexEntry[] = [];

  for (const locale of HELP_LOCALES) {
    const localeDir = path.join(articlesDir, locale);
    if (!fs.existsSync(localeDir)) {
      continue;
    }

    const files = fs
      .readdirSync(localeDir)
      .filter((file) => file.endsWith('.md'))
      .sort();

    for (const file of files) {
      const fullPath = path.join(localeDir, file);
      const raw = fs.readFileSync(fullPath, 'utf-8');
      const compiled = compileHelpMarkdown(raw, `${locale}/${file}`, locale);

      const dedupKey = `${locale}:${compiled.meta.id}`;
      if (seenLocaleIds.has(dedupKey)) {
        throw new Error(
          `[help-docs] Duplicate help article id "${compiled.meta.id}" found in "${locale}/${file}".`
        );
      }
      seenLocaleIds.add(dedupKey);

      entries.push({
        ...compiled.meta,
        locale,
        slug: file.slice(0, -'.md'.length),
        headings: compiled.headings,
        searchText: compiled.searchText,
      });
    }
  }

  entries.sort((a, b) => {
    const priorityDiff = (b.priority ?? 0) - (a.priority ?? 0);
    if (priorityDiff !== 0) return priorityDiff;
    if (a.locale !== b.locale) return a.locale.localeCompare(b.locale);
    return a.title.localeCompare(b.title);
  });

  return entries;
}

export function helpDocsPlugin(): Plugin {
  let articlesDir = path.resolve(process.cwd(), 'src/docs/articles');

  const isArticleFile = (filePath: string): boolean => {
    const clean = filePath.split('?')[0].replace(/\\/g, '/');
    return /\/src\/docs\/articles\/(en|zh-CN)\/[^/]+\.md$/.test(clean);
  };

  return {
    name: 'help-docs-plugin',
    enforce: 'pre',
    configResolved(config) {
      articlesDir = path.resolve(config.root, 'src/docs/articles');
    },
    resolveId(id) {
      if (id === VIRTUAL_INDEX_ID) {
        return RESOLVED_VIRTUAL_INDEX_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_INDEX_ID) {
        return null;
      }
      const entries = buildHelpIndex(articlesDir);
      return `export const helpIndex = ${JSON.stringify(entries)};\n`;
    },
    transform(code, id) {
      if (!isArticleFile(id)) {
        return null;
      }
      const cleanId = id.split('?')[0];
      const locale = resolveLocaleFromPath(cleanId);
      const compiled = compileHelpMarkdown(code, `${locale}/${path.basename(cleanId)}`, locale);
      return {
        code: [
          `export const meta = ${JSON.stringify(compiled.meta)};`,
          `export const hast = ${JSON.stringify(compiled.hast)};`,
          `export default { meta, hast };`,
        ].join('\n'),
        map: null,
      };
    },
    configureServer(server) {
      server.watcher.add(articlesDir);
      for (const locale of HELP_LOCALES) {
        server.watcher.add(path.join(articlesDir, locale));
      }
      const handleFileChange = (changedPath: string) => {
        if (!isArticleFile(changedPath)) return;
        const indexMod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_INDEX_ID);
        if (indexMod) {
          server.moduleGraph.invalidateModule(indexMod);
        }
      };
      server.watcher.on('add', (filePath) => {
        if (!isArticleFile(filePath)) return;
        handleFileChange(filePath);
        server.ws.send({ type: 'full-reload' });
      });
      server.watcher.on('unlink', (filePath) => {
        if (!isArticleFile(filePath)) return;
        handleFileChange(filePath);
        server.ws.send({ type: 'full-reload' });
      });
    },
    handleHotUpdate({ file, server }) {
      if (!isArticleFile(file)) {
        return;
      }
      const indexMod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_INDEX_ID);
      if (indexMod) {
        server.moduleGraph.invalidateModule(indexMod);
        return [indexMod];
      }
    },
  };
}
