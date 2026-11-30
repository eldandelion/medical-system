import { describe, it, expect } from 'vitest';
import { helpIndex } from 'virtual:help-index';
import { loadHelpArticle } from './loader';
import { compileHelpMarkdown } from '../../vite-plugin-help-docs';

describe('Help Documentation Index & Markdown Compiler', () => {
  it('loads virtual:help-index with full EN and zh-CN parity and unique per-locale IDs', () => {
    const enEntries = helpIndex.filter((e) => e.locale === 'en');
    const zhEntries = helpIndex.filter((e) => e.locale === 'zh-CN');

    expect(enEntries.length).toBe(11);
    expect(zhEntries.length).toBe(11);
    expect(helpIndex.length).toBe(22);

    const seenKeys = new Set<string>();
    for (const entry of helpIndex) {
      const dedupKey = `${entry.locale}:${entry.id}`;
      expect(entry.id.trim().length).toBeGreaterThan(0);
      expect(seenKeys.has(dedupKey)).toBe(false);
      seenKeys.add(dedupKey);

      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.summary.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(entry.tabs)).toBe(true);
      expect(entry.tabs.length).toBeGreaterThan(0);
      expect(Array.isArray(entry.keywords)).toBe(true);
      expect(entry.searchText.length).toBeGreaterThan(0);
    }

    const enIds = enEntries.map((e) => e.id).sort();
    const zhIds = zhEntries.map((e) => e.id).sort();
    expect(zhIds).toEqual(enIds);
  });

  it('lazily resolves valid sanitized HAST trees for every indexed article locale & slug', async () => {
    for (const entry of helpIndex) {
      const mod = await loadHelpArticle(entry.slug, entry.locale);
      expect(mod.meta.id).toBe(entry.id);
      expect(mod.meta.locale).toBe(entry.locale);
      expect(mod.hast.type).toBe('root');
      expect(Array.isArray(mod.hast.children)).toBe(true);
    }
  });

  it('rejects malformed or missing required frontmatter fields', () => {
    expect(() =>
      compileHelpMarkdown(
        `---
id: broken
summary: Missing title
category: getting-started
roles: "*"
---
Hello`,
        'broken.md'
      )
    ).toThrow(/title/i);

    expect(() =>
      compileHelpMarkdown(
        `---
id: bad-cat
title: Bad Category
summary: Test
category: nonexistent
roles: "*"
---
Hello`,
        'bad-cat.md'
      )
    ).toThrow(/category/i);
  });

  it('neutralizes XSS payloads while preserving custom directives and app:// links', () => {
    const raw = `---
id: sec-test
title: Security Test
summary: Verify sanitizer
category: referrals
roles: "*"
tabs:
  - Dashboard
keywords:
  - test
---

Press :kbd[⌘K]

:::tip[Useful Tip]
Follow [Open Referrals](app://tab/Referral%20Management)
:::

:::for-roles[admin,teacher]
Restricted note for staff.
:::

<script>window.__xss = true;</script>

[Malicious](javascript:alert(1))
`;

    const compiled = compileHelpMarkdown(raw, 'sec-test.md', 'en');
    const serialized = JSON.stringify(compiled.hast);

    expect(serialized).not.toContain('<script');
    expect(serialized).not.toContain('window.__xss');
    expect(serialized).not.toContain('javascript:');
    expect(serialized).toContain('"tagName":"kbd"');
    expect(serialized).toContain('"data-callout":"tip"');
    expect(serialized).toContain('"data-title":"Useful Tip"');
    expect(serialized).toContain('"data-roles":"admin,teacher"');
    expect(serialized).toContain('app://tab/Referral%20Management');
  });
});
