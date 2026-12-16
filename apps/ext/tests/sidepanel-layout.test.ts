import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderUiMarkup } from './render-ui-markup.ts';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
test('side panel keeps content and navigation in the two grid columns', () => {
  const markup = renderUiMarkup('vocabulary.html');
  const shell = markup.slice(markup.indexOf('<div class="panel-shell">'));

  assert.ok(
    shell.startsWith('<div class="panel-shell"><main class="panel-content">'),
    'main must occupy the first grid column',
  );
  assert.ok(
    /<\/main><aside class="side-rail top-nav"[^>]*><button type="button" class="rail-close"/.test(shell),
    'close button must stay inside the rail in the second column',
  );
  assert.ok(shell.endsWith('</aside></div>'), 'rail must be the final shell child');
});

test('side panel exposes named tabs and selected filters', () => {
  const markup = renderUiMarkup('vocabulary.html');
  assert.match(markup, /role="tablist"[^>]*aria-orientation="vertical"/);
  for (const [name, label, tabIndex] of [
    ['vocab', 'Word shelf', 0],
    ['practice', 'Practice', -1],
    ['settings', 'Settings', -1],
  ]) {
    assert.match(
      markup,
      new RegExp(`id="tab-btn-${name}"[^>]*tabindex="${tabIndex}"[^>]*>.*?<span class="rail-label">${label}</span>`),
    );
  }
  assert.match(markup, /data-vocab-scope="library" aria-pressed="true"/);
  assert.match(markup, /data-vocab-scope="due" aria-pressed="false"/);
  assert.match(markup, /id="toggle-page-words"[^>]*aria-controls="page-words-body"/);
});

test('side panel presents the current search, scope counts and localized empty feedback with shared UI', () => {
  const markup = renderUiMarkup('vocabulary.html', {
    filters: {
      scope: 'due',
      search: 'world',
      counts: { library: 12, page: 3, due: 4 },
      language: 'vi',
      empty: { title: 'No matches.', hint: 'Try another search keyword.', hidden: false },
    },
  });
  const search = markup.match(/<input[^>]*id="word-search"[^>]*>/)?.[0] || '';
  assert.match(search, /class="lg-input[^"]*"/);
  assert.match(search, /aria-label="Tìm từ đã lưu"/);
  assert.match(search, /value="world"/);
  assert.match(markup, /class="lg-btn[^"]*" data-vocab-scope="due" aria-pressed="true"/);
  assert.match(markup, /id="due-count"[^>]*>4<\/span>/);
  assert.match(
    markup,
    /id="library-empty"[^>]*role="status"[^>]*><p class="lg-text[^"]*">Không tìm thấy kết quả\.<\/p>/,
  );
  assert.match(markup, /Thử từ khóa khác\./);
});

test('sidebar uses consistent, nonempty icons and hides plan badges', () => {
  const { resolve } = require('node:path');
  const { buildSync } = require('esbuild');
  const source = resolve(__dirname, '../src/ui/icons.ts');
  const { outputFiles } = buildSync({
    entryPoints: [source],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
  });
  const module = createModuleShim();
  require('node:vm').runInNewContext(outputFiles[0].text, { module, exports: module.exports });
  const markup = renderUiMarkup('vocabulary.html');
  for (const [, name] of markup.matchAll(/data-lucide="([^"]+)"/g)) {
    assert.match(module.exports.lucideIcon(name), /<svg/, `missing icon: ${name}`);
  }
  for (const [id, icon, label] of [
    ['export-words-btn', 'download', 'Export CSV'],
    ['new-deck', 'plus', 'Create new deck'],
    ['rename-deck', 'pencil', 'Rename'],
    ['delete-deck', 'trash2', 'Delete'],
    ['batch-move', 'folderInput', 'Move'],
    ['batch-delete', 'trash2', 'Delete'],
  ]) {
    const button = markup.match(new RegExp(`<button[^>]*id="${id}"[^>]*>(?:(?!</button>)[\\s\\S])*</button>`))?.[0];
    assert.ok(button, `missing button: ${id}`);
    assert.match(button, new RegExp(`data-lucide="${icon}"`), `${id} should use the expected icon`);
    assert.match(button, new RegExp(`<span>${label}</span>`), `${id} should keep a readable label`);
  }
  assert.doesNotMatch(markup, /id="sync-badge-pill"|class="plan-pill">Free/);
  assert.match(markup, /id="toggle-word-selection"/);
  assert.match(markup, /id="batch-move"/);
  assert.match(markup, /id="batch-delete"/);
  const controller = require('node:fs').readFileSync(resolve(__dirname, '../src/ui/sidepanel/controller.ts'), 'utf8');
  assert.match(controller, /new Option\(deck, `deck:\$\{deck\}`\)/);
  assert.match(controller, /new Option\(ui\(['"]\+ Create new deck…['"]\), ['"]__new__['"]\)/);
  assert.doesNotMatch(renderUiMarkup('popup.html'), /id="popup-sync-pill"/);
  const css = require('node:fs').readFileSync(resolve(__dirname, '../src/ui/sidepanel/styles.css'), 'utf8');
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;/);
  assert.match(css, /\.text-button:not\(\[hidden\]\)\s*\{\s*display:\s*inline-flex\s*;/);
});

test('Practice masks repeated words, hides answers until reveal and provides full typed prompts', () => {
  assert.match(renderUiMarkup('vocabulary.html'), /id="practice-start"[^>]*aria-controls="practice-tab"/);
  const props = {
    entry: { word: 'learn', context: 'Learn to learn!', translation: 'học', deck: '<tag>' },
    index: 1,
    total: 4,
    language: 'vi',
    services: { lookupCache: new Map(), lookupKey: () => 'learn' },
  };
  const cloze = renderUiMarkup('practice-card', { ...props, mode: 'cloze' });
  assert.match(cloze, /_______ to _______!/);
  assert.match(cloze, /Thẻ 2 trên 4/);
  assert.match(cloze, /progress max="4" value="1"/);
  assert.match(cloze, /&lt;tag&gt;/);
  assert.match(cloze, /type="submit" disabled=""/);
  assert.match(cloze, /Xem đáp án/);
  assert.doesNotMatch(cloze, /học<|\blearn\b|srs-grade-btn/i);
  const dictation = renderUiMarkup('practice-card', { ...props, mode: 'dictation' });
  assert.doesNotMatch(dictation, /\blearn\b|>học<|srs-grade-btn/i);
  const reverse = renderUiMarkup('practice-card', { ...props, mode: 'reverse' });
  assert.match(reverse, /học/);
  assert.doesNotMatch(reverse, /\blearn\b|srs-grade-btn/i);
  const missing = renderUiMarkup('practice-card', {
    ...props,
    entry: { word: 'learn' },
    mode: 'reverse',
    language: 'en',
  });
  assert.match(missing, /Load meaning/);
  assert.match(missing, /Reveal word/);
  assert.doesNotMatch(missing, /<input|srs-grade-btn/);
});
