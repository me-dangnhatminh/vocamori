import { deriveLemmaCandidates } from '@vocamori/dictionary';
import { formatPhonetic, isRecord, lookupEnglishEntry } from '@vocamori/shared';
import { lookupAmericanIpa } from '@vocamori/dictionary/ipa';
import { hybridVersion } from '../../../../../scripts/dictionary-mode';
import { dictionaryProbeVersion } from './probe-config';

const ALLOWED_AUDIO_HOSTS = new Set(['api.dictionaryapi.dev', 'ssl.gstatic.com']);
const WORD_PATTERN = /^\p{L}[\p{L}\p{M}'’\-]*$/u;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 6000;

function allowedAudioUrl(target: URL): boolean {
  return (
    target.protocol === 'https:' &&
    ALLOWED_AUDIO_HOSTS.has(target.hostname) &&
    !target.username &&
    !target.password &&
    !target.port
  );
}

export async function handleDictionaryLookupRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Invalid word' }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const word = typeof input.word === 'string' ? input.word.trim().normalize('NFC') : '';
  if (input.format !== undefined && input.format !== 'vocamori')
    return Response.json({ error: 'Invalid format' }, { status: 400 });
  if (input.format === 'vocamori' || 'sourceLanguage' in input || 'targetLanguage' in input) {
    const hybrid = hybridVersion(process.env);
    if (hybrid || (input.format === 'vocamori' && !dictionaryProbeVersion(process.env))) {
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]);
      try {
        const { handleBilingual } = await import('./hybrid');
        return await handleBilingual(request, input, hybrid, signal, englishEntry);
      } catch {
        return Response.json({ error: 'Dictionary unavailable' }, { status: 503 });
      }
    }
  }
  const version =
    'sourceLanguage' in input || 'targetLanguage' in input ? dictionaryProbeVersion(process.env) : undefined;
  if (version) {
    try {
      const { probeDictionary } = await import('./probe');
      request.signal.throwIfAborted();
      return probeDictionary(input, word, version);
    } catch {
      return Response.json({ error: 'Dictionary unavailable' }, { status: 503 });
    }
  }
  if (!WORD_PATTERN.test(word) || word.length > 100) {
    return Response.json({ error: 'Invalid word' }, { status: 400 });
  }
  return englishEntry(word, request, AbortSignal.any([request.signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]));
}

async function englishEntry(word: string, request: Request, signal: AbortSignal) {
  try {
    const candidates = deriveLemmaCandidates(word);
    const primary = AbortSignal.any([signal, AbortSignal.timeout(3800)]);
    const value = await lookupEnglishEntry(candidates, async (url, secondary) => {
      const deadline = secondary ? signal : primary;
      deadline.throwIfAborted();
      const response = await fetch(url, { signal: deadline, redirect: 'error' });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404) return null;
        throw new Error('Dictionary unavailable');
      }
      return response.json();
    });
    if (!value) return Response.json({ entry: null });
    const providerPhonetics = Array.isArray(value.phonetics) ? value.phonetics : [];
    const phonetics = Array.isArray(value.phonetics)
      ? providerPhonetics.map((item) => {
          if (!item || typeof item !== 'object') return item;
          const phonetic = item as Record<string, unknown>;
          if (typeof phonetic.audio !== 'string' || !phonetic.audio) return item;
          const proxy = new URL('/api/dictionary/audio', request.url);
          proxy.searchParams.set('url', phonetic.audio);
          return { ...phonetic, audio: proxy.toString() };
        })
      : value.phonetics;
    if (
      !formatPhonetic(value.phonetic) &&
      !providerPhonetics.some((item) => isRecord(item) && formatPhonetic(item.text))
    ) {
      const phonetic = await lookupAmericanIpa(word);
      if (phonetic) {
        return Response.json({
          entry: {
            ...value,
            phonetic,
            phonetics: [...(Array.isArray(phonetics) ? phonetics : []), { accent: 'US', text: phonetic }],
            surfaceWord: word,
          },
        });
      }
    }
    return Response.json({ entry: { ...value, phonetics, surfaceWord: word } });
  } catch {
    return Response.json({ error: 'Dictionary unavailable' }, { status: 503 });
  }
}

export async function handleDictionaryAudioRequest(request: Request): Promise<Response> {
  const raw = new URL(request.url).searchParams.get('url') || '';
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return Response.json({ error: 'Invalid audio URL' }, { status: 400 });
  }
  if (!allowedAudioUrl(target)) {
    return Response.json({ error: 'Invalid audio URL' }, { status: 400 });
  }
  try {
    const signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
    let response = await fetch(target, { redirect: 'manual', signal });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return Response.json({ error: 'Audio unavailable' }, { status: 502 });
      const redirected = new URL(location, target);
      if (!allowedAudioUrl(redirected)) return Response.json({ error: 'Invalid audio URL' }, { status: 400 });
      await response.body?.cancel();
      response = await fetch(redirected, { redirect: 'manual', signal });
    }
    if (!response.ok || !response.body) {
      return Response.json({ error: 'Audio unavailable' }, { status: 503 });
    }
    const contentType = response.headers.get('content-type') || '';
    if (!/^audio\/[a-z0-9!#$&^_.+-]+(?:\s*;|\s*$)/i.test(contentType)) {
      await response.body.cancel();
      return Response.json({ error: 'Invalid audio content' }, { status: 502 });
    }
    const contentLength = response.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_AUDIO_BYTES) {
      await response.body.cancel();
      return Response.json({ error: 'Audio too large' }, { status: 502 });
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_AUDIO_BYTES) {
        await reader.cancel();
        return Response.json({ error: 'Audio too large' }, { status: 502 });
      }
      chunks.push(value);
    }
    const audio = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      audio.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new Response(audio, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': 'attachment',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return Response.json({ error: 'Audio unavailable' }, { status: 503 });
  }
}
