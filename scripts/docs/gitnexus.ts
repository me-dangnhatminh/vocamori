import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { run } from './git';

export type GitNexusMode = 'auto' | 'off' | 'required';
export interface GitNexusStatus {
  status: 'disabled' | 'available' | 'unavailable' | 'not-indexed' | 'stale' | 'error';
  branch?: string;
  indexedBranch?: string;
  currentCommit?: string;
  indexedCommit?: string;
  contentDrift?: string;
  reason?: string;
}

type RunCLI = (args: string[]) => { status: number | null; stdout: string; error?: Error };
type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : undefined;
}

function parseObject(value: string) {
  try {
    return object(JSON.parse(value));
  } catch {
    return undefined;
  }
}

function string(value: unknown) {
  return typeof value === 'string' ? value : undefined;
}

export function gitNexus(root: string, mode: GitNexusMode, injectedRun?: RunCLI) {
  const binary = resolve(root, 'node_modules/.bin/gitnexus');
  const invoke: RunCLI = injectedRun ?? ((args) => run(root, 'bun', ['run', 'gitnexus', ...args]));
  let cached: GitNexusStatus | undefined;
  function status(): GitNexusStatus {
    if (cached) return cached;
    return (cached = readStatus());
  }
  function readStatus(): GitNexusStatus {
    if (mode === 'off') return { status: 'disabled' };
    if (!injectedRun && !existsSync(binary)) return { status: 'unavailable', reason: 'Local GitNexus CLI is missing' };
    const response = invoke(['status', '--json']);
    const data = parseObject(response.stdout);
    if (data?.error === 'not-indexed' || data?.error === 'stale-kuzu-index')
      return { status: 'not-indexed', reason: String(data.error) };
    if (
      response.status !== 0 ||
      !data ||
      data.schemaVersion !== 1 ||
      string(data.repository) !== realpathSync(root) ||
      !['stale', 'up-to-date'].includes(String(data.status))
    ) {
      return {
        status: 'error',
        reason: response.error?.message ?? 'Could not read GitNexus status for this workspace',
      };
    }
    const indexedCommit = string(object(data.index)?.commit);
    const currentCommit = string(object(data.current)?.commit);
    const contentDrift = string(object(data.contentDrift)?.status);
    const fresh =
      data.status === 'up-to-date' &&
      !!indexedCommit &&
      indexedCommit === currentCommit &&
      (contentDrift === 'current' ||
        (contentDrift === 'unmeasurable' && object(data.contentDrift)?.reason === 'no-file-hashes') ||
        (contentDrift === 'not-checked' && object(data.index)?.graphStatus === 'up-to-date'));
    return {
      status: fresh ? 'available' : 'stale',
      branch: string(data.branch),
      indexedBranch: string(data.workspaceIndexBranch) ?? string(data.branch),
      indexedCommit,
      currentCommit,
      contentDrift,
      reason: fresh ? undefined : 'GitNexus status did not confirm a current index',
    };
  }

  function query(command: 'context' | 'impact' | 'detect-changes', args: string[]) {
    const state = status();
    if (state.status !== 'available') return { failure: state.reason ?? 'GitNexus is disabled' };
    const response = invoke([command, '--repo', root, ...args]);
    const payload = command === 'detect-changes' ? response.stdout.trim() : parseObject(response.stdout);
    if (!payload || response.status !== 0 || (typeof payload === 'object' && payload.error)) {
      return { failure: `GitNexus ${command} did not return a complete result` };
    }
    if (command === 'impact' && typeof payload === 'object' && !object(payload.target)?.filePath) {
      return { failure: 'GitNexus could not resolve the impact target uniquely' };
    }
    return { result: payload };
  }

  return { status, query, mode };
}

export type GitNexus = ReturnType<typeof gitNexus>;

export function graphFiles(payload: unknown): string[] {
  if (Array.isArray(payload)) return payload.flatMap(graphFiles);
  const item = object(payload);
  if (!item) return [];
  return [...(typeof item.filePath === 'string' ? [item.filePath] : []), ...Object.values(item).flatMap(graphFiles)];
}
