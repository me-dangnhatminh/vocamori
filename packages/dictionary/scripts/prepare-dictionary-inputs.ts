// One-time local import. Never run this as part of the application build.
import { createHash } from 'node:crypto';
import {
  createReadStream,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  openSync,
  closeSync,
  writeSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { fingerprint } from '../src/probe-storage.ts';

export const ipaDigest = '2af6f154a5c363275f052d1f85acedef38ed185ca9745aa4314be77f6b70de67';
export const corpora = [
  [
    'https://raw.githubusercontent.com/hermitdave/FrequencyWords/525f9b560de45753a5ea01069454e72e9aa541c6/content/2018/en/en_50k.txt',
    '5351ff405b1126ef555791dd4d9798a48e3e9a501a9fc481a9da957752cfb458',
  ],
  [
    'https://raw.githubusercontent.com/UniversalDependencies/UD_English-EWT/6b021622f3ab7902730f313fa5955a8b8cdd52b8/en_ewt-ud-test.conllu',
    '5b5df91ca23677345b941dc58d81617753e0d2d8bee12094e2a25cead3c18973',
  ],
  [
    'https://raw.githubusercontent.com/UniversalDependencies/UD_English-GUM/e92f501b037ebd38387d7479b99aa2a0c45b779e/en_gum-ud-test.conllu',
    '40854b004a1475412c8cdd0ba9536d77e4876467238d8e035718dd33bd29c1e3',
  ],
  [
    'https://raw.githubusercontent.com/UniversalDependencies/UD_Vietnamese-VTB/4216d3aed0fa8a11d61284df0776a8a17d7fe6aa/vi_vtb-ud-test.conllu',
    'abc1b0ea98661bbb494a8c0da123ba2fe1a3ef71322c380fe66468884d9b4285',
  ],
] as const;
export const dumps = [
  {
    file: 'viwiktionary',
    language: 'vi',
    dump: '2026-12-02',
    extracted: '2026-12-19',
    sha256: '6b25aeaf710bb39f8f2a9bf70749ce045308c6788dbcd75b263719123f4f93c0',
  },
  {
    file: 'dictionary',
    language: 'en',
    dump: '2026-10-01',
    extracted: '2026-10-30',
    sha256: '5ff2c072f8099f2d2ce484bd6957bf179f046d2ad37bc36555edf8bb84cb5291',
  },
] as const;

const supplementalPos = new Set([
  'noun',
  'verb',
  'adj',
  'adv',
  'pron',
  'prep',
  'conj',
  'intj',
  'phrase',
  'det',
  'article',
  'num',
  'particle',
  'contraction',
  'prep_phrase',
  'proverb',
  'abbrev',
  'classifier',
  'name',
  'unknown',
]);
const noisyTags = new Set([
  'archaic',
  'obsolete',
  'rare',
  'romanization',
  'dated',
  'historical',
  'dialectal',
  'nonstandard',
  'proscribed',
  'eye-dialect',
  'misspelling',
  'uncommon',
  'error-unknown-tag',
  'table-tags',
  'inflection-template',
  'canonical',
]);
const supplementalFormTags = new Set([
  'plural',
  'past',
  'participle',
  'third-person',
  'first-person',
  'second-person',
  'present',
  'comparative',
  'superlative',
  'reflexive-of',
]);
const standardAltTags = new Set([
  'alternative',
  'UK',
  'US',
  'British',
  'Commonwealth',
  'Canada',
  'Australia',
  'standard',
  'contraction',
  'abbreviation',
  'clipping',
  'informal',
  'colloquial',
]);

// Keep the exact source spelling. Each normalized key can have multiple original pages.
// Never reverse a gloss or infer a translation from monolingual prose.
export function projectRecord(item: Record<string, any>, edition: 'en' | 'vi') {
  const { word, lang_code, pos } = item;
  if (typeof word !== 'string' || !word.trim() || typeof pos !== 'string' || !pos) return;
  const base = { word, lang_code, pos, edition };
  if (lang_code !== edition && (lang_code === 'en' || lang_code === 'vi')) {
    const senses = (item.senses ?? []).map(({ glosses, tags, form_of, alt_of, examples }: Record<string, any>) => {
      const cleanExamples = Array.isArray(examples)
        ? examples
            .filter(
              (e: Record<string, any>) =>
                typeof e?.text === 'string' &&
                (typeof e?.translation === 'string' || typeof e?.english === 'string') &&
                e.type !== 'quotation' &&
                !e.ref,
            )
            .map((e: Record<string, any>) => ({ text: e.text, translation: e.translation ?? e.english }))
        : undefined;
      return {
        glosses,
        tags,
        form_of,
        alt_of,
        ...(cleanExamples?.length ? { examples: cleanExamples } : {}),
      };
    });
    const pickLinks = (list: unknown, field: 'sense' | 'translation') =>
      Array.isArray(list)
        ? list
            .filter((x: Record<string, any>) => {
              const g = field === 'translation' ? (x?.translation ?? x?.english) : x?.sense;
              return typeof x?.word === 'string' && typeof g === 'string' && g.trim();
            })
            .map((x: Record<string, any>) => ({
              word: x.word as string,
              gloss: (field === 'translation' ? (x.translation ?? x.english) : x.sense) as string,
            }))
        : undefined;
    const related = pickLinks(item.related, lang_code === 'en' ? 'sense' : 'translation');
    const derived = lang_code === 'vi' ? pickLinks(item.derived, 'translation') : undefined;
    const synonyms = lang_code === 'vi' ? pickLinks(item.synonyms, 'sense') : undefined;
    return {
      ...base,
      forms: item.forms,
      senses,
      ...(related?.length ? { related } : {}),
      ...(derived?.length ? { derived } : {}),
      ...(synonyms?.length ? { synonyms } : {}),
    };
  }
  if (lang_code !== edition || !supplementalPos.has(pos)) return;
  const translations = (item.translations ?? []).filter(
    (t: Record<string, any>) =>
      (t.code ?? t.lang_code) === (edition === 'en' ? 'vi' : 'en') &&
      typeof t.word === 'string' &&
      !t.tags?.some((tag: string) => noisyTags.has(tag)),
  );
  const forms =
    edition === 'vi'
      ? undefined
      : item.forms?.filter(
          (f: Record<string, any>) =>
            typeof f.form === 'string' &&
            f.tags?.some((tag: string) => supplementalFormTags.has(tag)) &&
            !f.tags?.some((tag: string) => noisyTags.has(tag)),
        );
  const links: { form_of?: { word: string }[]; alt_of?: { word: string }[]; tags?: string[] }[] = [];
  for (const sense of item.senses ?? []) {
    const tags: string[] = Array.isArray(sense.tags) ? sense.tags : [];
    if (tags.some((t) => noisyTags.has(t))) continue;
    if (Array.isArray(sense.form_of) && sense.form_of[0]?.word) {
      links.push({ form_of: [{ word: sense.form_of[0].word }], tags });
    } else if (
      Array.isArray(sense.alt_of) &&
      sense.alt_of[0]?.word &&
      (edition === 'vi' || tags.some((t) => standardAltTags.has(t)))
    ) {
      links.push({ alt_of: [{ word: sense.alt_of[0].word }], tags });
    }
  }
  if (!translations.length && !forms?.length && !links.length) return;
  return {
    ...base,
    ...(forms?.length ? { forms } : {}),
    supplement: true,
    senses: [...translations.map((t: Record<string, any>) => ({ glosses: [t.word] })), ...links],
  };
}

export function sourceDescription(dump: (typeof dumps)[number]) {
  return {
    ...dump,
    url: 'https://kaikki.org/' + dump.file + '/raw-wiktextract-data.jsonl.gz',
    title: dump.language + '.wiktionary.org contributors via Kaikki / Wiktextract',
    article: 'https://' + dump.language + '.wiktionary.org/wiki/{originalTitle}',
    license: 'CC BY-SA 4.0, subject to source review',
    reviewed: false,
  };
}

async function prepareInputs(downloads: string, tests: string, out: string) {
  mkdirSync(out);
  const names = ['vi-en.jsonl', 'en-vi.jsonl'];
  const urls = corpora.map(([url, sha]) => {
    const file = url.split('/').at(-1)!;
    const path = join(tests, file);
    if (fingerprint(path).sha256 !== sha) throw Error('Unexpected benchmark version: ' + file);
    copyFileSync(path, join(out, file));
    return url;
  });
  const outputs = names.map((name) => openSync(join(out, name), 'wx'));
  try {
    for (const dump of dumps) {
      const path = join(downloads, dump.file + '.jsonl.gz');
      const hash = createHash('sha256');
      const source = createReadStream(path, { highWaterMark: 1024 * 512 });
      source.on('data', (chunk) => hash.update(chunk));
      const unzip = createGunzip({ chunkSize: 262144 });
      const done = pipeline(source, unzip);
      // Attach the rejection handler before consuming a possibly corrupt stream.
      done.catch(() => undefined);
      try {
        for await (const line of createInterface({ input: unzip, crlfDelay: Infinity })) {
          // These pinned JSONL dumps use the standard Wiktextract language field.
          if (!/"lang_code"\s*:\s*"(?:vi|en)"/.test(line)) continue;
          const row = projectRecord(JSON.parse(line), dump.language);
          if (row) writeSync(outputs[row.lang_code === 'en' ? 1 : 0], JSON.stringify(row) + '\n');
        }
        await done;
      } finally {
        unzip.destroy();
        source.destroy();
      }
      const sha256 = hash.digest('hex');
      if (sha256 !== dump.sha256) throw Error('Unreviewed dump ' + dump.file + ' SHA-256 ' + sha256);
    }
  } finally {
    for (const fd of outputs) closeSync(fd);
  }
  const sources = dumps.map((dump) => ({
    ...sourceDescription(dump),
    bytes: statSync(join(downloads, dump.file + '.jsonl.gz')).size,
  }));
  const metadata = {
    sources,
    projections: names.map((name) => ({ name, ...fingerprint(join(out, name)) })),
    testOnly: urls,
  };
  writeFileSync(join(out, 'provenance.json'), JSON.stringify(metadata, null, 2) + '\n');
  // Only a complete input set can be evaluated. The basenames identify local projections.
  writeFileSync(
    join(out, 'downloads'),
    [...names.map((name) => 'local:projection/' + name), ...urls].join('\n') + '\n',
  );
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [downloads, tests, out] = process.argv.slice(2);
  if (!out) throw Error('Expected compressed dump directory, benchmark directory and new output directory');
  await prepareInputs(downloads, tests, out);
}
