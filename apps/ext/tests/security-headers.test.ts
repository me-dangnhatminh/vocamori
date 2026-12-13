import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
