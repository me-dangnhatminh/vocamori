import { isSupportedLanguageCode, errorMessage, isRecord, type DataRecord } from '@vocamori/shared';
import { createAuthService } from '../features/auth/background';
import { handleStudioBridge } from '../features/learning-center/studio-bridge';
import { handlePreferenceSync, syncPreferences } from '../features/preferences/background';
import { createTranslationService } from '../features/translation/background';
import { handleReading } from '../features/translation/learning-worker';
import {
  captionVocabulary,
  clearCaptionVocabulary,
  broadcastHighlights,
  fetchAllWordsFromApi,
  getWordLookupCount,
  handleVocabulary,
  highlightVocabulary,
  recordWordLookup,
  syncPending,
} from '../features/vocabulary/background';
import { handleRejectedSync } from '../features/vocabulary/rejected-sync';
import { handleSaveDecks } from '../features/vocabulary/save-decks';
import { saveCaptionSentence, saveSelectionSentence, syncPendingSentences } from '../features/vocabulary/sentences';
import { flushUndoDeletions, handleUndoDeletion } from '../features/vocabulary/undo-deletion';
import { API_BASE_URL } from '../platform/api';
import { broadcastTabMessage, onRuntimeMessage, relayTabMessage } from '../platform/messaging';
import { isExtensionPanel, isTopLevelOrigin, isWebPage } from '../platform/messaging/sender';

const AUTH_MESSAGES = new Set(['auth-state', 'resolve-local-words', 'sign-in', 'sign-up', 'sign-out']);
const VOCABULARY_MESSAGES = new Set([
  'save-word',
  'review-word',
  'list-words',
  'create-deck',
  'update-word',
  'delete-word',
  'move-word',
  'rename-deck',
  'delete-deck',
]);
const UNDO_MESSAGES = new Set([
  'stage-word-deletion',
  'cancel-word-deletion',
  'list-pending-undo',
  'list-word-deletion-candidates',
  'dismiss-undo-notice',
]);
const STUDIO_MESSAGES = new Set(['open-caption-studio', 'read-studio-caption-transfer', 'ack-studio-caption-transfer']);
const SAVE_DECK_MESSAGES = new Set(['list-save-decks', 'select-save-deck']);
const REJECTED_SYNC_MESSAGES = new Set(['list-rejected-sync', 'retry-rejected-sync', 'clear-rejected-sync']);
const BRIDGE_MESSAGES = new Set([
  'bridge-status',
  'bridge-get-session',
  'bridge-adopt-session',
  'bridge-sign-out',
  'bridge-resolve-local-words',
  'bridge-sync-preferences',
]);

function openCaptionWord(message: DataRecord, sender: ChromeMessageSender, respond: (result: DataRecord) => void) {
  const word = typeof message.word === 'string' ? message.word.trim().normalize('NFC') : '';
  const context = typeof message.context === 'string' ? message.context.trim().slice(0, 2000) : '';
  const rect = message.rect;
  if (
    !sender.tab?.url?.startsWith('https://www.youtube.com/') ||
    !Number.isInteger(sender.tab.id) ||
    !/^\p{L}[\p{L}\p{M}'’\-]*(?: \p{L}[\p{L}\p{M}'’\-]*)*$/u.test(word) ||
    word.length > 100 ||
    !isRecord(rect) ||
    ![rect.left, rect.top, rect.bottom, rect.width].every(
      (value) => typeof value === 'number' && Number.isFinite(value),
    )
  ) {
    respond({ error: 'Invalid caption word' });
    return;
  }
  const pair =
    isSupportedLanguageCode(message.sourceLanguage) && isSupportedLanguageCode(message.language)
      ? { sourceLanguage: message.sourceLanguage, language: message.language }
      : {};
  relayTabMessage(sender.tab.id!, { type: 'open-word-card', word, context, rect, ...pair }, (response) => {
    respond(response === null ? { error: 'Word card unavailable. Reload this page.' } : (response ?? { ok: true }));
  });
  return true;
}

export function startBackground() {
  chrome.storage?.local?.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

  // TRUSTED_CONTEXTS hides local session events from content scripts. Notify them
  // immediately, before sign-in sync, without forwarding credentials or identity.
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !changes.session) return;
    const { oldValue, newValue } = changes.session;
    const owner = (value: unknown) => (isRecord(value) ? value.userId : undefined);
    if (owner(oldValue) !== owner(newValue)) {
      clearCaptionVocabulary();
      broadcastTabMessage({ url: ['http://*/*', 'https://*/*'] }, { type: 'reading-account-changed' });
    }
  });

  const translation = createTranslationService();
  const auth = createAuthService({
    syncPending,
    fetchAllWordsFromApi,
    syncPendingSentences,
    broadcastHighlights,
    syncPreferences: (ownerId) => syncPreferences(null, ownerId),
  });
  const recoverUndo = () => {
    void flushUndoDeletions().catch(() => {});
  };
  recoverUndo();

  onRuntimeMessage((rawMessage, sender, respond) => {
    if (!isRecord(rawMessage)) return;
    // Preserve the prior dispatch behavior for malformed message types.
    const type = String(rawMessage.type);
    const message = rawMessage as DataRecord & { type?: string };
    const reply = (operation: Promise<DataRecord | null>, formatError = errorMessage) => {
      void operation.then(
        (result) => {
          if (result) respond(result);
        },
        (error) => respond({ error: formatError(error) }),
      );
      return true as const;
    };

    if (UNDO_MESSAGES.has(type)) return reply(handleUndoDeletion(message, sender));
    if (message.type !== 'save-word') recoverUndo();

    if (STUDIO_MESSAGES.has(type)) return reply(handleStudioBridge(message, sender));
    if (SAVE_DECK_MESSAGES.has(type)) return reply(handleSaveDecks(message, sender));
    if (REJECTED_SYNC_MESSAGES.has(type)) {
      void handleRejectedSync(message, sender).then(
        (result) => {
          respond(result);
          if (type === 'retry-rejected-sync') void Promise.allSettled([syncPending(), syncPendingSentences()]);
        },
        (error) => respond({ error: errorMessage(error) }),
      );
      return true;
    }
    if (BRIDGE_MESSAGES.has(type)) {
      if (isTopLevelOrigin(sender, API_BASE_URL)) return reply(auth.handleBridge(message));
      respond({ error: 'Unsupported page' });
      return;
    }
    if (message.type === 'open-caption-word') return openCaptionWord(message, sender, respond);

    switch (message.type) {
      case 'reading-tools':
        return reply(handleReading(message, sender));
      case 'get-caption-terms':
        return reply(captionVocabulary(message, sender));
      case 'get-highlight-words':
        return reply(highlightVocabulary(sender));
      case 'translate-selection':
        return reply(translation.translateSelection(message, sender));
      case 'lookup-word':
        return reply(translation.lookupWord(message, sender));
      case 'record-word-lookup':
        return reply(recordWordLookup(message, sender));
      case 'get-word-lookup-count':
        return reply(getWordLookupCount(message, sender));
      case 'translate-caption':
        return reply(translation.translateCaption(message, sender), (error) => {
          const text = errorMessage(error);
          return text === 'Unsupported page' || text === 'Invalid caption or language'
            ? text
            : 'Translation unavailable';
        });
      case 'save-caption-sentence':
        return reply(saveCaptionSentence(message, sender));
      case 'save-selection-sentence':
        return reply(saveSelectionSentence(message, sender));
      case 'sync-pending-sentences':
        return reply(
          isWebPage(sender.tab?.url)
            ? syncPendingSentences().then((synced) => ({ synced }))
            : Promise.reject(new Error('Unsupported page')),
        );
    }
    if (type === 'sync-preferences') {
      if (isExtensionPanel(sender.url)) return reply(handlePreferenceSync(message, 'panel'));
      const tabUrl = sender.tab?.url;
      try {
        if (tabUrl && isWebPage(tabUrl)) {
          const url = new URL(tabUrl);
          if (isTopLevelOrigin(sender, url.origin)) {
            const isYoutubeWatch = url.origin === 'https://www.youtube.com' && url.pathname === '/watch';
            return reply(handlePreferenceSync(message, isYoutubeWatch ? 'youtube' : 'web'));
          }
        }
      } catch {
        /* Chrome supplied an invalid sender URL. */
      }
      return reply(Promise.reject(new Error('Unsupported page')));
    }
    if (AUTH_MESSAGES.has(type)) {
      if (!isExtensionPanel(sender.url)) return reply(Promise.reject(new Error('Popup only')));
      return reply(auth.handle(message));
    }
    if (VOCABULARY_MESSAGES.has(type)) {
      return reply(
        message.type === 'save-word'
          ? flushUndoDeletions().then(() => handleVocabulary(message, sender))
          : handleVocabulary(message, sender),
      );
    }
  });
}
