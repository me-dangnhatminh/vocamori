import { errorMessage, isRecord, type DataRecord } from '@vocamori/shared';

export function requestRuntimeMessage<T extends DataRecord = DataRecord>(
  message: unknown,
  hasUsableData?: (response: DataRecord) => boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) return reject(new Error(runtimeError.message || 'Extension request failed'));
        if (isRecord(response) && typeof response.error === 'string' && !hasUsableData?.(response)) {
          return reject(new Error(response.error));
        }
        resolve((isRecord(response) ? response : {}) as T);
      });
    } catch (error) {
      reject(new Error(errorMessage(error)));
    }
  });
}

export function sendRuntimeMessageWithCallback(
  message: unknown,
  callback?: (response: DataRecord, transportError?: true) => void,
): boolean {
  const onResponse = typeof callback === 'function' ? callback : () => {};
  try {
    const runtime = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome?.runtime;
    if (!runtime || typeof runtime.sendMessage !== 'function') {
      onResponse({ error: runtimeErrorMessage('Extension context invalidated.') }, true);
      return false;
    }
    runtime.sendMessage(message, (response) => {
      let lastError: unknown;
      try {
        lastError = runtime.lastError;
      } catch (error) {
        lastError = error;
      }
      if (lastError) onResponse({ error: runtimeErrorMessage(lastError) }, true);
      else onResponse(isRecord(response) ? response : {});
    });
    return true;
  } catch (error) {
    onResponse({ error: runtimeErrorMessage(error) }, true);
    return false;
  }
}

function runtimeErrorMessage(error: unknown): string {
  const message =
    isRecord(error) && typeof error.message === 'string'
      ? error.message
      : String(error || 'Extension context invalidated.');
  return /extension context invalidated/i.test(message)
    ? 'The extension was updated. Reload this page to continue.'
    : message;
}

export function canListenForRuntimeMessages() {
  return typeof chrome !== 'undefined' && !!chrome.runtime?.onMessage;
}

export function onRuntimeMessage(
  listener: (message: unknown, sender: ChromeMessageSender, respond: (response: unknown) => void) => boolean | void,
): () => void {
  chrome.runtime.onMessage.addListener(listener);
  return () => chrome.runtime.onMessage.removeListener?.(listener);
}

export async function requestTabMessage<T extends DataRecord = DataRecord>(
  tabId: number,
  message: unknown,
): Promise<T> {
  const response = await chrome.tabs.sendMessage(tabId, message);
  return (isRecord(response) ? response : {}) as T;
}

export function relayTabMessage(
  tabId: number,
  message: unknown,
  callback: (result: DataRecord | null | undefined) => void,
): void {
  chrome.tabs.sendMessage(tabId, message, (response) => {
    callback(chrome.runtime.lastError ? null : isRecord(response) ? response : undefined);
  });
}

export function broadcastTabMessage(selector: Record<string, unknown>, message: unknown): void {
  chrome.tabs?.query?.(selector, (tabs) => {
    for (const tab of tabs ?? []) {
      if (typeof tab.id === 'number') {
        chrome.tabs.sendMessage(tab.id, message, () => void chrome.runtime.lastError);
      }
    }
  });
}
