#!/usr/bin/env bun
/**
 * scripts/docs/validate-docs.ts
 * Documentation validator for VocaMori.
 *
 * Verifies:
 * 1. Required documentation structure exists (AGENTS.md, CLAUDE.md, README.md, docs/README.md, etc.).
 * 2. Every Markdown document in docs/ and AGENTS.md has frontmatter with the required fields.
 * 3. Frontmatter supplies unique IDs. The documentation hub reaches every governed document.
 * 4. Lifecycle status, implementation_state, and evidence_level use valid enum values.
 * 5. depends_on and related_docs reference valid existing Document IDs.
 * 6. Relative links and Markdown heading anchors resolve.
 * 7. JSON Schema contracts (extension-messages.schema.json, preferences.schema.json) parse as valid JSON,
 *    and preferences.schema.json matches ALLOWED_PREFERENCE_KEYS in packages/shared/src/preferences/index.ts.
 * 8. OpenAPI paths and methods match Next.js route files under apps/web/src/app/api/.
 * 9. Acceptance criteria cited in traceability tables resolve to their owning specs.
 * 10. Implementation and test file paths cited across docs/features/** and docs/operations/traceability.md exist on disk.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { buildIndex, type DocIndex } from './index';
import { readApi } from './api';
import { traceabilityPath, workspaceRoot, type Diagnostic } from './repository';

// Workspace scripts use Node types. Bun supplies the Markdown parser at runtime.
declare const Bun: {
  markdown: {
    render(
      source: string,
      callbacks: {
        heading(text: string): string;
        link(text: string, attributes: { href: string }): string;
        image(text: string, attributes: { src: string }): string;
      },
    ): string;
  };
};

const REQUIRED_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'docs/README.md',
  'docs/governance/constitution.md',
  'docs/governance/ai-workflow.md',
  'docs/governance/conflicts.md',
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

// Parse real links (including tables and references) without treating code examples as navigation.
function readNavigation(file: string) {
  const anchors = new Set<string>();
  const links = new Set<string>();
  const source = readFileSync(file, 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  Bun.markdown.render(source, {
    heading(text) {
      // GitHub preserves individual spaces as hyphens and numbers repeated headings.
      const slug = text
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '')
        .replaceAll(' ', '-');
      let anchor = slug;
      for (let suffix = 1; anchors.has(anchor); suffix++) anchor = `${slug}-${suffix}`;
      anchors.add(anchor);
      return text;
    },
    link(text, { href }) {
      links.add(href);
      return text;
    },
    image(text, { src }) {
      links.add(src);
      return text;
    },
  });
  return { anchors, links };
}

export function validateDocs(root: string, index: DocIndex = buildIndex(root)) {
  const diagnostics = [...index.diagnostics, ...readApi(root).diagnostics];
  const report = (code: string, message: string, file: string, line?: number) => {
    diagnostics.push({ code, severity: 'error', file, line, message });
  };

  const governedMarkdownFiles = index.documents.map(({ file }) => resolve(root, file));
  const docsById = new Set(index.documents.map(({ meta }) => meta?.id).filter((id) => typeof id === 'string'));
  for (const file of REQUIRED_FILES) {
    if (!existsSync(resolve(root, file)))
      report('DOC-STRUCTURE-MISSING', 'Required documentation file is missing', file);
  }
  for (const { file, meta, keyLines } of index.documents) {
    if (!meta) continue;
    for (const key of REQUIRED_FRONTMATTER_KEYS) {
      if (!(key in meta)) {
        report('DOC-META-MISSING', `Missing frontmatter field '${key}'`, file, 1);
      } else if (key === 'depends_on' || key === 'related_docs') {
        const references = meta[key];
        if (!Array.isArray(references)) {
          report('DOC-META-VALUE', `'${key}' must be a list of document IDs`, file, keyLines[key]);
        } else {
          for (const id of references) {
            if (!docsById.has(id))
              report('DOC-META-REFERENCE', `${key} references unknown document ID '${id}'`, file, keyLines[key]);
          }
        }
      } else if (typeof meta[key] !== 'string' || !meta[key].trim()) {
        report('DOC-META-VALUE', `'${key}' must be a non-empty value`, file, keyLines[key]);
      }
    }
    if ('description' in meta && (typeof meta.description !== 'string' || !meta.description.trim())) {
      report('DOC-META-VALUE', "'description' must be a non-empty string", file, keyLines.description);
    }
    for (const [key, allowed] of Object.entries({
      status: VALID_STATUS,
      implementation_state: VALID_IMPL_STATE,
      evidence_level: VALID_EVIDENCE,
    })) {
      const value = meta[key];
      if (typeof value === 'string' && !allowed.has(value)) {
        report('DOC-META-VALUE', `Invalid ${key} '${value}'`, file, keyLines[key]);
      }
    }
    if (typeof meta.last_reviewed === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(meta.last_reviewed)) {
      report(
        'DOC-META-VALUE',
        `Invalid last_reviewed date '${meta.last_reviewed}' (expected YYYY-MM-DD)`,
        file,
        keyLines.last_reviewed,
      );
    }
  }

  const markdownFiles = [
    ...governedMarkdownFiles,
    resolve(root, 'README.md'),
    resolve(root, 'CLAUDE.md'),
    resolve(root, 'packages/shared/README.md'),
    resolve(root, 'packages/ui/README.md'),
  ].filter(existsSync);

  const navigation = new Map(markdownFiles.map((file) => [file, readNavigation(file)]));
  const graph = new Map<string, Set<string>>();
  for (const [file, { links }] of navigation) {
    const relPath = relative(root, file);
    const destinations = new Set<string>();
    graph.set(file, destinations);
    for (const link of links) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
      const [url, fragment = ''] = link.split('#', 2);
      let path: string;
      let anchor: string;
      try {
        path = decodeURIComponent(url.split('?')[0]);
        anchor = decodeURIComponent(fragment);
      } catch {
        report('DOC-LINK-ENCODING', `Invalid URL encoding in '${link}'`, relPath);
        continue;
      }
      const target = path ? resolve(dirname(file), path) : file;
      const relTarget = relative(root, target).replaceAll('\\', '/');
      if (!existsSync(target)) {
        if (!GENERATED_BUILD_PATHS.has(relTarget))
          report('DOC-LINK-BROKEN', `Broken relative link '${link}' -> ${relTarget}`, relPath);
        continue;
      }

      if (statSync(target).isDirectory()) {
        // A directory link intentionally exposes its whole collection (features, ADRs, etc.).
        for (const doc of governedMarkdownFiles) {
          if (doc.startsWith(target + sep)) destinations.add(doc);
        }
        continue;
      }
      destinations.add(target);
      const page = navigation.get(target);
      if (anchor && page && !page.anchors.has(anchor)) {
        report('DOC-LINK-ANCHOR', `Missing Markdown heading for '${link}'`, relPath);
      }
    }
  }

  // Set iteration visits newly discovered pages once, even when documents link back to each other.
  const reachable = new Set([resolve(root, 'docs/README.md')]);
  for (const file of reachable) {
    for (const target of graph.get(file) ?? []) reachable.add(target);
  }
  for (const file of governedMarkdownFiles) {
    if (!reachable.has(file)) report('DOC-LINK-UNREACHABLE', 'Unreachable from docs/README.md', relative(root, file));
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
          report(
            'DOC-PREF-KEYS',
            'Could not read shared preference keys from ALLOWED_PREFERENCE_KEYS and DEFAULT_PREFERENCES',
            jsonRel,
          );
        } else {
          const codeKeys = [
            ...[...defaultsMatch[1].matchAll(/^  (\w+):/gm)].map((m) => m[1]),
            ...[...blockMatch[1].matchAll(/"([^"]+)"|'([^']+)'/g)].map((m) => m[1] ?? m[2]),
          ];
          const schemaKeys = Object.keys(parsed.properties || {});
          for (const k of codeKeys) {
            if (!schemaKeys.includes(k)) {
              report('DOC-PREF-MISSING', `Missing key '${k}' from ALLOWED_PREFERENCE_KEYS`, jsonRel);
            }
          }
          for (const k of schemaKeys) {
            if (!codeKeys.includes(k)) {
              report('DOC-PREF-EXTRA', `Extra key '${k}' not in ALLOWED_PREFERENCE_KEYS`, jsonRel);
            }
          }
        }
      }
    } catch (err) {
      report(
        'DOC-CONTRACT-JSON',
        `Could not check contract: ${err instanceof Error ? err.message : String(err)}`,
        jsonRel,
      );
    }
  }

  for (const { file, lines, start } of index.documents) {
    if (file !== traceabilityPath && !/^docs\/features\/.+\/spec\.md$/.test(file)) continue;
    const seen = new Set<string>();
    for (let i = start; i < lines.length; i++) {
      for (const match of lines[i].matchAll(/`((?:apps|packages|supabase|scripts)\/[^`\s*]+)`/g)) {
        const path = match[1].replace(/:\d+(?:-\d+)?$/, '');
        if (!seen.has(path) && !existsSync(resolve(root, path))) {
          report('DOC-REF-MISSING', `Repository path '${path}' does not exist`, file, i + 1);
        }
        seen.add(path);
      }
    }
  }
  return { documentCount: governedMarkdownFiles.length, documentIds: docsById.size, diagnostics };
}

if (import.meta.main) {
  const result = validateDocs(workspaceRoot);
  if (result.diagnostics.length) {
    console.error(`[validate-docs] FAILED with ${result.diagnostics.length} error(s)`);
    for (const { code, file, line, message } of result.diagnostics) {
      console.error(`  - [${code}] ${file ?? ''}${line ? `:${line}` : ''} ${message}`);
    }
    process.exitCode = 1;
  } else {
    console.log(
      `[validate-docs] PASSED: Verified ${result.documentCount} governed Markdown documents (${result.documentIds} unique IDs)`,
    );
  }
}
