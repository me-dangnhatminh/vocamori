import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSync } from 'esbuild';
import { createModuleShim } from '../../../scripts/testing/module-shim.ts';

const compiled = buildSync({
  entryPoints: [resolve(import.meta.dirname, '../src/ui/sidepanel/practice.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  external: ['react', 'react-dom'],
}).outputFiles[0].text;

function session() {
  const module = createModuleShim();
  const panel = { hidden: false, contains: () => false };
  const document = {
    getElementById: () => panel,
    querySelectorAll: () => [],
    querySelector: () => ({}),
    activeElement: { id: 'other' },
  };
  new Function('require', 'module', 'exports', 'document', compiled)(
    createRequire(import.meta.url),
    module,
    module.exports,
    document,
  );
  let owner = 'first';
  let stage;
  let resolveReview;
  const requests = [];
  const practice = module.exports.mountPractice({
    getLanguage: () => 'en',
    getOwner: () => owner,
    getDeck: () => 'all',
    getKnownWords: () => [],
    getWords: () => [{ word: 'one' }, { word: 'two' }],
    review: (entry, grade, expectedOwner) => {
      requests.push([entry.word, grade, expectedOwner]);
      return new Promise((resolve) => {
        resolveReview = resolve;
      });
    },
    onStage: (node) => {
      stage = node;
    },
    renderWords() {},
  });
  practice.activate();
  return {
    practice,
    requests,
    card: () => stage.props,
    markup: () => renderToStaticMarkup(stage),
    respond: (response) => resolveReview(response),
    switchOwner() {
      owner = 'next';
      practice.reset();
      practice.activate();
    },
  };
}

test('Practice serializes ratings, retries failures and summarizes only accepted grades', async () => {
  const run = session();
  const first = run.card();
  const attempt = first.grade('again');
  await first.grade('hard');
  assert.deepEqual(run.requests, [['one', 'again', 'first']]);
  run.respond({ ok: false });
  await attempt;
  assert.equal(run.card().failure, true);
  assert.equal(run.card().index, 0);
  const retry = run.card().grade('hard');
  run.respond({ ok: true, pending: true, srs: { dueAt: 1000 } });
  await retry;
  assert.equal(run.card().pending, true);
  assert.equal(run.card().index, 1);
  await first.grade('good');
  assert.equal(run.requests.length, 2);
  const last = run.card().grade('easy');
  run.respond({ ok: true });
  await last;
  assert.equal(run.practice.inProgress(), false);
  const summary = run.markup();
  assert.match(summary, /2 cards reviewed/);
  assert.match(summary, /1 saved locally/);
  assert.match(summary, /Words to revisit \(1\)/);
  assert.match(summary, /one<\/strong><small>Next review/);
  assert.doesNotMatch(summary, />two</);
  assert.deepEqual(
    [...summary.matchAll(/<dd>(\d+)<\/dd>/g)].map((match) => match[1]),
    ['0', '1', '0', '1'],
  );
});

test('a previous owner’s late review cannot advance or populate the new session', async () => {
  const run = session();
  const attempt = run.card().grade('hard');
  run.switchOwner();
  run.respond({ ok: true, pending: true });
  await attempt;
  assert.equal(run.card().index, 0);
  assert.equal(run.card().pending, false);
  assert.equal(run.card().grading, false);
});

test('pausing and swapping practice sessions preserves independent mode drafts and accepted grades', async () => {
  const run = session();
  const review = run.card().grade('good');
  assert.equal(run.practice.begin({ deck: 'all', scope: 'auto', limit: 1 }, true), false);
  run.respond({ ok: true });
  await review;
  run.card().onDraft({ dictation: { text: 'unfinished' } });
  assert.equal(run.practice.begin({ deck: 'all', scope: 'auto', limit: 1 }, true), true);
  assert.equal(run.card().total, 1);
  run.card().onDraft({ reverse: { text: 'second' } });
  run.practice.resume();
  assert.equal(run.card().index, 1);
  assert.equal(run.card().drafts.dictation.text, 'unfinished');
  run.practice.resume();
  assert.equal(run.card().drafts.reverse.text, 'second');
  run.switchOwner();
  assert.equal(run.practice.hasPaused(), false);
  assert.deepEqual(run.card().drafts, {});
});
