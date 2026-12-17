import { deriveLemmaCandidates } from '@vocamori/shared';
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
  const word =
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    typeof (body as Record<string, unknown>).word === 'string'
      ? (body as Record<string, string>).word.trim().normalize('NFC')
      : '';
  if (!WORD_PATTERN.test(word) || word.length > 100) {
    return Response.json({ error: 'Invalid word' }, { status: 400 });
  }
  try {
    const candidates = deriveLemmaCandidates(word);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]);
    let providerUnavailable = false;
    for (const candidate of candidates) {
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(candidate)}`, {
        signal,
      });
      if (!response.ok) {
        if (response.status !== 404) providerUnavailable = true;
        await response.body?.cancel();
        continue;
      }
      const data: unknown = await response.json();
      const entry = Array.isArray(data) ? data[0] || null : null;
      if (entry && typeof entry === 'object') {
        const value = entry as Record<string, unknown>;
        const phonetics = Array.isArray(value.phonetics)
          ? value.phonetics.map((item) => {
              if (!item || typeof item !== 'object') return item;
              const phonetic = item as Record<string, unknown>;
              if (typeof phonetic.audio !== 'string' || !phonetic.audio) return item;
              const proxy = new URL('/api/dictionary/audio', request.url);
              proxy.searchParams.set('url', phonetic.audio);
              return { ...phonetic, audio: proxy.toString() };
            })
          : value.phonetics;
        return Response.json({
          entry: {
            ...value,
            phonetics,
            surfaceWord: word,
            lemma: typeof value.word === 'string' ? value.word : candidate,
          },
        });
      }
    }
    if (providerUnavailable) return Response.json({ error: 'Dictionary unavailable' }, { status: 503 });
    return Response.json({ entry: null });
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
