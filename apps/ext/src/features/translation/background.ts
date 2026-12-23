import {
  analyzeSourceText,
  dictionaryRequest,
  parseBilingualResult,
  meaningGroup,
  providerSenses,
  type DictionarySense,
  parseDictionaryEntry,
  senseFields,
  visibleSenses,
  type DictionaryRequest,
  MAX_SELECTION_TRANSLATION_CHARS,
  normalizeTranslationModel,
  normalizeTranslationEngine,
  SUPPORTED_LANGUAGE_CODES,
  translateWithGoogle,
  translateWithMyMemory,
  type DataRecord,
} from '@vocamori/shared';
import { API_BASE_URL, DeploymentChallenge } from '../../platform/api';
import { apiRequest } from '../auth/session';
import { readLocal, STORAGE_KEYS } from '../../platform/storage';
import { readPreferences } from '../preferences/client';
import { createSelectionRequests, checkLookupSite } from './selection-requests';
import { fetchDictionaryEntry, safePronunciationAudio } from '../dictionary/background';

declare const __VOCAMORI_HYBRID__: boolean;
const hybridEnabled = typeof __VOCAMORI_HYBRID__ !== 'undefined' && __VOCAMORI_HYBRID__;
const CACHE_TTL_MS = 5 * 60 * 1000;

type Sender = { url?: string; tab?: { id?: number; url?: string } };
type TranslationMessage = DataRecord & {
  word?: unknown;
  text?: unknown;
  source?: unknown;
  sourceLanguage?: unknown;
  language?: unknown;
  engine?: unknown;
  context?: unknown;
  apiKey?: unknown;
  model?: unknown;
  compare?: unknown;
  hover?: unknown;
};

interface DirectTranslateOutput {
  translation: string;
  engine: string;
  fallback: boolean;
  alternatives?: string[];
  comparisons?: Array<{ engine: string; translation: string; latencyMs: number }>;
}

async function libreDirectTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  signal?: AbortSignal,
): Promise<{ translation: string }> {
  const url = `https://lingva.ml/api/v1/${encodeURIComponent(sourceLanguage)}/${encodeURIComponent(targetLanguage)}/${encodeURIComponent(text)}`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('LibreTranslate/Lingva request failed');
  const data = (await response.json()) as { translation?: string };
  if (!data.translation?.trim()) throw new Error('LibreTranslate returned empty translation');
  return { translation: data.translation.trim() };
}

async function siliconFlowDirectTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  apiKey?: string,
  model = 'Qwen/Qwen2.5-7B-Instruct',
  signal?: AbortSignal,
  context?: string,
): Promise<{ translation: string }> {
  if (!apiKey) throw new Error('SiliconFlow API key required');
  const response = await fetch('https://api.siliconflow.cn/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 800,
      messages: [
        {
          role: 'system',
          content: `Translate accurately from ${sourceLanguage} to ${targetLanguage}. Output ONLY the translated text.`,
        },
        {
          role: 'user',
          content: context
            ? `Translate only the selected text: ${text}\nSurrounding context for disambiguation only: ${context}`
            : text,
        },
      ],
    }),
  });
  if (!response.ok) throw new Error('SiliconFlow request failed');
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('SiliconFlow returned empty translation');
  return { translation: content };
}

async function directFallbackTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  preferredEngine: string,
  apiKey?: string,
  model?: string,
  signal?: AbortSignal,
  context?: string,
  collectSense?: (label: unknown, text: string) => void,
): Promise<DirectTranslateOutput> {
  async function readDirectProvider(url: URL, errorMessage: string): Promise<unknown> {
    const response = await fetch(url.toString(), { signal });
    if (!response.ok) throw new Error(errorMessage);
    return response.json();
  }
  const runners: Record<string, () => Promise<{ translation: string; alternatives?: string[] }>> = {
    google: () => translateWithGoogle(text, sourceLanguage, targetLanguage, readDirectProvider, collectSense),
    siliconflow: () => siliconFlowDirectTranslate(text, sourceLanguage, targetLanguage, apiKey, model, signal, context),
    mymemory: () => translateWithMyMemory(text, sourceLanguage, targetLanguage, readDirectProvider),
    libretranslate: () => libreDirectTranslate(text, sourceLanguage, targetLanguage, signal),
  };
  const order = [
    preferredEngine,
    ...['google', 'mymemory', 'libretranslate'].filter((item) => item !== preferredEngine),
  ];
  for (const name of order) {
    signal?.throwIfAborted();
    const runner = runners[name];
    if (!runner) continue;
    try {
      const res = await runner();
      return {
        translation: res.translation,
        engine: name,
        fallback: name !== preferredEngine,
        ...(res.alternatives ? { alternatives: res.alternatives } : {}),
      };
    } catch (err) {
      if (err instanceof TypeError) {
        // Network/fetch mock completely offline
        throw err;
      }
    }
  }
  throw new Error('Translation unavailable');
}

export function createTranslationService() {
  const requestSelection = createSelectionRequests();
  const cache = new Map<string, { translation: string; engine?: string; cachedAt: number }>();

  const preferredModel = async (): Promise<string | undefined> => {
    try {
      const { siliconflowModel } = await readPreferences();
      return normalizeTranslationModel(siliconflowModel);
    } catch {
      return undefined;
    }
  };

  const translateFull = async (
    source: string,
    sourceLanguage: string,
    language: string,
    preferredEngine: unknown = 'google',
    extra?: {
      context?: string;
      apiKey?: string;
      model?: string;
      compare?: boolean;
      signal?: AbortSignal;
      ownerId?: string;
    },
  ): Promise<DataRecord> => {
    const engine = normalizeTranslationEngine(preferredEngine);
    if (sourceLanguage === language) {
      return {
        translation: source,
        engine: 'identity',
        fallback: false,
        analysis: analyzeSourceText(source),
      };
    }
    let result: DataRecord;
    const model =
      extra?.model !== undefined
        ? extra.model
        : engine === 'siliconflow' || extra?.compare
          ? await preferredModel()
          : undefined;
    try {
      extra?.signal?.throwIfAborted();
      let authenticated = false;
      if ((engine === 'siliconflow' || extra?.compare) && !extra?.apiKey) {
        if (extra && 'ownerId' in extra) authenticated = Boolean(extra.ownerId);
        else {
          try {
            authenticated = Boolean((await readLocal(STORAGE_KEYS.session)).session);
          } catch {
            /* Anonymous translation remains available. */
          }
        }
      }
      result = await apiRequest<DataRecord>(
        '/api/translate',
        {
          method: 'POST',
          signal: extra?.signal,
          body: JSON.stringify({
            text: source,
            sourceLanguage,
            targetLanguage: language,
            engine,
            ...(extra?.context ? { context: extra.context } : {}),
            ...(extra?.apiKey ? { apiKey: extra.apiKey } : {}),
            ...(model ? { model } : {}),
            ...(extra?.compare ? { compare: true } : {}),
          }),
        },
        authenticated,
        18000,
        authenticated ? extra?.ownerId : undefined,
      );
    } catch (error) {
      extra?.signal?.throwIfAborted();
      if (error instanceof TypeError || error instanceof DeploymentChallenge) {
        try {
          const direct = await directFallbackTranslate(
            source,
            sourceLanguage,
            language,
            engine,
            extra?.apiKey,
            model || undefined,
            extra?.signal,
            extra?.context,
          );
          return {
            ...direct,
            analysis: analyzeSourceText(source),
          };
        } catch {
          extra?.signal?.throwIfAborted();
          const localHint =
            API_BASE_URL === 'http://localhost:3000'
              ? ' Start bun run dev:web or rebuild with EXTENSION_API_ORIGIN.'
              : ' Check the API origin and your connection.';
          throw new Error(`Cannot reach VocaMori API at ${API_BASE_URL}.${localHint}`);
        }
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('VocaMori API timed out. Try again.');
      }
      throw error;
    }
    if (!result.translation) throw new Error('Translation unavailable');
    return {
      ...result,
      translation: String(result.translation),
      engine: typeof result.engine === 'string' ? result.engine : engine,
      analysis: result.analysis || analyzeSourceText(source),
    };
  };

  const translate = async (
    source: string,
    sourceLanguage: string,
    language: string,
    preferredEngine: unknown = 'google',
    model?: string,
    context?: string,
  ): Promise<string> => {
    const res = await translateFull(source, sourceLanguage, language, preferredEngine, { model, context });
    return String(res.translation);
  };

  const requestHybrid = hybridEnabled ? createSelectionRequests(true) : requestSelection;
  function bilingual(query: DictionaryRequest, message: TranslationMessage, sender: Sender, internal: boolean) {
    const { word, sourceLanguage, targetLanguage, engine = 'google', mode = 'lookup' } = query;
    const apiKey = engine === 'siliconflow' && typeof message.apiKey === 'string' ? message.apiKey.trim() : undefined;
    const context =
      mode === 'withTranslation' && engine === 'siliconflow' ? nearbyContext(message.context, word) : undefined;
    const selectedModel = (saved: string) =>
      engine === 'siliconflow'
        ? (normalizeTranslationModel(message.model) ?? normalizeTranslationModel(saved))
        : undefined;
    return requestHybrid(
      sender,
      message.hover === true,
      ({ model }) =>
        message.apiKey || message.context
          ? undefined
          : ['v1', word, sourceLanguage, targetLanguage, engine, mode, selectedModel(model) || ''],
      async ({ ownerId, model: saved }, signal) => {
        const model = selectedModel(saved);
        const authenticated = engine === 'siliconflow' && !apiKey && !!ownerId;
        const permittedContext = authenticated || apiKey ? context : undefined;
        let raw: DataRecord;
        try {
          raw = await apiRequest<DataRecord>(
            '/api/dictionary',
            {
              method: 'POST',
              signal,
              body: JSON.stringify({
                ...query,
                format: 'vocamori',
                includeDetails: mode === 'lookup',
                model,
                apiKey,
                context: permittedContext,
              }),
            },
            authenticated,
            8000,
            authenticated ? ownerId : undefined,
          );
        } catch (error) {
          signal?.throwIfAborted();
          if (!(error instanceof TypeError || error instanceof DeploymentChallenge)) throw error;
          const structured: DictionarySense[] = [];
          const direct = await directFallbackTranslate(
            word,
            sourceLanguage,
            targetLanguage,
            engine,
            apiKey,
            model,
            signal,
            permittedContext,
            (label, text) => structured.push({ group: meaningGroup(label), text, sources: ['google'] }),
          );
          const merged = providerSenses(
            direct.engine,
            direct.translation,
            direct.engine === 'google' ? structured : [],
          );
          const first = visibleSenses(merged.senses)[0];
          if (!first) throw Error('Translation unavailable');
          return {
            ...direct,
            ...merged,
            ...senseFields(first, word),
            datasetVersion: null,
            partial: true,
            analysis: analyzeSourceText(word),
            phonetic: '',
            pronunciations: {},
          };
        }
        signal?.throwIfAborted();
        const result = parseBilingualResult(raw, query);
        const legacy = !result && Object.hasOwn(raw, 'entry') && !Object.hasOwn(raw, 'meanings');
        if (!result && !legacy) throw Error('Invalid dictionary response');
        const entry =
          sourceLanguage === 'en'
            ? parseDictionaryEntry(legacy ? raw.entry : raw.details, safePronunciationAudio)
            : null;
        const first = result && visibleSenses(result.senses)[0];
        const converted = legacy
          ? await translateFull(word, sourceLanguage, targetLanguage, engine, {
              signal,
              ownerId,
              model,
              apiKey,
              context: permittedContext,
            })
          : undefined;
        return {
          ...result,
          ...converted,
          ...(converted ? providerSenses(String(converted.engine || engine), String(converted.translation || '')) : {}),
          engine: converted?.engine || result?.engine || (first?.sources.includes('vocamori') ? 'vocamori' : 'sqlite'),
          analysis: analyzeSourceText(word),
          phonetic: entry?.phonetic || '',
          pronunciations: entry?.pronunciations || {},
          definitions: entry?.definitions || [],
          synonyms: entry?.synonyms || [],
          dictionarySource: entry?.dictionarySource,
          ...(first ? senseFields(first, word) : { lemma: entry?.lemma || '', partOfSpeech: entry?.partOfSpeech }),
        };
      },
      internal,
    );
  }

  const lookupWord = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    const popup = isPopup(sender.url);
    if (!popup) await checkLookupSite(sender);
    const word = typeof message.word === 'string' ? message.word.trim().normalize('NFC') : '';
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    const singleWord = /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word);
    const validPhrase = popup && /^[\p{L}\p{M}\p{N}\s'’.,!?\-]+$/u.test(word);
    if (
      !word ||
      word.length > 100 ||
      (!singleWord && !validPhrase) ||
      typeof sourceLanguage !== 'string' ||
      !SUPPORTED_LANGUAGE_CODES.has(sourceLanguage) ||
      typeof language !== 'string' ||
      !SUPPORTED_LANGUAGE_CODES.has(language)
    ) {
      throw new Error('Invalid word or language');
    }
    if (hybridEnabled && message.mode !== undefined && message.mode !== 'lookup' && message.mode !== 'withTranslation')
      throw Error('Invalid mode');
    const query =
      hybridEnabled &&
      dictionaryRequest({ word, sourceLanguage, targetLanguage: language, engine, mode: message.mode });
    if (query) return bilingual(query, message, sender, popup);
    const [translationResult, dictionaryResult] = await Promise.allSettled([
      translateFull(word, sourceLanguage, language, engine),
      singleWord && sourceLanguage === 'en' ? fetchDictionaryEntry(word) : Promise.resolve(null),
    ]);
    const entry = dictionaryResult.status === 'fulfilled' ? dictionaryResult.value : null;
    const txData = translationResult.status === 'fulfilled' ? translationResult.value : null;
    const translation = txData ? String(txData.translation || '') : '';
    if (!entry && !translation) {
      throw translationFailure(translationResult, 'Lookup unavailable. Check your connection and try again.');
    }
    return {
      translation,
      engine: txData?.engine || engine,
      alternatives: txData?.alternatives || [],
      phonetic: entry?.phonetic || '',
      pronunciations: entry?.pronunciations || {},
      definitions: entry?.definitions || [],
      dictionarySource: entry?.dictionarySource,
      lemma: entry?.lemma || '',
      synonyms: entry?.synonyms || [],
      dictionaryUnavailable: singleWord && sourceLanguage === 'en' ? dictionaryResult.status === 'rejected' : null,
    };
  };

  const translateSelection = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    if (!isWebPage(sender.tab?.url)) throw new Error('Unsupported page');
    const text = typeof message.text === 'string' ? message.text.trim().normalize('NFC') : '';
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    const context = nearbyContext(message.context, text);
    const apiKey = typeof message.apiKey === 'string' ? message.apiKey.trim() : undefined;
    const model = normalizeTranslationModel(message.model);
    const compare = message.compare === true;

    if (
      !text ||
      text.length > MAX_SELECTION_TRANSLATION_CHARS ||
      typeof sourceLanguage !== 'string' ||
      !SUPPORTED_LANGUAGE_CODES.has(sourceLanguage) ||
      typeof language !== 'string' ||
      !SUPPORTED_LANGUAGE_CODES.has(language)
    ) {
      throw new Error('Select up to 2,000 characters and check the language settings.');
    }
    const singleWord = text.length <= 100 && /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(text);
    const contextual = engine === 'siliconflow' || compare;
    const engineModel = (saved: string) => model ?? (contextual ? normalizeTranslationModel(saved) : undefined) ?? '';
    if (hybridEnabled && message.mode !== undefined && message.mode !== 'lookup' && message.mode !== 'withTranslation')
      throw Error('Invalid mode');
    const query =
      hybridEnabled &&
      !compare &&
      dictionaryRequest({ word: text, sourceLanguage, targetLanguage: language, engine, mode: message.mode });
    if (query) return bilingual(query, message, sender, false);
    return requestSelection(
      sender,
      message.hover === true,
      ({ model: saved }) =>
        apiKey || compare ? undefined : [sourceLanguage, language, engine, engineModel(saved), text, context || ''],
      async ({ model: saved, ownerId }, signal) => {
        const [translationResult, dictionaryResult] = await Promise.allSettled([
          translateFull(text, sourceLanguage, language, engine, {
            context: contextual && (ownerId || apiKey) ? context : undefined,
            apiKey,
            model: engineModel(saved),
            compare,
            signal,
            ownerId,
          }),
          singleWord && sourceLanguage === 'en' ? fetchDictionaryEntry(text, signal) : Promise.resolve(null),
        ]);
        if (signal?.aborted) {
          if (signal.reason?.name === 'TimeoutError') throw new Error('VocaMori API timed out. Try again.');
          throw new Error('Selection changed');
        }
        const entry = dictionaryResult.status === 'fulfilled' ? dictionaryResult.value : null;
        const txData = translationResult.status === 'fulfilled' ? translationResult.value : null;
        const translation = txData ? String(txData.translation || '') : '';
        if (!entry && !translation) {
          throw translationFailure(translationResult, 'Translation unavailable. Check your connection and try again.');
        }
        return {
          translation,
          engine: txData?.engine || engine,
          fallback: Boolean(txData?.fallback),
          alternatives: txData?.alternatives || [],
          comparisons: txData?.comparisons || [],
          analysis: txData?.analysis || analyzeSourceText(text),
          phonetic: entry?.phonetic || '',
          pronunciations: entry?.pronunciations || {},
          definitions: entry?.definitions || [],
          dictionarySource: entry?.dictionarySource,
          lemma: entry?.lemma || '',
          synonyms: entry?.synonyms || [],
          dictionaryUnavailable: singleWord && sourceLanguage === 'en' ? dictionaryResult.status === 'rejected' : null,
        };
      },
    );
  };

  const translateCaption = async (message: TranslationMessage, sender: Sender): Promise<DataRecord> => {
    if (!sender.tab?.url?.startsWith('https://www.youtube.com/')) throw new Error('Unsupported page');
    const source = typeof message.source === 'string' ? message.source.trim() : '';
    const sourceLanguage = message.sourceLanguage;
    const language = message.language;
    const engine = normalizeTranslationEngine(message.engine);
    if (
      !source ||
      source.length > MAX_SELECTION_TRANSLATION_CHARS ||
      typeof language !== 'string' ||
      !SUPPORTED_LANGUAGE_CODES.has(language) ||
      typeof sourceLanguage !== 'string' ||
      !SUPPORTED_LANGUAGE_CODES.has(sourceLanguage)
    ) {
      throw new Error('Invalid caption or language');
    }
    const model = engine === 'siliconflow' ? await preferredModel() : undefined;
    const context = engine === 'siliconflow' ? nearbyContext(message.context, source) : undefined;
    const key = JSON.stringify([engine, model || '', sourceLanguage, language, source, context]);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return { translation: cached.translation, engine: cached.engine || engine };
    }
    if (cached) cache.delete(key);
    const translation = await translate(source, sourceLanguage, language, engine, model || '', context);
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(key, { translation, engine, cachedAt: Date.now() });
    return { translation, engine };
  };

  return { lookupWord, translateSelection, translateCaption };
}

function translationFailure(result: PromiseSettledResult<unknown>, fallback: string): Error {
  if (
    result.status === 'rejected' &&
    result.reason instanceof Error &&
    /^(Cannot reach VocaMori API|VocaMori API timed out)/.test(result.reason.message)
  ) {
    return result.reason;
  }
  return new Error(fallback);
}

function isPopup(url: string | undefined): boolean {
  return url === chrome.runtime.getURL('popup.html') || url === chrome.runtime.getURL('vocabulary.html');
}

function isWebPage(url: string | undefined): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

// Only send a short window containing the selection to a context-aware provider.
function nearbyContext(value: unknown, text: string): string | undefined {
  if (typeof value !== 'string' || !text || text.length >= 400) return;
  const context = value.slice(0, 2000).trim().normalize('NFC').replace(/\s+/g, ' ');
  const index = context.indexOf(text);
  if (index < 0 || context === text) return;
  const start = Math.max(0, Math.min(index - Math.floor((400 - text.length) / 2), context.length - 400));
  return context.slice(start, start + 400).trim();
}
