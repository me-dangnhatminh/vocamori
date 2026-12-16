import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
const components = {
  'popup.html': ['src/ui/popup/PopupMarkup.tsx', 'PopupMarkup'],
  'popup-lookup-result': ['src/ui/popup/PopupLookupResult.tsx', 'PopupLookupResult'],
  'practice-card': ['src/ui/sidepanel/PracticeCard.tsx', 'PracticeCard'],
  'vocabulary.html': ['src/ui/sidepanel/VocabularyMarkup.tsx', 'VocabularyMarkup'],
};
const rendered = new Map();

function renderUiMarkup(page: keyof typeof components, props?: Record<string, unknown>) {
  if (!props && rendered.has(page)) return rendered.get(page);
  const [entryPoint, exportName] = components[page] || [];
  if (!entryPoint) throw new Error(`Unknown extension UI page: ${page}`);

  const { outputFiles } = buildSync({
    entryPoints: [resolve(root, entryPoint)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
  });
  const compiled = createModuleShim();
  new Function('require', 'module', 'exports', outputFiles[0].text)(require, compiled, compiled.exports);
  const markup = renderToStaticMarkup(React.createElement(compiled.exports[exportName], props));
  if (!props) rendered.set(page, markup);
  return markup;
}

export { renderUiMarkup };
