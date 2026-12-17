import { parseDictionaryEntry, type DictionaryEntry } from '@vocamori/shared/linguistics';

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
