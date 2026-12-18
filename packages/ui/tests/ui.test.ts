import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const uiRoot = path.resolve(__dirname, '..');

function loadTsModule(entryFile) {
  const result = buildSync({
    entryPoints: [entryFile],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['react', 'react-dom', 'react-dom/server'],
  });
  const code = result.outputFiles[0].text;
  const mod = createModuleShim();
  const dir = path.dirname(entryFile);
  const customRequire = (id) => {
    if (id === 'react') return React;
    if (id === 'react-dom/server') return { renderToStaticMarkup };
    return require(id);
  };
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', code);
  fn(mod.exports, customRequire, mod, entryFile, dir);
  return mod.exports;
}

test('1. Package structure & configuration are production-ready and free of circular/app dependencies', () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(uiRoot, 'package.json'), 'utf8'));
  assert.equal(pkgJson.name, '@vocamori/ui');
  assert.equal(pkgJson.sideEffects.includes('./src/styles/*.css'), true);
  assert.ok(pkgJson.exports['.']);
  assert.ok(pkgJson.exports['./tokens']);
  assert.ok(pkgJson.exports['./tokens.css']);
  assert.ok(pkgJson.exports['./styles.css']);

  // Verify brand SVG assets exist
  const assetsDir = path.join(uiRoot, 'src', 'assets');
  assert.ok(fs.existsSync(path.join(assetsDir, 'vocamori-app-icon.svg')));
  assert.ok(fs.existsSync(path.join(assetsDir, 'vocamori-logo-horizontal.svg')));
  assert.ok(fs.existsSync(path.join(assetsDir, 'vocamori-logo-stacked-with-tagline.svg')));

  // Verify no imports from apps/web or apps/ext exist anywhere in packages/ui/src
  const srcFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|css)$/.test(entry.name)) srcFiles.push(full);
    }
  }
  walk(path.join(uiRoot, 'src'));
  assert.ok(srcFiles.length >= 15, 'Should have modular source files');

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      content,
      /(?:import|from)\s+["'][^"']*apps\/(web|extension)/,
      `Forbidden app import in ${file}`,
    );
    assert.doesNotMatch(
      content,
      /(?:import|from)\s+["']@vocamori\/design-tokens/,
      `Leftover design-tokens import in ${file}`,
    );
  }
});

test('2. Design Tokens CSS & TypeScript exports preserve the app token contract', () => {
  const tokensCss = fs.readFileSync(path.join(uiRoot, 'src', 'styles', 'tokens.css'), 'utf8');
  const root = tokensCss.match(/:root\s*\{([^}]+)\}/)?.[1];
  assert.ok(root, 'Expected a :root token block');
  const rootVars = new Map(
    [...root.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]),
  );
  assert.ok(rootVars.size >= 106, 'App token names must remain available');
  assert.equal(rootVars.get('--primitive-cream'), '#fdfcf8');
  assert.equal(rootVars.get('--color-bg-surface'), 'var(--primitive-white)');
  assert.equal(rootVars.get('--color-study-accent'), 'var(--primitive-mint)');

  // Check Dark Mode and Study Surface support in tokens.css
  assert.match(tokensCss, /\[data-theme=['"]dark['"]\]/);
  assert.match(tokensCss, /\[data-surface=['"]study['"]\]/);

  // Check TypeScript token object parity
  const ui = loadTsModule(path.join(uiRoot, 'src', 'index.ts'));
  assert.equal(ui.cssVar('color-action-primary'), 'var(--color-action-primary)');
  assert.equal(ui.tokens.colors.semantic.actionPrimary, 'var(--color-action-primary)');
  assert.equal(ui.tokens.colors.study.accent, 'var(--color-study-accent)');
  assert.equal(ui.tokens.spacing[4], 'var(--space-4)');
  assert.equal(ui.tokens.radii.lg, 'var(--radius-lg)');
  assert.equal(ui.tokens.breakpoints.tablet, 800);
  for (const [name, value] of Object.entries(ui.primitiveColors)) {
    const key = '--primitive-' + name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
    const css = rootVars.get(key);
    assert.equal(css?.startsWith('var(') ? rootVars.get(css.slice(4, -1)) : css, value, key);
  }
  assert.equal(ui.themes.light.actionPrimary, ui.primitiveColors.teal);
  assert.equal(ui.themes.dark.actionPrimary, ui.primitiveColors.mint);
  assert.equal(ui.themes.study.actionPrimary, ui.themes.dark.actionPrimary);
  assert.deepEqual(Object.keys(ui.themes), ['light', 'dark', 'study']);
});

test('3. Utilities (cn, composeRefs) work accurately', () => {
  const ui = loadTsModule(path.join(uiRoot, 'src', 'index.ts'));
  assert.equal(
    ui.cn('lg-btn', false && 'hidden', null, undefined, [
      'lg-btn-primary',
      { 'is-active': true, 'is-disabled': false },
    ]),
    'lg-btn lg-btn-primary is-active',
  );

  let refA = null;
  const refB = { current: null };
  const combined = ui.composeRefs((node) => {
    refA = node;
  }, refB);
  const fakeNode = { id: 'test-el' };
  combined(fakeNode);
  assert.equal(refA, fakeNode);
  assert.equal(refB.current, fakeNode);
});

test('4. Brand <Logo /> renders icon, horizontal, and stacked variants with theme & size support', () => {
  const ui = loadTsModule(path.join(uiRoot, 'src', 'index.ts'));

  const iconHtml = renderToStaticMarkup(React.createElement(ui.Logo, { variant: 'icon', size: 'md' }));
  assert.match(iconHtml, /viewBox="0 0 512 512"/);
  assert.match(iconHtml, /<title[^>]*>VocaMori<\/title>/);
  assert.match(iconHtml, /role="img"/);
  assert.match(iconHtml, /width="32"/);

  const horizontalDarkHtml = renderToStaticMarkup(
    React.createElement(ui.Logo, { variant: 'horizontal', size: 'lg', theme: 'dark', label: 'VocaMori Brand' }),
  );
  assert.match(horizontalDarkHtml, /viewBox="0 0 1350 320"/);
  assert.match(horizontalDarkHtml, /<title[^>]*>VocaMori Brand<\/title>/);
  assert.match(horizontalDarkHtml, /data-theme="dark"/);

  const stackedHtml = renderToStaticMarkup(
    React.createElement(ui.Logo, { variant: 'stacked', size: 'xl', theme: 'light' }),
  );
  assert.match(stackedHtml, /viewBox="0 0 960 670"/);
  assert.match(stackedHtml, /data-variant="stacked"/);
  assert.match(stackedHtml, /Grow your vocabulary naturally\./);
  const withoutTagline = renderToStaticMarkup(React.createElement(ui.Logo, { variant: 'stacked', showTagline: false }));
  assert.doesNotMatch(withoutTagline, /Grow your vocabulary/);
});

test('5. Layout & Typography components render semantic tags and token styles', () => {
  const ui = loadTsModule(path.join(uiRoot, 'src', 'index.ts'));

  const layoutHtml = renderToStaticMarkup(
    React.createElement(
      ui.Stack,
      { gap: 4 },
      React.createElement(
        ui.Flex,
        { justify: 'space-between', align: 'center' },
        React.createElement(ui.Heading, { as: 'h2', size: 'lg' }, 'Title'),
        React.createElement(ui.Text, { tone: 'muted', size: 'sm' }, 'Subtitle'),
      ),
      React.createElement(ui.Separator, { orientation: 'horizontal' }),
      React.createElement(ui.Grid, { columns: 3, gap: 2 }, React.createElement(ui.Box, { as: 'section' }, 'Cell')),
    ),
  );

  assert.match(layoutHtml, /<h2 class="lg-heading lg-heading-lg lg-tone-primary lg-weight-bold">Title<\/h2>/);
  assert.match(layoutHtml, /<p class="lg-text lg-text-sm lg-tone-muted lg-weight-regular">Subtitle<\/p>/);
  assert.match(layoutHtml, /data-orientation="horizontal" class="lg-separator"/);
  assert.match(layoutHtml, /<section class="lg-box">Cell<\/section>/);
});

test('6. Form components (Button, Input, Textarea, Checkbox, RadioGroup, Switch, Select) render with full A11y', () => {
  const ui = loadTsModule(path.join(uiRoot, 'src', 'index.ts'));

  const btnLoadingHtml = renderToStaticMarkup(
    React.createElement(ui.Button, { variant: 'primary', size: 'md', loading: true }, 'Save'),
  );
  assert.match(btnLoadingHtml, /aria-busy="true"/);
  assert.match(btnLoadingHtml, /disabled=""/);
  assert.match(btnLoadingHtml, /lg-spinner/);

  const inputInvalidHtml = renderToStaticMarkup(
    React.createElement(ui.Input, { invalid: true, leftAddon: '🔍', defaultValue: 'hello' }),
  );
  assert.match(inputInvalidHtml, /aria-invalid="true"/);
  assert.match(inputInvalidHtml, /lg-input-addon-left/);

  const switchHtml = renderToStaticMarkup(React.createElement(ui.Switch, { checked: true, label: 'Auto play' }));
  assert.match(switchHtml, /role="switch"/);
  assert.match(switchHtml, /aria-checked="true"/);
  assert.match(switchHtml, /Auto play/);

  const radioGroupHtml = renderToStaticMarkup(
    React.createElement(ui.RadioGroup, {
      name: 'level',
      value: 'b2',
      options: [
        { value: 'b1', label: 'B1' },
        { value: 'b2', label: 'B2' },
      ],
    }),
  );
  assert.match(radioGroupHtml, /role="radiogroup"/);
  assert.match(radioGroupHtml, /checked=""/);

  const selectHtml = renderToStaticMarkup(
    React.createElement(ui.Select, {
      placeholder: 'Choose language',
      options: [
        { value: 'en', label: 'English' },
        { value: 'vi', label: 'Vietnamese' },
      ],
      defaultValue: 'en',
    }),
  );
  assert.match(selectHtml, /<select/);
  assert.match(selectHtml, /Choose language/);
  assert.match(selectHtml, /Vietnamese/);
});

test('7. Display, Navigation & Feedback components render cleanly with ARIA contracts', () => {
  const ui = loadTsModule(path.join(uiRoot, 'src', 'index.ts'));

  // Card, Badge, Avatar, Skeleton
  const displayHtml = renderToStaticMarkup(
    React.createElement(
      ui.Card,
      { variant: 'elevated' },
      React.createElement(
        ui.CardHeader,
        null,
        React.createElement(ui.CardTitle, null, 'Vocab Card'),
        React.createElement(ui.CardDescription, null, 'Daily review'),
      ),
      React.createElement(
        ui.CardContent,
        null,
        React.createElement(ui.Badge, { variant: 'success' }, 'Mastered'),
        React.createElement(ui.Avatar, { name: 'VocaMori User', size: 'md' }),
        React.createElement(ui.Skeleton, { width: 120, height: 16 }),
      ),
    ),
  );
  assert.match(displayHtml, /lg-card-elevated/);
  assert.match(displayHtml, /lg-badge-success/);
  assert.match(displayHtml, /VU/); // Avatar initials from "VocaMori User"
  assert.match(displayHtml, /lg-skeleton/);

  // Tabs
  const tabsHtml = renderToStaticMarkup(
    React.createElement(
      ui.Tabs,
      { defaultValue: 'tab1' },
      React.createElement(
        ui.TabsList,
        null,
        React.createElement(ui.TabsTrigger, { value: 'tab1' }, 'Tab 1'),
        React.createElement(ui.TabsTrigger, { value: 'tab2' }, 'Tab 2'),
      ),
      React.createElement(ui.TabsContent, { value: 'tab1' }, 'Panel 1 Content'),
      React.createElement(ui.TabsContent, { value: 'tab2' }, 'Panel 2 Content'),
    ),
  );
  assert.match(tabsHtml, /role="tablist"/);
  assert.match(tabsHtml, /role="tab"/);
  assert.match(tabsHtml, /aria-selected="true"/);
  assert.match(tabsHtml, /Panel 1 Content/);
  assert.doesNotMatch(tabsHtml, /Panel 2 Content/);

  // Alert & Dialog
  const feedbackHtml = renderToStaticMarkup(
    React.createElement(
      React.Fragment,
      null,
      React.createElement(
        ui.Alert,
        { variant: 'warning', title: 'Connection unstable', onDismiss: () => {} },
        'Retrying...',
      ),
      React.createElement(
        ui.Dialog,
        { open: true, title: 'Confirm Delete', description: 'Cannot be undone' },
        React.createElement('p', null, 'Body text'),
      ),
    ),
  );
  assert.match(feedbackHtml, /role="alert"/);
  assert.match(feedbackHtml, /Connection unstable/);
  assert.match(feedbackHtml, /role="dialog"/);
  assert.match(feedbackHtml, /aria-modal="true"/);
  assert.match(feedbackHtml, /Confirm Delete/);
});
