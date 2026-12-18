import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const __dirname = import.meta.dirname;
test('security header preview includes the current theme bootstrap hash', () => {
  const web = resolve(__dirname, '../../web');
  const config = JSON.parse(readFileSync(resolve(web, 'vercel.json'), 'utf8'));
  const headers = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
  const layout = readFileSync(resolve(web, 'src/app/layout.tsx'), 'utf8');
  const bootstrap = layout.match(/__html: `([^`]+)`/);
  assert.ok(bootstrap);
  const hash = createHash('sha256').update(bootstrap[1]).digest('base64');
  const policy = headers['Content-Security-Policy-Report-Only'];
  assert.ok(policy.includes(`'sha256-${hash}'`));
  assert.match(policy, /frame-src https:\/\/www\.youtube\.com https:\/\/www\.youtube-nocookie\.com/);
  assert.match(headers['Strict-Transport-Security'], /max-age=31536000/);
});

test('Web starts on the saved theme or follows the device before hydration', () => {
  const layout = readFileSync(resolve(__dirname, '../../web/src/app/layout.tsx'), 'utf8');
  const bootstrap = layout.match(/__html: `([^`]+)`/);
  assert.ok(bootstrap);
  for (const dark of [true, false]) {
    for (const saved of ['light', 'dark', null, 'invalid']) {
      const dataset: Record<string, string> = {};
      runInNewContext(bootstrap[1], {
        document: { documentElement: { dataset } },
        localStorage: { getItem: () => saved },
        matchMedia: () => ({ matches: dark }),
      });
      const explicit = saved === 'light' || saved === 'dark';
      assert.equal(dataset.theme, explicit ? saved : dark ? 'dark' : 'light');
      assert.equal(dataset.systemTheme, explicit ? undefined : '');
    }
  }
});
