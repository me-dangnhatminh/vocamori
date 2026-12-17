import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { context, search } from '../analysis';
import { readApi } from '../api';
import { changedFiles } from '../git';
import { gitNexus } from '../gitnexus';
import { buildIndex } from '../index';
import { openapiPath, traceabilityPath, workspaceRoot } from '../repository';
import { validateDocs } from '../validate-docs';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'vocamori-docs-'));
  return {
    root,
    write(file: string, content: string) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    },
    remove() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function cli(args: string[], exitCode = 0) {
  const result = spawnSync(process.execPath, ['scripts/docs/cli.ts', ...args, '--format=json'], {
    cwd: workspaceRoot,
    encoding: 'utf8',
  });
  assert.equal(result.status, exitCode, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.status, exitCode === 0 ? 'ok' : 'failed');
  return report.data;
}

test('description is optional and searchable when present', () => {
  const temp = fixture();
  const file = 'docs/README.md';
  const description = 'Find the workspace navigation guide.';
  const metadata = [
    '---',
    'id: DOC-INDEX-001',
    'title: Documentation',
    'type: index',
    'status: draft',
    'owner: governance',
    'version: 1.0.0',
    'last_reviewed: 2026-12-13',
    'implementation_state: existing',
    'evidence_level: observed',
    'depends_on: []',
    'related_docs: []',
  ];
  function writeDescription(...lines: string[]) {
    temp.write(file, [...metadata, ...lines, '---', '# Documentation', ''].join('\n'));
    return buildIndex(temp.root);
  }
  try {
    const without = writeDescription();
    assert.equal(without.entries.get('DOC-INDEX-001')?.description, undefined);
    assert.deepEqual(
      validateDocs(temp.root, without).diagnostics.filter((item) => item.file === file),
      [],
    );

    const withDescription = writeDescription(`description: ${description}`);
    const entry = withDescription.entries.get('DOC-INDEX-001');
    assert.ok(entry);
    assert.deepEqual(
      validateDocs(temp.root, withDescription).diagnostics.filter((item) => item.file === file),
      [],
    );
    assert.equal(context(withDescription, [entry], [], 10).subjects[0].description, description);
    assert.equal(search(withDescription, 'workspace navigation', 'document', 10)[0]?.description, description);

    const invalid = writeDescription('description:', '  - This is a list');
    assert.ok(
      validateDocs(temp.root, invalid).diagnostics.some(
        ({ code, file: path, message }) =>
          code === 'DOC-META-VALUE' && path === file && message.includes("'description'"),
      ),
    );
  } finally {
    temp.remove();
  }
});

test('all eight commands produce JSON and read the workspace without a GitNexus index', () => {
  assert.equal(cli(['doctor', '--gitnexus', 'off']).gitnexus.status, 'disabled');
  assert.deepEqual(cli(['validate']).diagnostics, []);

  const context = cli(['context', 'REQ-021', '--with-code', '--gitnexus', 'off']);
  assert.ok(context.features.includes('FEAT-007'));
  assert.ok(
    context.operations.some((operation) => operation.method === 'PATCH' && operation.path === '/api/preferences'),
  );
  assert.ok(
    context.operations.some(({ handlerFile }) => handlerFile === 'apps/web/src/features/preferences/server.ts'),
  );
  assert.ok(context.featureContractReferences.some(({ file }) => file.endsWith('/preferences.schema.json')));
  assert.ok(context.openConflicts.some(({ id }) => id === 'CONFLICT-004'));
  assert.ok(context.code.result.some((item) => item.source === 'repository-search' && item.matches.length));
  assert.ok(context.acceptanceCriteria.every(({ id }) => id.startsWith('AC-007-')));
  const fromFile = cli(['context', '--file', 'apps/web/src/features/preferences/server.ts']);
  assert.ok(fromFile.requirements.some(({ id }) => id === 'REQ-021'));

  const search = cli(['search', 'bilingualParagraphMode', '--type', 'conflict']);
  assert.equal(search.results[0].id, 'CONFLICT-004');

  const impact = cli(['impact', '--symbol', 'sanitizePreferenceSettings', '--gitnexus', 'off']);
  assert.ok(impact.requirements.includes('REQ-021'));
  assert.ok(impact.review.some(({ file }) => file.endsWith('/preferences.schema.json')));

  const changes = cli(['changes', '--gitnexus', 'off']);
  assert.equal(changes.changes.scope, 'all');
  const trace = cli(['trace', 'AC-005-14']);
  assert.ok(trace.citedEvidence.some(({ ids }) => ids.includes('REQ-018')));
  assert.equal(trace.verification, 'not-run');

  const conflicts = cli(['conflicts', '--open', '--feature', 'FEAT-007']);
  assert.ok(conflicts.conflicts.some(({ id }) => id === 'CONFLICT-004'));
  assert.ok(conflicts.conflicts.every(({ status }) => status === 'open'));
  assert.match(cli(['changes', '--staged', '--base', 'HEAD'], 2).message, /Choose/);
  assert.match(cli(['context', 'REQ-999'], 2).message, /Unknown/);
});

test('validation reports an HTTP method mismatch and an unknown acceptance criterion', () => {
  const temp = fixture();
  try {
    const route = 'apps/web/src/app/api/preferences/route.ts';
    temp.write(route, 'const handler = () => new Response();\nexport { handler as PATCH };\n');
    temp.write(
      openapiPath,
      'openapi: 3.1.0\npaths:\n  /api/preferences:\n    delete:\n      operationId: deletePreferences\n',
    );
    const { diagnostics } = readApi(temp.root);
    assert.equal(diagnostics.filter(({ code }) => code === 'DOC-API-METHOD').length, 2);

    const traceability = readFileSync(join(workspaceRoot, traceabilityPath), 'utf8').replace('AC-007-06', 'AC-007-99');
    temp.write(traceabilityPath, traceability);
    const index = buildIndex(temp.root);
    assert.ok(
      index.diagnostics.some(
        ({ code, message, line }) => code === 'DOC-TRACE-UNKNOWN-AC' && message.includes('AC-007-99') && line > 0,
      ),
    );
  } finally {
    temp.remove();
  }
});

test('Git changes distinguish staged, untracked, renamed and deleted paths', () => {
  const temp = fixture();
  try {
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, { cwd: temp.root, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
    };
    git('init', '-q');
    temp.write('old path.ts', 'export function f() {}\n');
    temp.write('deleted.ts', 'delete me\n');
    git('add', '.');
    git('-c', 'user.name=Docs Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
    renameSync(join(temp.root, 'old path.ts'), join(temp.root, 'new path.ts'));
    rmSync(join(temp.root, 'deleted.ts'));
    git('add', '-A');
    temp.write('untracked.ts', 'new\n');
    const staged = changedFiles(temp.root, { staged: true });
    assert.ok(
      staged.files.some(
        ({ status, file, previousFile }) =>
          status === 'R100' && file === 'new path.ts' && previousFile === 'old path.ts',
      ),
    );
    assert.ok(staged.files.some(({ status, file }) => status === 'D' && file === 'deleted.ts'));
    assert.ok(!staged.files.some(({ file }) => file === 'untracked.ts'));
    const compare = changedFiles(temp.root, { base: 'HEAD' });
    assert.equal(compare.scope, 'compare');
    assert.ok(compare.files.some(({ status, file }) => status === '?' && file === 'untracked.ts'));
    assert.throws(() => changedFiles(temp.root, { base: '--all' }));
  } finally {
    temp.remove();
  }
});

test('GitNexus status gates graph queries and passes an explicit repository', () => {
  const responses = {
    current: {
      schemaVersion: 1,
      repository: workspaceRoot,
      status: 'up-to-date',
      current: { commit: 'same' },
      index: { commit: 'same' },
      contentDrift: { status: 'current' },
    },
    missing: { error: 'not-indexed' },
  };
  const calls: string[][] = [];
  const mock = (statusPayload: object) => (args: string[]) => {
    calls.push(args);
    return { status: 0, stdout: args[0] === 'status' ? JSON.stringify(statusPayload) : '{"status":"found"}' };
  };
  const current = gitNexus(workspaceRoot, 'required', mock(responses.current));
  assert.equal(current.status().status, 'available');
  assert.deepEqual(current.query('context', ['handler']).result, { status: 'found' });
  assert.deepEqual(calls, [
    ['status', '--json'],
    ['context', '--repo', workspaceRoot, 'handler'],
  ]);
  const stale = gitNexus(workspaceRoot, 'auto', mock({ ...responses.current, contentDrift: { status: 'drifted' } }));
  assert.equal(stale.status().status, 'stale');
  assert.match(stale.query('context', ['handler']).failure, /current index/);
  assert.equal(calls.length, 3);
  assert.equal(gitNexus(workspaceRoot, 'auto', mock(responses.missing)).status().status, 'not-indexed');
  assert.equal(gitNexus(workspaceRoot, 'auto', () => ({ status: 0, stdout: 'invalid' })).status().status, 'error');
});
