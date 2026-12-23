import {
  parseDictionaryEntry,
  type DictionaryEntry,
  dictionaryRequest,
  parseBilingualResult,
  visibleSenses,
  providerSenses,
  type DictionaryMode,
  type DictionaryRequest,
  type DictionarySense,
} from '@vocamori/shared/linguistics';

function acceptDictionaryAudio(audio: string): string {
  try {
    const url = new URL(audio, window.location.origin);
    return url.origin === window.location.origin && url.pathname === '/api/dictionary/audio' ? url.href : '';
  } catch {
    return '';
  }
}

export async function lookupDictionary(
  word: string,
  signal: AbortSignal,
): Promise<{ entry: DictionaryEntry | null; available: boolean }> {
  const response = await fetch('/api/dictionary', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ word }),
    signal,
  });
  if (!response.ok) return { entry: null, available: false };
  const { entry } = (await response.json()) as { entry?: unknown };
  return { entry: parseDictionaryEntry(entry, acceptDictionaryAudio), available: true };
}

export type Options = {
  word: string;
  sourceLanguage: string;
  targetLanguage: string;
  engine: string;
  model?: string;
  mode?: DictionaryMode;
  owner?: string;
  token: string | null;
};
type Result = {
  entry: DictionaryEntry | null;
  senses: DictionarySense[];
  translation: string;
  version: string | null;
  partial: boolean;
  fallback: boolean;
};
type Job = { controller: AbortController; promise: Promise<Result>; waiters: number };
const jobs = new Map<string, Job>();
const cache = new Map<string, { expires: number; value: Result }>();
let currentOwner: string | undefined;
let version: string | null = null;

export function resetLookupSession(owner?: string) {
  if (owner === currentOwner) return;
  currentOwner = owner;
  for (const job of jobs.values()) job.controller.abort();
  jobs.clear();
  cache.clear();
  version = null;
}

async function request(query: DictionaryRequest, { model, token }: Options, signal: AbortSignal): Promise<Result> {
  const headers = { 'content-type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
  const response = await fetch('/api/dictionary', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({ ...query, model, format: 'vocamori', includeDetails: query.mode === 'lookup' }),
  });
  if (!response.ok) throw Error('Dictionary unavailable');
  const raw = await response.json();
  const result = parseBilingualResult(raw, query);
  if (result) {
    return {
      entry: parseDictionaryEntry(raw.details, acceptDictionaryAudio),
      senses: result.senses,
      translation: visibleSenses(result.senses)[0]?.text ?? '',
      version: result.datasetVersion,
      partial: result.partial,
      fallback: !!result.fallback,
    };
  }
  if (!raw || !Object.hasOwn(raw, 'entry') || Object.hasOwn(raw, 'meanings'))
    throw Error('Invalid dictionary response');
  const entry = query.sourceLanguage === 'en' ? parseDictionaryEntry(raw.entry, acceptDictionaryAudio) : null;
  signal.throwIfAborted();
  const translated = await fetch('/api/translate', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      text: query.word,
      sourceLanguage: query.sourceLanguage,
      targetLanguage: query.targetLanguage,
      engine: query.engine,
      model,
    }),
  });
  if (!translated.ok && !entry) throw Error('Translation unavailable');
  const data = translated.ok ? await translated.json() : {};
  const senses = providerSenses(data.engine || query.engine || 'google', data.translation).senses;
  return {
    entry,
    senses,
    translation: senses[0]?.text || '',
    version: null,
    partial: !translated.ok,
    fallback: true,
  };
}

export async function lookupBilingual(options: Options, signal: AbortSignal) {
  if (process.env.NEXT_PUBLIC_VOCAMORI_HYBRID !== '1') return null;
  const query = dictionaryRequest(options);
  if (!query) return null;
  signal.throwIfAborted();
  resetLookupSession(options.owner);
  // A version change clears the whole namespace, including outstanding requests.
  const key = JSON.stringify(['v1', options.owner, query, options.model, !!options.token]);
  const hit = cache.get(key);
  cache.delete(key);
  if (hit && hit.expires > Date.now()) {
    cache.set(key, hit);
    return hit.value;
  }
  let job = jobs.get(key);
  if (!job) {
    const controller = new AbortController();
    const deadline = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    const promise = request(query, options, deadline)
      .then((value) => {
        deadline.throwIfAborted();
        if ((value.version || !value.partial) && version !== value.version) {
          if (version) {
            cache.clear();
            for (const [id, other] of jobs)
              if (id !== key) {
                other.controller.abort();
                jobs.delete(id);
              }
          }
          version = value.version;
        }
        if (value.version && value.translation && !value.partial && !value.fallback) {
          if (cache.size >= 100) cache.delete(cache.keys().next().value!);
          cache.set(key, { expires: Date.now() + 300000, value });
        }
        return value;
      })
      .finally(() => {
        if (jobs.get(key)?.controller === controller) jobs.delete(key);
      });
    job = { promise, controller, waiters: 0 };
    jobs.set(key, job);
  }
  const active = job;
  active.waiters++;
  let abort: () => void;
  return new Promise<Result>((resolve, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    active.promise.then(resolve, reject);
  }).finally(() => {
    signal.removeEventListener('abort', abort);
    if (--active.waiters === 0 && jobs.get(key) === active) {
      jobs.delete(key);
      active.controller.abort();
    }
  });
}
