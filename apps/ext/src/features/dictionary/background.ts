import {
  deriveLemmaCandidates,
  lookupEnglishEntry,
  parseDictionaryEntry,
  type DataRecord,
  type DictionaryResult,
} from '@vocamori/shared';
import { API_BASE_URL, DeploymentChallenge, requestApiJson } from '../../platform/api';

async function fetchDirectDictionaryApi(word: string, signal: AbortSignal) {
  const primary = AbortSignal.any([signal, AbortSignal.timeout(3800)]);
  return lookupEnglishEntry(deriveLemmaCandidates(word), async (url, secondary) => {
    const deadline = secondary ? signal : primary;
    deadline.throwIfAborted();
    const response = await fetch(url, { signal: deadline, credentials: 'omit', redirect: 'error' });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return null;
      throw new Error('Dictionary unavailable');
    }
    return response.json();
  });
}

export async function fetchDictionaryEntry(word: string, parent?: AbortSignal): Promise<DictionaryResult | null> {
  const timeout = AbortSignal.timeout(8000);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  let entryRecord: DataRecord | null = null;
  try {
    const result = await requestApiJson<DataRecord>('/api/dictionary', {
      method: 'POST',
      signal,
      body: JSON.stringify({ word }),
    });
    if (result.entry && typeof result.entry === 'object') {
      entryRecord = result.entry as DataRecord;
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (!(error instanceof TypeError || error instanceof DeploymentChallenge)) throw error;
    entryRecord = await fetchDirectDictionaryApi(word, signal);
  }

  const parsed = parseDictionaryEntry(entryRecord, safePronunciationAudio);
  if (!parsed) return null;
  const { audio: _audio, partOfSpeech: _partOfSpeech, example: _example, ...entry } = parsed;
  return entry;
}

export function safePronunciationAudio(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.startsWith('//') ? `https:${value}` : value);
    const apiHost = new URL(API_BASE_URL).hostname;
    const allowedHosts = new Set([apiHost, 'api.dictionaryapi.dev', 'ssl.gstatic.com']);
    return url.protocol === 'https:' && allowedHosts.has(url.hostname) ? url.href : '';
  } catch {
    return '';
  }
}
