import { DEFAULT_PREFERENCES, isRecord, normalizeDomain, siteAllowed, type DataRecord } from '@vocamori/shared';
import { onStorageChanged, readLocal, readSync, STORAGE_KEYS } from '../../platform/storage';

const CACHE_SIZE = 100;
const CACHE_TTL_MS = 5 * 60 * 1000;
const defaults = {
  siteMode: DEFAULT_PREFERENCES.siteMode,
  siteRules: DEFAULT_PREFERENCES.siteRules,
  siliconflowModel: DEFAULT_PREFERENCES.siliconflowModel,
};

export async function checkLookupSite(sender: ChromeMessageSender) {
  const page = sender.tab?.url;
  if (!page || !/^https?:\/\//i.test(page) || (sender.frameId ?? 0) !== 0) throw new Error('Unsupported page');
  const host = normalizeDomain(page);
  if (!host || (sender.url && normalizeDomain(sender.url) !== host)) throw new Error('Unsupported page');
  // A live Chrome tab always has a storage area. Do not allow a failed settings read.
  const settings =
    (typeof chrome !== 'undefined' && chrome.storage?.sync) || sender.tab?.id !== undefined
      ? await readSync(defaults)
      : defaults;
  if (!siteAllowed(host, settings.siteMode, settings.siteRules)) throw new Error('Unsupported page');
  return { host, model: settings.siliconflowModel };
}

type Scope = { host: string; model: string; ownerId?: string };
type Job = { key?: string; controller?: AbortController; result: Promise<DataRecord> };

/** Serialize only the storage snapshots, so a slow settings read cannot cancel a newer lookup.
 * Translation and dictionary calls proceed concurrently. No selection is persisted.
 */
export function createSelectionRequests(hybrid = false) {
  let dataset: string | null = null;
  const active = new Map<string, Job>();
  const cache = new Map<string, { expires: number; result: DataRecord }>();
  let ready = Promise.resolve();
  let generation = 0;
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    onStorageChanged((changes, area) => {
      const owner = (value: unknown) => (isRecord(value) ? value.userId : undefined);
      if (
        !(area === 'sync' && (changes.siteRules || changes.siteMode)) &&
        !(area === 'local' && changes.session && owner(changes.session.oldValue) !== owner(changes.session.newValue))
      )
        return;
      generation++;
      cache.clear();
      for (const job of active.values()) job.controller?.abort();
      active.clear();
    });
  }

  function start(slot: string, key: string | undefined, fetchResult: (signal?: AbortSignal) => Promise<DataRecord>) {
    const previous = active.get(slot);
    if (key && previous?.key === key) return previous.result;
    previous?.controller?.abort();
    active.delete(slot);
    const now = Date.now();
    for (const [id, entry] of cache) {
      if (entry.expires > now) continue;
      cache.delete(id);
    }
    const hit = key && cache.get(key);
    if (hit) {
      cache.delete(key!);
      cache.set(key!, hit);
      return Promise.resolve(hit.result);
    }

    const controller =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function' ? new AbortController() : undefined;
    const signal = controller
      ? AbortSignal.any([controller.signal, AbortSignal.timeout(hybrid ? 8000 : 18000)])
      : undefined;
    const result = fetchResult(signal)
      .then((response) => {
        if (active.get(slot) !== job) throw new Error('Selection changed');
        signal?.throwIfAborted();
        if (
          hybrid &&
          (typeof response.datasetVersion === 'string' ||
            (response.datasetVersion === null && response.partial === false))
        ) {
          if (dataset && dataset !== response.datasetVersion) {
            generation++;
            cache.clear();
            for (const [other, pending] of active)
              if (other !== slot) {
                pending.controller?.abort();
                active.delete(other);
              }
          }
          dataset = response.datasetVersion;
        }
        if (
          key &&
          (!hybrid || (!response.partial && response.datasetVersion)) &&
          response.translation &&
          !response.dictionaryUnavailable &&
          !response.fallback
        ) {
          cache.delete(key);
          if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
          cache.set(key, { expires: Date.now() + CACHE_TTL_MS, result: response });
        }
        return response;
      })
      .finally(() => {
        if (active.get(slot) === job) active.delete(slot);
      });
    const job: Job = { key, controller, result };
    active.set(slot, job);
    return result;
  }

  return function request(
    sender: ChromeMessageSender,
    hover: boolean,
    identify: (scope: Scope) => string[] | undefined,
    fetchResult: (scope: Scope, signal?: AbortSignal) => Promise<DataRecord>,
    internal = false,
  ) {
    const snapshot = generation;
    const task = ready.then(async () => {
      const [site, local] = await Promise.all([
        internal
          ? readSync(defaults).then((settings) => ({ host: sender.url!, model: settings.siliconflowModel }))
          : checkLookupSite(sender),
        (typeof chrome !== 'undefined' && chrome.storage?.local) || sender.tab?.id !== undefined
          ? readLocal(STORAGE_KEYS.session)
          : undefined,
      ]);
      if (snapshot !== generation) throw new Error('Selection changed');
      const scope = { ...site, ownerId: local?.session?.userId };
      const tab = sender.tab?.id ?? site.host;
      const identity = identify(scope);
      const key = identity && JSON.stringify([tab, site.host, scope.ownerId, ...identity]);
      const slot = String(tab) + (hover ? '/hover' : '/selection');
      return { result: start(slot, key, (signal) => fetchResult(scope, signal)) };
    });
    ready = task.then(
      () => undefined,
      () => undefined,
    );
    return task.then(({ result }) => result);
  };
}
