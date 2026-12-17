import { mountReadingHistory } from './reading-history';
import { mountPopupTabs } from './tabs';
import { renderSavedWordDetails } from './saved';
import { speakPronunciation } from '../../features/dictionary/pronunciation';
import { lucideIcon, renderLucideIcons } from '../icons';
import {
  TRANSLATION_ENGINE_SHORT_LABELS,
  DEFAULT_DECK_NAME,
  DEFAULT_PREFERENCES,
  deckOf,
  type EnglishAccent,
  errorMessage,
  matchesSavedWordQuery,
  isRecord,
  libraryDecks,
  resolveSaveDeck,
  formatPhonetic,
  selectPronunciation,
  isSelectableLanguageCode,
  resolveUiLanguage,
  t,
  translateFixedUi,
  type SavedWord,
  type UiLanguage,
  type WordSaveState,
} from '@vocamori/shared';
import { lookupWord } from '../../features/dictionary/client';
import { requestRuntimeMessage } from '../../platform/messaging';
import { requestSavedWords } from '../../features/vocabulary/client';
import { onStorageChanged } from '../../platform/storage';
import {
  changedPreferences,
  readPreferencesWithCallback,
  writePreferencePatch,
} from '../../features/preferences/client';
import { createUiLocalizer } from '../localize';
import { selectSavedLanguage } from '../language-select';
import type { PopupLookupResultProps } from './PopupLookupResult';
import { mountUndoNotices } from '../undo-notices';

const LOOKUP_SAVE_LABELS = {
  idle: 'Save',
  saving: 'Saving…',
  saved: '✓ Saved',
  pending: '✓ Saved locally',
} as const satisfies Record<WordSaveState, string>;

function qs<T extends HTMLElement = HTMLInputElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing popup element: ${selector}`);
  return element;
}

export function mountPopup(setLookupResult: (lookup: PopupLookupResultProps | null) => void) {
  const popupEvents = new AbortController();
  const eventOptions = { signal: popupEvents.signal };
  const localize = createUiLocalizer(document.body);
  const enabled = qs('#enabled');
  renderLucideIcons();
  const selectionMode = qs<HTMLSelectElement>('#auto-translate-selection');
  let autoSelection = false;
  let instantWords = false;
  function renderSelectionMode() {
    selectionMode.value = !autoSelection ? 'manual' : instantWords ? 'instant' : 'smart';
  }
  const savedWordHoverTranslation = qs('#saved-word-hover-translation');
  const sourceLanguage = qs<HTMLSelectElement>('#source-language');
  const language = qs<HTMLSelectElement>('#language');
  const interfaceLanguage = qs('#ui-language');
  let uiLanguage: UiLanguage = resolveUiLanguage(
    undefined,
    typeof navigator === 'undefined' ? 'en' : navigator.language,
  );
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const swapLanguages = qs<HTMLButtonElement>('#swap-languages');
  const translationEngine = qs('#translation-engine');
  const captionEngine = qs('#caption-engine');
  const engineSummaryLabel = qs('#engine-summary-label');
  const accountSummaryLabel = qs('#account-summary-label');
  const list = qs('#words');
  const empty = qs('#empty');
  const noResults = qs('#no-results');
  const wordSearch = qs('#word-search');
  const moreWords = qs('#more-saved-words');
  const count = qs('#count');
  const status = qs('#account-status');
  const popupStatus = qs('#popup-status');
  const shelfStatus = qs('#shelf-status');
  const retryShelf = qs('#retry-shelf');
  const shelfStartLookup = qs('#shelf-start-lookup');
  const signedIn = qs('#signed-in');
  const signedOut = qs('#signed-out');
  const localWordsChoice = qs('#local-words-choice');
  const localWordsMessage = qs('#local-words-message');
  const quickLookupForm = qs('#quick-lookup-form');
  const quickLookupInput = qs('#quick-lookup-input');
  const quickLookupHelp = qs('#quick-lookup-help');
  const lookupStatus = qs('#quick-lookup-status');
  let accent: EnglishAccent = DEFAULT_PREFERENCES.pronunciationAccent;
  let currentEmail: string | null = null;
  let localWordCount = 0;
  let savedItems: SavedWord[] = [];
  const pageSize = 50;
  let shown = pageSize;
  let wordsLoaded = false;
  let wordsRevision = 0;
  let accountRevision = 0;
  let savedOwnerId: string | null = null;
  let lookupRevision = 0;
  let lookupStatusLabel: string | null = '';
  let renderActiveLookup: (() => void) | undefined;
  let syncLookupDeck: ((preferred: unknown) => void) | undefined;

  function setLookupStatus(message: string, mode: 'visible' | 'translation' | 'announcement' = 'visible') {
    lookupStatusLabel = mode === 'translation' ? null : message;
    lookupStatus.classList.toggle('announcement-only', mode !== 'visible');
    lookupStatus.textContent = lookupStatusLabel === null ? message : ui(lookupStatusLabel);
  }

  function clearLookupResult() {
    renderActiveLookup = undefined;
    syncLookupDeck = undefined;
    setLookupResult(null);
  }

  function resetLookup() {
    lookupRevision++;
    clearLookupResult();
    quickLookupHelp.hidden = false;
    setLookupStatus('');
  }

  mountPopupTabs(document, eventOptions);
  const readingLevel = qs<HTMLSelectElement>('#reading-level');
  const detectReadingSource = qs('#detect-reading-source');
  const refreshReading = mountReadingHistory(
    qs<HTMLDetailsElement>('#reading-history'),
    () => uiLanguage,
    popupEvents.signal,
  );
  readingLevel.addEventListener(
    'change',
    () => void savePreference({ readingLevel: readingLevel.value }),
    eventOptions,
  );
  detectReadingSource.addEventListener(
    'change',
    () => void savePreference({ detectReadingSource: detectReadingSource.checked }),
    eventOptions,
  );
  shelfStartLookup.addEventListener(
    'click',
    () => {
      qs('#popup-tab-btn-lookup').click();
      quickLookupInput.focus();
    },
    eventOptions,
  );
  retryShelf.addEventListener(
    'click',
    () => {
      void loadWords();
    },
    eventOptions,
  );

  qs('#open-vocabulary').addEventListener(
    'click',
    async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) throw new Error('Open a web page to view its vocabulary.');
        await chrome.sidePanel.open({ tabId: tab.id });
        window.close();
      } catch (error) {
        popupStatus.textContent = ui(errorMessage(error));
      }
    },
    eventOptions,
  );

  function send(message: unknown) {
    return requestRuntimeMessage<Record<string, any>>(message);
  }
  const undoNotices = mountUndoNotices(document.body, ui, () => {
    void loadWords();
  });

  function showLocalWords(count: number) {
    localWordCount = count;
    localWordsChoice.hidden = !count;
    localWordsMessage.textContent = count
      ? t(uiLanguage, 'localWordsPrompt', { count, email: currentEmail || '' })
      : '';
  }

  function renderLanguagePair(source: string, target: string) {
    selectSavedLanguage(sourceLanguage, source, ui);
    selectSavedLanguage(language, target, ui);
    swapLanguages.disabled = !isSelectableLanguageCode(source) || !isSelectableLanguageCode(target);
  }

  function renderLanguage(nextLanguage: UiLanguage) {
    uiLanguage = nextLanguage;
    refreshReading();
    undoNotices.refreshLabels();
    interfaceLanguage.value = nextLanguage;
    localize(nextLanguage);
    renderLanguagePair(sourceLanguage.value, language.value);
    qs('#ui-language-label').textContent = t(nextLanguage, 'language');
    qs('#import-local-words').textContent = t(nextLanguage, 'importing');
    qs('#keep-local-words').textContent = t(nextLanguage, 'keepLocal');
    showLocalWords(localWordCount);
    showAccount(currentEmail);
    render(savedItems);
    if (status.textContent) status.textContent = ui(status.textContent);
    renderActiveLookup?.();
    if (lookupStatusLabel !== null) lookupStatus.textContent = ui(lookupStatusLabel);
    if (shelfStatus.textContent) shelfStatus.textContent = ui(shelfStatus.textContent);
  }

  for (const [selector, choice] of [
    ['#import-local-words', 'import'],
    ['#keep-local-words', 'keep'],
  ] as const) {
    qs(selector).addEventListener(
      'click',
      async () => {
        try {
          await send({ type: 'resolve-local-words', choice });
          showLocalWords(0);
          await loadWords();
        } catch (error) {
          status.textContent = ui(errorMessage(error));
        }
      },
      eventOptions,
    );
  }

  function updateEngineSummary() {
    if (!engineSummaryLabel) return;
    const textEngine = TRANSLATION_ENGINE_SHORT_LABELS[translationEngine.value] || 'Google';
    const capEngine = TRANSLATION_ENGINE_SHORT_LABELS[captionEngine.value] || 'Google';
    engineSummaryLabel.textContent = textEngine === capEngine ? textEngine : `${textEngine} · ${capEngine}`;
  }

  async function savePreference(patch: Record<string, unknown>) {
    try {
      patch = await writePreferencePatch(patch);
    } catch (error) {
      popupStatus.textContent = ui(errorMessage(error));
      return;
    }
    try {
      await send({ type: 'sync-preferences', patch });
      popupStatus.textContent = '';
    } catch (error) {
      popupStatus.textContent = t(uiLanguage, 'syncPendingError', { error: ui(errorMessage(error)) });
    }
  }

  readPreferencesWithCallback((settings) => {
    if (popupEvents.signal.aborted) return;
    accent = settings.pronunciationAccent;
    enabled.checked = settings.enabled;
    readingLevel.value = settings.readingLevel;
    detectReadingSource.checked = settings.detectReadingSource;
    autoSelection = settings.autoTranslateSelection;
    instantWords = settings.instantWordSelection;
    renderSelectionMode();
    savedWordHoverTranslation.checked = settings.savedWordHoverTranslation;
    renderLanguagePair(settings.sourceLanguage, settings.targetLanguage);
    renderLanguage(settings.uiLanguage);
    translationEngine.value = settings.translationEngine;
    captionEngine.value = settings.captionEngine;
    updateEngineSummary();
  });

  enabled.addEventListener('change', () => savePreference({ enabled: enabled.checked }), eventOptions);
  selectionMode.addEventListener(
    'change',
    () => {
      autoSelection = selectionMode.value !== 'manual';
      instantWords = selectionMode.value === 'instant';
      void savePreference({ autoTranslateSelection: autoSelection, instantWordSelection: instantWords });
    },
    eventOptions,
  );
  savedWordHoverTranslation.addEventListener(
    'change',
    () => savePreference({ savedWordHoverTranslation: savedWordHoverTranslation.checked }),
    eventOptions,
  );
  function saveLanguagePair(source: string, target: string) {
    resetLookup();
    renderLanguagePair(source, target);
    void savePreference({ sourceLanguage: source, targetLanguage: target });
  }

  sourceLanguage.addEventListener(
    'change',
    () => {
      const source = sourceLanguage.value;
      if (!isSelectableLanguageCode(source)) return;
      const target = source === language.value ? (source === 'en' ? 'vi' : 'en') : language.value;
      saveLanguagePair(source, target);
    },
    eventOptions,
  );
  language.addEventListener(
    'change',
    () => {
      const target = language.value;
      if (!isSelectableLanguageCode(target)) return;
      const source = target === sourceLanguage.value ? (target === 'en' ? 'vi' : 'en') : sourceLanguage.value;
      saveLanguagePair(source, target);
    },
    eventOptions,
  );
  interfaceLanguage.addEventListener(
    'change',
    () => {
      const next = resolveUiLanguage(interfaceLanguage.value);
      renderLanguage(next);
      void savePreference({ uiLanguage: next });
    },
    eventOptions,
  );

  swapLanguages.addEventListener(
    'click',
    () => {
      if (!swapLanguages.disabled) saveLanguagePair(language.value, sourceLanguage.value);
    },
    eventOptions,
  );

  translationEngine.addEventListener(
    'change',
    () => {
      updateEngineSummary();
      savePreference({ translationEngine: translationEngine.value });
    },
    eventOptions,
  );
  captionEngine.addEventListener(
    'change',
    () => {
      updateEngineSummary();
      savePreference({ captionEngine: captionEngine.value });
    },
    eventOptions,
  );

  if (document.activeElement === document.body) quickLookupInput.focus();
  quickLookupInput.addEventListener('input', resetLookup, eventOptions);
  quickLookupForm.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault();
      const query = quickLookupInput.value.trim().normalize('NFC');
      if (!query) return;
      const revision = ++lookupRevision;
      const lookupSourceLanguage = sourceLanguage.value;
      const lookupTargetLanguage = language.value;
      const engine = translationEngine.value;
      quickLookupHelp.hidden = true;
      clearLookupResult();
      setLookupStatus('Translating…');
      try {
        const res = await lookupWord(query, lookupSourceLanguage, lookupTargetLanguage, engine);
        if (revision !== lookupRevision) return;

        const meaning = res.translation || query;
        const ipa = formatPhonetic(selectPronunciation(res.pronunciations, accent)?.phonetic || res.phonetic);
        const phonetic =
          ipa ||
          (lookupSourceLanguage === 'en' && /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(query)
            ? uiLanguage === 'vi'
              ? 'Chưa có IPA'
              : 'IPA unavailable'
            : '');
        const definitions = (res.definitions ?? []).filter((item) => item.definition).slice(0, 2);
        let decks: string[] | undefined;
        let deck: string = DEFAULT_DECK_NAME;
        let expectedOwnerId: string | null | undefined;
        let previousDeck = deck;
        let selectionRevision = 0;
        let saveState: WordSaveState = 'idle';

        function renderResult() {
          if (revision !== lookupRevision) return;
          setLookupResult({
            meaning,
            language: res.translation ? lookupTargetLanguage : undefined,
            engineLabel: TRANSLATION_ENGINE_SHORT_LABELS[res.engine || engine] || ui('Engine'),
            phonetic,
            definitions,
            audio: {
              label: t(uiLanguage, 'listen'),
              onListen: () =>
                speakPronunciation(
                  query,
                  res,
                  lookupSourceLanguage,
                  accent,
                  () => setLookupStatus('Audio unavailable.'),
                  () => revision === lookupRevision,
                ),
            },
            actions: decks && {
              decks,
              deck,
              deckLabel: ui('Save to Deck'),
              saveLabel: ui(LOOKUP_SAVE_LABELS[saveState]),
              state: saveState,
              onDeckChange: selectDeck,
              onSave: saveWord,
            },
          });
        }

        async function selectDeck(selected: string) {
          if (revision !== lookupRevision || saveState !== 'idle' || !decks?.includes(selected)) return;
          const selection = ++selectionRevision;
          deck = selected;
          renderResult();
          try {
            const result = await send({ type: 'select-save-deck', deck: selected, expectedOwnerId });
            if (!result.superseded) previousDeck = selected;
          } catch (error) {
            if (revision === lookupRevision && selection === selectionRevision && saveState === 'idle') {
              deck = previousDeck;
              renderResult();
              setLookupStatus(errorMessage(error));
            }
          }
        }

        async function saveWord() {
          if (revision !== lookupRevision || saveState !== 'idle') return;
          selectionRevision++;
          saveState = 'saving';
          renderResult();
          setLookupStatus(LOOKUP_SAVE_LABELS.saving, 'announcement');
          try {
            const result = await send({
              type: 'save-word',
              expectedOwnerId,
              item: {
                word: query,
                context: res.definitions?.find((definition) => definition.example)?.example || '',
                deck,
                sourceLanguage: lookupSourceLanguage,
                targetLanguage: lookupTargetLanguage,
                translation: res.translation,
                phonetic: res.phonetic,
                lemma: res.lemma,
                partOfSpeech: res.definitions?.[0]?.partOfSpeech,
              },
            });
            if (result.saved !== true) throw new Error('Unable to save word. Please try again.');
            saveState = result.pending ? 'pending' : 'saved';
            if (revision === lookupRevision) setLookupStatus(LOOKUP_SAVE_LABELS[saveState], 'announcement');
            if (!popupEvents.signal.aborted) void loadWords();
          } catch (error) {
            saveState = 'idle';
            if (revision === lookupRevision) setLookupStatus(errorMessage(error));
          } finally {
            renderResult();
          }
        }

        setLookupStatus(meaning, 'translation');
        renderActiveLookup = renderResult;
        let synchronizedDeck: unknown;
        syncLookupDeck = (preferred) => {
          synchronizedDeck = preferred;
          if (!decks || saveState !== 'idle') return;
          selectionRevision++;
          deck = previousDeck = resolveSaveDeck(decks, preferred);
          renderResult();
        };
        renderResult();
        try {
          const deckResult = await send({ type: 'list-save-decks' });
          decks = libraryDecks(Array.isArray(deckResult.decks) ? deckResult.decks : [], []);
          expectedOwnerId =
            typeof deckResult.ownerId === 'string' || deckResult.ownerId === null ? deckResult.ownerId : undefined;
          deck = previousDeck = resolveSaveDeck(decks, synchronizedDeck ?? deckResult.activeDeck);
        } catch {
          decks = [DEFAULT_DECK_NAME];
          expectedOwnerId = wordsLoaded ? savedOwnerId : undefined;
        }
        renderResult();
      } catch (error) {
        if (revision === lookupRevision) setLookupStatus(errorMessage(error) || 'Lookup unavailable.');
      }
    },
    eventOptions,
  );

  function showAccount(email: unknown) {
    const next = typeof email === 'string' ? email : null;
    currentEmail = next;
    signedIn.hidden = !next;
    signedOut.hidden = Boolean(next);
    qs('#account-email').textContent = next || '';
    if (accountSummaryLabel) {
      accountSummaryLabel.textContent = next ? next.split('@')[0]! : ui('Sign in');
    }
  }

  async function loadWords() {
    if (popupEvents.signal.aborted) return;
    const revision = ++wordsRevision;
    retryShelf.hidden = true;
    if (!wordsLoaded) shelfStatus.textContent = ui('Loading saved words…');
    try {
      const result = await requestSavedWords();
      if (revision !== wordsRevision) return;
      savedOwnerId = typeof result.ownerId === 'string' ? result.ownerId : null;
      wordsLoaded = true;
      render(Array.isArray(result.words) ? result.words : []);
      if (result.authExpired) {
        showAccount(null);
        shelfStatus.textContent = ui('Session expired. Sign in again.');
      } else if (currentEmail && result.online === false) {
        shelfStatus.textContent = ui('Offline. Pending words will sync when the service is available.');
        retryShelf.hidden = false;
      } else if (typeof result.error === 'string') {
        shelfStatus.textContent = ui(result.error);
        retryShelf.hidden = false;
      } else {
        shelfStatus.textContent = currentEmail ? '' : ui('Local only');
      }
    } catch {
      if (revision !== wordsRevision) return;
      shelfStatus.textContent = ui('Saved words could not load.');
      retryShelf.hidden = false;
    }
  }

  function render(items: SavedWord[], append = false) {
    savedItems = items;
    const query = wordSearch.value.trim().toLocaleLowerCase();
    const visibleItems = items.filter((entry) => matchesSavedWordQuery(entry, query));
    const start = append ? list.childElementCount : 0;
    if (!append) list.replaceChildren();
    moreWords.hidden = visibleItems.length <= shown;
    count.textContent = String(items.length);
    empty.hidden = !wordsLoaded || items.length > 0;
    shelfStartLookup.hidden = empty.hidden;
    noResults.hidden = items.length === 0 || visibleItems.length > 0;
    for (const entry of visibleItems.slice(start, shown)) {
      const ownerId = savedOwnerId;
      const row = document.createElement('li');
      const details = renderSavedWordDetails(entry, deckOf(entry));
      const listen = document.createElement('button');
      listen.type = 'button';
      listen.className = 'listen-button';
      listen.innerHTML = lucideIcon('volume2');
      listen.setAttribute('aria-label', t(uiLanguage, 'pronunciationFor', { word: entry.word }));
      listen.title = t(uiLanguage, 'listen');
      listen.addEventListener('click', () =>
        speakPronunciation(
          entry.word,
          undefined,
          entry.sourceLanguage || 'en',
          accent,
          () => {
            shelfStatus.textContent = ui('Audio unavailable.');
          },
          () => row.isConnected && savedOwnerId === ownerId && !popupEvents.signal.aborted,
        ),
      );
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.textContent = ui('Remove');
      remove.setAttribute('aria-label', t(uiLanguage, 'deleteWord', { word: entry.word }));
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          await send({
            type: 'stage-word-deletion',
            id: entry.id,
            word: entry.word,
            targetLanguage: entry.targetLanguage,
            sourceLanguage: entry.sourceLanguage || 'en',
            lemma: entry.lemma || entry.word,
            partOfSpeech: entry.partOfSpeech || 'unknown',
            revision: entry.revision,
            savedAt: entry.savedAt,
            queueMutationId: entry.queueMutationId,
            expectedOwnerId: ownerId,
          });
          undoNotices.refresh();
          await loadWords();
          if (document.activeElement === document.body) wordSearch.focus();
        } catch (error) {
          shelfStatus.textContent = ui(errorMessage(error));
          remove.disabled = false;
        }
      });
      row.append(details, listen, remove);
      list.append(row);
    }
  }

  wordSearch.addEventListener(
    'input',
    () => {
      shown = pageSize;
      render(savedItems);
      list.scrollTop = 0;
    },
    eventOptions,
  );
  moreWords.addEventListener(
    'click',
    () => {
      const start = list.childElementCount;
      shown += pageSize;
      render(savedItems, true);
      list.children[start]?.querySelector<HTMLButtonElement>('.listen-button')?.focus();
    },
    eventOptions,
  );

  let authBusy = false;
  async function authenticate(action: 'sign-in' | 'sign-up') {
    const authForm = document.querySelector<HTMLFormElement>('#auth-form');
    if (authBusy || !authForm?.reportValidity()) return;
    const email = qs('#email').value.trim();
    const password = qs('#password').value;
    if (!email || password.length < 6) {
      status.textContent = ui('Enter an email and a password of at least 6 characters.');
      return;
    }
    status.textContent = ui('Connecting…');
    authBusy = true;
    const buttons = authForm.querySelectorAll<HTMLButtonElement>('button');
    buttons.forEach((button) => {
      button.disabled = true;
    });
    try {
      const result = await send({ type: action, email, password });
      qs('#password').value = '';
      if (result.confirmationRequired) {
        status.textContent = ui('Check your email to confirm the account, then sign in.');
        return;
      }
      showAccount(result.email);
      showLocalWords(result.localWordCount || 0);
      status.textContent = '';
      await loadWords();
    } catch (error) {
      status.textContent = ui(errorMessage(error));
    } finally {
      authBusy = false;
      buttons.forEach((button) => {
        button.disabled = false;
      });
    }
  }

  qs('#auth-form').addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      authenticate('sign-in');
    },
    eventOptions,
  );
  qs('#sign-up').addEventListener('click', () => authenticate('sign-up'), eventOptions);
  qs('#sign-out').addEventListener(
    'click',
    async () => {
      try {
        await send({ type: 'sign-out' });
        showAccount(null);
        showLocalWords(0);
        await loadWords();
      } catch (error) {
        status.textContent = ui(errorMessage(error));
      }
    },
    eventOptions,
  );
  const stopStorageChanges = onStorageChanged((changes, area) => {
    if (area === 'sync' && changes.activeDeck) syncLookupDeck?.(changes.activeDeck.newValue);
    if (area === 'sync') {
      const settings = changedPreferences(changes);
      if (settings.pronunciationAccent) accent = settings.pronunciationAccent;
      if (settings.uiLanguage) renderLanguage(settings.uiLanguage);
      if (settings.readingLevel) readingLevel.value = settings.readingLevel;
      if (settings.detectReadingSource !== undefined) detectReadingSource.checked = settings.detectReadingSource;
      if (settings.enabled !== undefined) enabled.checked = settings.enabled;
      if (settings.autoTranslateSelection !== undefined || settings.instantWordSelection !== undefined) {
        autoSelection = settings.autoTranslateSelection ?? autoSelection;
        instantWords = settings.instantWordSelection ?? instantWords;
        renderSelectionMode();
      }
      if (settings.savedWordHoverTranslation !== undefined)
        savedWordHoverTranslation.checked = settings.savedWordHoverTranslation;
      const nextSource = settings.sourceLanguage ?? sourceLanguage.value;
      const nextTarget = settings.targetLanguage ?? language.value;
      const nextEngine = settings.translationEngine ?? translationEngine.value;
      if (
        nextSource !== sourceLanguage.value ||
        nextTarget !== language.value ||
        nextEngine !== translationEngine.value
      )
        resetLookup();
      renderLanguagePair(nextSource, nextTarget);
      translationEngine.value = nextEngine;
      if (settings.captionEngine) captionEngine.value = settings.captionEngine;
      updateEngineSummary();
    }
    if (area === 'local' && changes.session) {
      const { oldValue, newValue } = changes.session;
      const previousOwner = isRecord(oldValue) ? oldValue.userId : undefined;
      const nextOwner = isRecord(newValue) ? newValue.userId : undefined;
      if (previousOwner !== nextOwner) {
        resetLookup();
        refreshReading();
      }
      const revision = ++accountRevision;
      wordsRevision++;
      wordsLoaded = false;
      savedOwnerId = null;
      shown = pageSize;
      render([]);
      void send({ type: 'auth-state' })
        .then((result) => {
          if (revision !== accountRevision) return;
          showAccount(result.email);
          showLocalWords(result.localWordCount || 0);
          return loadWords();
        })
        .catch((error) => {
          if (revision === accountRevision) popupStatus.textContent = ui(errorMessage(error));
        });
    } else if (area === 'local' && changes.savedWords) {
      void loadWords();
    }
  });

  send({ type: 'auth-state' })
    .then((result) => {
      if (popupEvents.signal.aborted) return;
      showAccount(result.email);
      showLocalWords(result.localWordCount || 0);
      loadWords();
    })
    .catch((error) => {
      if (popupEvents.signal.aborted) return;
      status.textContent = ui(errorMessage(error));
      loadWords();
    });

  return () => {
    lookupRevision++;
    accountRevision++;
    wordsRevision++;
    renderActiveLookup = undefined;
    syncLookupDeck = undefined;
    popupEvents.abort();
    stopStorageChanges();
    undoNotices.dispose();
  };
}
