import type { DictionaryResult } from '@vocamori/shared';

// Decompress only after a single-word miss. Keep one string in the worker,
// not a second object index of the entire lexicon in every tab.
let data: Promise<string> | undefined;

async function load() {
  const file = await fetch(new URL('/dictionary/en_US.txt.gz', self.location.href));
  if (!file.ok || !file.body) throw new Error('IPA data unavailable');
  return '\n' + (await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).text());
}

export function findIpa(text: string, word: string) {
  const key = '\n' + word.toLowerCase().replaceAll('’', "'") + '\t';
  const start = text.indexOf(key);
  if (start < 0) return '';
  const end = text.indexOf('\n', start + 1);
  const value = text.slice(start + key.length, end < 0 ? undefined : end).trim();
  return value.length <= 80 ? value : value.split(', ')[0]!;
}

export async function pronunciation(
  entry: Pick<DictionaryResult, 'phonetic' | 'pronunciations'> | null,
  word: string,
  language: string,
) {
  const phonetic = entry?.phonetic || '';
  const pronunciations = entry?.pronunciations || {};
  if (
    phonetic ||
    language !== 'en' ||
    !/^[a-z][a-z'’-]{0,99}$/i.test(word) ||
    typeof DecompressionStream === 'undefined'
  )
    return { phonetic, pronunciations };
  try {
    data ??= load();
    const us = findIpa(await data, word);
    if (us)
      return {
        phonetic: us,
        pronunciations: {
          ...pronunciations,
          US: { accent: 'US' as const, phonetic: us, audio: pronunciations.US?.audio || '' },
        },
      };
  } catch {
    data = undefined;
  }
  return { phonetic, pronunciations };
}
