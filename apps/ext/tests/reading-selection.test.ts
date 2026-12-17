import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createModuleShim } from '../../../scripts/testing/module-shim';

const { outputFiles } = buildSync({
  entryPoints: [resolve(import.meta.dirname, '../src/content/web/selection.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
});
const loaded = createModuleShim();
const document = { activeElement: null };
runInNewContext(outputFiles[0].text, {
  module: loaded,
  exports: loaded.exports,
  Node: { ELEMENT_NODE: 1 },
  document,
});
const { readSelection, nearbyContext, selectionNavigation } = loaded.exports;

function selection(prose: string, selected: string) {
  const parent = {
    nodeType: 1,
    innerText: prose,
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const node = { parentElement: parent, nodeType: 3 };
  const range = {
    commonAncestorContainer: parent,
    startContainer: node,
    startOffset: prose.lastIndexOf(selected),
    intersectsNode: () => false,
    cloneRange: () => ({
      selectNodeContents() {},
      setEnd(container, offset) {
        assert.equal(container, node);
        assert.equal(offset, prose.lastIndexOf(selected));
      },
      toString: () => prose.slice(0, prose.lastIndexOf(selected)),
    }),
    getBoundingClientRect: () => ({ left: 140, top: 20, height: 24, width: 45 }),
  };
  return {
    rangeCount: 1,
    anchorNode: node,
    focusNode: node,
    getRangeAt: () => range,
    toString: () => selected,
  };
}

test('selection context uses the chosen occurrence after normalizing whitespace and Unicode', () => {
  const value = selection('   I left the bank.\n\n   She sat on the river bank.\nNext sentence.', 'bank');
  const result = readSelection(value);
  assert.equal(result.text, 'bank');
  assert.equal(result.context, 'She sat on the river bank.');
  assert.equal(result.word, true);
  const vietnamese = readSelection(selection('Cô ngồi trên bờ\t\tsông.', 'bờ\t\tsông'));
  assert.equal(vietnamese.context, 'Cô ngồi trên bờ sông.');
  assert.equal(vietnamese.text, 'bờ sông');
  assert.equal(vietnamese.word, false);
});

test('a short selection stays inside the bounded context even at the end of a long sentence', () => {
  const prose = 'Preface. ' + 'word '.repeat(160) + 'river bank. Later.';
  const context = readSelection(selection(prose, 'bank')).context;
  assert.ok(context.length <= 400);
  assert.ok(context.endsWith('river bank.'));
  assert.equal(nearbyContext('First line. Next line. More.', 'line. Next', 6), 'line. Next');
  assert.equal(nearbyContext('No match', 'other', -1), 'other');
  const long = 'x'.repeat(400);
  assert.equal(readSelection(selection(long, long)).context, '');
});

test('a native editor, an editable selection endpoint or a range crossing a draft prevents lookup', () => {
  const value = selection('Read this draft', 'Read');
  const editor = { nodeType: 1, isContentEditable: true, closest: () => null };
  try {
    document.activeElement = { shadowRoot: { activeElement: editor } };
    assert.equal(readSelection(value), null);
  } finally {
    document.activeElement = null;
  }
  assert.equal(readSelection({ ...value, anchorNode: editor }), null);
  assert.equal(readSelection({ ...value, focusNode: editor }), null);
  const range = value.getRangeAt();
  range.commonAncestorContainer.querySelectorAll = () => [editor];
  range.intersectsNode = () => true;
  assert.equal(readSelection(value), null);
  range.intersectsNode = () => false;
  range.commonAncestorContainer.querySelector = () => editor;
  assert.equal(readSelection(value).context, 'Read', 'a nearby draft is excluded from the context');
});

test('keyboard lookup ignores shortcuts and text composition, and respects a consumed key event', () => {
  assert.equal(selectionNavigation({ key: 'ArrowRight', shiftKey: true }), true);
  assert.equal(selectionNavigation({ key: 'End', shiftKey: true }), true);
  assert.equal(selectionNavigation({ key: 'T', shiftKey: true }), false);
  assert.equal(selectionNavigation({ key: 'ArrowLeft', isComposing: true }), false);
  assert.equal(selectionNavigation({ key: 'ArrowDown', defaultPrevented: true }), false);
});

test('contextual meanings keep provider output, respect a selected sense and never replace an unrelated target', async () => {
  const { explainTerm, readingPair } = await import('../src/content/web/insight');
  const context = 'She runs a company.';
  const input = { translation: 'chạy', chosen: '' };
  const view = explainTerm('runs', context, 'en', 'vi', 'vi', 'B1', input);
  assert.equal(input.translation, 'điều hành');
  assert.ok(view.choices.includes('chạy'));
  input.chosen = 'chạy';
  explainTerm('runs', context, 'en', 'vi', 'vi', 'B1', input);
  assert.equal(input.translation, 'chạy');
  const other = { translation: '経営する' };
  explainTerm('runs', context, 'en', 'ja', 'vi', 'A2', other);
  assert.equal(other.translation, '経営する');
  assert.deepEqual(readingPair('今日はいい天気です。', 'en', 'vi', true), { source: 'ja', target: 'vi' });
  assert.deepEqual(readingPair('tôi học tiếng Anh', 'en', 'vi', true), { source: 'vi', target: 'en' });
  assert.deepEqual(readingPair('tôi học tiếng Anh', 'en', 'vi', false), { source: 'en', target: 'vi' });
});

test('saved phrases span inline formatting and every fragment resolves the same original text', () => {
  const scan = createModuleShim();
  const markers = [];
  const block = { nodeType: 1, display: 'block', parentElement: null, closest: () => null };
  const text = (data: string) => ({
    data,
    nodeValue: data,
    length: data.length,
    nodeType: 3,
    parentElement: block,
    replaceWith(part) {
      markers.push(...(part.children || [part]));
    },
  });
  const before = text('They put');
  const middle = text(' \n');
  const last = text('off work.');
  const inline = {
    nodeType: 1,
    display: 'inline',
    parentElement: block,
    firstChild: last,
    matches: () => false,
    closest: () => null,
  };
  Object.assign(before, { nextSibling: middle });
  Object.assign(middle, { nextSibling: inline, previousSibling: before });
  Object.assign(last, { parentElement: inline });
  const all = [before, middle, last];
  const mark = () => ({
    nodeType: 1,
    dataset: {},
    style: { setProperty() {} },
    cloneNode: mark,
    isConnected: true,
    closest: () => null,
  });
  const doc = {
    createTreeWalker() {
      let i = -1;
      return {
        nextNode: () => all[++i],
        get currentNode() {
          return all[i];
        },
      };
    },
    createElement: mark,
    createTextNode: (textContent) => ({ textContent }),
    createDocumentFragment: () => ({
      children: [],
      append(node) {
        this.children.push(node);
      },
    }),
    createRange: () => ({
      start: 0,
      end: 0,
      setStartBefore(node) {
        this.start = markers.indexOf(node);
      },
      setEndAfter(node) {
        this.end = markers.indexOf(node) + 1;
      },
      toString() {
        return markers
          .slice(this.start, this.end)
          .map((x) => x.textContent)
          .join('');
      },
    }),
  };
  runInNewContext(
    buildSync({
      entryPoints: [resolve(import.meta.dirname, '../src/content/web/scan.ts')],
      bundle: true,
      write: false,
      format: 'cjs',
    }).outputFiles[0].text,
    {
      module: scan,
      exports: scan.exports,
      document: doc,
      Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
      NodeFilter: { SHOW_TEXT: 4 },
      getComputedStyle: (element) => element,
    },
  );
  const highlight = () =>
    scan.exports.highlightTree(block, ['put off'], 'saved', { style: 'underline', color: '#e7853d' });
  highlight();
  assert.equal(markers.map((node) => node.textContent).join(''), 'They put \noff work.');
  const parts = markers.filter((node) => node.dataset);
  assert.deepEqual(
    parts.map((part) => part.dataset.vocamoriPart),
    ['first', 'middle', 'last'],
  );
  for (const part of parts) assert.equal(scan.exports.highlightRange(part).toString(), 'put \noff');
  markers.length = 0;
  inline.display = 'block';
  highlight();
  assert.equal(markers.length, 0, 'no match across paragraphs');
  inline.display = 'inline';
  inline.matches = () => true;
  highlight();
  assert.equal(markers.length, 0, 'no match across excluded elements');
});
