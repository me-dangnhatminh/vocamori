import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { renderUiMarkup } from './render-ui-markup.ts';

const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
const { outputFiles } = buildSync({
  entryPoints: [`${root}/../../packages/shared/src/index.ts`],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
});
const compiledModule = createModuleShim();
runInNewContext(outputFiles[0].text, {
  module: compiledModule,
  exports: compiledModule.exports,
});

const { DEFAULT_HIGHLIGHT_COLOR, HIGHLIGHT_STYLE_LABELS, normalizeHighlightColor, normalizeHighlightStyle } =
  compiledModule.exports;
const markup = renderUiMarkup('vocabulary.html');
const controller = readFileSync(`${root}/src/ui/sidepanel/controller.ts`, 'utf8');
const styles = readFileSync(`${root}/src/features/highlighting/highlight.css`, 'utf8');

test('highlight style values and colors normalize to the shared contract', () => {
  assert.deepEqual(Object.keys(HIGHLIGHT_STYLE_LABELS), [
    'annotation',
    'color',
    'opacity',
    'underline',
    'bold',
    'text-color',
  ]);
  assert.equal(normalizeHighlightStyle('text-color'), 'text-color');
  assert.equal(normalizeHighlightStyle('unsupported'), 'text-color');
  assert.equal(normalizeHighlightColor('#Ab12Ef'), '#Ab12Ef');
  assert.equal(normalizeHighlightColor('red'), DEFAULT_HIGHLIGHT_COLOR);
});

test('all highlight modes share the color picker and matching preview/page styles', () => {
  for (const style of Object.keys(HIGHLIGHT_STYLE_LABELS)) {
    assert.match(markup, new RegExp(`value="${style}"`));
    assert.match(styles, new RegExp(`\\[data-style=['"]${style}['"]\\]`));
  }
  assert.match(markup, /id="highlight-color"/);
  assert.match(markup, /type="color"/);
  assert.match(controller, /applyHighlightAppearance\(\$\(['"]#style-preview['"]\), style, color\)/);
  assert.doesNotMatch(controller, /highlight-color-row['"]\)\.hidden\s*=/);

  const softRule = styles.match(/\[data-style=['"]opacity['"]\]\s*\{([^}]*)\}/)?.[1] || '';
  const boldRule = styles.match(/\[data-style=['"]bold['"]\]\s*\{([^}]*)\}/)?.[1] || '';
  const textColorRule = styles.match(/\[data-style=['"]text-color['"]\]\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(softRule, /--lingora-highlight-color/);
  assert.match(boldRule, /--lingora-highlight-color/);
  assert.match(textColorRule, /color:\s*var\(--lingora-highlight-color/);
  assert.doesNotMatch(textColorRule, /background|font-weight/);
});
