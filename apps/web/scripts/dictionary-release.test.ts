import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { schemaVersion, createReader } from '@vocamori/dictionary/snapshot';
import { fingerprint } from '@vocamori/dictionary/probe-storage';
import { sample } from '../../../packages/dictionary/scripts/dictionary-sample.ts';
import { buildSnapshot } from '../../../packages/dictionary/scripts/build-dictionary.ts';
import { dictionaryFiles, hybridVersion, type ReleasePin } from '../../../scripts/dictionary-mode';
import { installRelease, resolveReleaseRepo, verifyRelease, validatePin } from './dictionary-release';
import { captionRows } from '../../../packages/dictionary/scripts/dictionary-captions.ts';

let root: string, dir: string, pin: ReleasePin, source: string;
const testRepo = 'example-org/vocamori';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vocamori-prebuild-'));
  dir = join(root, 'data', 'dictionary');
  source = join(root, 'source');
  buildSnapshot(source, 'v1', sample, 'Test only');
  pin = {
    tag: 'dictionary-v1',
    datasetVersion: 'v1',
    schemaVersion,
    productionEnabled: false,
    files: Object.fromEntries(
      dictionaryFiles.map((file) => [file, fingerprint(join(source, file))]),
    ) as ReleasePin['files'],
  };
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
function github(fault = ''): typeof fetch {
  const prefix = `https://github.com/${testRepo}/releases/download/${encodeURIComponent(pin.tag)}/`;
  const cdn = 'https://objects.githubusercontent.com/assets/';
  return async (url, init) => {
    const href = String(url);
    if (fault === 'missing') return new Response(null, { status: 404 });
    if (href.startsWith(prefix)) {
      expect(init?.redirect).toBe('manual');
      const file = decodeURIComponent(href.slice(prefix.length));
      if (!dictionaryFiles.includes(file as (typeof dictionaryFiles)[number]))
        return new Response(null, { status: 404 });
      if (fault === 'untrusted-redirect')
        return new Response(null, { status: 302, headers: { location: 'https://invalid.example/' + file } });
      if (fault === 'http-redirect')
        return new Response(null, {
          status: 302,
          headers: { location: 'http://objects.githubusercontent.com/' + file },
        });
      return new Response(null, { status: 302, headers: { location: cdn + file } });
    }
    if (href.startsWith(cdn)) {
      expect(init?.redirect).toBe('error');
      const file = href.slice(cdn.length);
      const bytes = readFileSync(join(source, file));
      if (fault === 'corrupt' && file === 'vi-en.db') bytes[0] ^= 1;
      if (fault === 'chained-redirect')
        return new Response(null, { status: 302, headers: { location: cdn + 'again' } });
      return new Response(Uint8Array.from(bytes));
    }
    throw Error('Unexpected request: ' + href);
  };
}
test('release pin downloads verified GitHub Release assets via official CDN redirect and refuses stale local data', async () => {
  expect(resolveReleaseRepo(testRepo)).toBe(testRepo);
  expect(resolveReleaseRepo()).toMatch(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);
  expect(() => resolveReleaseRepo('https://evil.example/repo')).toThrow(/DICTIONARY_RELEASE_REPO/);
  await installRelease(dir, pin, undefined, github(), testRepo);
  verifyRelease(dir, pin);
  const reader = createReader(dir, 'v1');
  try {
    expect(reader.lookup('vi-en', 'phát triển')[0].text).toBe('develop');
  } finally {
    reader.close();
  }
  writeFileSync(join(dir, 'NOTICE.txt'), 'unrelated');
  await expect(installRelease(dir, pin, undefined, github(), testRepo)).rejects.toThrow();
  expect(readFileSync(join(dir, 'NOTICE.txt'), 'utf8')).toBe('unrelated');
  expect(readdirSync(join(root, 'data'))).toEqual(['dictionary']);
});
test('private release downloads strip Authorization before following the GitHub CDN redirect', async () => {
  const cdn = 'https://release-assets.githubusercontent.com/private/';
  const assets = dictionaryFiles.map((name, i) => ({ id: i + 10, name, size: pin.files[name].bytes }));
  const request: typeof fetch = async (url, init) => {
    const href = String(url);
    const headers = new Headers(init?.headers);
    if (href === `https://api.github.com/repos/${testRepo}/releases/tags/${encodeURIComponent(pin.tag)}`) {
      expect(headers.get('authorization')).toBe('Bearer secret-token');
      return Response.json({ tag_name: pin.tag, assets });
    }
    const match = href.match(/\/releases\/assets\/(\d+)$/);
    if (match) {
      expect(headers.get('authorization')).toBe('Bearer secret-token');
      const asset = assets.find((item) => item.id === Number(match[1]))!;
      return new Response(null, { status: 302, headers: { location: cdn + asset.name } });
    }
    if (href.startsWith(cdn)) {
      expect(headers.has('authorization')).toBe(false);
      return new Response(Uint8Array.from(readFileSync(join(source, href.slice(cdn.length)))));
    }
    throw Error('Unexpected private request: ' + href);
  };
  await installRelease(dir, pin, 'secret-token', request, testRepo);
  verifyRelease(dir, pin);
});
test.each(['untrusted-redirect', 'http-redirect', 'chained-redirect', 'missing', 'corrupt'])(
  'a %s release response stops staging without fallback',
  async (fault) => {
    await expect(installRelease(dir, pin, undefined, github(fault), testRepo)).rejects.toThrow();
    expect(readdirSync(root, { recursive: true })).not.toContain('data/dictionary');
  },
);
test('pins reject sample IDs, wrong manifest version and tampered form counts', () => {
  expect(() => validatePin({ ...pin, datasetVersion: 'sample-1' })).toThrow();
  expect(() => verifyRelease(source, { ...pin, tag: 'dictionary-v2', datasetVersion: 'v2' })).toThrow(/manifest/);
  const path = join(source, 'manifest.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  manifest.files[0].forms++;
  writeFileSync(path, JSON.stringify(manifest));
  pin.files['manifest.json'] = fingerprint(path);
  expect(() => verifyRelease(source, pin)).toThrow(/form count/);
});
test('production release requires both a reviewed source pin and an explicit build selection', () => {
  const env = {
    NODE_ENV: 'production',
    VERCEL_ENV: 'production',
    VERCEL_GIT_COMMIT_REF: 'main',
    VOCAMORI_HYBRID_DICTIONARY: 'release',
  } as const;
  expect(hybridVersion(env)).toBeUndefined();
  expect(hybridVersion(env, undefined, pin)).toBeUndefined();
  pin.productionEnabled = true;
  expect(hybridVersion(env, undefined, pin)).toBe('v1');
  expect(hybridVersion({ ...env, VERCEL_GIT_COMMIT_REF: 'feature/other' }, undefined, pin)).toBeUndefined();
  expect(hybridVersion({ ...env, VOCAMORI_HYBRID_DICTIONARY: 'v2' }, undefined, pin)).toBeUndefined();
});
test('independent caption tokenizer preserves repetitions and internal apostrophes without cue timing', () => {
  expect(captionRows("WEBVTT FILE\r\n2\r\n00:01 --> 00:04\r\nMusic\r\nNarrator: You'll see, see star-light.")).toBe(
    "en\tyou'll\nen\tsee\nen\tsee\nen\tstar-light\n",
  );
});

test('raw importer preserves source direction, supplementary POS and explicit inflections', async () => {
  const { projectRecord } = await import('../../../packages/dictionary/scripts/prepare-dictionary-inputs.ts');
  const { readProjection } = await import('../../../packages/dictionary/scripts/raw-dictionary.ts');
  const path = join(root, 'input.jsonl');
  const primary = projectRecord(
    {
      word: 'run',
      lang_code: 'en',
      pos: 'verb',
      senses: [{ glosses: ['chạy'] }, { glosses: ['cũ'], tags: ['obsolete'] }, { glosses: ['điều hành'] }],
    },
    'vi',
  );
  const supplement = projectRecord(
    {
      word: 'run',
      lang_code: 'en',
      pos: 'verb',
      forms: [{ form: 'ran', tags: ['past'] }],
      translations: [
        { code: 'vi', word: 'vận hành' },
        { code: 'fr', word: 'courir' },
      ],
    },
    'en',
  );
  expect(projectRecord({ word: 'run', lang_code: 'fr', pos: 'verb' }, 'vi')).toBeUndefined();
  writeFileSync(path, [primary, supplement].map((v) => JSON.stringify(v)).join('\n'));
  const result = await readProjection('en-vi', path);
  expect(result.source.entries.map((e) => e[2])).toEqual(['chạy', 'điều hành', 'vận hành', 'cũ']);
  expect(result.source.forms?.ran).toBe('run');
  expect(result.origins.get('run')?.size).toBe(2);
  await expect(readProjection('vi-en', path)).rejects.toThrow(/direction/);
});

test('unpacked output accepts only the lookup function and catches renamed client copies', async () => {
  const { checkBundle } = await import('./check-dictionary-bundle');
  const { mkdirSync, cpSync, copyFileSync, unlinkSync } = await import('node:fs');
  const out = join(root, 'output');
  const lookupFunction = join(out, 'functions', 'api', 'dictionary.func');
  const lookup = join(lookupFunction, 'apps', 'web', 'data', 'dictionary');
  const ipaPath = join('packages', 'dictionary', 'data', 'ipa');
  mkdirSync(join(out, 'static'), { recursive: true });
  cpSync(source, lookup, { recursive: true });
  cpSync(join(import.meta.dirname, '../../..', ipaPath), join(lookupFunction, ipaPath), { recursive: true });
  expect(checkBundle(out, pin).datasetVersion).toBe('v1');
  expect(() => checkBundle(out, null)).toThrow('Unexpected dictionary package count');
  const leaked = join(out, 'static', 'file.bin');
  copyFileSync(join(source, 'en-vi.db'), leaked);
  expect(() => checkBundle(out, pin)).toThrow(/SQLite/);
  unlinkSync(leaked);
  copyFileSync(join(lookupFunction, ipaPath, 'en_US.txt'), leaked);
  expect(() => checkBundle(out, pin)).toThrow(/IPA outside lookup/);
  unlinkSync(leaked);
  cpSync(source, join(out, 'functions', 'api', 'audio.func', 'data', 'dictionary'), { recursive: true });
  expect(() => checkBundle(out, pin)).toThrow('Dictionary outside lookup function');
});

test('explicit form templates link to verified lemmas and never displace independent senses', async () => {
  const { readProjection } = await import('../../../packages/dictionary/scripts/raw-dictionary.ts');
  const path = join(root, 'variants.jsonl');
  const rows = [
    ['see', 'verb', 'nhìn thấy'],
    ['saw', 'noun', 'cái cưa'],
    ['saw', 'verb', 'Quá khứ của see.'],
    ['worked', 'verb', 'Quá khứ và phân từ quá khứ của work'],
    ['work', 'verb', 'làm việc'],
    ['unresolved', 'verb', 'Quá khứ của absent'],
  ];
  writeFileSync(
    path,
    rows
      .map(([word, pos, gloss]) =>
        JSON.stringify({ word, pos, lang_code: 'en', edition: 'vi', senses: [{ glosses: [gloss] }] }),
      )
      .join('\n'),
  );
  const { source, counts } = await readProjection('en-vi', path);
  expect(source.forms).toEqual({ saw: 'see', worked: 'work' });
  expect(source.entries).toEqual([
    ['see', 'v', 'nhìn thấy'],
    ['saw', 'n', 'cái cưa'],
    ['work', 'v', 'làm việc'],
  ]);
  expect(counts.unresolved).toBe(1);
});

test('Vietnamese supplements use only explicit English translations after primary English glosses', async () => {
  const { projectRecord } = await import('../../../packages/dictionary/scripts/prepare-dictionary-inputs.ts');
  const { readProjection } = await import('../../../packages/dictionary/scripts/raw-dictionary.ts');
  const path = join(root, 'direct-vi.jsonl');
  const row = projectRecord(
    {
      word: 'trở thành',
      pos: 'verb',
      lang_code: 'vi',
      senses: [{ glosses: ['Như trở nên'] }],
      translations: [
        { lang_code: 'en', word: 'become' },
        { lang_code: 'fr', word: 'devenir' },
        { lang_code: 'en', word: 'grow', tags: ['rare'] },
      ],
    },
    'vi',
  );
  const primary = projectRecord(
    { word: 'trở thành', pos: 'verb', lang_code: 'vi', senses: [{ glosses: ['turn into'] }] },
    'en',
  );
  writeFileSync(path, [row, primary].map((v) => JSON.stringify(v)).join('\n'));
  const { source, origins } = await readProjection('vi-en', path);
  expect(source.entries).toEqual([
    ['trở thành', 'v', 'turn into'],
    ['trở thành', 'v', 'become'],
  ]);
  expect(origins.get('trở thành')?.size).toBe(2);
});

test.each(['interrupted', 'oversized', 'rate-limited', 'redirect', 'truncated'] as const)(
  'late %s asset cannot leave a usable half-package or destroy a previous install',
  async (fault) => {
    const remote = github();
    await installRelease(dir, pin, undefined, remote, testRepo);
    let assets = 0;
    const failing: typeof fetch = async (input, init) => {
      const res = await remote(input, init);
      if (!String(input).startsWith('https://objects.githubusercontent.com/') || ++assets !== 4) return res;
      const original = new Uint8Array(await res.arrayBuffer());
      if (fault === 'rate-limited') return new Response('', { status: 429 });
      if (fault === 'redirect')
        return new Response(null, { status: 302, headers: { location: 'https://invalid.example/' } });
      if (fault === 'interrupted')
        return new Response(
          new ReadableStream({
            start(c) {
              c.error(new Error('Connection lost'));
            },
          }),
        );
      return new Response(fault === 'oversized' ? new Uint8Array(original.length + 1) : original.slice(0, -1));
    };
    await expect(installRelease(dir, pin, undefined, failing, testRepo)).rejects.toThrow();
    expect(assets).toBe(4);
    expect(readdirSync(join(root, 'data'))).toEqual(['dictionary']);
    verifyRelease(dir, pin);
  },
);

test('ambiguous comparisons preserve independent senses and exclude unrelated noun glosses, contractions require source evidence', async () => {
  const { readProjection } = await import('../../../packages/dictionary/scripts/raw-dictionary.ts');
  const file = join(root, 'morphology.jsonl');
  const row = (word: string, pos: string, gloss: string) => ({
    word,
    pos,
    lang_code: 'en',
    edition: 'vi',
    senses: [{ glosses: [gloss] }],
  });
  const rows = [
    { ...row('good', 'adj', 'tốt'), forms: [{ form: 'better', raw_tags: ['so sánh hơn'] }] },
    row('good', 'noun', 'điều thiện'),
    row('better', 'verb', 'cải thiện'),
    { ...row('well', 'adv', 'giỏi'), forms: [{ form: 'better', tags: ['comparative'] }] },
    row("don't", 'verb', 'Cách viết tắt của từ do not, nghĩa là đừng.'),
    row("can't", 'verb', 'Cách viết tắt của từ can not.'),
    row('colour', 'noun', 'màu'),
    row('color', 'noun', 'màu sắc'),
    row('flour', 'noun', 'bột'),
    row('flor', 'noun', 'men'),
  ];
  writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n'));
  const projected = await readProjection('en-vi', file);
  const dir = join(root, 'ambiguous');
  buildSnapshot(dir, 'test', { 'en-vi': projected.source, 'vi-en': sample['vi-en'] }, 'Test');
  const reader = createReader(dir, 'test');
  try {
    expect(reader.lookup('en-vi', 'better').map((s) => [s.lemma, s.group])).toEqual([
      ['better', 'v'],
      ['good', 'adj'],
    ]);
    expect(reader.lookup('en-vi', 'DON’T')[0]).toMatchObject({ lemma: 'do not', text: 'đừng' });
    expect(reader.lookup('en-vi', 'can not')).toEqual([]);
    expect(reader.lookup('en-vi', 'colour').map((s) => s.lemma)).toEqual(['colour', 'color']);
    expect(reader.lookup('en-vi', 'flour').map((s) => s.lemma)).toEqual(['flour']);
  } finally {
    reader.close();
  }
});

test('a new snapshot can change lemma hints, priority and POS filters purely via SQLite forms without reader code changes', async () => {
  const dir = join(root, 'editorial');
  const { DatabaseSync } = await import('node:sqlite');
  const input = structuredClone(sample);
  input['en-vi'].entries.push(['surface', 'n', 'từ riêng'], ['base', 'v', 'nghĩa gốc'], ['base', 'n', 'danh từ gốc']);
  input['en-vi'].forms!.surface = 'base';
  input['vi-en'].entries.push(['chữ thử', 'n', 'example']);
  const manifest = buildSnapshot(dir, 'editorial-test', input, 'Test only');
  const before = createReader(dir, manifest.datasetVersion);
  try {
    expect(before.lookup('en-vi', 'surface')[0].lemma).toBe('base');
    expect(before.lookup('en-vi', 'hinted')).toEqual([]);
    expect(before.lookup('vi-en', 'chử thử')).toEqual([]);
  } finally {
    before.close();
  }

  for (const file of manifest.files) {
    const path = join(dir, file.filename);
    const db = new DatabaseSync(path);
    try {
      if (file.direction === 'en-vi') {
        db.exec("UPDATE forms SET priority = 1, pos_mask = 'v' WHERE key = 'surface'");
        db.exec("INSERT INTO forms(key, value, priority, pos_mask) VALUES ('hinted', 'base', 0, NULL)");
        file.forms++;
      } else {
        db.exec("INSERT INTO forms(key, value, priority, pos_mask) VALUES ('chử thử', 'chữ thử', 0, NULL)");
        file.forms++;
      }
    } finally {
      db.close();
    }
    Object.assign(file, fingerprint(path));
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  const after = createReader(dir, manifest.datasetVersion);
  try {
    expect(after.lookup('en-vi', 'surface').map((s) => [s.lemma, s.group])).toEqual([
      ['surface', 'n'],
      ['base', 'v'],
    ]);
    expect(after.lookup('en-vi', 'hinted')[0].lemma).toBe('base');
    expect(after.lookup('vi-en', 'chử thử')[0].text).toBe('example');
  } finally {
    after.close();
  }
});
