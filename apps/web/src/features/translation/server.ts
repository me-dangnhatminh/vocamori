import { analyzeSourceText } from '@vocamori/dictionary';
import {
  analyzeSourceText as basicAnalysis,
  providerSenses,
  meaningGroup,
  type DictionaryRequest,
  type DictionarySense,
  type TranslationEngineId,
  MAX_SELECTION_TRANSLATION_CHARS,
  normalizeTranslationEngine,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
  translateWithGoogle,
  translateWithMyMemory,
} from '@vocamori/shared';
import { userClient } from '../../lib/supabase/server';
const PROVIDER_TIMEOUT_MS = 8000;
const TRANSLATION_BUDGET_MS = 12000;
const LANGUAGE_NAMES = new Map<string, string>(SUPPORTED_LANGUAGES.map((language) => [language.code, language.label]));

interface ProviderOptions {
  signal: AbortSignal;
  context?: string;
  apiKey?: string;
  model?: string;
}

type ProviderFn = (
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  options: ProviderOptions,
) => Promise<{ translation: string; alternatives?: string[]; model?: string }>;

function fetchWithTimeout(
  input: URL | string,
  signal: AbortSignal,
  init?: RequestInit,
  timeoutMs = PROVIDER_TIMEOUT_MS,
) {
  signal.throwIfAborted();
  return fetch(input, { ...init, signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) });
}

class CompletedMiss extends Error {}
function readProvider(signal: AbortSignal, dictionary = false) {
  return async (url: URL, errorMessage: string): Promise<unknown> => {
    const response = await fetchWithTimeout(url, signal);
    if (dictionary && response.status === 204) throw new CompletedMiss();
    if (!response.ok) throw new Error(errorMessage);
    return response.json();
  };
}

const googleTranslate: ProviderFn = (text, sourceLanguage, targetLanguage, { signal }) =>
  translateWithGoogle(text, sourceLanguage, targetLanguage, readProvider(signal));

const myMemoryTranslate: ProviderFn = (text, sourceLanguage, targetLanguage, { signal }) =>
  translateWithMyMemory(text, sourceLanguage, targetLanguage, readProvider(signal), 5);

async function siliconFlowTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal, apiKey = '', model: requestedModel, context }: ProviderOptions,
): Promise<{ translation: string; model?: string }> {
  const model = (requestedModel || process.env.SILICONFLOW_MODEL || 'Qwen/Qwen2.5-7B-Instruct').trim();
  if (!apiKey) {
    throw new Error('SiliconFlow API key not configured; falling back to free engine');
  }
  const sourceName = LANGUAGE_NAMES.get(sourceLanguage) || sourceLanguage;
  const targetName = LANGUAGE_NAMES.get(targetLanguage) || targetLanguage;
  const contextLine = context
    ? `\nSurrounding context (for disambiguation only, do not translate): "${context.slice(0, 400)}"`
    : '';

  const endpoints = [
    'https://api.siliconflow.cn/v1/chat/completions',
    'https://api.siliconflow.com/v1/chat/completions',
  ];

  for (const endpoint of endpoints) {
    try {
      const response = await fetchWithTimeout(
        new URL(endpoint),
        signal,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 1024,
            messages: [
              {
                role: 'system',
                content: `You are a precise bilingual translator from ${sourceName} to ${targetName}. Output ONLY the natural, accurate translation in ${targetName} without quotes or explanations.`,
              },
              {
                role: 'user',
                content: `Translate into ${targetName}:\n${text}${contextLine}`,
              },
            ],
          }),
        },
        7500,
      );
      if (!response.ok) {
        await response.body?.cancel();
        continue;
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) return { translation: content.replace(/^["“]|["”]$/g, '').trim(), model };
    } catch {
      signal.throwIfAborted();
      // Try alternate SiliconFlow regional endpoint
    }
  }
  throw new Error('SiliconFlow translation unavailable');
}

async function libreTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal }: ProviderOptions,
): Promise<{ translation: string }> {
  const mirrors = [
    `https://lingva.ml/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`,
    `https://translate.plausibility.cloud/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`,
  ];
  for (const mirror of mirrors) {
    try {
      const response = await fetchWithTimeout(new URL(mirror), signal, undefined, 6000);
      if (!response.ok) {
        await response.body?.cancel();
        continue;
      }
      const data = (await response.json()) as { translation?: string };
      const translation = data.translation?.trim();
      if (translation) return { translation };
    } catch {
      signal.throwIfAborted();
      // Try next public mirror
    }
  }
  throw new Error('LibreTranslate/Lingva mirrors unavailable');
}

async function microsoftFreeTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  { signal }: ProviderOptions,
): Promise<{ translation: string }> {
  // Uses Google clients=dict-chrome-ex neural endpoint as zero-key edge fallback when Bing auth token is absent
  const url = new URL('https://clients5.google.com/translate_a/t');
  url.searchParams.set('client', 'dict-chrome-ex');
  url.searchParams.set('sl', sourceLanguage);
  url.searchParams.set('tl', targetLanguage);
  url.searchParams.set('q', text);
  const response = await fetchWithTimeout(url, signal, undefined, 6000);
  if (!response.ok) throw new Error('Microsoft/Edge fallback request failed');
  const data: unknown = await response.json();
  if (Array.isArray(data)) {
    const first = data[0];
    if (typeof first === 'string' && first.trim()) return { translation: first.trim() };
    if (Array.isArray(first) && typeof first[0] === 'string' && first[0].trim()) {
      return { translation: first[0].trim() };
    }
  }
  throw new Error('Microsoft/Edge translation unavailable');
}

const PROVIDER_MAP: Record<string, ProviderFn> = {
  google: googleTranslate,
  siliconflow: siliconFlowTranslate,
  mymemory: myMemoryTranslate,
  libretranslate: libreTranslate,
  microsoft: microsoftFreeTranslate,
};

function buildProviderOrder(preferredEngine: string): Array<[string, ProviderFn]> {
  const baseOrder = ['google', 'mymemory', 'libretranslate', 'microsoft'];
  const ordered = [preferredEngine, ...baseOrder.filter((item) => item !== preferredEngine)].filter(
    (name) => PROVIDER_MAP[name],
  );
  return ordered.map((name) => [name, PROVIDER_MAP[name]!]);
}

async function translationKey(request: Request, input: Record<string, unknown>, engine: string) {
  let apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : undefined;
  if (
    !apiKey &&
    process.env.SILICONFLOW_API_KEY &&
    (engine === 'siliconflow' || input.compare) &&
    request.headers.has('authorization')
  ) {
    try {
      if (await userClient(request)) apiKey = process.env.SILICONFLOW_API_KEY;
    } catch {
      /* Free providers remain available. */
    }
  }
  return apiKey;
}

export async function dictionaryTranslation(
  request: Request,
  query: DictionaryRequest,
  input: Record<string, unknown>,
  signal: AbortSignal,
) {
  const { word, sourceLanguage, targetLanguage, engine = 'google' } = query;
  signal.throwIfAborted();
  const apiKey = await translationKey(request, input, engine);
  const options = {
    signal,
    apiKey,
    model: typeof input.model === 'string' ? input.model.trim() : undefined,
    context:
      query.mode === 'withTranslation' && typeof input.context === 'string'
        ? input.context.trim().slice(0, 400)
        : undefined,
  };
  for (const [name, translate] of buildProviderOrder(engine)) {
    signal.throwIfAborted();
    try {
      const senses: DictionarySense[] = [];
      const result =
        name === 'google'
          ? await translateWithGoogle(word, sourceLanguage, targetLanguage, readProvider(signal, true), (label, text) =>
              senses.push({ group: meaningGroup(label), text, sources: [name] }),
            )
          : await translate(word, sourceLanguage, targetLanguage, options);
      signal.throwIfAborted();
      const normalized = providerSenses(name, result.translation, senses).senses;
      if (normalized.length)
        return { engine: name as TranslationEngineId, fallback: name !== engine, senses: normalized };
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof CompletedMiss)
        return { engine: name as TranslationEngineId, fallback: name !== engine, senses: [] };
    }
  }
  throw new Error('Translation unavailable');
}

export async function handleTranslationRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const text = typeof input.text === 'string' ? input.text.trim().normalize('NFC') : '';
  const sourceLanguage = input.sourceLanguage;
  const targetLanguage = input.targetLanguage;
  const engine = normalizeTranslationEngine(input.engine);
  const context = typeof input.context === 'string' ? input.context.trim().slice(0, 500) : undefined;
  const apiKey = await translationKey(request, input, engine);
  const model = typeof input.model === 'string' ? input.model.trim() : undefined;
  const compare = Boolean(input.compare);

  if (
    !text ||
    text.length > MAX_SELECTION_TRANSLATION_CHARS ||
    typeof sourceLanguage !== 'string' ||
    typeof targetLanguage !== 'string' ||
    !SUPPORTED_LANGUAGE_CODES.has(sourceLanguage) ||
    !SUPPORTED_LANGUAGE_CODES.has(targetLanguage)
  ) {
    return Response.json({ error: 'Invalid text or language' }, { status: 400 });
  }

  const analysis = sourceLanguage === targetLanguage ? basicAnalysis(text) : analyzeSourceText(text);

  if (sourceLanguage === targetLanguage) {
    return Response.json({
      translation: text,
      engine: 'identity',
      fallback: false,
      analysis,
    });
  }

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TRANSLATION_BUDGET_MS)]);
  const options = { context, apiKey, model, signal };
  const compareEngines = compare ? ['google', 'mymemory', 'libretranslate', ...(apiKey ? ['siliconflow'] : [])] : [];
  if (compareEngines.length) {
    const settled = await Promise.allSettled(
      compareEngines.map(async (name) => {
        const started = Date.now();
        const fn = PROVIDER_MAP[name]!;
        const res = await fn(text, sourceLanguage, targetLanguage, options);
        return {
          engine: name,
          translation: res.translation,
          latencyMs: Date.now() - started,
          ...(res.model ? { model: res.model } : {}),
        };
      }),
    );
    const comparisons = settled
      .filter(
        (
          item,
        ): item is PromiseFulfilledResult<{ engine: string; translation: string; latencyMs: number; model?: string }> =>
          item.status === 'fulfilled',
      )
      .map((item) => item.value);
    if (comparisons.length) {
      const primary = comparisons.find((c) => c.engine === engine) || comparisons[0]!;
      return Response.json({
        translation: primary.translation,
        engine: primary.engine,
        fallback: primary.engine !== engine,
        comparisons,
        analysis,
      });
    }
  }

  const providers = buildProviderOrder(engine);
  for (const [provider, translate] of providers) {
    if (signal.aborted) break;
    if (compareEngines.includes(provider)) continue;
    try {
      const result = await translate(text, sourceLanguage, targetLanguage, options);
      return Response.json({
        translation: result.translation,
        engine: provider,
        fallback: provider !== engine,
        ...(result.alternatives ? { alternatives: result.alternatives } : {}),
        ...(result.model ? { model: result.model } : {}),
        analysis,
      });
    } catch {
      // Try next provider in fallback chain
    }
  }
  return Response.json({ error: 'Translation unavailable' }, { status: 503 });
}
