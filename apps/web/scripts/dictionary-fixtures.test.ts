import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dictionaryProbeVersion } from '../src/features/dictionary/probe-config';
import { fingerprint, verifyFixture } from '@vocamori/dictionary/probe-storage';
import { buildDictionaryFixture } from './dictionary-fixtures';

const english = { word: 'light', sourceLanguage: 'en', targetLanguage: 'vi' };
const vietnamese = { word: 'phát triển', sourceLanguage: 'vi', targetLanguage: 'en' };
let root: string;
let directory: string;
const provider = vi.fn();

beforeEach(() => {
  vi.resetModules();
  root = mkdtempSync(join(tmpdir(), 'vocamori-dictionary-'));
  directory = join(root, 'data', 'dictionary');
  mkdirSync(join(root, 'data'));
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.stubEnv('VOCAMORI_DICTIONARY_PROBE', 'fixture-1');
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'develop');
  vi.stubGlobal('fetch', provider);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

async function lookup(input: object) {
  const { handleDictionaryLookupRequest } = await import('../src/features/dictionary/server');
  return handleDictionaryLookupRequest(
    new Request('http://localhost/api/dictionary', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );
}

test('the opt-in probe stays off in production, on other branches and with an unknown version', () => {
  const flag = { VOCAMORI_DICTIONARY_PROBE: 'fixture-1' };
  expect(dictionaryProbeVersion({ ...flag, NODE_ENV: 'development' })).toBe('fixture-1');
  expect(dictionaryProbeVersion({ ...flag, NODE_ENV: 'production' })).toBeUndefined();
  expect(dictionaryProbeVersion({ ...process.env, VERCEL_ENV: 'production' })).toBeUndefined();
  expect(dictionaryProbeVersion({ ...process.env, VERCEL_GIT_COMMIT_REF: 'main' })).toBeUndefined();
  expect(dictionaryProbeVersion({ ...process.env, VOCAMORI_DICTIONARY_PROBE: '../data' })).toBeUndefined();
  expect(dictionaryProbeVersion({ ...process.env, VOCAMORI_DICTIONARY_PROBE: undefined })).toBeUndefined();
});

test('cold read-only lookups and a rollback return versioned senses without an external request', async () => {
  for (const version of ['fixture-1', 'fixture-2', 'fixture-1'] as const) {
    vi.resetModules();
    vi.stubEnv('VOCAMORI_DICTIONARY_PROBE', version);
    buildDictionaryFixture(directory, version);
    verifyFixture(directory, version);
    const db = new DatabaseSync(join(directory, 'en-vi.db'), { readOnly: true });
    try {
      expect(() => db.exec('DELETE FROM blocks')).toThrow(/readonly/i);
    } finally {
      db.close();
    }
    const [first, second, repeat] = await Promise.all([
      lookup(english),
      lookup({ ...vietnamese, word: ' phát triển '.normalize('NFD') }),
      lookup(english),
    ]);
    const text = version === 'fixture-1' ? 'ánh sáng' : 'đèn';
    for (const response of [first, repeat]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ...english,
        datasetVersion: version,
        partial: false,
        meanings: { n: [text] },
        senses: [{ lemma: 'light', group: 'n', text, sources: ['sqlite'] }],
      });
    }
    expect(await second.json()).toEqual({
      ...vietnamese,
      datasetVersion: version,
      partial: false,
      meanings: { v: ['develop'] },
      senses: [{ lemma: 'phát triển', group: 'v', text: 'develop', sources: ['sqlite'] }],
    });
    const miss = await lookup({ ...english, word: 'lights' });
    expect(await miss.json()).toMatchObject({ meanings: {}, senses: [] });
    expect(readdirSync(directory).sort()).toEqual(['NOTICE.txt', 'en-vi.db', 'manifest.json', 'vi-en.db']);
    verifyFixture(directory, version);
    rmSync(directory, { recursive: true });
  }
  expect(provider).not.toHaveBeenCalled();
});

test.each(['missing', 'checksum', 'gzip'])(
  'rejects %s at build time and isolates the failed direction at runtime',
  async (fault) => {
    const manifest = buildDictionaryFixture(directory, 'fixture-1');
    const path = join(directory, 'en-vi.db');
    if (fault === 'missing') rmSync(path);
    else {
      const db = new DatabaseSync(path);
      try {
        db.exec("UPDATE blocks SET payload = X'00'");
      } finally {
        db.close();
      }
      if (fault === 'gzip') {
        Object.assign(manifest.files[0], fingerprint(path));
        writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest));
      }
    }
    expect(() => verifyFixture(directory, 'fixture-1')).toThrow();
    const failure = await lookup(english);
    expect(failure.status).toBe(503);
    expect(await failure.json()).toEqual({ error: 'Dictionary unavailable' });
    expect((await lookup(vietnamese)).status).toBe(200);
    expect(provider).not.toHaveBeenCalled();
  },
);

test('invalid probe requests fail before storage or network and word-only clients keep the English provider', async () => {
  for (const patch of [
    { targetLanguage: undefined },
    { sourceLanguage: 'vi' },
    { mode: 'invalid' },
    { engine: 'invalid' },
    { word: 'a'.repeat(101) },
    { word: 'a/b' },
  ]) {
    expect((await lookup({ ...english, ...patch })).status).toBe(400);
  }
  expect(provider).not.toHaveBeenCalled();
  provider.mockResolvedValueOnce(Response.json([{ word: 'light' }]));
  expect(await (await lookup({ word: 'light' })).json()).toEqual({
    entry: { word: 'light', lemma: 'light', surfaceWord: 'light' },
  });
  expect(provider).toHaveBeenCalledTimes(1);
});
