import { sanitizeRecallSettings, type RecallSettings, type RecallSettingsPatch } from '@vocamori/shared';

type RecordValue = { value: RecallSettings | null; pending?: string };
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
type Transport = (input: string, init?: RequestInit) => Promise<Response>;

/** Per-account records keep unsent changes separate across accounts and browser tabs. */
export function createRecallSettingsStore(options: {
  ownerId: string;
  storage: StorageLike;
  getToken: () => Promise<string | null>;
  isCurrent: () => boolean;
  fetch: Transport;
  notify: () => void;
  withLock?: (name: string, task: () => Promise<void>) => Promise<void>;
}) {
  const prefix = `lingora-recall-settings-v2:${encodeURIComponent(options.ownerId)}:`;
  const recordKey = (name: string) => `${prefix}${encodeURIComponent(name)}`;
  // Cloud cache and acknowledgements use separate keys from the mutable
  // pending record: an older in-flight request must never overwrite a newer
  // edit from another tab between its read and its write.
  const ackKey = (name: string) => `${prefix}#ack#${encodeURIComponent(name)}`;
  const cloudKey = (name: string) => `${prefix}#cloud#${encodeURIComponent(name)}`;
  const readyKey = `${prefix}#ready`;
  let flushing: Promise<void> | null = null;
  let rerun = false;

  function entries(): Array<[string, RecordValue]> {
    const result: Array<[string, RecordValue]> = [];
    try {
      for (let i = 0; i < options.storage.length; i++) {
        const key = options.storage.key(i);
        if (!key?.startsWith(prefix) || key.slice(prefix.length).startsWith('#')) continue;
        try {
          const name = decodeURIComponent(key.slice(prefix.length));
          const record: unknown = JSON.parse(options.storage.getItem(key) || 'null');
          if (!record || typeof record !== 'object' || !('value' in record)) continue;
          const candidate = record as RecordValue;
          const parsed = sanitizeRecallSettings({ [name]: candidate.value });
          if (!parsed || (candidate.pending !== undefined && typeof candidate.pending !== 'string')) continue;
          result.push([name, { value: parsed[name], ...(candidate.pending ? { pending: candidate.pending } : {}) }]);
        } catch {
          /* Ignore malformed local records. */
        }
      }
    } catch {
      /* Local storage may be unavailable. */
    }
    return result;
  }

  function read(): Record<string, RecallSettings> {
    const result: Record<string, RecallSettings> = {};
    try {
      for (let i = 0; i < options.storage.length; i++) {
        const key = options.storage.key(i);
        if (!key?.startsWith(`${prefix}#cloud#`)) continue;
        try {
          const name = decodeURIComponent(key.slice(`${prefix}#cloud#`.length));
          const parsed = sanitizeRecallSettings({ [name]: JSON.parse(options.storage.getItem(key) || 'null') });
          if (parsed && Object.hasOwn(parsed, name) && parsed[name]) {
            Object.defineProperty(result, name, {
              value: parsed[name],
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        } catch {
          /* Ignore malformed cloud cache entries. */
        }
      }
      const ready = options.storage.getItem(readyKey) === '1';
      for (const [name, record] of entries()) {
        const pending = record.pending && options.storage.getItem(ackKey(name)) !== record.pending;
        if (pending || !ready) {
          if (record.value === null) delete result[name];
          else
            Object.defineProperty(result, name, {
              value: record.value,
              enumerable: true,
              writable: true,
              configurable: true,
            });
        }
      }
    } catch {
      /* Local storage may be unavailable. */
    }
    return result;
  }

  function put(patch: RecallSettingsPatch): void {
    const clean = sanitizeRecallSettings(patch);
    if (!clean || !options.isCurrent()) throw new Error('Invalid recall settings');
    for (const [name, value] of Object.entries(clean)) {
      options.storage.setItem(recordKey(name), JSON.stringify({ value, pending: crypto.randomUUID() }));
    }
    options.notify();
  }

  async function synchronize(): Promise<void> {
    if (flushing) {
      rerun = true;
      return flushing;
    }
    const run = async () => {
      if (!options.isCurrent()) return;
      const token = await options.getToken();
      if (!token || !options.isCurrent()) throw new Error('Sign in again to sync settings');
      for (const [name, record] of entries()) {
        if (!record.pending || options.storage.getItem(ackKey(name)) === record.pending || !options.isCurrent())
          continue;
        const response = await options.fetch('/api/preferences', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ recallSettings: { [name]: record.value } }),
        });
        if (!response.ok) throw new Error('Unable to sync study settings');
        if (!options.isCurrent()) return;
        if (record.value === null) options.storage.removeItem(cloudKey(name));
        else options.storage.setItem(cloudKey(name), JSON.stringify(record.value));
        options.storage.setItem(ackKey(name), record.pending);
      }
      if (!options.isCurrent()) return;
      const response = await options.fetch('/api/preferences', { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Unable to load study settings');
      const payload: unknown = await response.json();
      if (!options.isCurrent()) return;
      const settings = payload && typeof payload === 'object' && 'settings' in payload ? payload.settings : null;
      const cloud =
        settings && typeof settings === 'object' && 'recallSettings' in settings ? settings.recallSettings : {};
      const parsed = sanitizeRecallSettings(cloud);
      if (!parsed) throw new Error('Invalid stored study settings');
      const cachedNames: string[] = [];
      for (let i = 0; i < options.storage.length; i++) {
        const key = options.storage.key(i);
        if (key?.startsWith(`${prefix}#cloud#`)) {
          try {
            cachedNames.push(decodeURIComponent(key.slice(`${prefix}#cloud#`.length)));
          } catch {}
        }
      }
      for (const name of cachedNames) if (!Object.hasOwn(parsed, name)) options.storage.removeItem(cloudKey(name));
      for (const [name, value] of Object.entries(parsed)) {
        if (value === null) options.storage.removeItem(cloudKey(name));
        else options.storage.setItem(cloudKey(name), JSON.stringify(value));
      }
      options.storage.setItem(readyKey, '1');
      options.notify();
    };
    const task = (async () => {
      let failure: unknown;
      do {
        rerun = false;
        try {
          await (options.withLock ? options.withLock(`lingora-recall-settings:${options.ownerId}`, run) : run());
          failure = undefined;
        } catch (error) {
          failure = error;
        }
      } while (rerun && options.isCurrent());
      if (failure) throw failure;
    })();
    flushing = task.finally(() => {
      flushing = null;
    });
    return flushing;
  }
  return { prefix, read, put, synchronize };
}
