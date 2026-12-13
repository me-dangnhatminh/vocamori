import { existsSync, readFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import {
  collectFiles,
  conflictsPath,
  parseFrontmatter,
  requirementsPath,
  traceabilityPath,
  type Diagnostic,
  type Source,
} from './repository';

const idPattern =
  /\b(?:REQ-(?:NFR-)?\d+|BR-[A-Z]+-\d+|AC-\d+-\d+|FEAT-\d+|ADR-\d+|CONFLICT-\d+|DOC-[A-Z]+-\d+|(?:PLAN|TASKS)-\d+)\b/g;

function ids(text: string) {
  const expanded = text.replace(/`?(AC-\d+-)(\d+)`?\s*[–—]\s*`?\1(\d+)`?/g, (range, prefix, first, last) => {
    const length = Number(last) - Number(first) + 1;
    if (length < 1 || length > 100) return range;
    return Array.from({ length }, (_, i) => prefix + String(Number(first) + i).padStart(first.length, '0')).join(' ');
  });
  return unique(expanded.match(idPattern) ?? []);
}

export const unique = <T>(items: Iterable<T>): T[] => [...new Set(items)];
const columns = (line: string) =>
  line
    .trim()
    .slice(1, -1)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
const featureSpec = /^docs\/features\/FEAT-\d+-[^/]+\/spec\.md$/;
const testPath = /(?:\/tests\/|\/__tests__\/|^scripts\/testing\/|\.test\.[^/]+$)/;

export function fileRefs(text: string, file: string) {
  const inline = [...text.matchAll(/`((?:apps|packages|supabase|scripts|docs)\/[^\s`*]+)`/g)].map((match) =>
    match[1].replace(/:\d+(?:-\d+)?$/, ''),
  );
  const links = [...text.matchAll(/\]\(((?:\.\.?\/)+[^\s)#]+)(?:#[^)]*)?\)/g)]
    .map((match) => posix.normalize(posix.join(posix.dirname(file), match[1])))
    .filter((path) => /^(?:apps|packages|supabase|scripts|docs)\//.test(path));
  return unique([...inline, ...links]).filter((path) => !path.split('/').includes('..'));
}

export interface Entry {
  id: string;
  kind: string;
  text: string;
  description?: string;
  source: Source;
  ids: string[];
  paths: string[];
  feature?: string;
  status?: string;
  severity?: string;
}

interface Passage {
  text: string;
  heading: string;
  source: Source;
}

export interface TraceRow extends Passage {
  ids: string[];
  paths: string[];
  tests: string[];
}

export function buildIndex(root: string) {
  const diagnostics: Diagnostic[] = [];
  const entries = new Map<string, Entry>();
  const passages: Passage[] = [];
  const rows: TraceRow[] = [];
  const pendingCriteria: { id: string; source: Source }[] = [];
  const documents = ['AGENTS.md', ...collectFiles(root, 'docs', (path) => path.endsWith('.md'))]
    .filter((file) => existsSync(resolve(root, file)))
    .map((file) => {
      const content = readFileSync(resolve(root, file), 'utf8');
      return {
        file,
        content,
        ...parseFrontmatter(content, (message, line) => {
          diagnostics.push({ code: 'DOC-META-FRONTMATTER', severity: 'error', file, line, message });
        }),
      };
    });

  function add(entry: Entry) {
    if (entries.has(entry.id)) {
      diagnostics.push({
        code: 'DOC-ID-DUPLICATE',
        severity: 'error',
        ...entry.source,
        message: `Duplicate ID ${entry.id} also defined in ${entries.get(entry.id)?.source.file}`,
      });
      return;
    }
    entries.set(entry.id, entry);
  }

  for (const doc of documents) {
    const { file, meta, lines, start } = doc;
    const docId = typeof meta?.id === 'string' ? meta.id : undefined;
    const feature = featureSpec.test(file) ? docId : undefined;
    const docPaths: string[] = [];
    const docIds: string[] = [
      ...(Array.isArray(meta?.depends_on) ? meta.depends_on : []),
      ...(Array.isArray(meta?.related_docs) ? meta.related_docs : []),
    ];
    if (docId) {
      add({
        id: docId,
        kind: feature ? 'feature' : docId.startsWith('ADR-') ? 'adr' : 'document',
        text: String(meta.title ?? docId),
        description: typeof meta.description === 'string' ? meta.description.trim() || undefined : undefined,
        source: { file, line: doc.keyLines.id },
        ids: docIds,
        paths: docPaths,
        status: String(meta.status ?? ''),
      });
    }

    let heading = '';
    let conflictDetail: Entry | undefined;
    let fence: RegExpExecArray | null = null;
    for (let i = start; i < lines.length; i++) {
      const text = lines[i].trim();
      const marker = /^(`{3,}|~{3,})(.*)$/.exec(text);
      if (fence) {
        if (marker && marker[1][0] === fence[1][0] && marker[1].length >= fence[1].length && !marker[2]) fence = null;
        continue;
      }
      if (marker) {
        fence = marker;
        continue;
      }
      if (!text || /^\|[\s:|-]+$/.test(text)) continue;
      const title = /^#{1,6}\s+(.+)$/.exec(text);
      if (title) heading = title[1];
      const source = { file, line: i + 1 };
      const passage = { source, heading, text };
      passages.push(passage);

      const table = text.startsWith('|') && text.endsWith('|') ? columns(text) : [];
      const rowId = ids(table[0] ?? '')[0];
      const paths = fileRefs(text, file);
      const references = ids(text);
      if (file === conflictsPath) {
        if (title) conflictDetail = /^###\s/.test(text) ? entries.get(references[0]) : undefined;
        if (conflictDetail) conflictDetail.paths.push(...paths);
      }
      if (feature) {
        docPaths.push(...paths);
        docIds.push(...references.filter((id) => id !== feature && /^(?:REQ-|BR-|ADR-|CONFLICT-)/.test(id)));
      }
      const ac = feature && /^-\s+\*\*`(AC-\d+-\d+)`/.exec(text)?.[1];
      if (ac) add({ id: ac, kind: 'acceptance-criterion', feature, text, source, ids: references, paths });
      if (file === requirementsPath && rowId && /^(REQ|BR)-/.test(rowId)) {
        const kind = rowId.startsWith('REQ-') ? 'requirement' : 'business-rule';
        add({ id: rowId, kind, text: table[kind === 'requirement' ? 1 : 2], source, ids: references, paths });
      }
      if (file === conflictsPath && rowId?.startsWith('CONFLICT-') && table.length === 6) {
        add({
          id: rowId,
          kind: 'conflict',
          text: table[3],
          source,
          paths,
          ids: references,
          severity: table[1].replaceAll('*', '').toLowerCase(),
          status: table[4].replaceAll('`', ''),
        });
      }
      if (file === traceabilityPath && !title) {
        const isMapping = (table.length === 7 || table.length === 5) && rowId?.startsWith('REQ-');
        const evidence = isMapping ? [text] : table.length ? [] : text.split(/(?<=[.!?])\s+(?=[A-Z*`])/);
        for (const excerpt of evidence) {
          const citedIds = ids(excerpt);
          if (!citedIds.some((id) => /^(REQ-|AC-)/.test(id))) continue;
          const citedPaths = fileRefs(excerpt, file);
          rows.push({
            ...passage,
            text: excerpt,
            ids: citedIds,
            paths: citedPaths.filter((path) => !testPath.test(path)),
            tests: citedPaths.filter((path) => testPath.test(path)),
          });
        }
        if (isMapping) {
          for (const id of ids(table[table.length === 7 ? 3 : 1]).filter((id) => id.startsWith('AC-'))) {
            pendingCriteria.push({ id, source });
          }
        }
      }
    }
    if (feature) {
      docPaths.splice(0, docPaths.length, ...unique(docPaths));
      docIds.splice(0, docIds.length, ...unique(docIds));
    }
  }

  for (const { id, source } of pendingCriteria) {
    if (!entries.has(id))
      diagnostics.push({
        code: 'DOC-TRACE-UNKNOWN-AC',
        severity: 'error',
        ...source,
        message: `Unknown acceptance criterion ${id}`,
      });
  }

  return { documents, entries, passages, rows, diagnostics };
}

export type DocIndex = ReturnType<typeof buildIndex>;
