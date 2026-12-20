import type { DictionaryResult } from '@vocamori/shared';

export const US_IPA_PATH = 'dictionary/en_US.txt';

// Share one lazy text read across concurrent misses in this worker.
let data: Promise<string> | undefined;

async function load() {
  const file = await fetch(new URL('/' + US_IPA_PATH, self.location.href));
  if (!file.ok || !file.body) throw new Error('IPA data unavailable');
  return '\n' + (await file.text());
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
  if (phonetic || language !== 'en' || !/^[a-z][a-z'’-]{0,99}$/i.test(word)) return { phonetic, pronunciations };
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
