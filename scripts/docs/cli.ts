#!/usr/bin/env bun
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { isAbsolute, posix, relative, resolve, sep } from 'node:path';
import { readApi } from './api';
import { conflicts, context, impact, search, trace } from './analysis';
import { changedFiles, symbolReferences } from './git';
import { gitNexus, graphFiles, type GitNexusMode } from './gitnexus';
import { buildIndex, unique } from './index';
import { workspaceRoot } from './repository';
import { validateDocs } from './validate-docs';

const help = `Usage: bun run docs <command> [options]

  doctor                             Report workspace and GitNexus status
  validate                           Check documentation and contracts
  context <ID> | --file <path>        Show sources, contracts, tests and gaps
  search <query> [--type <kind>]      Search documentation
  impact <path...> | --symbol <name>  Find related code and documentation
  changes [--staged | --base <ref>]   Review changes and related documentation
  trace <REQ|FEAT|AC>                Show recorded traceability evidence
  conflicts [--open] [--feature ID]  List or filter the conflict register

  context --with-code                Include GitNexus symbol context if available
  impact --symbol <name> --file <path>  Disambiguate symbol by file
  --gitnexus auto|off|required        GitNexus mode for doctor, context, impact and changes
  --format text|json|markdown        Output format (default text)
  --limit <n>                        Cap search results or context/code sections
`;

const common = {
  help: { type: 'boolean' },
  format: { type: 'string' },
} as const;
const graph = { gitnexus: { type: 'string' } } as const;
const file = { file: { type: 'string' } } as const;
const limitOption = { limit: { type: 'string' } } as const;
const options = {
  doctor: graph,
  validate: {},
  context: { ...graph, ...file, ...limitOption, 'with-code': { type: 'boolean' } },
  search: { ...limitOption, type: { type: 'string' } },
  impact: { ...graph, ...file, ...limitOption, symbol: { type: 'string' } },
  changes: { ...graph, ...limitOption, staged: { type: 'boolean' }, base: { type: 'string' } },
  trace: {},
  conflicts: { open: { type: 'boolean' }, feature: { type: 'string' } },
} as const;
type Command = keyof typeof options;
type Format = 'text' | 'json' | 'markdown';
class UsageError extends Error {}

function repoPath(root: string, input: string) {
  const path = relative(root, resolve(root, input)).split(sep).join('/');
  if (!path || path === '..' || path.startsWith('../') || isAbsolute(path))
    throw new UsageError('Expected a path inside the workspace');
  return posix.normalize(path);
}

function render(value: unknown): string[] {
  if (value === undefined) return [];
  if (value === null || typeof value !== 'object') return [String(value)];
  if (Array.isArray(value)) {
    if (!value.length) return ['(none)'];
    return value.flatMap((item) => {
      const [first, ...rest] = render(item);
      return [`- ${first}`, ...rest.map((line) => '  ' + line)];
    });
  }
  const entries = Object.entries(value).filter(([, item]) => item !== undefined);
  const source =
    'file' in value &&
    typeof value.file === 'string' &&
    'line' in value &&
    typeof value.line === 'number' &&
    entries.length === 2;
  if (source) return [`${value.file}:${value.line}`];
  return entries.flatMap(([key, item]) => {
    const lines = render(item);
    if (lines.length === 1 && !Array.isArray(item) && typeof item !== 'object') return [`${key}  ${lines[0]}`];
    return [key, ...lines.map((line) => '  ' + line)];
  });
}

function write(command: string, format: Format, data: unknown, ok: boolean) {
  if (format === 'json') console.log(JSON.stringify({ schemaVersion: 1, command, status: ok ? 'ok' : 'failed', data }));
  else {
    console.log(`${format === 'markdown' ? '## ' : ''}docs ${command}`);
    const lines = render(data);
    console.log(format === 'markdown' ? lines.map((line) => '    ' + line).join('\n') : lines.join('\n'));
  }
}

export function main(args: string[], root = workspaceRoot): number {
  const [command, ...rest] = args;
  if (!command || command === '--help' || command === 'help') {
    console.log(help);
    return 0;
  }
  let format: Format = rest.some(
    (value, i) => value === '--format=json' || (value === '--format' && rest[i + 1] === 'json'),
  )
    ? 'json'
    : 'text';
  try {
    if (!Object.hasOwn(options, command)) throw new UsageError(`Unknown command '${command}'`);
    const parsed = parseArgs({
      args: rest,
      options: { ...common, ...options[command as Command] },
      allowPositionals: true,
    });
    const { positionals } = parsed;
    const values: Record<string, string | boolean | undefined> = parsed.values as Record<
      string,
      string | boolean | undefined
    >;
    if (values.help) {
      console.log(help);
      return 0;
    }
    const requestedFormat = values.format ?? 'text';
    if (requestedFormat !== 'text' && requestedFormat !== 'json' && requestedFormat !== 'markdown') {
      throw new UsageError('Expected --format text, json or markdown');
    }
    format = requestedFormat;
    const mode = (values.gitnexus ?? 'auto') as GitNexusMode;
    if (!['auto', 'off', 'required'].includes(mode)) throw new UsageError('Expected --gitnexus auto, off or required');
    const limit = Number(values.limit ?? 20);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw new UsageError('Expected --limit between 1 and 100');
    if (['doctor', 'validate', 'changes', 'conflicts'].includes(command) && positionals.length) {
      throw new UsageError(`Unexpected argument '${positionals[0]}'`);
    }
    const index = buildIndex(root);
    const provider = gitNexus(root, mode);
    const entry = (input: string) => {
      const entity = index.entries.get(input.toUpperCase());
      if (!entity) throw new UsageError(`Unknown document or entity '${input}'`);
      return entity;
    };
    const path = typeof values.file === 'string' ? repoPath(root, values.file) : undefined;
    const code = (result: unknown, providerStatus: ReturnType<typeof provider.status>, failure?: string) => ({
      result,
      gitnexus: providerStatus,
      ...(failure ? { warning: failure } : {}),
    });
    let data: unknown;
    let exitCode = 0;

    switch (command as Command) {
      case 'doctor': {
        const state = provider.status();
        const hubPresent = existsSync(resolve(root, 'docs/README.md'));
        data = {
          hubPresent,
          documentCount: index.documents.length,
          diagnostics: index.diagnostics,
          gitnexus: state,
          refreshCommand: ['stale', 'not-indexed'].includes(state.status)
            ? 'bun run gitnexus analyze --index-only'
            : undefined,
        };
        exitCode =
          mode === 'required' && state.status !== 'available' ? 3 : !hubPresent || index.diagnostics.length ? 1 : 0;
        break;
      }
      case 'validate': {
        const result = validateDocs(root, index);
        data = result;
        exitCode = result.diagnostics.some(({ severity }) => severity === 'error') ? 1 : 0;
        break;
      }
      case 'search': {
        const query = positionals.join(' ').trim();
        if (!query) throw new UsageError('Supply a search query');
        const type = values.type === 'spec' ? 'feature' : typeof values.type === 'string' ? values.type : undefined;
        if (
          type &&
          ![
            'document',
            'feature',
            'requirement',
            'business-rule',
            'acceptance-criterion',
            'adr',
            'conflict',
            'passage',
          ].includes(type)
        ) {
          throw new UsageError(`Unknown search type '${type}'`);
        }
        data = { query, results: search(index, query, type, limit) };
        break;
      }
      case 'trace': {
        if (positionals.length !== 1) throw new UsageError('Supply a requirement, feature or acceptance criterion ID');
        const entity = entry(positionals[0]);
        if (!['requirement', 'feature', 'acceptance-criterion'].includes(entity.kind)) {
          throw new UsageError('Trace requires a REQ, FEAT or AC ID');
        }
        data = trace(index, entity.id);
        break;
      }
      case 'conflicts': {
        const feature = typeof values.feature === 'string' ? entry(values.feature) : undefined;
        if (feature && feature.kind !== 'feature') throw new UsageError('Expected a feature ID');
        data = { conflicts: conflicts(index, feature?.id, values.open === true) };
        break;
      }
      case 'context': {
        if (path ? positionals.length !== 0 : positionals.length !== 1)
          throw new UsageError('Supply one ID or --file <path>');
        const references = path ? impact(index, [path]) : undefined;
        const entities = path
          ? unique([
              ...references.requirements,
              ...references.features,
              ...references.references.map(({ id }) => id),
            ]).map(entry)
          : [entry(positionals[0])];
        const details = context(index, entities, readApi(root).operations, limit);
        data = { file: path, ...details };
        if (values['with-code'] || mode === 'required') {
          const operations = details.operations.filter(({ operationId }) => operationId).slice(0, Math.min(limit, 4));
          const state = provider.status();
          const results = operations.map(({ operationId: symbol, handlerFile, path, method }) => {
            const scope = handlerFile ? ['--file', handlerFile] : [];
            const response = provider.query('context', ['--limit', String(limit), ...scope, '--', symbol]);
            if (response.result && typeof response.result === 'object' && response.result.status === 'found') {
              return { symbol, path, method, source: 'gitnexus', findings: response.result };
            }
            if (mode === 'required') exitCode = 3;
            return {
              symbol,
              path,
              method,
              source: 'repository-search',
              matches: symbolReferences(root, symbol, handlerFile, limit),
              warning: response.failure ?? 'GitNexus could not resolve this symbol uniquely',
            };
          });
          if (mode === 'required' && state.status !== 'available') exitCode = 3;
          data = { file: path, ...details, code: code(results, state) };
        }
        break;
      }
      case 'impact': {
        const symbol = typeof values.symbol === 'string' ? values.symbol : undefined;
        if (values.symbol === '' || (symbol ? positionals.length !== 0 : path || !positionals.length)) {
          throw new UsageError('Supply paths or --symbol <name> [--file <path>]');
        }
        if (!symbol) {
          const state = mode === 'required' ? provider.status() : undefined;
          if (state && state.status !== 'available') exitCode = 3;
          data = {
            ...impact(
              index,
              positionals.map((input) => repoPath(root, input)),
            ),
            gitnexus: state,
          };
          break;
        }
        const response = provider.query('impact', [
          '--limit',
          String(limit),
          ...(path ? ['--file', path] : []),
          '--',
          symbol,
        ]);
        const matches = response.result ? [] : symbolReferences(root, symbol, path, limit);
        const files = unique([
          ...(path ? [path] : []),
          ...graphFiles(response.result),
          ...matches.map(({ file }) => file),
        ]);
        if (mode === 'required' && !response.result) exitCode = 3;
        data = {
          symbol,
          ...impact(index, files),
          code: code(response.result ?? { source: 'repository-search', matches }, provider.status(), response.failure),
        };
        break;
      }
      case 'changes': {
        if (values.staged && values.base) throw new UsageError('Choose --staged or --base');
        const changes = changedFiles(root, {
          staged: values.staged === true,
          base: typeof values.base === 'string' ? values.base : undefined,
        });
        const affected = impact(
          index,
          changes.files.flatMap(({ file, previousFile }) => (previousFile ? [previousFile, file] : [file])),
        );
        const response = provider.query('detect-changes', [
          '--scope',
          changes.scope,
          '--limit',
          String(limit),
          ...(changes.baseRef ? ['--base-ref', changes.baseRef] : []),
        ]);
        if (mode === 'required' && !response.result) exitCode = 3;
        const changed = new Set(changes.files.map(({ file }) => file));
        data = {
          changes,
          ...affected,
          review: affected.review.map((item) => ({ ...item, changed: changed.has(item.file) })),
          code: code(response.result, provider.status(), response.failure),
        };
        break;
      }
    }
    write(command, format, data, exitCode === 0);
    return exitCode;
  } catch (error) {
    const usage = error instanceof UsageError || (error as NodeJS.ErrnoException).code?.startsWith('ERR_PARSE_ARGS_');
    const message = error instanceof Error ? error.message : String(error);
    if (format === 'json') write(command, format, { message }, false);
    else console.error(`docs ${command} — ${message}`);
    return usage ? 2 : 3;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
