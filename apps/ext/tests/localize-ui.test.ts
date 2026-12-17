import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
test('language changes translate captured UI labels without touching React-owned or later user content', () => {
  const uiText = { data: 'Saved words', parentElement: { tagName: 'SPAN', closest: () => null } };
  const userText = { data: 'Saved words', parentElement: { tagName: 'SPAN' } };
  const reactOwner = {};
  const reactText = { data: 'Saved words', parentElement: { tagName: 'SPAN', closest: () => reactOwner } };
  const nodes: { data: string; parentElement: { tagName: string; closest?: () => unknown } }[] = [uiText, reactText];
  const label = {
    attrs: { 'aria-label': 'Search saved words' },
    getAttribute(name) {
      return this.attrs[name] || null;
    },
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    closest: () => null,
  };
  const reactLabel = { ...label, attrs: { ...label.attrs }, closest: () => reactOwner };
  const document = {
    documentElement: {} as { lang?: string },
    createTreeWalker() {
      let index = -1;
      return {
        nextNode() {
          return ++index < nodes.length;
        },
        get currentNode() {
          return nodes[index];
        },
      };
    },
  };
  const root: Record<string, any> = { querySelectorAll: () => [label, reactLabel] };
  const module = createModuleShim();
  const code = buildSync({
    entryPoints: [resolve(__dirname, '../src/ui/localize.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
  }).outputFiles[0].text;
  runInNewContext(code, { module, exports: module.exports, document, NodeFilter: { SHOW_TEXT: 4 } });
  const localize = module.exports.createUiLocalizer(root, '[data-vocabulary-react]');
  nodes.push(userText);
  localize('vi');
  assert.equal(uiText.data, 'Từ đã lưu');
  assert.equal(label.attrs['aria-label'], 'Tìm từ đã lưu');
  assert.equal(userText.data, 'Saved words');
  assert.equal(reactText.data, 'Saved words');
  assert.equal(reactLabel.attrs['aria-label'], 'Search saved words');
  assert.equal(document.documentElement.lang, 'vi');
  localize('en');
  assert.equal(uiText.data, 'Saved words');
  assert.equal(label.attrs['aria-label'], 'Search saved words');
});

test('fixed UI text is localized across Web and Extension markup', () => {
  const ts = require('typescript');
  const { readFileSync } = require('node:fs');
  const repo = resolve(__dirname, '../../..');
  const module = createModuleShim();
  const code = buildSync({
    entryPoints: [resolve(repo, 'packages/shared/src/i18n/index.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
  }).outputFiles[0].text;
  runInNewContext(code, { module, exports: module.exports });
  const translate = module.exports.translateFixedUi;
  // Product/provider names, symbols and example lesson content intentionally keep their language.
  const neutral = new Set([
    'VocaMori',
    'VOCAMORI',
    'YouTube',
    'Learning Center',
    'English',
    'Tiếng Việt',
    'Email',
    'Extension',
    'Google',
    'Google Translate',
    'SiliconFlow AI',
    'SiliconFlow AI (LLM)',
    'MyMemory',
    'LibreTranslate',
    'Microsoft Edge',
    'CC',
    '文A',
    'AI',
    'A',
    'A–Z',
    '×',
    'NASA/Goddard',
    'chrome://extensions',
    '/home',
    'video',
    'subtle',
    'There is a subtle difference in the way they tell the story.',
    'Có một khác biệt tinh tế trong cách họ kể câu chuyện.',
    'There is a',
    'difference in the way they tell the story.',
    'change in meaning.',
  ]);
  const extensionFiles = ['apps/ext/src/ui/popup/PopupMarkup.tsx', 'apps/ext/src/ui/sidepanel/VocabularyMarkup.tsx'];
  const webFiles = [
    'apps/web/src/app/page.tsx',
    'apps/web/src/app/home/page.tsx',
    'apps/web/src/app/learning/page.tsx',
    'apps/web/src/app/learning/youtube/page.tsx',
    'apps/web/src/features/learning-center/YouTubeStudio.tsx',
    ...[
      'RecallDeckWorkspace',
      'LearningCenterContext',
      'LearningCenterNav',
      'LearningCenterMenu',
      'SavedSentencesLibrary',
      'YouTubePlayer',
      'LanguagePicker',
    ].map((name) => `apps/web/src/features/learning-center/${name}.tsx`),
  ];
  const errors = [];
  for (const file of [...extensionFiles, ...webFiles]) {
    const source = ts.createSourceFile(
      file,
      readFileSync(resolve(repo, file), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const extensionMarkup = extensionFiles.includes(file);
    const check = (raw, direct) => {
      const text = raw.replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      if (!text || !/[A-Za-zÀ-ỹ]/.test(text) || neutral.has(text)) return;
      if ((direct && !extensionMarkup) || translate(text, 'en') === translate(text, 'vi'))
        errors.push(`${file}: ${text}`);
    };
    function visit(node) {
      if (ts.isJsxText(node)) check(node.text, true);
      if (
        ts.isJsxExpression(node) &&
        node.expression &&
        ts.isStringLiteral(node.expression) &&
        !ts.isJsxAttribute(node.parent)
      )
        check(node.expression.text, true);
      if (
        ts.isJsxAttribute(node) &&
        ['title', 'aria-label', 'placeholder', 'alt'].includes(node.name.text) &&
        node.initializer &&
        ts.isStringLiteral(node.initializer)
      )
        check(node.initializer.text, true);
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(source) === 'ui' &&
        node.arguments.length &&
        ts.isStringLiteral(node.arguments[0])
      )
        check(node.arguments[0].text, false);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(errors, [], `Fixed UI copy must use the two-language catalog:\n${errors.join('\n')}`);
});

test('subtitle labels and study counts retain their English identity and translate to Vietnamese', () => {
  const module = createModuleShim();
  const code = buildSync({
    entryPoints: [resolve(__dirname, '../../../packages/shared/src/i18n/index.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
  }).outputFiles[0].text;
  runInNewContext(code, { module, exports: module.exports });
  const translate = module.exports.translateFixedUi;
  for (const [english, vietnamese] of [
    ['Original', 'Bản gốc'],
    ['Translation', 'Bản dịch'],
    ['Bilingual', 'Song ngữ'],
    ['Multilingual', 'Đa ngôn ngữ'],
    ['Blur', 'Làm mờ'],
    ['Overview', 'Tổng quan'],
    ['5 Vocab', '5 từ'],
    ['10 Vocab', '10 từ'],
    ['20 Vocab', '20 từ'],
  ]) {
    assert.equal(translate(english, 'en'), english);
    assert.equal(translate(english, 'vi'), vietnamese);
  }
});

test('fixed UI translations do not map distinct English labels to the same Vietnamese label', () => {
  const ts = require('typescript');
  const { readFileSync } = require('node:fs');
  const file = resolve(__dirname, '../../../packages/shared/src/i18n/fixed-ui.ts');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const translations = new Map();
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === 'pairs' &&
      node.initializer &&
      ts.isArrayLiteralExpression(node.initializer)
    ) {
      for (const pair of node.initializer.elements) {
        if (
          !ts.isArrayLiteralExpression(pair) ||
          pair.elements.length !== 2 ||
          !pair.elements.every(ts.isStringLiteral)
        )
          continue;
        const [english, vietnamese] = pair.elements.map((value) => value.text);
        const previous = translations.get(vietnamese);
        assert.ok(!previous || previous === english, `Ambiguous translation: ${vietnamese} (${previous}, ${english})`);
        translations.set(vietnamese, english);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(translations.size > 100, 'The fixed UI catalog should be checked');
});
