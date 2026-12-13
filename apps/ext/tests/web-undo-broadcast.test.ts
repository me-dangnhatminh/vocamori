import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';

const __dirname = import.meta.dirname;
const script = buildSync({
  entryPoints: [resolve(__dirname, '../../web/src/features/vocabulary/undo-broadcast.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const moduleShim = createModuleShim();
runInNewContext(script, { module: moduleShim, exports: moduleShim.exports });
const { handleUndoBroadcast } = moduleShim.exports;

function receive(message, owner = 'alice') {
  const calls = { notice: [], deletion: [], refresh: 0 };
  handleUndoBroadcast(message, owner, {
    onNotice: (text) => calls.notice.push(text),
    onDeletion: (event) => calls.deletion.push(event),
    onChanged: () => calls.refresh++,
  });
  return calls;
}

test('a superseded deletion notifies every matching account tab of the reason', () => {
  const base = { type: 'superseded', owner: 'alice', kind: 'words', id: 'word-id' };
  const changed = receive({ ...base, reason: 'changed' });
  assert.match(changed.notice[0], /changed after deletion was requested/);
  assert.equal(changed.deletion.length, 1);
  assert.equal(changed.refresh, 1);
  const unverified = receive({ ...base, reason: 'unverified' });
  assert.match(unverified.notice[0], /could not be verified/);
  assert.equal(unverified.deletion.length, 1);
  const otherAccount = receive({ ...base, reason: 'changed' }, 'bob');
  assert.equal(otherAccount.notice.length, 0);
  assert.equal(otherAccount.deletion.length, 0);
  assert.equal(otherAccount.refresh, 1);
});

test('other broadcasts refresh without reporting a false deletion conflict', () => {
  assert.equal(receive('changed').notice.length, 0);
  assert.equal(receive({ type: 'committed', owner: 'alice', kind: 'words', id: 'word-id' }).deletion.length, 1);
  assert.equal(
    receive({ type: 'superseded', owner: 'alice', kind: 'words', id: 'word-id', reason: 'unknown' }).notice.length,
    0,
  );
});
