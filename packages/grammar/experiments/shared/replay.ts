import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPreview } from '../../scripts/build-preview.ts';
import { read } from './evaluation.ts';

type Replay = 'pattern' | 'contextual' | 'clause' | 'competition';

function controls(page: Replay, extension: 'css' | 'js') {
  const folder = page === 'competition' ? 'clause-competition' : page;
  return readFileSync(resolve(import.meta.dirname, '..', folder, 'replay', 'controls.' + extension), 'utf8');
}

// Preserve the original stylesheet order and separators in saved offline pages.
function styles(page: Replay) {
  const pattern = controls('pattern', 'css');
  if (page === 'pattern') return pattern;
  const contextual = controls('contextual', 'css');
  if (page === 'contextual') return pattern + contextual;
  const clause = [pattern, contextual, controls('clause', 'css')].join('\n');
  return page === 'clause' ? clause : clause + controls('competition', 'css');
}

// Offline pages embed the same labels and keep the original prediction keys.
function namedControls(names: Record<string, string>) {
  return `const modes=${JSON.stringify(names)};
const mode = document.querySelector('.switch');
mode.setAttribute('aria-label', 'Phương pháp nhận diện');
function bindMethods(choose) {
  for (const button of mode.children) button.hidden = true;
  for (const [code, name] of Object.entries(modes)) {
    const item = document.createElement('button');
    item.dataset.variant = code;
    item.title = name + ' · ' + code;
    item.textContent = name;
    item.append(document.createElement('span'));
    item.onclick = () => choose(code);
    mode.append(item);
  }
}`;
}

export function buildReplay<Item, Prediction, Trace>(
  page: Replay,
  names: Record<string, string>,
  prepareItems: (rows: Item[], predictions: Prediction[], traces?: Trace[]) => object[],
) {
  const [answers, predictions, output, traces] = process.argv.slice(2);
  const items = prepareItems(read(answers), read(predictions), page !== 'pattern' && traces ? read(traces) : undefined);

  const html = readFileSync(new URL(buildPreview()), 'utf8');
  const marker = 'renderSample(preview ? 1 : 0)';
  if (!html.includes(marker)) throw new Error('Missing Passage Card initialization');
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const result = html
    .replace('</style>', () => styles(page) + '</style>')
    .replace(marker, () => `${namedControls(names)}\nconst runs=${payload};\n${controls(page, 'js')}`);
  const destination = resolve(output ?? `packages/grammar/dist/${page}.html`);
  writeFileSync(destination, result);
  console.log(pathToFileURL(destination).href);
}
