import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const __dirname = import.meta.dirname;
const css = fs.readFileSync(path.join(__dirname, '../src/styles/tokens.css'), 'utf8');
const declarations = (block) =>
  Object.fromEntries([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
const light = declarations(css.match(/:root\s*\{([^}]+)\}/)[1]);
const dark = { ...light, ...declarations(css.match(/:root\[data-theme=['"]dark['"]\]\s*\{([^}]+)\}/)[1]) };
const study = { ...light, ...declarations(css.match(/\[data-surface=['"]study['"]\]\s*\{([^}]+)\}/)[1]) };

function resolve(tokens, name) {
  let value = tokens[name];
  while (/^var\(/.test(value)) value = tokens[value.slice(4, -1)];
  return value;
}

function color(value, background = [255, 255, 255]) {
  if (value.startsWith('#'))
    return value
      .slice(1)
      .match(/../g)
      .map((part) => parseInt(part, 16));
  const [, r, g, b, alpha] = value.match(/rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)/);
  return [r, g, b].map(
    (channel, index) => (Number(channel) * Number(alpha)) / 100 + background[index] * (1 - Number(alpha) / 100),
  );
}

function contrast(a, b) {
  const luminance = (channels) =>
    channels
      .map((value) => value / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

test('status, button and focus tokens have sufficient contrast in each theme', () => {
  for (const [theme, tokens] of Object.entries({ light, dark, study })) {
    const surface = color(resolve(tokens, '--color-bg-surface'));
    const elevated = color(resolve(tokens, '--color-bg-elevated'));
    const check = (label, a, b, minimum) =>
      assert.ok(contrast(a, b) >= minimum, `${theme} ${label}: ${contrast(a, b).toFixed(2)} < ${minimum}`);
    for (const status of ['danger', 'success', 'warning', 'info']) {
      const foreground = color(resolve(tokens, `--color-${status}`));
      check(`${status} on surface`, foreground, surface, 4.5);
      check(`${status} on elevated`, foreground, elevated, 4.5);
      check(`${status} on soft surface`, foreground, color(resolve(tokens, `--color-${status}-soft`), surface), 4.5);
    }
    check('danger button', color(resolve(tokens, '--color-on-danger')), color(resolve(tokens, '--color-danger')), 4.5);
    check('focus on surface', color(resolve(tokens, '--color-focus')), surface, 3);
    check('focus on elevated', color(resolve(tokens, '--color-focus')), elevated, 3);
  }
});

test('light study text, controls and accents remain readable on their surfaces', () => {
  const get = (name) => color(resolve(light, `--color-study-light-${name}`));
  for (const surface of ['page', 'workspace', 'surface', 'raised', 'hover', 'accent-soft']) {
    for (const foreground of ['text', 'secondary', 'muted', 'accent']) {
      const ratio = contrast(get(foreground), get(surface));
      assert.ok(ratio >= 4.5, `${foreground} on ${surface}: ${ratio.toFixed(2)} < 4.5`);
    }
  }
  const button = contrast(get('on-accent'), get('accent'));
  assert.ok(button >= 4.5, `on-accent on accent: ${button.toFixed(2)} < 4.5`);
});

test('primary actions and focus share the Forest and Mint palette across themes', () => {
  for (const [theme, tokens] of Object.entries({ light, dark, study })) {
    const prefix = theme === 'light' ? '--color-study-light-' : '--color-study-';
    const primary = resolve(tokens, '--color-action-primary');
    assert.equal(primary, theme === 'light' ? '#075d60' : '#48dfba');
    assert.equal(primary, resolve(tokens, prefix + 'accent'));
    assert.equal(primary, resolve(tokens, '--color-focus'));
    assert.equal(resolve(tokens, '--color-bg-page'), resolve(tokens, prefix + 'page'));
    assert.equal(resolve(tokens, '--color-bg-surface'), resolve(tokens, prefix + 'surface'));
    const label = color(resolve(tokens, '--color-action-on-primary'));
    for (const name of ['--color-action-primary', '--color-action-primary-hover']) {
      const background = color(resolve(tokens, name));
      assert.ok(contrast(label, background) >= 4.5, theme + ' ' + name);
      assert.ok(contrast(background, color(resolve(tokens, '--color-bg-page'))) >= 3);
    }
  }
});
