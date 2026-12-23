// Offline evaluation. No credentials, provider results or user selections are inputs.
import { corpora, dumps, sourceDescription, ipaDigest } from './prepare-dictionary-inputs.ts';
import { lexicalScenarios } from './dictionary-scenarios.ts';
import { readProjection } from './raw-dictionary.ts';
import { captionSample } from './dictionary-captions.ts';
import { existsSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual, ok } from 'node:assert';
import { buildSnapshot, type Inputs, type Source } from './build-dictionary.ts';
import { createReader, normalizeKey, type Direction } from '../src/snapshot.ts';
import { fingerprint } from '../src/probe-storage.ts';

const input = process.argv[2],
  out = process.argv[3];
if (!input || !out) throw Error('Expected a corpus directory and a new output directory');
const urls = readFileSync(join(input, 'downloads'), 'utf8').trim().split(/\r?\n/);
if (urls.length !== 6) throw Error('Expected two dictionaries, one frequency list and three UD test files');
const sources = urls.map((url, index) => {
  const path = join(input, basename(url));
  return {
    url,
    path,
    ...fingerprint(path),
    use: index < 2 ? 'local evaluation snapshot' : 'evaluation only',
    redistribution: 'pending review',
  };
});
const ipaPath = fileURLToPath(new URL('../data/ipa/en_US.txt', import.meta.url));
const provenancePath = join(input, 'provenance.json');
const provenance = existsSync(provenancePath) ? JSON.parse(readFileSync(provenancePath, 'utf8')) : undefined;
if (provenance || urls[0].startsWith('local:')) {
  deepStrictEqual(
    provenance?.projections,
    sources.slice(0, 2).map(({ path, sha256, bytes }) => ({ name: basename(path), sha256, bytes })),
  );
  deepStrictEqual(urls.slice(0, 2), ['local:projection/vi-en.jsonl', 'local:projection/en-vi.jsonl']);
  deepStrictEqual(provenance.testOnly, urls.slice(2));
  deepStrictEqual(
    sources.slice(2).map((s) => [s.url, s.sha256]),
    corpora,
  );
  deepStrictEqual(fingerprint(ipaPath).sha256, ipaDigest);
  deepStrictEqual(
    provenance.sources,
    dumps.map((dump, i) => {
      const bytes = provenance.sources[i].bytes;
      ok(Number.isSafeInteger(bytes) && bytes > 0, 'Invalid dump size');
      return { ...sourceDescription(dump), bytes };
    }),
  );
}
// Producing a candidate requires a separate, explicit rights decision tied to the
// raw input hashes. It cannot approve the later quality or deployment review.
const candidatePath = join(input, 'candidate.json');
const candidate = existsSync(candidatePath) ? JSON.parse(readFileSync(candidatePath, 'utf8')) : null;
if (candidate) {
  ok(
    provenance?.sources?.length === 2 &&
      typeof candidate.datasetVersion === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(candidate.datasetVersion) &&
      !/^(sample|evaluation|fixture)-/i.test(candidate.datasetVersion),
    'Invalid candidate',
  );
  ok(
    candidate.distributionAllowed === true && typeof candidate.approvedBy === 'string' && candidate.approvedBy.trim(),
    'Missing redistribution review',
  );
  deepStrictEqual(
    candidate.projections,
    provenance.projections.map((p: { sha256: string }) => p.sha256),
  );
  for (const src of provenance.sources) {
    const approval = candidate.licenses?.[src.sha256];
    ok(typeof approval === 'string' && approval.trim(), 'Unreviewed source');
    src.license = approval;
    src.reviewed = true;
  }
  ok(fingerprint(join(input, 'NOTICE.txt')).sha256 === candidate.noticeSha256, 'NOTICE digest mismatch');
}
const stats = {
  datasetVersion:
    candidate?.datasetVersion ?? 'evaluation-' + sources[0].sha256.slice(0, 8) + '-' + sources[1].sha256.slice(0, 8),
  node: process.version,
  sqlite: process.versions.sqlite,
  platform: process.platform,
  arch: process.arch,
  generated: new Date().toISOString(),
};
mkdirSync(out);
function report(name: string, data: object) {
  writeFileSync(join(out, name + '.json'), JSON.stringify({ ...stats, ...data }, null, 2) + '\n');
}
report('license-audit', {
  sources: sources.map((s, i) => ({
    ...s,
    redistribution: i >= 2 ? 'evaluation only' : candidate ? 'reviewed' : 'pending review',
  })),
  provenance,
  ipa: { ...fingerprint(ipaPath), notice: 'packages/dictionary/data/ipa/NOTICE.txt' },
  distributionAllowed: Boolean(candidate),
  approvedBy: candidate?.approvedBy,
});
const filters: Record<string, object> = {};
// Keep source diagnostics separate from the frequency list and the snapshot.
const excludedEnglish = new Map<string, 'filteredEntry' | 'noUsableGloss' | 'unresolvedForm'>();
async function convert(direction: Direction, path: string): Promise<Source> {
  if (provenance) {
    const { source, counts, origins, reasons } = await readProjection(direction, path);
    if (direction === 'en-vi') for (const [word, reason] of reasons) excludedEnglish.set(word, reason);
    filters[direction] = counts;
    // Keep the attribution index local, separate from the four-file package.
    writeFileSync(
      join(out, direction + '-origins.tsv'),
      Array.from(origins, ([key, urls]) => [key, ...urls].join('\t')).join('\n') + '\n',
    );
    return source;
  }
  const entries: Source['entries'] = [],
    keys = new Set<string>(),
    aliases = new Map<string, string>();
  const counts = { invalid: 0, wrongLanguage: 0, empty: 0, unresolved: 0 };
  const code = direction.slice(0, 2);
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    const item = JSON.parse(line);
    if (item.lang_code !== code) {
      counts.wrongLanguage++;
      continue;
    }
    const word = normalizeKey(item.word);
    if (code === 'en' && !excludedEnglish.has(word)) excludedEnglish.set(word, 'filteredEntry');
    if (
      word.length > 100 ||
      !/^\p{L}[\p{L}\p{M}'’ -]*$/u.test(word) ||
      ['name', 'character', 'symbol'].includes(item.pos)
    ) {
      counts.invalid++;
      continue;
    }
    if (code === 'en' && excludedEnglish.get(word) === 'filteredEntry') excludedEnglish.set(word, 'noUsableGloss');
    for (const sense of item.senses ?? []) {
      const alias = sense.form_of?.[0]?.word ?? sense.alt_of?.[0]?.word;
      if (alias) {
        if (code === 'en') excludedEnglish.set(word, 'unresolvedForm');
        aliases.set(word, normalizeKey(alias));
        continue;
      }
      const gloss = sense.glosses?.at(-1)?.trim();
      if (
        !gloss ||
        !/[\p{L}]/u.test(gloss) ||
        gloss.length > 500 ||
        sense.tags?.includes('form-of') ||
        sense.tags?.includes('alt-of')
      ) {
        counts.empty++;
        continue;
      }
      entries.push([word, item.pos, gloss]);
      keys.add(word);
    }
  }
  const resolved = new Map<string, string>();
  for (const [key, target] of aliases) {
    let current = target;
    const seen = new Set([key]);
    while (aliases.has(current) && !seen.has(current) && seen.size < 16) {
      seen.add(current);
      current = aliases.get(current)!;
    }
    if (!keys.has(current) || seen.has(current) || aliases.has(current)) {
      counts.unresolved++;
      continue;
    }
    resolved.set(key, current);
  }
  filters[direction] = counts;
  return { entries, forms: Object.fromEntries(resolved) };
}
const data: Inputs = {
  'en-vi': await convert('en-vi', sources[1].path),
  'vi-en': await convert('vi-en', sources[0].path),
};
const dir = join(out, 'snapshot');
const notice = candidate
  ? readFileSync(join(input, 'NOTICE.txt'), 'utf8')
  : provenance
    ? [
        'Local evaluation only. Redistribution pending source review.',
        'English and Vietnamese Wiktionary contributors via Kaikki / Wiktextract.',
        'https://en.wiktionary.org/ and https://vi.wiktionary.org/ (article titles and histories in the local provenance index).',
        'https://creativecommons.org/licenses/by-sa/4.0/ subject to entry-specific review.',
        'Changes: filtered senses, supplemental translations, normalized keys and parts of speech, compressed blocks and validated inflections.',
        JSON.stringify(provenance.sources),
      ].join('\n') + '\n'
    : 'Local evaluation only. Wiktionary contributors via Kaikki. Filtered glosses and normalized keys with source aliases. Redistribution pending review.\n' +
      JSON.stringify(sources.slice(0, 2));
const manifest = buildSnapshot(dir, stats.datasetVersion, data, notice, provenance?.sources);
const copy = buildSnapshot(join(out, 'repeat'), stats.datasetVersion, data, notice, provenance?.sources);
deepStrictEqual({ ...manifest, builtAt: null }, { ...copy, builtAt: null });
report('integrity', {
  manifest,
  filters,
  repeatMatches: true,
  bytes: manifest.files.reduce((n, file) => n + file.bytes, 0),
});
const reader = () => createReader(dir, stats.datasetVersion);
function tally() {
  return { total: 0, exact: 0, form: 0, rule: 0, miss: 0 };
}
const coverage: Record<string, object> = {},
  missing: Record<string, string[]> = {},
  morphology: Record<string, object> = {};
const contentGroups = new Map([
  ['ADJ', 'adj'],
  ['NOUN', 'n'],
  ['VERB', 'v'],
  ['ADV', 'adv'],
]);
function measure(name: string, direction: Direction, tokens: string[][]) {
  const db = reader();
  const counts = tally(),
    content = tally(),
    miss = new Set<string>();
  let first = 0,
    any = 0,
    gold = 0;
  const contentPos = { total: 0, first: 0, any: 0 };
  for (const [word, lemma, pos] of tokens) {
    const key = normalizeKey(word);
    const senses = db.lookup(direction, key);
    const kind = !senses.length
      ? 'miss'
      : senses[0].lemma === key
        ? 'exact'
        : Object.hasOwn(data[direction].forms!, key)
          ? 'form'
          : 'rule';
    if (kind === 'miss') miss.add(key);
    counts.total++;
    counts[kind]++;
    const group = contentGroups.get(pos);
    if (group) {
      content.total++;
      content[kind]++;
      contentPos.total++;
      if (senses[0]?.group === group) contentPos.first++;
      if (senses.some((sense) => sense.group === group)) contentPos.any++;
    }
    if (lemma && lemma !== '_') {
      gold++;
      if (senses[0]?.lemma === normalizeKey(lemma)) first++;
      if (senses.some((s) => s.lemma === normalizeKey(lemma))) any++;
    }
  }
  db.close();
  coverage[name] = { counts, content };
  missing[name] = [...miss];
  if (gold || contentPos.total) morphology[name] = { gold, first, any, contentPos };
}
const lines = (path: string) => readFileSync(path, 'utf8').split(/\r?\n/);
const words = [
  ...new Set(
    lines(sources[2].path)
      .map((line) => line.split(' ')[0].toLowerCase())
      .filter((w) => /^[a-z]+$/.test(w)),
  ),
];
for (const count of [1000, 3000, 5000, 10000, 20000, 30000])
  measure(
    'top' + count,
    'en-vi',
    words.slice(0, count).map((w) => [w]),
  );
// Clean lexical subset: exclude tokens whose only source reason is filteredEntry (proper nouns/symbols)
// or apostrophe-split contraction stems (e.g. didn, wasn) absent from dictionary sources.
const cleanWords = words.filter(
  (w) =>
    (excludedEnglish.get(w) !== 'filteredEntry' && !/^[a-z]+n$/.test(w)) ||
    Boolean(data['en-vi'].forms?.[w]) ||
    data['en-vi'].entries.some(([k]) => k === w),
);
if (cleanWords.length >= 30000)
  measure(
    'cleanTop30000',
    'en-vi',
    cleanWords.slice(0, 30000).map((w) => [w]),
  );
for (const { path } of sources.slice(3)) {
  const tokens = lines(path)
    .map((line) => line.split('\t'))
    .filter(
      ([id, w, , pos]) => /^\d+$/.test(id) && /\p{L}/u.test(w) && !['PROPN', 'NUM', 'PUNCT', 'SYM', 'X'].includes(pos),
    )
    .map(([, w, l, p]) => [w.replaceAll('_', ' '), l, p]);
  measure(basename(path), basename(path).startsWith('vi') ? 'vi-en' : 'en-vi', tokens);
}
const ipa = new Set(
  lines(ipaPath)
    .filter((line) => line.includes('\t/'))
    .map((line) => line.split('\t')[0]),
);
// Optional pre-tokenized, independently supplied captions. Never retain caption text or misses.
function captionCoverage(path: string) {
  const db = reader();
  const counts = { en: { total: 0, hits: 0 }, vi: { total: 0, hits: 0 } };
  try {
    for (const line of lines(path)) {
      if (!line.trim()) continue;
      const [language, token, ...extra] = line.split('\t');
      if (
        (language !== 'en' && language !== 'vi') ||
        !token ||
        extra.length ||
        token.length > 100 ||
        !/\p{L}/u.test(token)
      )
        throw Error('Invalid caption sample. Expected en or vi and one token separated by a tab.');
      counts[language].total++;
      if (db.lookup(language === 'en' ? 'en-vi' : 'vi-en', token).length) counts[language].hits++;
    }
    if (!counts.en.total && !counts.vi.total) throw Error('Empty caption sample');
    const digest = fingerprint(path);
    return { ...digest, counts, ...(digest.sha256 === captionSample.sha256 ? { sample: captionSample } : {}) };
  } finally {
    db.close();
  }
}
report('coverage', {
  coverage,
  captions: process.argv[4] ? captionCoverage(process.argv[4]) : null,
  provider: false,
  split:
    'UD test only, integer IDs containing letters excluding PROPN NUM PUNCT SYM X. FrequencyWords lowercase unique ASCII alphabetic.',
});
const top1000Reasons = Object.fromEntries(missing.top1000.map((key) => [key, excludedEnglish.get(key) ?? 'noRecord']));
report('missing-words', { missing, top1000Reasons });
report('morphology', {
  scenarios: lexicalScenarios(dir, stats.datasetVersion),
  morphology,
  ipaKeysTop10000: words.slice(0, 10000).filter((w) => ipa.has(w)).length,
  reviewedPos: null,
  reviewedContext: null,
});
const benchmark: Record<string, object> = {};
for (const direction of ['en-vi', 'vi-en'] as const) {
  const db = reader(),
    keys = [...new Set(data[direction].entries.map(([key]) => key))];
  const openTimes = [];
  // This resets process-local reader state only. OS page cache may be warm.
  for (let n = 0; n < 30; n++) {
    const start = performance.now();
    const fresh = reader();
    try {
      if (!fresh.lookup(direction, keys[(n * 7919) % keys.length]).length) throw Error('Missing first lookup');
      openTimes.push(performance.now() - start);
    } finally {
      fresh.close();
    }
  }
  openTimes.sort((a, b) => a - b);
  const times = [];
  for (let n = 0; n < 10500; n++) {
    const key = keys[(n * 7919) % keys.length];
    const start = performance.now();
    if (!db.lookup(direction, key).length) throw Error('Missing benchmark key');
    if (n >= 500) times.push(performance.now() - start);
  }
  db.close();
  times.sort((a, b) => a - b);
  benchmark[direction] = {
    freshReader: { sample: 30, p50Ms: openTimes[14], p95Ms: openTimes[28], maxMs: openTimes[29] },
    warmup: 500,
    sample: 10000,
    stride: 7919,
    p50Ms: times[4999],
    p95Ms: times[9499],
    p98Ms: times[9799],
    p99Ms: times[9899],
    maxMs: times[9999],
  };
}
report('benchmark', { benchmark });
const controls = process.argv[5] ? JSON.parse(readFileSync(process.argv[5], 'utf8')) : null;
if (controls) {
  ok(
    controls.datasetVersion === 'sample-1' && controls.providers === 'mocked' && controls.transport === 'in-process',
    'Unexpected control report',
  );
  for (const name of ['legacyPair', 'hybridPair', 'warm', 'concurrent', 'manual', 'miss']) {
    const trial = controls.summaries[name];
    ok(trial.runs === 50 && Number.isFinite(trial.p95Ms) && Number.isFinite(trial.p50Ms), 'Missing control samples');
    for (const key of ['client', 'definitions', 'translation', 'requestBytes', 'responseBytes'])
      ok(Number.isSafeInteger(trial.totals[key]) && trial.totals[key] >= 0);
  }
}
report('api-efficiency', {
  sqliteOnly: true,
  providerCalls: 0,
  liveCost: null,
  uiLatency: null,
  traffic: null,
  controls,
});
console.log(stats.datasetVersion, benchmark);
