import { mergeSenses, type DictionaryRequest, type DictionarySense, type TranslationEngineId } from '@vocamori/shared';

type ProviderLookup = { engine: TranslationEngineId; fallback: boolean; senses: DictionarySense[] };

/** Resolve only the selected term. The caller owns credentials, deadlines and transport. */
export async function resolveLookup(
  query: DictionaryRequest,
  snapshot: { version: string; lookup: () => DictionarySense[] } | undefined,
  translate: () => Promise<ProviderLookup>,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  let local: DictionarySense[] = [];
  let datasetVersion: string | null = snapshot?.version ?? null;
  let partial = false;
  if (snapshot) {
    try {
      local = snapshot.lookup();
    } catch {
      datasetVersion = null;
      partial = true;
    }
  }
  let provider: ProviderLookup | undefined;
  if (!local.length || query.mode === 'withTranslation') {
    try {
      provider = await translate();
    } catch {
      partial = true;
    }
  }
  const merged = mergeSenses(local, provider?.senses ?? []);
  return {
    ...merged,
    partial,
    datasetVersion,
    localHit: local.length > 0,
    ...(provider ? { engine: provider.engine, fallback: provider.fallback } : {}),
  };
}
