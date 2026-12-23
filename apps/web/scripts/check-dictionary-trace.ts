import { hybridVersion } from '../../../scripts/dictionary-mode';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { dictionaryProbeVersion } from '../src/features/dictionary/probe-config';

// Both lookup and audio import server.ts, so Next can infer the same files for both routes.
const hybrid = hybridVersion(process.env);
const probe = hybrid || dictionaryProbeVersion(process.env);
const directory = resolve('data/dictionary');
const ipaDirectory = resolve('../../packages/dictionary/data/ipa');
const lookup = join('app', 'api', 'dictionary', 'route.js.nft.json');
const traces = readdirSync('.next/server', { recursive: true, encoding: 'utf8' }).filter((name) =>
  name.endsWith('.nft.json'),
);
assert(traces.includes(lookup), 'Missing dictionary route trace');
for (const name of traces) {
  const path = join('.next/server', name);
  const { files }: { files: string[] } = JSON.parse(readFileSync(path, 'utf8'));
  const traced = files.map((file) => resolve(dirname(path), file));
  const expected = probe && name === lookup ? readdirSync(directory).map((file) => join(directory, file)) : [];
  assert.deepEqual(
    traced.filter((file) => dirname(file) === directory).sort(),
    expected.sort(),
    'Unexpected dictionary files in ' + name,
  );
  assert.deepEqual(
    traced.filter((file) => dirname(file) === ipaDirectory).sort(),
    name === lookup ? ['NOTICE.txt', 'en_US.txt'].map((file) => join(ipaDirectory, file)) : [],
    'Unexpected IPA files in ' + name,
  );
}
