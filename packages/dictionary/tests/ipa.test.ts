import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { lookupAmericanIpa } from '../src/ipa.ts';

test('server IPA keeps the original data and the license notice', () => {
  const data = readFileSync(new URL('../data/ipa/en_US.txt', import.meta.url));
  const notice = readFileSync(new URL('../data/ipa/NOTICE.txt', import.meta.url), 'utf8');
  const checksum = notice.match(/SHA-256:\s*([a-f0-9]{64})\b/)?.[1];
  assert.ok(checksum);
  assert.equal(createHash('sha256').update(data).digest('hex'), checksum);
});

test('server IPA covers inflections and multiple readings with whole-word matching', async () => {
  assert.equal(await lookupAmericanIpa('RAN'), '/ˈɹæn/');
  assert.equal(await lookupAmericanIpa('minutes'), '/ˈmɪnəts/');
  assert.equal(await lookupAmericanIpa('read'), '/ˈɹɛd/, /ˈɹid/');
  assert.equal(await lookupAmericanIpa('can’t'), '/ˈkænt/');
  assert.equal(await lookupAmericanIpa('xxminutes'), '');
  assert.equal(await lookupAmericanIpa('ran away'), '');
});
