import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { verifyFixture } from '@vocamori/dictionary/probe-storage';
import { verifySnapshot } from '@vocamori/dictionary/snapshot';
import { dictionaryProbeVersion } from '../src/features/dictionary/probe-config.ts';
import { buildDictionaryFixture } from './dictionary-fixtures.ts';
import { installRelease, verifyRelease } from './dictionary-release.ts';
import { dictionaryPin, hybridVersion } from '../../../scripts/dictionary-mode.ts';
import { sample } from '../../../packages/dictionary/scripts/dictionary-sample.ts';
import { buildSnapshot } from '../../../packages/dictionary/scripts/build-dictionary.ts';
if (!process.env.VOCAMORI_DICTIONARY_PROBE && !process.env.VOCAMORI_HYBRID_DICTIONARY) process.exit(0);
const hybrid = hybridVersion(process.env);
const version = dictionaryProbeVersion(process.env);
if (process.env.VOCAMORI_HYBRID_DICTIONARY && process.env.VOCAMORI_DICTIONARY_PROBE)
  throw Error('Choose one dictionary mode');
const mode = process.env.VOCAMORI_HYBRID_DICTIONARY;
if (mode && !['sample-1', 'release'].includes(mode)) throw Error('Unknown dictionary mode');
if (mode === 'release') {
  if (!dictionaryPin || !hybrid) throw Error('Dictionary release is not pinned or permitted for this build');
  const dir = join(process.cwd(), 'data', 'dictionary');
  if (existsSync(dir)) verifyRelease(dir, dictionaryPin);
  else await installRelease(dir, dictionaryPin, process.env.DICTIONARY_GITHUB_TOKEN);
} else if (hybrid) {
  const dir = join(process.cwd(), 'data', 'dictionary');
  if (!existsSync(dir) && hybrid === 'sample-1') {
    mkdirSync('data', { recursive: true });
    buildSnapshot(dir, hybrid, sample, 'VocaMori self-authored bilingual integration examples. Testing only.\n');
  }
  verifySnapshot(dir, hybrid);
}
if (version) {
  const directory = join(process.cwd(), 'data', 'dictionary');
  if (!existsSync(directory)) {
    mkdirSync('data', { recursive: true });
    buildDictionaryFixture(directory, version);
  }
  // Never overwrite an existing dataset or silently repair a broken package.
  verifyFixture(directory, version);
}
