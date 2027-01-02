import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { renderUiMarkup } from './render-ui-markup.ts';

const __dirname = import.meta.dirname;
function mountTabsFixture() {
  const output = buildSync({
    entryPoints: [resolve(__dirname, '../src/ui/sidepanel/tabs.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
  }).outputFiles[0].text;
  const module = createModuleShim();
  runInNewContext(output, { module, exports: module.exports });
  const root: Record<string, any> = { activeElement: null };
  const names = ['vocabulary', 'practice', 'settings'];
  const tabs = names.map((name) => ({
    dataset: { tab: name },
    attrs: {},
    listeners: {} as Record<string, (...args: any[]) => void>,
    tabIndex: name === 'vocabulary' ? 0 : -1,
    classList: { toggle() {} },
    setAttribute(key, value) {
      this.attrs[key] = value;
    },
    addEventListener(key, fn) {
      this.listeners[key] = fn;
    },
    click() {
      this.listeners.click();
    },
    focus() {
      root.activeElement = this;
    },
  }));
  const views = names.map((name) => ({ dataset: { panel: name }, hidden: name !== 'vocabulary' }));
  const nav = {
    listeners: {} as Record<string, (...args: any[]) => void>,
    addEventListener(key, fn) {
      this.listeners[key] = fn;
    },
  };
  root.querySelectorAll = (selector) => (selector === '.rail-button' ? tabs : views);
  root.querySelector = () => nav;
  Object.assign(nav, { setAttribute() {} });
  module.exports.mountPanelTabs(
    root,
    { matches: true, addEventListener() {} },
    () => {},
    new AbortController().signal,
    () => {},
  );
  const key = (value) => {
    let prevented = false;
    nav.listeners.keydown({
      key: value,
      preventDefault() {
        prevented = true;
      },
    });
    return prevented;
  };
  return { tabs, views, root, key };
}

test('lookup is the only Popup task and all management destinations have named controls', () => {
  const html = renderUiMarkup('popup.html');
  const panel = renderUiMarkup('vocabulary.html');
  assert.doesNotMatch(html, /data-popup-tab|id="auth-form"|id="reading-history"/);
  assert.match(html, /id="open-settings" aria-label="Settings"/);
  assert.match(html, /id="open-vocabulary"/);
  assert.match(html, /<label for="quick-lookup-input">Word or phrase to translate<\/label>/);
  assert.match(panel, /aria-label="Email"[^>]*id="email"/);
  assert.match(panel, /aria-label="Password"[^>]*id="password"/);
  assert.match(panel, /id="password-hint">\(min\. 6 chars\)/);
  assert.match(panel, /aria-describedby="password-hint"[^>]*id="password"/);
  assert.doesNotMatch(panel, /rail-open-|rail-shortcuts/);
  assert.equal([...panel.matchAll(/role="tab"/g)].length, 3);
  for (const destination of ['languages', 'voice', 'engines', 'reading', 'account', 'access', 'highlights']) {
    assert.ok(panel.includes('data-open-subview="' + destination + '"'));
    assert.ok(panel.includes('id="subview-' + destination + '"'));
  }
  for (const id of [
    'reading-history',
    'selection-mode',
    'readingLevel',
    'enabled',
    'uiLanguage',
    'detectReadingSource',
    'savedWordHoverTranslation',
    'import-local-words',
    'keep-local-words',
    'sign-out',
    'session-form',
    'practice-selected',
    'practice-filtered',
  ]) {
    assert.ok(panel.includes('id="' + id + '"'), id);
  }
});

test('extension language pickers offer English and Vietnamese', () => {
  const popup = renderUiMarkup('popup.html');
  const sidePanel = renderUiMarkup('vocabulary.html');
  for (const [markup, id] of [
    [popup, 'source-language'],
    [popup, 'language'],
    [sidePanel, 'panel-subtitle-secondary-language'],
  ]) {
    const select = markup.match(new RegExp(`<select id="${id}"[^>]*>(.*?)</select>`))?.[1] || '';
    const values = [...select.matchAll(/<option value="([^"]+)"/g)].map(([, value]) => value);
    assert.deepEqual(values.sort(), ['en', 'vi'], `${id} offers the focused language set`);
  }
  assert.match(sidePanel, /<option value="multilingual" hidden="" disabled=""/);
  assert.match(sidePanel, /<label[^>]*for="panel-subtitle-secondary-language"[^>]*hidden=""/);
});

test('side panel tabs support arrow keys, Home and End with roving focus', () => {
  const { tabs, views, root, key } = mountTabsFixture();
  tabs[0].focus();
  assert.equal(key('ArrowRight'), true);
  assert.equal(root.activeElement, tabs[1]);
  assert.deepEqual(
    tabs.map((tab) => tab.tabIndex),
    [-1, 0, -1],
  );
  assert.deepEqual(
    views.map((view) => view.hidden),
    [true, false, true],
  );
  assert.equal(tabs[1].attrs['aria-selected'], 'true');
  key('End');
  assert.equal(root.activeElement, tabs[2]);
  key('ArrowRight');
  assert.equal(root.activeElement, tabs[0]);
  key('ArrowLeft');
  assert.equal(root.activeElement, tabs[2]);
  key('Home');
  assert.equal(root.activeElement, tabs[0]);
  assert.equal(key('Tab'), false);
});

test('popup lookup renders its selected Deck and save state with the shared controls', () => {
  const actions = {
    decks: ['My words', 'Deck A'],
    deck: 'Deck A',
    deckLabel: 'Lưu vào bộ từ',
    saveLabel: 'Lưu',
    state: 'idle',
    onDeckChange() {},
    onSave() {},
  };
  const lookup = {
    word: 'meaning',
    vi: true,
    close: { label: 'Đóng', onClose() {} },
    meaning: 'nghĩa',
    language: 'vi',
    engineLabel: 'Google',
    audio: { label: 'Nghe', onListen() {} },
    definitions: [{ partOfSpeech: 'noun', definition: 'example', example: '' }],
  };
  const idle = renderUiMarkup('popup-lookup-result', { ...lookup, actions });
  assert.match(idle, /class="listen-button" aria-label="Nghe"/);
  assert.match(idle, /class="hover-word">meaning/);
  assert.match(idle, /role="tab"[^>]*aria-selected="true"[^>]*>Bản dịch/);
  assert.match(idle, /role="tab"[^>]*aria-selected="false"[^>]*>Định nghĩa/);
  assert.ok(idle.indexOf('ql-save-btn') < idle.indexOf('class="ql-def"'));
  assert.match(renderUiMarkup('vocabulary.html'), /id="more-words".*?aria-controls="all-words"/);
  assert.match(idle, /<strong lang="vi">nghĩa<\/strong>/);
  assert.match(idle, /<select[^>]*class="lg-select[^>]*aria-label="Lưu vào bộ từ"/);
  assert.match(idle, /<option value="Deck A" selected="">Deck A<\/option>/);
  assert.match(idle, /<button type="button" class="lg-btn[^>]*>.*?<span>Lưu<\/span><\/button>/);

  const busy = renderUiMarkup('popup-lookup-result', {
    ...lookup,
    actions: { ...actions, state: 'saving', saveLabel: 'Đang lưu…' },
  });
  assert.match(busy, /<select[^>]*disabled=""/);
  assert.match(busy, /<button type="button" disabled="" aria-busy="true" class="lg-btn/);
  assert.match(busy, /<span>Đang lưu…<\/span>/);

  const pending = renderUiMarkup('popup-lookup-result', {
    ...lookup,
    actions: { ...actions, state: 'pending', saveLabel: 'Đã lưu trên thiết bị' },
  });
  assert.match(pending, /<select[^>]*disabled=""/);
  assert.match(pending, /<button[^>]*disabled=""[^>]*data-saved="true"/);
  assert.match(pending, /<span>Đã lưu trên thiết bị<\/span>/);
});

test('Quick Lookup previews the context and keeps meaning edits within the save contract', () => {
  const editor = {
    editing: false,
    meaning: 'ổn định',
    example: 'A persistent cough.',
    editLabel: 'Sửa nghĩa và ví dụ',
    meaningLabel: 'Nghĩa',
    exampleLabel: 'Câu ví dụ',
    cancelLabel: 'Hủy',
    onToggle() {},
    onInput() {},
  };
  const result = {
    word: 'persistent',
    vi: true,
    close: { label: 'Đóng', onClose() {} },
    meaning: editor.meaning,
    engineLabel: 'Dictionary',
    definitions: [],
    actions: {
      state: 'idle',
      deck: 'Daily',
      decks: ['Daily'],
      deckLabel: 'Bộ từ',
      saveLabel: 'Lưu',
      onDeckChange() {},
      onSave() {},
    },
  };
  const preview = renderUiMarkup('popup-lookup-result', { ...result, editor });
  assert.match(preview, /A <mark>persistent<\/mark> cough/);
  assert.match(preview, /role="tab"[^>]*>Ghi chú/);
  assert.match(preview, /aria-expanded="false">Sửa nghĩa và ví dụ/);
  const edit = renderUiMarkup('popup-lookup-result', {
    ...result,
    editor: { ...editor, editing: true, meaning: 'dai dẳng' },
  });
  assert.match(edit, /<textarea[^>]*maxLength="500"[^>]*>dai dẳng/i);
  assert.match(edit, /<textarea[^>]*maxLength="2000"[^>]*>A persistent cough/i);
});
