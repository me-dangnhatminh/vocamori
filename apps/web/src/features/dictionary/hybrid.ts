import { resolveLookup } from '@vocamori/dictionary';
import { lookupAmericanIpa } from '@vocamori/dictionary/ipa';
import { join } from 'node:path';
import { parseDictionaryEntry, dictionaryRequest, type EnglishAccent } from '@vocamori/shared';
import { dictionaryTranslation } from '../translation/server';
import { createReader } from '@vocamori/dictionary/snapshot';

let reader: ReturnType<typeof createReader> | undefined;
let current = '';
function storage(version: string) {
  const dir = join(process.cwd(), 'data', 'dictionary');
  const id = dir + '@' + version;
  if (!reader || id !== current) {
    reader?.close();
    reader = createReader(dir, version);
    current = id;
  }
  return reader;
}

// Limit optional English details to the same fields and counts the clients display.
function englishDetails(raw: unknown, request: Request) {
  const origin = new URL(request.url).origin;
  const entry = parseDictionaryEntry(raw, (audio) => {
    try {
      const proxy = new URL(audio);
      return proxy.origin === origin && proxy.pathname === '/api/dictionary/audio' ? proxy.href : '';
    } catch {
      return '';
    }
  });
  if (!entry) return;
  const phonetics: { text: string; audio: string; accent?: EnglishAccent }[] = Object.values(
    entry.pronunciations ?? {},
  ).map((item) => ({
    text: item.phonetic,
    audio: item.audio,
    accent: item.accent,
  }));
  if (entry.audio && !phonetics.some((item) => item.audio === entry.audio))
    phonetics.push({ audio: entry.audio, text: entry.phonetic });
  return {
    lemma: entry.lemma,
    dictionarySource: entry.dictionarySource,
    phonetic: entry.phonetic,
    phonetics,
    meanings: entry.definitions.map(({ partOfSpeech, definition, example }, index) => ({
      partOfSpeech,
      definitions: [{ definition, example }],
      ...(index ? {} : { synonyms: entry.synonyms }),
    })),
  };
}

// Authentication and optional detail lookups must also respect the overall deadline.
function bounded<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
    if (signal.aborted) cancel();
  });
}
export async function handleBilingual(
  request: Request,
  input: Record<string, unknown>,
  version: string | undefined,
  signal: AbortSignal,
  englishEntry: (word: string, request: Request, signal: AbortSignal) => Promise<Response>,
) {
  const query = dictionaryRequest(input);
  if (
    !query ||
    (input.includeDetails !== undefined && typeof input.includeDetails !== 'boolean') ||
    input.compare !== undefined ||
    (input.context !== undefined &&
      (typeof input.context !== 'string' ||
        input.context.length > 400 ||
        query.engine !== 'siliconflow' ||
        query.mode !== 'withTranslation')) ||
    (input.model !== undefined && typeof input.model !== 'string') ||
    (input.apiKey !== undefined && typeof input.apiKey !== 'string')
  )
    return Response.json({ error: 'Invalid lookup' }, { status: 400 });
  const { word, sourceLanguage, targetLanguage } = query;
  signal.throwIfAborted();
  const { localHit, ...resolved } = await resolveLookup(
    query,
    version
      ? { version, lookup: () => storage(version).lookup(sourceLanguage === 'en' ? 'en-vi' : 'vi-en', word) }
      : undefined,
    () => bounded(dictionaryTranslation(request, query, input, signal), signal),
    signal,
  );
  request.signal.throwIfAborted();
  if (!resolved.senses.length && resolved.partial)
    return Response.json({ error: 'Dictionary unavailable' }, { status: 503 });
  const normalized = input.format === 'vocamori';
  let entry: unknown;
  if (input.includeDetails === true && sourceLanguage === 'en' && !word.includes(' ') && !signal.aborted) {
    try {
      if (!normalized || !localHit) {
        const response = await bounded(englishEntry(word, request, signal), signal);
        if (response.ok) entry = englishDetails((await response.json()).entry, request);
      }
      if (normalized && !entry && resolved.senses.length && !signal.aborted) {
        const phonetic = await bounded(lookupAmericanIpa(word), signal);
        if (phonetic) entry = englishDetails({ phonetic, phonetics: [{ text: phonetic, accent: 'US' }] }, request);
      }
    } catch {
      // Optional details do not invalidate bilingual meanings.
    }
  }
  request.signal.throwIfAborted();
  return Response.json({
    word,
    sourceLanguage,
    targetLanguage,
    ...resolved,
    ...(entry ? { details: entry } : {}),
  });
}
