import { isRecord } from '../utils/index.ts';

type ReadProvider = (url: URL, errorMessage: string) => Promise<unknown>;

export async function translateWithGoogle(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  read: ReadProvider,
  sense?: (label: unknown, term: string) => void,
): Promise<{ translation: string; alternatives?: string[] }> {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', sourceLanguage);
  url.searchParams.set('tl', targetLanguage);
  url.searchParams.append('dt', 't');
  url.searchParams.append('dt', 'bd');
  url.searchParams.set('q', text);
  const data = await read(url, 'Google Translate request failed');
  const segments = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  const translation = segments
    .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
    .join('')
    .trim();
  let hasSense = false;
  const alternatives: string[] = [];
  if (Array.isArray(data) && Array.isArray(data[1])) {
    for (const block of data[1]) {
      if (!Array.isArray(block) || !Array.isArray(block[1])) continue;
      if (sense)
        for (const term of block[1]) {
          if (typeof term === 'string' && term.trim()) {
            sense(block[0], term);
            hasSense = true;
          }
        }
      if (typeof block[0] !== 'string') continue;
      const terms = block[1].filter((item): item is string => typeof item === 'string').slice(0, 4);
      if (terms.length) alternatives.push(`${block[0]}: ${terms.join(', ')}`);
    }
  }
  if (!translation && !hasSense) throw new Error('Google Translate returned empty translation');
  return { translation, ...(alternatives.length ? { alternatives } : {}) };
}

const MYMEMORY_BYTE_LIMIT = 460;

function myMemoryChunks(text: string): string[] {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let chunk = '';
  let bytes = 0;
  for (const character of text) {
    const size = encoder.encode(character).length;
    if (bytes + size > MYMEMORY_BYTE_LIMIT) {
      const split = chunk.lastIndexOf(' ') + 1;
      if (split > 0) {
        chunks.push(chunk.slice(0, split));
        chunk = chunk.slice(split);
        bytes = encoder.encode(chunk).length;
      }
      if (bytes + size > MYMEMORY_BYTE_LIMIT) {
        chunks.push(chunk);
        chunk = '';
        bytes = 0;
      }
    }
    chunk += character;
    bytes += size;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

export async function translateWithMyMemory(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  read: ReadProvider,
  maxChunks = Infinity,
): Promise<{ translation: string }> {
  const chunks = myMemoryChunks(text);
  if (chunks.length > maxChunks) throw new Error('Text too long for MyMemory chunking');
  const translated: string[] = [];
  for (const chunk of chunks) {
    const url = new URL('https://api.mymemory.translated.net/get');
    url.searchParams.set('q', chunk);
    url.searchParams.set('langpair', `${sourceLanguage}|${targetLanguage}`);
    const data = await read(url, 'MyMemory request failed');
    const value =
      isRecord(data) && isRecord(data.responseData) && typeof data.responseData.translatedText === 'string'
        ? data.responseData.translatedText.trim()
        : '';
    if (
      !isRecord(data) ||
      Number(data.responseStatus) !== 200 ||
      !value ||
      value.startsWith('MYMEMORY WARNING') ||
      value.startsWith('PLEASE SELECT TWO DISTINCT LANGUAGES')
    ) {
      throw new Error('MyMemory translation unavailable');
    }
    translated.push(value);
  }
  return { translation: translated.join(' ') };
}
