import { deriveLemmaCandidates, parseDictionaryEntry, type DataRecord, type DictionaryResult } from '@vocamori/shared';
import { API_BASE_URL, requestApiJson } from '../../platform/api';

async function fetchDirectDictionaryApi(word: string, signal?: AbortSignal): Promise<DataRecord | null> {
  let failed = false;
  for (const candidate of deriveLemmaCandidates(word)) {
    try {
      signal?.throwIfAborted();
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(candidate)}`, {
        signal,
      });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error('Dictionary unavailable');
      const payload = await response.json();
      if (Array.isArray(payload) && payload[0] && typeof payload[0] === 'object') {
        return { ...(payload[0] as DataRecord), lemma: candidate };
      }
    } catch {
      signal?.throwIfAborted();
      failed = true;
    }
  }
  if (failed) throw new Error('Dictionary unavailable');
  return null;
}

export async function fetchDictionaryEntry(word: string, parent?: AbortSignal): Promise<DictionaryResult | null> {
  const signal = parent && AbortSignal.any([parent, AbortSignal.timeout(8000)]);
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
    if (!(error instanceof TypeError)) throw error;
    entryRecord = await fetchDirectDictionaryApi(word, signal);
  }

  const parsed = parseDictionaryEntry(entryRecord, safePronunciationAudio);
  if (!parsed) return null;
  const { audio: _audio, partOfSpeech: _partOfSpeech, example: _example, ...entry } = parsed;
  return entry;
}

function safePronunciationAudio(value: unknown): string {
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
