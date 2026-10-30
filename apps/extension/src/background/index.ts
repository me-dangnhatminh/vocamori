import { createAuthService } from "../features/auth/background";
import {
  broadcastHighlights,
  fetchAllWordsFromApi,
  getWordLookupCount,
  handleVocabulary,
  highlightVocabulary,
  recordWordLookup,
  syncPending,
} from "../features/vocabulary/background";
import { createTranslationService } from "../features/translation/background";
import {
  saveCaptionSentence,
  saveSelectionSentence,
  syncPendingSentences,
} from "../features/learning-center/background";
import { syncPreferences } from "../features/preferences/background";
import { errorMessage, isRecord, type DataRecord } from "@lingora/shared";
import { API_BASE_URL } from "../shared/api";
import { handleStudioBridge } from "../features/learning-center/studio-bridge";
import { handleSaveDecks } from "../features/vocabulary/save-decks";
import { handleRejectedSync } from "../features/vocabulary/rejected-sync";
import { flushUndoDeletions, handleUndoDeletion } from "../features/vocabulary/undo-deletion";

const VOCABULARY_MESSAGES = [
  "save-word",
  "review-word",
  "auth-state",
  "resolve-local-words",
  "sign-in",
  "sign-up",
  "sign-out",
  "sync-preferences",
  "list-words",
  "create-deck",
  "update-word",
  "delete-word",
  "move-word",
  "rename-deck",
  "delete-deck",
];

export function startBackground() {
  chrome.storage?.local?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });

  const translation = createTranslationService();
  const auth = createAuthService({
    syncPending,
    fetchAllWordsFromApi,
    syncPendingSentences,
    syncPreferences,
    broadcastHighlights,
  });
  void flushUndoDeletions(auth).catch(() => {});

  type Sender = { id?: string; url?: string; frameId?: number; tab?: { id?: number; url?: string } };

  chrome.runtime.onMessage.addListener((rawMessage, sender, sendResponse) => {
    if (!isRecord(rawMessage)) return;
    const message = rawMessage;
    if (["stage-word-deletion", "cancel-word-deletion", "list-pending-undo", "list-word-deletion-candidates", "dismiss-undo-notice"].includes(String(message.type))) {
      handleUndoDeletion(message, sender, auth).then(sendResponse).catch(error => sendResponse({ error: errorMessage(error) }));
      return true;
    }
    if (message.type !== "save-word") void flushUndoDeletions(auth).catch(() => {});
    if (["open-caption-studio", "read-studio-caption-transfer", "ack-studio-caption-transfer"].includes(String(message.type))) {
      handleStudioBridge(message, sender).then(sendResponse).catch(error => sendResponse({ error: errorMessage(error) }));
      return true;
    }
    if (["list-save-decks", "select-save-deck"].includes(String(message.type))) {
      handleSaveDecks(message, sender).then(sendResponse).catch(error => sendResponse({ error: errorMessage(error) }));
      return true;
    }
    if (["list-rejected-sync", "retry-rejected-sync", "clear-rejected-sync"].includes(String(message.type))) {
      handleRejectedSync(message, sender).then(result => {
        sendResponse(result);
        if (message.type === "retry-rejected-sync") void Promise.allSettled([syncPending(), syncPendingSentences()]);
      }).catch(error => sendResponse({ error: errorMessage(error) }));
      return true;
    }
    if (["bridge-status", "bridge-get-session", "bridge-adopt-session", "bridge-sign-out", "bridge-resolve-local-words", "bridge-sync-preferences"].includes(String(message.type))) {
      let trusted = false;
      try {
        trusted = sender.id === chrome.runtime.id && sender.frameId === 0 && typeof sender.tab?.id === "number" &&
          new URL(sender.url || "").origin === API_BASE_URL && new URL(sender.tab?.url || "").origin === API_BASE_URL;
      } catch { /* Invalid sender URLs are rejected. */ }
      if (!trusted) { sendResponse({ error: "Unsupported page" }); return; }
      auth.handleBridge(message).then(sendResponse).catch(error => sendResponse({ error: errorMessage(error) }));
      return true;
    }
    if (message.type === "open-caption-word") {
      const word = typeof message.word === "string" ? message.word.trim().normalize("NFC") : "";
      const context = typeof message.context === "string" ? message.context.trim().slice(0, 2000) : "";
      const rect = message.rect;
      if (
        !sender.tab?.url?.startsWith("https://www.youtube.com/") ||
        !Number.isInteger(sender.tab.id) ||
        !/^\p{L}[\p{L}\p{M}'’\-]*$/u.test(word) ||
        word.length > 100 ||
        !isRecord(rect) ||
        ![rect.left, rect.top, rect.bottom, rect.width].every(
          value => typeof value === "number" && Number.isFinite(value),
        )
      ) {
        sendResponse({ error: "Invalid caption word" });
        return;
      }
      chrome.tabs.sendMessage(
        sender.tab.id!,
        { type: "open-word-card", word, context, rect },
        response => {
          sendResponse(
            chrome.runtime.lastError
              ? { error: "Word card unavailable. Reload this page." }
              : isRecord(response)
              ? response
              : { ok: true },
          );
        },
      );
      return true;
    }

    const route = async (): Promise<DataRecord | null> => {
      if (message.type === "save-word") await flushUndoDeletions(auth);
      if (message.type === "get-highlight-words") return highlightVocabulary(sender as Sender);
      if (message.type === "translate-selection") return translation.translateSelection(message, sender as Sender);
      if (message.type === "lookup-word") return translation.lookupWord(message, sender as Sender);
      if (message.type === "record-word-lookup") return recordWordLookup(message, sender as Sender);
      if (message.type === "get-word-lookup-count") return getWordLookupCount(message, sender as Sender);
      if (message.type === "translate-caption") return translation.translateCaption(message, sender as Sender);
      if (message.type === "save-caption-sentence") return saveCaptionSentence(message, sender as Sender);
      if (message.type === "save-selection-sentence") return saveSelectionSentence(message, sender as Sender);
      if (message.type === "sync-pending-sentences") {
        if (!sender.tab?.url || !/^https?:\/\//i.test(sender.tab.url)) throw new Error("Unsupported page");
        return { synced: await syncPendingSentences() };
      }
      if (VOCABULARY_MESSAGES.includes(String(message.type))) {
        return handleVocabulary(message, sender as Sender, auth);
      }
      return null;
    };

    if (message.type === "translate-caption") {
      route()
        .then(sendResponse)
        .catch(error => {
          const messageText = errorMessage(error);
          sendResponse({
            error:
              messageText === "Unsupported page" || messageText === "Invalid caption or language"
                ? messageText
                : "Translation unavailable",
          });
        });
      return true;
    }
    if (
      ![
        "get-highlight-words",
        "translate-selection",
        "lookup-word",
        "record-word-lookup",
        "get-word-lookup-count",
        "save-caption-sentence",
        "save-selection-sentence",
        "sync-pending-sentences",
        ...VOCABULARY_MESSAGES,
      ].includes(String(message.type))
    ) {
      return;
    }
    route()
      .then(result => {
        if (result) sendResponse(result);
      })
      .catch(error => sendResponse({ error: errorMessage(error) }));
    return true;
  });
}
