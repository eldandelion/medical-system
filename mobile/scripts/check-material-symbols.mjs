#!/usr/bin/env node
/**
 * Drift guard: verifies every literal Material Symbol icon name referenced in
 * mobile/src/ (non-test files) and backend/src/main/resources/assessments/*.json
 * is pinned in mobile/scripts/material-symbols-icons.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(MOBILE_DIR, '..');
const MANIFEST_PATH = path.join(__dirname, 'material-symbols-icons.json');
const MOBILE_SRC = path.join(MOBILE_DIR, 'src');
const BACKEND_ASSESSMENTS = path.join(
  REPO_ROOT,
  'backend',
  'src',
  'main',
  'resources',
  'assessments',
);

const ICON_NAME_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const NON_ICON_TOKENS = new Set([
  'active',
  'aria',
  'auto',
  'button',
  'center',
  'class',
  'default',
  'disabled',
  'empty',
  'false',
  'filled',
  'icon',
  'inherit',
  'left',
  'medium',
  'none',
  'normal',
  'null',
  'outlined',
  'primary',
  'right',
  'secondary',
  'slot',
  'small',
  'span',
  'static',
  'string',
  'tertiary',
  'true',
  'undefined',
]);

function walkFiles(dir, predicate, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, results);
    } else if (predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

function addCandidate(set, raw, source) {
  const value = raw.trim();
  if (!value || !ICON_NAME_RE.test(value) || NON_ICON_TOKENS.has(value)) return;
  if (!set.has(value)) set.set(value, new Set());
  set.get(value).add(source);
}

function scanMobileFile(filePath, found) {
  const rel = path.relative(REPO_ROOT, filePath);
  const content = fs.readFileSync(filePath, 'utf8');

  // <md-icon ...>icon_name</md-icon>
  for (const m of content.matchAll(/<md-icon\b[^>]*>\s*([a-z][a-z0-9_]*)\s*<\/md-icon>/g)) {
    addCandidate(found, m[1], rel);
  }
  // <span ...className="...material-symbols-outlined..."...>icon_name</span>
  for (const m of content.matchAll(
    /<span\b[^>]*material-symbols-outlined[^>]*>\s*([a-z][a-z0-9_]*)\s*<\/span>/g,
  )) {
    addCandidate(found, m[1], rel);
  }
  // icon: 'icon_name' or icon="icon_name"
  for (const m of content.matchAll(/\bicon\s*[:=]\s*['"]([a-z][a-z0-9_]*)['"]/g)) {
    addCandidate(found, m[1], rel);
  }
  // iconName: 'icon_name' or iconName="icon_name"
  for (const m of content.matchAll(/\biconName\s*[:=]\s*['"]([a-z][a-z0-9_]*)['"]/g)) {
    addCandidate(found, m[1], rel);
  }
}

function scanBackendJson(filePath, found) {
  const rel = path.relative(REPO_ROOT, filePath);
  const content = fs.readFileSync(filePath, 'utf8');
  for (const m of content.matchAll(/"icon"\s*:\s*"([a-z][a-z0-9_]*)"/g)) {
    addCandidate(found, m[1], rel);
  }
}

const manifest = new Set(JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')));
const found = new Map();

const mobileFiles = walkFiles(
  MOBILE_SRC,
  (f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f),
);
for (const file of mobileFiles) scanMobileFile(file, found);

const jsonFiles = walkFiles(BACKEND_ASSESSMENTS, (f) => f.endsWith('.json'));
for (const file of jsonFiles) scanBackendJson(file, found);

const missing = [];
for (const [name, sources] of found.entries()) {
  if (!manifest.has(name)) {
    missing.push({ name, sources: [...sources].sort() });
  }
}

if (missing.length > 0) {
  missing.sort((a, b) => a.name.localeCompare(b.name));
  console.error(
    `ERROR: ${missing.length} Material Symbol icon(s) used in source are missing from scripts/material-symbols-icons.json:`,
  );
  for (const item of missing) {
    console.error(`  - ${item.name} (${item.sources.join(', ')})`);
  }
  console.error('\nAdd them to scripts/material-symbols-icons.json and run `npm run fonts:subset`.');
  process.exit(1);
}

console.log(
  `OK: ${found.size} literal icon(s) verified against ${manifest.size} pinned icon(s) in manifest.`,
);
