import { errorMessage, isRecord, type DataRecord, type SavedWord } from "@lingora/shared";

interface SavedWordsResponse extends DataRecord {
  ownerId?: string | null;
  words?: SavedWord[];
  decks?: string[];
  online?: boolean;
  authExpired?: boolean;
  rejectedCount?: number;
  error?: string;
}

export function requestRuntimeMessage<T extends DataRecord = DataRecord>(
  message: unknown,
  hasUsableData?: (response: DataRecord) => boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, response => {
        const runtimeError = chrome.runtime.lastError;
        if (runtimeError) return reject(new Error(runtimeError.message || "Extension request failed"));
        if (isRecord(response) && typeof response.error === "string" && !hasUsableData?.(response)) {
          return reject(new Error(response.error));
        }
        resolve((isRecord(response) ? response : {}) as T);
      });
    } catch (error) {
      reject(new Error(errorMessage(error)));
    }
  });
}

export function requestSavedWords(): Promise<SavedWordsResponse> {
  return requestRuntimeMessage({ type: "list-words" }, response => Array.isArray(response.words));
}

export function sendRuntimeMessageWithCallback(
  message: unknown,
  callback?: (response: DataRecord) => void,
): boolean {
  const onResponse = typeof callback === "function" ? callback : () => {};
  try {
    const runtime = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome?.runtime;
    if (!runtime || typeof runtime.sendMessage !== "function") {
      onResponse({ error: runtimeErrorMessage("Extension context invalidated.") });
      return false;
    }
    runtime.sendMessage(message, response => {
      let lastError: unknown;
      try {
        lastError = runtime.lastError;
      } catch (error) {
        lastError = error;
      }
      onResponse(lastError
        ? { error: runtimeErrorMessage(lastError) }
        : isRecord(response) ? response : {});
    });
    return true;
  } catch (error) {
    onResponse({ error: runtimeErrorMessage(error) });
    return false;
  }
}

function runtimeErrorMessage(error: unknown): string {
  const message = isRecord(error) && typeof error.message === "string"
    ? error.message
    : String(error || "Extension context invalidated.");
  return /extension context invalidated/i.test(message)
    ? "The extension was updated. Reload this page to continue."
    : message;
}
