import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const __dirname = import.meta.dirname;
const source = readFileSync(resolve(__dirname, '../src/content/web/drag-card.ts'), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'cjs' });
const loadedModule = createModuleShim();
runInNewContext(code, { module: loadedModule, exports: loadedModule.exports });
const { makeDraggableCard } = loadedModule.exports;

test('translation card moves by its header and remains within the viewport', () => {
  const listeners: Record<string, any> = {};
  const card = {
    style: {} as Partial<CSSStyleDeclaration>,
    addEventListener: (name, callback) => {
      listeners[name] = callback;
    },
    getBoundingClientRect: () => ({
      left: Number.parseInt(card.style.left || '100', 10),
      top: Number.parseInt(card.style.top || '100', 10),
      width: 300,
      height: 180,
    }),
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
  };
  const header = { closest: (selector) => (selector.includes('.long-head') ? {} : null) };
  makeDraggableCard(card, () => ({ width: 600, height: 400 }));
  listeners.pointerdown({ button: 0, pointerId: 1, clientX: 110, clientY: 110, target: header, preventDefault() {} });
  listeners.pointermove({ pointerId: 1, clientX: 150, clientY: 140 });
  assert.equal(card.style.left, '140px');
  assert.equal(card.style.top, '130px');
  listeners.pointermove({ pointerId: 1, clientX: 2000, clientY: 2000 });
  assert.equal(card.style.left, '288px');
  assert.equal(card.style.top, '208px');
  listeners.pointerup({ pointerId: 1 });
  listeners.pointermove({ pointerId: 1, clientX: 0, clientY: 0 });
  assert.equal(card.style.left, '288px');
});

test('dragging does not intercept card action buttons', () => {
  const listeners: Record<string, any> = {};
  const card = {
    style: {} as Partial<CSSStyleDeclaration>,
    addEventListener: (name, callback) => {
      listeners[name] = callback;
    },
    getBoundingClientRect: () => ({ left: 100, top: 100, width: 300, height: 180 }),
  };
  makeDraggableCard(card, () => ({ width: 600, height: 400 }));
  const button = {
    closest: (selector) => (selector.includes('button') || selector.includes('.long-head') ? {} : null),
  };
  listeners.pointerdown({ button: 0, pointerId: 1, clientX: 110, clientY: 110, target: button });
  listeners.pointermove({ pointerId: 1, clientX: 150, clientY: 140 });
  assert.equal(card.style.left, undefined);
});

import { selectionPosition } from '../src/content/web/selection-position';

test('a measured reading card avoids the selected line and respects the viewport edges', () => {
  const card = { width: 352, height: 165 };
  const viewport = { width: 920, height: 630 };
  const top = { left: 215, top: 102, bottom: 126, width: 68 };
  assert.equal(selectionPosition(top, card, viewport).top, 135);
  assert.deepEqual(selectionPosition({ ...top, top: 540, bottom: 564, left: 840 }, card, viewport), {
    left: 556,
    top: 366,
  });
  const side = selectionPosition({ left: 10, width: 100, top: 86, bottom: 116 }, card, { width: 600, height: 236 });
  assert.equal(side.left, 119);
});

test('caption cards prefer the upper gap even when the lower gap also fits', () => {
  const band = { left: 380, width: 44, top: 450, bottom: 590 };
  for (const height of [140, 203, 420]) {
    const card = selectionPosition(band, { width: 352, height }, { width: 1360, height: 1100 }, true);
    assert.equal(card.left, 226);
    assert.equal(card.top + height, 441);
  }
});
