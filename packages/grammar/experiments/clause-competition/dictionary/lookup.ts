import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dictionaryPin } from '../../../../../scripts/dictionary-mode.ts';
import { normalize, sentences, isWord } from '../../../src/tokens.ts';
import morphology from '../data/morphology.json' with { type: 'json' };
import type { Evidence } from '../engine/types.ts';

export const mapping = {
  version: 1,
  keys: 'Exact single grammar word after trim, NFC, lowercase and apostrophe folding. No forms.',
  tags: { v: 'VB', adj: 'JJ', n: 'NN' },
  spelling: 'Letters with optional internal apostrophes. Withhold VB on non-identity irregular forms.',
  irregular: morphology.sha256,
  pattern: "Only VB matching /^[a-z']+$/ in Pattern and in all verb-only runs.",
} as const;
type Group = keyof typeof mapping.tags;
const order = Object.keys(mapping.tags) as Group[];
const irregular = new Map(Object.entries(morphology.data.irregular));
const patternWord = /^[a-z']+$/;
const source = 'dictionary-v2.0.0';

export function digest(data: Buffer | string) {
  return createHash('sha256').update(data).digest('hex');
}

export function candidates(word: string, groups: readonly Group[]): Evidence[] {
  if (!/^[\p{L}][\p{L}\p{M}]*(?:'[\p{L}][\p{L}\p{M}]*)*$/u.test(word)) return [];
  const lemma = irregular.get(word);
  return groups
    .filter((group) => group !== 'v' || !lemma || lemma === word)
    .map((group) => ({ lemma: word, pos: mapping.tags[group], source }));
}

function compile(entries: Map<string, Group[]>) {
  const verbs: string[] = [];
  let unrepresentable = 0;
  for (const [word, groups] of entries) {
    if (!groups.includes('v') || !candidates(word, groups).some((e) => e.pos === 'VB')) continue;
    if (patternWord.test(word)) verbs.push(word);
    else unrepresentable++;
  }
  return { entries, verbs, unrepresentable };
}

export function project(rows: Iterable<[string, string[]]>) {
  const stats = { total: 0, kept: 0, duplicates: 0, nonWord: 0, multipleTokens: 0, unsupported: 0 };
  const words = new Map<string, Group[]>();
  for (const [key, groups] of rows) {
    stats.total++;
    const tokens = [...sentences(normalize(key))].flat();
    if (tokens.length > 1) {
      stats.multipleTokens++;
      continue;
    }
    if (!tokens.length || !isWord(tokens[0].word)) {
      stats.nonWord++;
      continue;
    }
    if (!order.some((group) => groups.includes(group))) {
      stats.unsupported++;
      continue;
    }
    const { word } = tokens[0];
    const previous = words.get(word);
    if (previous) stats.duplicates++;
    stats.kept++;
    words.set(
      word,
      order.filter((group) => groups.includes(group) || previous?.includes(group)),
    );
  }
  const sorted = new Map([...words].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const { entries, verbs, unrepresentable } = compile(sorted);
  const counts = { ...stats, keys: entries.size, verbs: verbs.length, unrepresentable };
  return { entries, verbs, counts };
}

export type Lexicon = {
  entries: ReadonlyMap<string, Group[]>;
  verbs: readonly string[];
};
type Manifest = {
  source: Omit<NonNullable<typeof dictionaryPin>, 'productionEnabled'>;
  mapping: typeof mapping;
  counts: ReturnType<typeof project>['counts'];
  notice: string;
  sha256: string;
  bytes: number;
};
export type Index = Lexicon & { manifest: Manifest; sha256: string };

// Lock the development export, including the attribution and mapping. Changing the
// release or the projection requires rebuilding and comparing the new artifact.
const manifestDigest = 'feb843ba416acd1667816fd56ca9383046bcf5f5c77ec95fcae7d5367e2794ab';

export function loadIndex(path: string): Index {
  const raw = readFileSync(path + '.manifest.json');
  if (digest(raw) !== manifestDigest) throw Error('Wrong grammar dictionary index manifest');
  const manifest: Manifest = JSON.parse(raw.toString('utf8'));
  const bytes = readFileSync(path);
  if (
    dictionaryPin?.tag !== manifest.source.tag ||
    dictionaryPin.datasetVersion !== manifest.source.datasetVersion ||
    dictionaryPin.schemaVersion !== manifest.source.schemaVersion ||
    JSON.stringify(dictionaryPin.files) !== JSON.stringify(manifest.source.files) ||
    JSON.stringify(manifest.mapping) !== JSON.stringify(mapping) ||
    bytes.length !== manifest.bytes ||
    digest(bytes) !== manifest.sha256
  )
    throw Error('Wrong grammar dictionary index');
  const { entries, verbs, unrepresentable } = compile(new Map(JSON.parse(bytes.toString('utf8'))));
  if (
    entries.size !== manifest.counts.keys ||
    verbs.length !== manifest.counts.verbs ||
    unrepresentable !== manifest.counts.unrepresentable
  )
    throw Error('Grammar dictionary index mapping changed');
  return { entries, verbs, manifest, sha256: manifest.sha256 };
}
