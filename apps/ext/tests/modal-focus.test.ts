import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { transformSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const __dirname = import.meta.dirname;
function fixture() {
  const listeners: Record<string, any> = {};
  const document = {
    activeElement: null,
    addEventListener: (name, callback) => {
      listeners[name] = callback;
    },
    removeEventListener: (name) => {
      delete listeners[name];
    },
  };
  class Element {
    [key: string]: any;
    constructor(name) {
      this.name = name;
      this.isConnected = true;
    }
    focus() {
      document.activeElement = this;
    }
    getClientRects() {
      return [1];
    }
    closest() {
      return null;
    }
  }
  const opener = new Element('opener');
  opener.focus();
  const first = new Element('first');
  const last = new Element('last');
  const modal = new Element('modal');
  modal.querySelectorAll = () => [first, last];
  modal.querySelector = () => first;
  modal.contains = (element) => element === first || element === last || element === modal;
  let cleanup;
  let closes = 0;
  const react = {
    useRef: (value) => ({ current: value === null ? modal : value }),
    useEffect: (effect) => {
      cleanup = effect();
    },
  };
  const source = readFileSync(resolve(__dirname, '../../web/src/features/learning-center/useModalFocus.ts'), 'utf8');
  const js = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
  const module = createModuleShim();
  const window: Record<string, any> = {
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame() {},
  };
  runInNewContext(js, {
    module,
    exports: module.exports,
    require: (name) => {
      assert.equal(name, 'react');
      return react;
    },
    document,
    window,
    HTMLElement: Element,
  });
  module.exports.useModalFocus(true, false, () => {
    closes++;
  });
  const key = (key, shiftKey = false) => {
    let prevented = false;
    listeners.keydown({
      key,
      shiftKey,
      preventDefault() {
        prevented = true;
      },
    });
    return prevented;
  };
  return { document, first, last, opener, key, cleanup: () => cleanup(), closes: () => closes };
}

test('modal focus wraps in both directions, dismisses on Escape and restores its opener', () => {
  const f = fixture();
  assert.equal(f.document.activeElement, f.first);
  assert.equal(f.key('Tab', true), true);
  assert.equal(f.document.activeElement, f.last);
  assert.equal(f.key('Tab'), true);
  assert.equal(f.document.activeElement, f.first);
  assert.equal(f.key('Escape'), true);
  assert.equal(f.closes(), 1);
  f.cleanup();
  assert.equal(f.document.activeElement, f.opener);
});
