import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { isAbsolute, join } from 'node:path';
import { tmpdir } from 'node:os';
import { cpSync, readFileSync, mkdirSync, mkdtempSync, rmSync, unlinkSync } from 'node:fs';
import { createReader, compareKeys, decodeBlock, verifySnapshot } from '@vocamori/dictionary/snapshot';
import { sample } from '../../../packages/dictionary/scripts/dictionary-sample.ts';
import { buildSnapshot } from '../../../packages/dictionary/scripts/build-dictionary.ts';
import { POST } from '../src/app/api/dictionary/route';

const user = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/supabase/server', () => ({ userClient: user }));
let root: string, dir: string;
const provider = vi.fn();
const en = { word: 'light', sourceLanguage: 'en', targetLanguage: 'vi' };
const viQuery = { word: 'công ty', sourceLanguage: 'vi', targetLanguage: 'en' };
function lookup(query: object, auth = false, signal?: AbortSignal) {
  return POST(
    new Request('http://localhost/api/dictionary', {
      method: 'POST',
      headers: auth ? { Authorization: 'Bearer test' } : {},
      body: JSON.stringify(query),
      signal,
    }),
  );
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hybrid-dict-'));
  mkdirSync(join(root, 'data'));
  dir = join(root, 'data', 'dictionary');
  vi.stubEnv('VOCAMORI_HYBRID_DICTIONARY', 'sample-1');
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'develop');
  vi.spyOn(process, 'cwd').mockReturnValue(root);
  vi.stubGlobal('fetch', provider);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  provider.mockReset();
  user.mockReset();
  rmSync(root, { force: true, recursive: true });
});
test('build is repeatable and preserves whole keys across gzip blocks', () => {
  const source = structuredClone(sample);
  for (let i = 0; i < 513; i++) source['en-vi'].entries.push(['key' + String(i).padStart(3, '0'), 'n', String(i)]);
  const a = buildSnapshot(dir, 'test', source, 'Test');
  expect(buildSnapshot(join(root, 'copy'), 'test', source, 'Test').files).toEqual(a.files);
  const reader = createReader(dir, 'test');
  try {
    for (let i = 0; i < 513; i++)
      expect(reader.lookup('en-vi', 'key' + String(i).padStart(3, '0'))[0]?.text).toBe(String(i));
    for (const word of ['a', 'key255x', 'zzz']) expect(reader.lookup('en-vi', word)).toEqual([]);
    for (const [word, lemma] of Object.entries({
      running: 'run',
      ran: 'run',
      saw: 'see',
      children: 'child',
      worked: 'work',
      studies: 'study',
      companies: 'company',
      went: 'go',
      eaten: 'eat',
      better: 'good',
      best: 'good',
      colour: 'color',
      "don't": 'do not',
    }))
      expect(reader.lookup('en-vi', word).map((s) => s.lemma)).toContain(lemma);
    expect(reader.lookup('vi-en', 'đá')).toHaveLength(2);
  } finally {
    reader.close();
  }
});
test('aliases cannot cycle or point at a missing entry', () => {
  expect(() =>
    buildSnapshot(dir, 'test', { ...sample, 'en-vi': { entries: [], forms: { a: 'b', b: 'a' } } }, 'Test'),
  ).toThrow(/Cyclic/);
  expect(() =>
    buildSnapshot(join(root, 'bad'), 'test', { ...sample, 'en-vi': { entries: [], forms: { a: 'b' } } }, 'Test'),
  ).toThrow(/Missing/);
});
test('lookup hits both directions without provider calls and keeps the selected lemma', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  expect(await (await lookup(en)).json()).toMatchObject({ meanings: { n: ['ánh sáng', 'đèn'] }, partial: false });
  expect(await (await lookup({ ...viQuery, word: 'công ty'.normalize('NFD') })).json()).toMatchObject({
    meanings: { n: ['company'] },
    lemma: 'công ti',
  });
  const running = await (await lookup({ ...en, word: 'running' })).json();
  expect(running.lemma).toBeUndefined();
  expect(running.senses).toContainEqual({ group: 'v', text: 'chạy', sources: ['sqlite'], lemma: 'run' });
  expect(provider).not.toHaveBeenCalled();
});
test('explicit translation merges Google POS, retains unknown terms and does not flatten comma-separated senses', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  provider.mockResolvedValueOnce(
    Response.json([
      [['sáng màu']],
      [
        ['noun', ['đèn']],
        ['other', ['a, b']],
      ],
    ]),
  );
  const result = await (await lookup({ ...en, mode: 'withTranslation' })).json();
  expect(result).toMatchObject({
    meanings: { n: ['ánh sáng', 'đèn'], web: ['a, b', 'sáng màu'] },
    engine: 'google',
    fallback: false,
    partial: false,
  });
  expect(provider).toHaveBeenCalledTimes(1);
});
test('isolates data faults and reports incomplete results only on failed sources', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  unlinkSync(join(dir, 'en-vi.db'));
  provider.mockResolvedValueOnce(Response.json([[['sáng']]]));
  expect(await (await lookup(en)).json()).toMatchObject({
    partial: true,
    datasetVersion: null,
    meanings: { web: ['sáng'] },
  });
  expect(await (await lookup(viQuery)).json()).toMatchObject({ partial: false });
  provider.mockRejectedValue(Error('failed'));
  expect((await lookup(en)).status).toBe(503);
  expect(await (await lookup({ ...viQuery, mode: 'withTranslation' })).json()).toMatchObject({
    partial: true,
    meanings: { n: ['company'] },
  });
});
test('validation and cancellation happen before providers', async () => {
  for (const patch of [
    { word: '' },
    { mode: 'bad' },
    { word: 'a'.repeat(101) },
    { targetLanguage: 'en' },
    { sourceLanguage: undefined },
    { engine: 'wrong' },
    { context: 'private' },
  ])
    expect((await lookup({ ...en, ...patch })).status).toBe(400);
  const controller = new AbortController();
  controller.abort();
  expect((await lookup(en, false, controller.signal)).status).toBe(503);
  expect(provider).not.toHaveBeenCalled();
});
test('pasted Vietnamese selections normalize before length checks and invalid fragments never reach a provider', async () => {
  const source = structuredClone(sample);
  const limit = 'ắ'.repeat(100);
  source['vi-en'].entries.push([limit, 'n', 'at the boundary']);
  buildSnapshot(dir, 'sample-1', source, 'Test');
  for (const [word, gloss] of [
    ['\u00a0PHÁT   TRIỂN\n', 'develop'],
    ['\tđá\u00a0', 'stone'],
    [limit, 'at the boundary'],
  ]) {
    const response = await lookup({ ...viQuery, word: word.normalize('NFD') });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      word: word.trim(),
      partial: false,
      senses: expect.arrayContaining([expect.objectContaining({ text: gloss })]),
    });
  }
  for (const word of [
    limit + 'a',
    'phát\ntriển',
    'phát\u200btriển',
    'phát\u00a0triển',
    'đá\u0000',
    'đá🪨',
    'Tôi đang học',
    'từ một hai ba bốn năm sáu',
  ]) {
    expect((await lookup({ ...viQuery, word: word.normalize('NFD') })).status, word).toBe(400);
  }
  expect(provider).not.toHaveBeenCalled();
});
test('server SiliconFlow key requires verified identity, free fallback reports the actual provider', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  vi.stubEnv('SILICONFLOW_API_KEY', 'fake-secret');
  const input = { ...en, word: 'unknown', engine: 'siliconflow' };
  provider.mockResolvedValueOnce(Response.json([[['không biết']]]));
  expect(await (await lookup(input)).json()).toMatchObject({ engine: 'google', fallback: true, partial: false });
  expect(user).not.toHaveBeenCalled();
  user.mockResolvedValueOnce({});
  provider.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'không biết' } }] }));
  const result = await (await lookup(input, true)).json();
  expect(result).toMatchObject({ engine: 'siliconflow', fallback: false });
  expect(JSON.stringify(result)).not.toContain('fake-secret');
  expect(user).toHaveBeenCalledTimes(1);
});

test('hybrid rate limit rejects request 121 before any upstream work', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  const once = () =>
    POST(
      new Request('http://localhost/api/dictionary', {
        method: 'POST',
        headers: { 'x-forwarded-for': '192.0.2.60' },
        body: JSON.stringify(en),
      }),
    );
  for (let i = 0; i < 120; i++) expect((await once()).status).toBe(200);
  const blocked = await once();
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
  expect(provider).not.toHaveBeenCalled();
});
test('aborting during provider work suppresses all retries', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  const controller = new AbortController();
  provider.mockImplementationOnce(() => {
    controller.abort();
    return Promise.reject(Error('cancelled'));
  });
  expect((await lookup({ ...en, word: 'missing' }, false, controller.signal)).status).toBe(503);
  expect(provider).toHaveBeenCalledTimes(1);
});

test('a completed empty lookup differs from an outage, optional details exclude unknown fields', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  provider.mockResolvedValueOnce(new Response(null, { status: 204 }));
  const miss = await lookup({ ...en, word: 'missing' });
  expect(miss.status).toBe(200);
  expect(await miss.json()).toMatchObject({ meanings: {}, senses: [], partial: false });
  provider.mockResolvedValueOnce(
    Response.json([
      {
        word: 'light',
        extra: 'not-for-client',
        phonetics: [{ audio: 'https://api.dictionaryapi.dev/light.mp3' }],
        meanings: [
          { partOfSpeech: 'noun', definitions: [{ definition: 'Visible illumination', raw: 'not-for-client' }] },
        ],
      },
    ]),
  );
  const response = await (await lookup({ ...en, includeDetails: true })).json();
  expect(response.details.phonetics[0].audio).toContain('/api/dictionary/audio?url=');
  expect(JSON.stringify(response)).not.toContain('not-for-client');
  expect(response.meanings.n).not.toContain('Visible illumination');
});
test('production and unrelated previews never activate the hybrid handler', async () => {
  for (const [env, branch] of [
    ['production', 'develop'],
    ['preview', 'other'],
  ]) {
    vi.stubEnv('VERCEL_ENV', env);
    vi.stubEnv('VERCEL_GIT_COMMIT_REF', branch);
    provider.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await (await lookup(en)).json()).toEqual({ entry: null });
  }
});

test('two repeated Web lookups reduce client and provider traffic on the same script', async () => {
  const { lookupBilingual, lookupDictionary, resetLookupSession } = await import('../src/features/dictionary/client');
  const { handleTranslationRequest } = await import('../src/features/translation/server');
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  const traffic = { client: 0, definitions: 0, translation: 0 };
  provider.mockImplementation(async (input: string | URL, init?: RequestInit) => {
    if (String(input).startsWith('/api/')) {
      traffic.client++;
      const request = new Request('http://localhost' + input, init);
      return input === '/api/dictionary' ? POST(request) : handleTranslationRequest(request);
    }
    if (String(input).startsWith('https://api.dictionaryapi.dev/')) {
      traffic.definitions++;
      return Response.json([{ word: 'light', phonetic: '/laɪt/' }]);
    }
    traffic.translation++;
    return Response.json([[['ánh sáng']]]);
  });
  const signal = new AbortController().signal;
  for (let n = 0; n < 2; n++) {
    await Promise.all([
      lookupDictionary('light', signal),
      fetch('/api/translate', {
        method: 'POST',
        signal,
        body: JSON.stringify({ text: 'light', sourceLanguage: 'en', targetLanguage: 'vi', engine: 'google' }),
      }),
    ]);
  }
  expect(traffic).toEqual({ client: 4, definitions: 2, translation: 2 });
  traffic.client = traffic.definitions = traffic.translation = 0;
  vi.stubEnv('NEXT_PUBLIC_VOCAMORI_HYBRID', '1');
  try {
    for (let n = 0; n < 2; n++)
      expect(
        (await lookupBilingual({ ...en, engine: 'google', owner: 'fixture', token: null }, signal))?.translation,
      ).toBe('ánh sáng');
    expect(traffic).toEqual({ client: 1, definitions: 0, translation: 0 });
  } finally {
    resetLookupSession();
  }
});

test('optimized local Extension can use the sample without exposing it to production archives', async () => {
  const { hybridVersion } = await import('../../../scripts/dictionary-mode');
  const env = { VOCAMORI_HYBRID_DICTIONARY: 'sample-1', NODE_ENV: 'production' } as const;
  expect(hybridVersion(env, 'http://localhost:3000')).toBe('sample-1');
  expect(hybridVersion(env, 'https://vocamori.vercel.app')).toBeUndefined();
  expect(hybridVersion({ ...env, VERCEL_ENV: 'production' }, 'http://localhost:3000')).toBeUndefined();
  expect(hybridVersion(env)).toBeUndefined();
});

// Run the real Web client and both feature handlers (below HTTP rate limiting) in process. The providers are
// deterministic stubs. These counts cannot estimate billed Vercel time or cost.
test('local traffic controls isolate cold cache, reuse, concurrent, manual and miss paths', async () => {
  const { lookupBilingual, lookupDictionary, resetLookupSession } = await import('../src/features/dictionary/client');
  const { handleDictionaryLookupRequest } = await import('../src/features/dictionary/server');
  const { handleTranslationRequest } = await import('../src/features/translation/server');
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  vi.stubEnv('NEXT_PUBLIC_VOCAMORI_HYBRID', '1');
  const counts = () => ({ client: 0, definitions: 0, translation: 0, requestBytes: 0, responseBytes: 0 });
  let calls = counts();
  provider.mockImplementation(async (input: string | URL, init?: RequestInit) => {
    if (String(input).startsWith('/api/')) {
      calls.client++;
      calls.requestBytes += Buffer.byteLength(String(init?.body ?? ''));
      const req = new Request('http://localhost' + input, init);
      const response = await (input === '/api/dictionary'
        ? handleDictionaryLookupRequest(req)
        : handleTranslationRequest(req));
      calls.responseBytes += (await response.clone().arrayBuffer()).byteLength;
      return response;
    }
    if (String(input).startsWith('https://api.dictionaryapi.dev/')) {
      calls.definitions++;
      return Response.json([{ word: 'light', phonetic: '/laɪt/' }]);
    }
    calls.translation++;
    return Response.json([[['ánh sáng']]]);
  });
  const summaries: Record<string, object> = {};
  const runs = 50;
  try {
    for (const scenario of ['legacyPair', 'hybridPair', 'warm', 'concurrent', 'manual', 'miss']) {
      const times: number[] = [];
      const totals = counts();
      for (let i = 0; i < runs; i++) {
        const signal = new AbortController().signal;
        const current = () =>
          lookupBilingual(
            {
              ...en,
              word: scenario === 'miss' ? 'absent' : en.word,
              mode: scenario === 'manual' ? 'withTranslation' : 'lookup',
              engine: 'google',
              owner: scenario + i,
              token: null,
            },
            signal,
          );
        if (scenario === 'warm') await current();
        calls = counts();
        const start = performance.now();
        if (scenario === 'legacyPair') {
          for (let j = 0; j < 2; j++)
            await Promise.all([
              lookupDictionary('light', signal),
              fetch('/api/translate', {
                method: 'POST',
                signal,
                body: JSON.stringify({ text: 'light', sourceLanguage: 'en', targetLanguage: 'vi', engine: 'google' }),
              }),
            ]);
        } else {
          const results =
            scenario === 'concurrent'
              ? await Promise.all([current(), current()])
              : scenario === 'hybridPair'
                ? [await current(), await current()]
                : [await current()];
          if (results.some((r) => !r?.translation)) throw Error('Missing control result');
        }
        times.push(performance.now() - start);
        for (const key of Object.keys(calls) as (keyof typeof calls)[]) totals[key] += calls[key];
      }
      const legacy = scenario === 'legacyPair',
        warm = scenario === 'warm';
      expect(totals).toMatchObject({
        client: (legacy ? 4 : warm ? 0 : 1) * runs,
        definitions: (legacy ? 2 : scenario === 'miss' ? 1 : 0) * runs,
        translation: (legacy ? 2 : scenario === 'manual' || scenario === 'miss' ? 1 : 0) * runs,
      });
      times.sort((a, b) => a - b);
      summaries[scenario] = {
        runs,
        totals,
        p50Ms: times[Math.ceil(runs * 0.5) - 1],
        p95Ms: times[Math.ceil(runs * 0.95) - 1],
      };
    }
    const path = process.env.DICTIONARY_CONTROL_OUTPUT;
    if (path) {
      const { writeFileSync } = await import('node:fs');
      const { isAbsolute } = await import('node:path');
      if (!isAbsolute(path)) throw Error('Expected absolute control report path');
      writeFileSync(
        path,
        JSON.stringify(
          {
            datasetVersion: 'sample-1',
            providers: 'mocked',
            transport: 'in-process',
            cache: 'new owner per trial, warm preloaded',
            bodyBytes: 'client JSON only',
            generated: new Date().toISOString(),
            liveCost: null,
            summaries,
          },
          null,
          2,
        ) + '\n',
        { flag: 'wx' },
      );
    }
  } finally {
    resetLookupSession();
  }
}, 20000);

test('bit rot in one direction during a provider outage leaves the other direction readable and no error paths exposed', async () => {
  const { readFileSync, writeFileSync, readdirSync } = await import('node:fs');
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  const path = join(dir, 'vi-en.db');
  const bytes = readFileSync(path);
  const corrupted = Buffer.from(bytes);
  corrupted[corrupted.length - 12] ^= 1;
  writeFileSync(path, corrupted);
  provider.mockRejectedValue(Error('unreachable ' + path));
  const unavailable = await lookup(viQuery);
  expect(unavailable.status).toBe(503);
  expect(await unavailable.json()).toEqual({ error: 'Dictionary unavailable' });
  provider.mockClear();
  expect(await (await lookup(en)).json()).toMatchObject({ partial: false, datasetVersion: 'sample-1' });
  writeFileSync(path, bytes);
  expect(await (await lookup(viQuery)).json()).toMatchObject({ partial: false, meanings: { n: ['company'] } });
  expect(provider).not.toHaveBeenCalled();
  expect(readdirSync(dir).sort()).toEqual(['NOTICE.txt', 'en-vi.db', 'manifest.json', 'vi-en.db']);
});

test('100 alternating cold and warm lookups across languages and Unicode forms never cross results', async () => {
  buildSnapshot(dir, 'sample-1', sample, 'Test');
  const { handleDictionaryLookupRequest } = await import('../src/features/dictionary/server');
  const work = Array.from({ length: 100 }, async (_, i) => {
    const body =
      i % 2
        ? { ...viQuery, word: (i % 4 === 1 ? 'CÔNG  TY' : 'công ty').normalize('NFD') }
        : { ...en, word: i % 4 ? 'light' : 'LIGHT' };
    const response = await handleDictionaryLookupRequest(
      new Request('http://localhost/api/dictionary', { method: 'POST', body: JSON.stringify(body) }),
    );
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.meanings.n).toEqual(i % 2 ? ['company'] : ['ánh sáng', 'đèn']);
    expect(data.sourceLanguage).toBe(body.sourceLanguage);
    expect(data.datasetVersion).toBe('sample-1');
  });
  await Promise.all(work);
  expect(provider).not.toHaveBeenCalled();
});

// A private copy keeps unpublished evaluation data separate from the application release pin.
function installSnapshot() {
  const path = process.env.DICTIONARY_TEST_SNAPSHOT;
  if (path) {
    if (!isAbsolute(path)) throw Error('Expected an absolute evaluation snapshot path');
    cpSync(path, dir, { recursive: true });
  } else buildSnapshot(dir, 'sample-1', sample, 'Test');
  const { datasetVersion } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  verifySnapshot(dir, datasetVersion);
  return { datasetVersion: datasetVersion as string, path };
}

test('the client can save an unambiguous sense after the handler serializes mixed lemmas and POS', async () => {
  const { parseBilingualResult, senseFields, dictionaryRequest } = await import('@vocamori/shared');
  const { handleBilingual } = await import('../src/features/dictionary/hybrid');
  const { datasetVersion, path } = installSnapshot();
  const details = vi.fn();
  const scenarios = [
    ['running', 'run', 'v', 'chạy'],
    ['saw', 'saw', 'n', 'cưa'],
    ['saw', 'see', 'v', 'thấy'],
    ['LIGHT', 'light', 'n', 'ánh sáng'],
    ['DON’T', 'do not', path ? 'v' : 'phr', path ? 'đừng' : 'không'],
    ['đá', 'đá', 'n', 'stone'],
    ['đá', 'đá', 'v', 'kick'],
    ['phát  triển', 'phát triển', 'v', 'develop'],
  ] as const;
  for (const [surface, lemma, group, gloss] of scenarios) {
    const input = { ...(['đá', 'phát  triển'].includes(surface) ? viQuery : en), word: surface.normalize('NFD') };
    const query = dictionaryRequest(input)!;
    const response = await handleBilingual(
      new Request('http://localhost/api/dictionary', { method: 'POST', body: JSON.stringify(input) }),
      input,
      datasetVersion,
      new AbortController().signal,
      details,
    );
    expect(response.status, surface).toBe(200);
    const data = parseBilingualResult(await response.json(), query);
    expect(data?.partial).toBe(false);
    expect(data?.datasetVersion).toBe(datasetVersion);
    const pick = data?.senses.find(
      (s) => s.lemma === lemma && s.group === group && s.text.toLowerCase().includes(gloss),
    );
    expect(pick, surface).toBeDefined();
    expect(pick?.sources).toEqual(['sqlite']);
    const saved = senseFields(pick!, query.word);
    expect(saved.lemma).toBe(lemma);
    expect(saved.translation).toBe(pick?.text);
  }
  expect(details).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
}, 60000);

// Count exact keys and inflections once per direction, including keys with both kinds of sense.
function dictionaryKeys(path: string) {
  const db = new DatabaseSync(path, { readOnly: true });
  const keys = new Map<string, string | null>();
  try {
    for (const row of db.prepare('SELECT first,payload FROM blocks ORDER BY first').iterate()) {
      for (const [word] of decodeBlock(row.first, row.payload)) keys.set(word, null);
    }
    for (const { key, value } of db.prepare('SELECT key,value FROM forms').iterate()) {
      assert(typeof key === 'string' && typeof value === 'string');
      keys.set(key, value);
    }
    return keys;
  } finally {
    db.close();
  }
}

test('all dictionary keys resolve and eligible NFD requests preserve every merged sense through the handler and client', async () => {
  const { dictionaryRequest, mergeSenses, parseBilingualResult, senseFields } = await import('@vocamori/shared');
  const { handleBilingual } = await import('../src/features/dictionary/hybrid');
  const { datasetVersion, path } = installSnapshot();
  const reader = createReader(dir, datasetVersion);
  const request = new Request('http://localhost/api/dictionary', { method: 'POST' });
  const details = vi.fn();
  try {
    for (const direction of ['en-vi', 'vi-en'] as const) {
      const keys = dictionaryKeys(join(dir, direction + '.db'));
      const [sourceLanguage, targetLanguage] = direction.split('-');
      let accepted = 0,
        senses = 0;
      const rejected: string[] = [];
      let han = 0;
      for (const word of Array.from(keys.keys()).sort(compareKeys)) {
        const rows = reader.lookup(direction, word);
        assert(rows.length, word);
        const target = keys.get(word);
        if (target)
          assert(
            rows.some((s) => s.lemma === target),
            word,
          );
        const input = { format: 'vocamori', word: word.normalize('NFD'), sourceLanguage, targetLanguage };
        const query = dictionaryRequest(input);
        const response = await handleBilingual(request, input, datasetVersion, request.signal, details);
        if (!query) {
          // Some valid headwords look like sentences to the selection classifier.
          assert.equal(response.status, 400, word);
          rejected.push(word);
          if (/\p{Script=Han}/u.test(word)) han++;
          continue;
        }
        assert.equal(query.word, word);
        assert.equal(response.status, 200, word);
        const result = parseBilingualResult(await response.json(), query);
        assert(result && !result.partial && result.datasetVersion === datasetVersion, word);
        const expected = mergeSenses(rows);
        assert.deepEqual(result.senses, expected.senses, word);
        assert.deepEqual(result.meanings, expected.meanings, word);
        for (const sense of result.senses) {
          const fields = senseFields(sense, word);
          assert(fields.lemma && fields.translation && fields.partOfSpeech && sense.sources.includes('sqlite'), word);
          senses++;
        }
        accepted++;
      }
      assert(accepted > 0);
      assert.equal(accepted + rejected.length, keys.size);
      if (path)
        process.stdout.write(
          JSON.stringify({
            datasetVersion,
            direction,
            keys: keys.size,
            accepted,
            senses,
            rejected: rejected.length,
            rejectedWithHan: han,
            examples: rejected
              .filter((word) => word.split(' ').length <= 6 && !/\p{Script=Han}/u.test(word))
              .slice(0, 5),
          }) + '\n',
        );
    }
    expect(details).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
  } finally {
    reader.close();
  }
}, 240000);

test('default VocaMori lookups without a snapshot use translation providers and server US IPA fallback', async () => {
  vi.stubEnv('VOCAMORI_HYBRID_DICTIONARY', '');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.mocked(process.cwd).mockRestore(); // Use the server IPA asset from the real Web workspace.
  const options = { format: 'vocamori', includeDetails: true };
  expect((await lookup({ word: 'ran', ...options })).status).toBe(400);
  provider.mockImplementation(async (url: string | URL) => {
    const href = String(url);
    if (href.includes('translate.googleapis.com') && !href.includes('dt=md')) return Response.json([[['chạy']]]);
    return new Response(null, { status: 404 });
  });
  const entry = await (await lookup({ ...en, ...options, word: 'ran' })).json();
  expect(entry.datasetVersion).toBeNull();
  expect(entry.partial).toBe(false);
  expect(entry.details.phonetic).toMatch(/^[^/]+$/u);
  expect(entry.details.phonetics[0]).toMatchObject({ text: entry.details.phonetic, accent: 'US' });
  expect(entry.details.meanings).toEqual([]);
  expect(entry.senses[0]).toEqual({ group: 'web', text: 'chạy', sources: ['google'] });
  expect(entry.meanings.web).toEqual(['chạy']);
});
