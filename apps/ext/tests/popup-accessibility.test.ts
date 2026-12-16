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
    entryPoints: [resolve(__dirname, '../src/ui/popup/tabs.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
  }).outputFiles[0].text;
  const module = createModuleShim();
  runInNewContext(output, { module, exports: module.exports });
  const root: Record<string, any> = { activeElement: null };
  const names = ['controls', 'lookup', 'shelf'];
  const tabs = names.map((name) => ({
    dataset: { popupTab: name },
    attrs: {},
    listeners: {} as Record<string, (...args: any[]) => void>,
    tabIndex: name === 'controls' ? 0 : -1,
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
  const views = names.map((name) => ({ dataset: { popupView: name }, hidden: name !== 'controls' }));
  const nav = {
    listeners: {} as Record<string, (...args: any[]) => void>,
    addEventListener(key, fn) {
      this.listeners[key] = fn;
    },
  };
  root.querySelectorAll = (selector) => (selector === '[data-popup-tab]' ? tabs : views);
  root.querySelector = () => nav;
  module.exports.mountPopupTabs(root);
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

test('popup tab panels and sign-in controls have accessible names', () => {
  const html = renderUiMarkup('popup.html');
  for (const name of ['controls', 'lookup', 'shelf']) {
    assert.match(html, new RegExp(`id="popup-tab-btn-${name}"[^>]*aria-controls="tab-${name}"`));
    assert.match(html, new RegExp(`id="tab-${name}"[^>]*role="tabpanel"[^>]*aria-labelledby="popup-tab-btn-${name}"`));
  }
  assert.match(html, /aria-label="Email"[^>]*id="email"/);
  assert.match(html, /aria-label="Password"[^>]*id="password"/);
  assert.match(html, /id="popup-tab-btn-lookup"[^>]*tabindex="0"[^>]*aria-selected="true"/);
  assert.match(html, /id="tab-controls"[^>]*hidden=""/);
  assert.match(html, /<label for="quick-lookup-input">Word or phrase to translate<\/label>/);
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

test('popup tabs support arrow keys, Home and End with roving focus', () => {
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
    deckLabel: 'Lưu vào Deck',
    saveLabel: 'Lưu',
    state: 'idle',
    onDeckChange() {},
    onSave() {},
  };
  const lookup = {
    meaning: 'nghĩa',
    language: 'vi',
    engineLabel: 'Google',
    audio: { label: 'Nghe', onListen() {} },
    definitions: [{ partOfSpeech: 'noun', definition: 'example', example: '' }],
  };
  const idle = renderUiMarkup('popup-lookup-result', { ...lookup, actions });
  assert.match(idle, /class="listen-button".*?Nghe<\/button>/);
  assert.ok(idle.indexOf('ql-save-btn') < idle.indexOf('class="ql-def"'));
  assert.match(renderUiMarkup('popup.html'), /id="more-saved-words".*?aria-controls="words"/);
  assert.match(idle, /<strong lang="vi">nghĩa<\/strong>/);
  assert.match(idle, /<select[^>]*class="lg-select[^>]*aria-label="Lưu vào Deck"/);
  assert.match(idle, /<option value="Deck A" selected="">Deck A<\/option>/);
  assert.match(idle, /<button type="button" class="lg-btn[^>]*><span>Lưu<\/span><\/button>/);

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
