import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { findIpa, pronunciation } from '../src/features/dictionary/local-ipa.ts';

test('packaged US IPA covers inflections, retains multiple readings and only matches whole words', async () => {
  const data =
    '\n' + gunzipSync(readFileSync(new URL('../public/dictionary/en_US.txt.gz', import.meta.url))).toString();
  assert.equal(findIpa(data, 'RAN'), '/ˈɹæn/');
  assert.equal(findIpa(data, 'minutes'), '/ˈmɪnəts/');
  assert.equal(findIpa(data, 'read'), '/ˈɹɛd/, /ˈɹid/');
  assert.equal(findIpa(data, 'xxminutes'), '');
  const online = { phonetic: '/online/', pronunciations: {} };
  assert.deepEqual(await pronunciation(online, 'minutes', 'en'), online);
  assert.equal((await pronunciation(null, 'ran', 'vi')).phonetic, '');
  assert.equal((await pronunciation(null, 'ran away', 'en')).phonetic, '');
});
