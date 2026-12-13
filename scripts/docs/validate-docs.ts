#!/usr/bin/env bun
/**
 * scripts/docs/validate-docs.ts
 * Zero-dependency AI-first documentation governance & structural validator for Lingora.
 *
 * Verifies:
 * 1. Required documentation structure exists (AGENTS.md, CLAUDE.md, README.md, docs/INDEX.md, etc.).
 * 2. Every Markdown document in docs/ and AGENTS.md has valid YAML frontmatter with required fields.
 * 3. Document IDs are globally unique and registered in docs/INDEX.md.
 * 4. Lifecycle status, implementation_state, and evidence_level use valid enum values.
 * 5. depends_on and related_docs reference valid existing Document IDs.
 * 6. Relative Markdown links resolve to existing files in the repository (allowing build-output directories like apps/ext/dist/).
 * 7. JSON Schema contracts (extension-messages.schema.json, preferences.schema.json) parse as valid JSON,
 *    and preferences.schema.json matches ALLOWED_PREFERENCE_KEYS in packages/shared/src/preferences/index.ts.
 * 8. OpenAPI contract (openapi.yaml) covers all Next.js /api/** route files in apps/web/src/app/api/.
 * 9. Implementation and test file paths cited across docs/features/** and docs/operations/traceability.md exist on disk.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const errors: string[] = [];
const warnings: string[] = [];
type Frontmatter = Record<string, string | string[]>;

const REQUIRED_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'docs/INDEX.md',
  'docs/README.md',
  'docs/STATES.md',
  'docs/constitution.md',
  'docs/product/vision.md',
  'docs/product/glossary.md',
  'docs/product/requirements.md',
  'docs/architecture/overview.md',
  'docs/architecture/data-model.md',
  'docs/architecture/decisions/ADR-000-template.md',
  'docs/standards/coding.md',
  'docs/standards/testing.md',
  'docs/standards/security.md',
  'docs/contracts/README.md',
  'docs/contracts/openapi.yaml',
  'docs/contracts/extension-messages.schema.json',
  'docs/contracts/preferences.schema.json',
  'docs/operations/runbook.md',
  'docs/operations/ai-workflow.md',
  'docs/operations/conflicts.md',
  'docs/operations/traceability.md',
];

const GENERATED_BUILD_PATHS = new Set(['apps/ext/dist']);

const VALID_STATUS = new Set(['draft', 'in-review', 'approved', 'implemented', 'verified', 'superseded']);
const VALID_IMPL_STATE = new Set(['existing', 'partial', 'planned', 'unknown']);
const VALID_EVIDENCE = new Set(['observed', 'inferred', 'proposed']);
const REQUIRED_FRONTMATTER_KEYS = [
  'id',
  'title',
  'type',
  'status',
  'owner',
  'version',
  'last_reviewed',
  'implementation_state',
  'evidence_level',
  'depends_on',
  'related_docs',
];

for (const relPath of REQUIRED_FILES) {
  if (!existsSync(resolve(root, relPath))) {
    errors.push(`Missing required documentation file: ${relPath}`);
  }
}

function collectMarkdownFiles(dir: string, list: string[] = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) collectMarkdownFiles(full, list);
    else if (entry.name.endsWith('.md')) list.push(full);
  }
  return list;
}

function parseFrontmatter(content: string, filePath: string): Frontmatter | null {
  if (!content.startsWith('---\n')) {
    errors.push(`${filePath}: Missing YAML frontmatter opening '---'`);
    return null;
  }
  const endIdx = content.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    errors.push(`${filePath}: Missing YAML frontmatter closing '---'`);
    return null;
  }
  const raw = content.slice(4, endIdx);
  const meta: Frontmatter = {};
  let currentList: string[] | undefined;

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const listMatch = /^\s*-\s+(.+)$/.exec(line);
    if (listMatch && currentList) {
      currentList.push(listMatch[1].trim().replace(/^['"]|['"]$/g, ''));
      continue;
    }
    const kvMatch = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (!kvMatch) {
      errors.push(`${filePath}: Malformed frontmatter line: "${line}"`);
      continue;
    }
    const [, key, rawVal] = kvMatch;
    const val = rawVal.trim();
    if (val === '[]') {
      meta[key] = [];
      currentList = undefined;
    } else if (val === '') {
      currentList = [];
      meta[key] = currentList;
    } else {
      meta[key] = val.replace(/^['"]|['"]$/g, '');
      currentList = undefined;
    }
  }
  return meta;
}

const governedMarkdownFiles = [resolve(root, 'AGENTS.md'), ...collectMarkdownFiles(resolve(root, 'docs'))];

const docsById = new Map<string, string>();
const metaByFile = new Map<string, { meta: Frontmatter; content: string }>();

for (const file of governedMarkdownFiles) {
  const relPath = relative(root, file).replaceAll('\\', '/');
  const content = readFileSync(file, 'utf8');
  const meta = parseFrontmatter(content, relPath);
  if (!meta) continue;
  metaByFile.set(relPath, { meta, content });

  for (const key of REQUIRED_FRONTMATTER_KEYS) {
    if (!(key in meta)) {
      errors.push(`${relPath}: Missing frontmatter field '${key}'`);
    }
  }

  if (typeof meta.id === 'string' && meta.id) {
    if (docsById.has(meta.id)) {
      errors.push(`${relPath}: Duplicate document id '${meta.id}' (already used by ${docsById.get(meta.id)})`);
    } else {
      docsById.set(meta.id, relPath);
    }
  }

  if (meta.status && (typeof meta.status !== 'string' || !VALID_STATUS.has(meta.status))) {
    errors.push(`${relPath}: Invalid status '${meta.status}'`);
  }
  if (
    meta.implementation_state &&
    (typeof meta.implementation_state !== 'string' || !VALID_IMPL_STATE.has(meta.implementation_state))
  ) {
    errors.push(`${relPath}: Invalid implementation_state '${meta.implementation_state}'`);
  }
  if (meta.evidence_level && (typeof meta.evidence_level !== 'string' || !VALID_EVIDENCE.has(meta.evidence_level))) {
    errors.push(`${relPath}: Invalid evidence_level '${meta.evidence_level}'`);
  }
  if (
    meta.last_reviewed &&
    (typeof meta.last_reviewed !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(meta.last_reviewed))
  ) {
    errors.push(`${relPath}: Invalid last_reviewed date '${meta.last_reviewed}' (expected YYYY-MM-DD)`);
  }
}

// Check depends_on and related_docs IDs, and check registration in docs/INDEX.md
const indexContent = existsSync(resolve(root, 'docs/INDEX.md'))
  ? readFileSync(resolve(root, 'docs/INDEX.md'), 'utf8')
  : '';

for (const [relPath, { meta }] of metaByFile.entries()) {
  if (meta.id && !indexContent.includes(`\`${meta.id}\``)) {
    errors.push(`${relPath}: Document ID '${meta.id}' is not registered in docs/INDEX.md`);
  }
  for (const depId of Array.isArray(meta.depends_on) ? meta.depends_on : []) {
    if (!docsById.has(depId)) {
      errors.push(`${relPath}: depends_on references unknown Document ID '${depId}'`);
    }
  }
  for (const relId of Array.isArray(meta.related_docs) ? meta.related_docs : []) {
    if (!docsById.has(relId)) {
      errors.push(`${relPath}: related_docs references unknown Document ID '${relId}'`);
    }
  }
}

// Check relative Markdown links across README.md, CLAUDE.md, AGENTS.md, packages/*/README.md, and docs/**
const allMarkdownToCheckLinks = [
  ...governedMarkdownFiles,
  resolve(root, 'README.md'),
  resolve(root, 'CLAUDE.md'),
  resolve(root, 'packages/shared/README.md'),
  resolve(root, 'packages/ui/README.md'),
];

for (const file of allMarkdownToCheckLinks) {
  if (!existsSync(file)) continue;
  const relPath = relative(root, file).replaceAll('\\', '/');
  const raw = readFileSync(file, 'utf8');
  const stripped = raw.replace(/```[\s\S]*?```/g, '');
  const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
  for (const match of stripped.matchAll(linkRegex)) {
    const rawTarget = match[1].trim();
    if (
      !rawTarget ||
      rawTarget.startsWith('http://') ||
      rawTarget.startsWith('https://') ||
      rawTarget.startsWith('mailto:') ||
      rawTarget.startsWith('#')
    ) {
      continue;
    }
    const [pathPart] = rawTarget.split('#');
    if (!pathPart) continue;
    const resolvedTarget = resolve(dirname(file), pathPart);
    const relTarget = relative(root, resolvedTarget).replaceAll('\\', '/');
    if (!existsSync(resolvedTarget) && !GENERATED_BUILD_PATHS.has(relTarget)) {
      errors.push(`${relPath}: Broken relative link '${rawTarget}' -> ${relTarget}`);
    }
  }
}

// Validate JSON Schema files & verify preferences.schema.json against ALLOWED_PREFERENCE_KEYS
for (const jsonRel of ['docs/contracts/extension-messages.schema.json', 'docs/contracts/preferences.schema.json']) {
  const full = resolve(root, jsonRel);
  if (!existsSync(full)) continue;
  try {
    const parsed = JSON.parse(readFileSync(full, 'utf8'));
    if (jsonRel.endsWith('preferences.schema.json')) {
      const prefSource = readFileSync(resolve(root, 'packages/shared/src/preferences/index.ts'), 'utf8');
      const blockMatch = /ALLOWED_PREFERENCE_KEYS\s*=\s*new Set\(\[([\s\S]*?)\]\)/.exec(prefSource);
      const defaultsMatch = /const DEFAULT_PREFERENCES[^=]*=\s*\{([\s\S]*?)^\};/m.exec(prefSource);
      if (!blockMatch || !defaultsMatch || !blockMatch[1].includes('...Object.keys(DEFAULT_PREFERENCES)')) {
        errors.push('Could not read shared preference keys from ALLOWED_PREFERENCE_KEYS and DEFAULT_PREFERENCES');
      } else {
        const codeKeys = [
          ...[...defaultsMatch[1].matchAll(/^  (\w+):/gm)].map((m) => m[1]),
          ...[...blockMatch[1].matchAll(/"([^"]+)"|'([^']+)'/g)].map((m) => m[1] ?? m[2]),
        ];
        const schemaKeys = Object.keys(parsed.properties || {});
        for (const k of codeKeys) {
          if (!schemaKeys.includes(k)) {
            errors.push(`docs/contracts/preferences.schema.json is missing key '${k}' from ALLOWED_PREFERENCE_KEYS`);
          }
        }
        for (const k of schemaKeys) {
          if (!codeKeys.includes(k)) {
            errors.push(`docs/contracts/preferences.schema.json has extra key '${k}' not in ALLOWED_PREFERENCE_KEYS`);
          }
        }
      }
    }
  } catch (err) {
    errors.push(`${jsonRel}: Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// Validate OpenAPI paths against apps/web/src/app/api/**/route.ts
function collectApiRoutes(dir: string, list: string[] = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) collectApiRoutes(full, list);
    else if (entry.name === 'route.ts') list.push(full);
  }
  return list;
}

const openapiFile = resolve(root, 'docs/contracts/openapi.yaml');
if (existsSync(openapiFile)) {
  const openapiText = readFileSync(openapiFile, 'utf8');
  const apiRoot = resolve(root, 'apps/web/src/app');
  for (const routeFile of collectApiRoutes(resolve(apiRoot, 'api'))) {
    const routePath =
      '/' +
      relative(apiRoot, dirname(routeFile))
        .replaceAll('\\', '/')
        .replace(/\[([^\]]+)\]/g, '{$1}');
    if (!openapiText.includes(`  ${routePath}:`)) {
      errors.push(`docs/contracts/openapi.yaml is missing API route path '${routePath}'`);
    }
  }
}

// Validate implementation & test file paths referenced in docs/operations/traceability.md and docs/features/**/spec.md
const filesToVerifyCodePaths = [
  resolve(root, 'docs/operations/traceability.md'),
  ...collectMarkdownFiles(resolve(root, 'docs/features')).filter((f) => f.endsWith('/spec.md')),
];

for (const docFile of filesToVerifyCodePaths) {
  if (!existsSync(docFile)) continue;
  const relDoc = relative(root, docFile).replaceAll('\\', '/');
  const text = readFileSync(docFile, 'utf8');
  const pathRefs = [...text.matchAll(/`((?:apps|packages|supabase|scripts)\/[^`\s*]+)`/g)].map((m) =>
    m[1].replace(/:\d+(?:-\d+)?$/, ''),
  );
  for (const refPath of new Set(pathRefs)) {
    if (!existsSync(resolve(root, refPath))) {
      errors.push(`${relDoc} references non-existent repository path '${refPath}'`);
    }
  }
}

if (errors.length > 0) {
  console.error(`\n[validate-docs] FAILED with ${errors.length} error(s):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `[validate-docs] PASSED: Verified ${governedMarkdownFiles.length} governed Markdown documents (${docsById.size} unique IDs), relative links, JSON schemas, OpenAPI routes, and implementation/test file paths with 0 errors.`,
);
if (warnings.length > 0) {
  for (const warn of warnings) console.warn(`  [warn] ${warn}`);
}
