import { openWorkspace } from '../navigation';
import { stopSpeech } from '@vocamori/learning-ui/speech';
import { speakPronunciation, type SpeechSettings } from '../../features/dictionary/pronunciation';
import { renderLucideIcons } from '../icons';
import {
  TRANSLATION_ENGINE_SHORT_LABELS,
  DEFAULT_DECK_NAME,
  DEFAULT_PREFERENCES,
  errorMessage,
  isRecord,
  libraryDecks,
  resolveSaveDeck,
  formatPhonetic,
  mergeSenses,
  selectPronunciation,
  senseFields,
  visibleSenses,
  isSelectableLanguageCode,
  resolveUiLanguage,
  t,
  translateFixedUi,
  type UiLanguage,
  type WordSaveState,
} from '@vocamori/shared';
import { lookupWord } from '../../features/dictionary/client';
import { requestRuntimeMessage } from '../../platform/messaging';
import { onStorageChanged } from '../../platform/storage';
import {
  changedPreferences,
  readPreferencesWithCallback,
  writePreferencePatch,
} from '../../features/preferences/client';
import { createUiLocalizer } from '../localize';
import { selectSavedLanguage } from '../language-select';
import type { PopupLookupResultProps } from './PopupLookupResult';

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
  renderLucideIcons();
  const popupStatus = qs('#popup-status');
  const retry = qs('#retry-lookup');
  const currentWindow = chrome.windows.getCurrent();
  for (const [id, destination] of [
    ['#open-vocabulary', 'library'],
    ['#open-settings', 'settings'],
  ] as const) {
    qs(id).addEventListener(
      'click',
      async () => {
        try {
          await openWorkspace(destination, (await currentWindow).id);
        } catch (error) {
          popupStatus.textContent = ui(errorMessage(error));
        }
      },
      eventOptions,
    );
  }
  const sourceLanguage = qs<HTMLSelectElement>('#source-language');
  const language = qs<HTMLSelectElement>('#language');
  let uiLanguage: UiLanguage = resolveUiLanguage(
    undefined,
    typeof navigator === 'undefined' ? 'en' : navigator.language,
  );
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const swapLanguages = qs<HTMLButtonElement>('#swap-languages');
  let translationEngine = DEFAULT_PREFERENCES.translationEngine;
  const quickLookupForm = qs('#quick-lookup-form');
  const quickLookupInput = qs('#quick-lookup-input');
  const quickLookupHelp = qs('#quick-lookup-help');
  const lookupStatus = qs('#quick-lookup-status');
  let speech: SpeechSettings = DEFAULT_PREFERENCES;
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
    stopSpeech();
    renderActiveLookup = undefined;
    syncLookupDeck = undefined;
    setLookupResult(null);
  }

  function resetLookup() {
    lookupRevision++;
    retry.hidden = true;
    clearLookupResult();
    quickLookupHelp.hidden = false;
    setLookupStatus('');
  }

  retry.addEventListener('click', () => qs<HTMLFormElement>('#quick-lookup-form').requestSubmit(), eventOptions);
  function send(message: unknown) {
    return requestRuntimeMessage<Record<string, any>>(message);
  }
  function renderLanguagePair(source: string, target: string) {
    selectSavedLanguage(sourceLanguage, source, ui);
    selectSavedLanguage(language, target, ui);
    swapLanguages.disabled = !isSelectableLanguageCode(source) || !isSelectableLanguageCode(target);
  }

  function renderLanguage(nextLanguage: UiLanguage) {
    uiLanguage = nextLanguage;
    localize(nextLanguage);
    renderLanguagePair(sourceLanguage.value, language.value);
    renderActiveLookup?.();
    if (lookupStatusLabel !== null) lookupStatus.textContent = ui(lookupStatusLabel);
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
    speech = settings;
    renderLanguagePair(settings.sourceLanguage, settings.targetLanguage);
    renderLanguage(settings.uiLanguage);
    translationEngine = settings.translationEngine;
  });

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
  swapLanguages.addEventListener(
    'click',
    () => {
      if (!swapLanguages.disabled) saveLanguagePair(language.value, sourceLanguage.value);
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
      retry.hidden = true;
      const revision = ++lookupRevision;
      const lookupSourceLanguage = sourceLanguage.value;
      const lookupTargetLanguage = language.value;
      const engine = translationEngine;
      quickLookupHelp.hidden = true;
      clearLookupResult();
      setLookupStatus('Translating…');
      try {
        const res = await lookupWord(query, lookupSourceLanguage, lookupTargetLanguage, engine);
        if (revision !== lookupRevision) return;

        let selected = res.senses && visibleSenses(res.senses)[0];
        let supplement = false;
        let meaning = res.translation || query;
        const example = res.definitions?.find((definition) => definition.example)?.example || '';
        let editing = false;
        let draft = { meaning: res.translation || '', example };
        const definitions = (res.definitions ?? []).filter((item) => item.definition).slice(0, 2);
        let decks: string[] | undefined;
        let deck: string = DEFAULT_DECK_NAME;
        let expectedOwnerId: string | null | undefined;
        let previousDeck = deck;
        let selectionRevision = 0;
        let saveState: WordSaveState = 'idle';

        function renderResult() {
          if (revision !== lookupRevision) return;
          const pronunciation = selectPronunciation(res.pronunciations, speech.pronunciationAccent);
          const ipa = formatPhonetic(pronunciation?.phonetic || res.phonetic);
          const phonetic =
            ipa ||
            (lookupSourceLanguage === 'en' && /^\p{L}[\p{L}\p{M}'’\-]*$/u.test(query)
              ? uiLanguage === 'vi'
                ? 'Chưa có IPA'
                : 'IPA unavailable'
              : '');
          setLookupResult({
            word: query,
            vi: uiLanguage === 'vi',
            accent: pronunciation?.accent,
            close: {
              label: ui('Close lookup'),
              onClose() {
                resetLookup();
                quickLookupInput.focus();
              },
            },
            picker: res.senses?.length
              ? {
                  senses: res.senses,
                  selected,
                  language: lookupTargetLanguage,
                  disabled: saveState !== 'idle',
                  onSelect(sense) {
                    selected = sense;
                    Object.assign(res, senseFields(sense, query));
                    meaning = draft.meaning = sense.text;
                    setLookupStatus(meaning, 'translation');
                    renderResult();
                  },
                  moreLabel: uiLanguage === 'vi' ? 'Xem bản dịch' : 'Show translation',
                  onMore: supplement
                    ? undefined
                    : async () => {
                        supplement = true;
                        renderResult();
                        try {
                          const extra = await lookupWord(
                            query,
                            lookupSourceLanguage,
                            lookupTargetLanguage,
                            engine,
                            'withTranslation',
                          );
                          if (revision !== lookupRevision) return;
                          if (!extra.senses || extra.partial) throw Error();
                          res.senses = mergeSenses(res.senses || [], extra.senses).senses;
                          selected = res.senses.find(
                            (s) =>
                              s.group === selected?.group && s.text === selected?.text && s.lemma === selected?.lemma,
                          );
                        } catch {
                          supplement = false;
                          if (revision === lookupRevision) setLookupStatus('Translation unavailable.');
                        }
                        renderResult();
                      },
                }
              : undefined,
            meaning: editing ? meaning : draft.meaning || meaning,
            language: res.translation ? lookupTargetLanguage : undefined,
            engineLabel:
              !editing && draft.meaning && draft.meaning !== res.translation
                ? ui('Edited')
                : TRANSLATION_ENGINE_SHORT_LABELS[res.engine || engine] || ui('Engine'),
            editor: {
              ...draft,
              editing,
              editLabel: ui('Edit meaning & example'),
              meaningLabel: ui('Meaning'),
              exampleLabel: ui('Example sentence'),
              cancelLabel: ui('Cancel'),
              onToggle() {
                if (saveState !== 'idle') return;
                editing = !editing;
                draft = { meaning: res.translation || '', example };
                setLookupStatus(meaning, 'translation');
                renderResult();
              },
              onInput(field, value) {
                draft[field] = value;
                renderResult();
              },
            },
            phonetic,
            definitions,
            audio: {
              label: t(uiLanguage, 'listen'),
              onListen: () =>
                speakPronunciation(query, res, lookupSourceLanguage, speech, {
                  onError: () => setLookupStatus('Audio unavailable.'),
                  isCurrent: () => revision === lookupRevision,
                }),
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
          if ((editing && !draft.meaning.trim()) || draft.meaning.length > 500 || draft.example.length > 2000) {
            const invalidExample = draft.example.length > 2000;
            editing = true;
            setLookupStatus(
              invalidExample ? 'Use an example of up to 2000 characters.' : 'Enter a meaning of up to 500 characters.',
            );
            renderResult();
            document.querySelector<HTMLButtonElement>('.vm-notes-tab')?.click();
            requestAnimationFrame(() => {
              if (revision === lookupRevision)
                document.querySelectorAll<HTMLTextAreaElement>('.ql-editor textarea')[invalidExample ? 1 : 0]?.focus();
            });
            return;
          }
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
                context: draft.example.trim(),
                deck,
                sourceLanguage: lookupSourceLanguage,
                targetLanguage: lookupTargetLanguage,
                translation: editing ? draft.meaning.trim() : res.translation,
                phonetic: res.phonetic,
                lemma: res.lemma,
                partOfSpeech: res.partOfSpeech || res.definitions?.[0]?.partOfSpeech,
              },
            });
            if (result.saved !== true) throw new Error('Unable to save word. Please try again.');
            editing = false;
            draft = { meaning: draft.meaning.trim(), example: draft.example.trim() };
            saveState = result.pending ? 'pending' : 'saved';
            if (revision === lookupRevision) setLookupStatus(LOOKUP_SAVE_LABELS[saveState], 'announcement');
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
        } catch (error) {
          if (revision === lookupRevision) {
            retry.hidden = false;
            setLookupStatus(errorMessage(error));
          }
        }
        renderResult();
      } catch (error) {
        if (revision === lookupRevision) {
          retry.hidden = false;
          setLookupStatus(errorMessage(error) || 'Lookup unavailable.');
        }
      }
    },
    eventOptions,
  );

  const stopStorageChanges = onStorageChanged((changes, area) => {
    if (area === 'sync' && changes.activeDeck) syncLookupDeck?.(changes.activeDeck.newValue);
    if (area === 'sync') {
      const settings = changedPreferences(changes);
      speech = { ...speech, ...settings };
      if (settings.uiLanguage) renderLanguage(settings.uiLanguage);
      else if (settings.pronunciationAccent) renderActiveLookup?.();
      const nextSource = settings.sourceLanguage ?? sourceLanguage.value;
      const nextTarget = settings.targetLanguage ?? language.value;
      const nextEngine = settings.translationEngine ?? translationEngine;
      if (nextSource !== sourceLanguage.value || nextTarget !== language.value || nextEngine !== translationEngine)
        resetLookup();
      renderLanguagePair(nextSource, nextTarget);
      translationEngine = nextEngine;
    }
    if (area === 'local' && changes.session) {
      const { oldValue, newValue } = changes.session;
      const previousOwner = isRecord(oldValue) ? oldValue.userId : undefined;
      const nextOwner = isRecord(newValue) ? newValue.userId : undefined;
      if (previousOwner !== nextOwner) {
        resetLookup();
        quickLookupInput.value = '';
        popupStatus.textContent = '';
      }
    }
  });
  return () => {
    lookupRevision++;
    renderActiveLookup = undefined;
    syncLookupDeck = undefined;
    stopSpeech();
    popupEvents.abort();
    stopStorageChanges();
  };
}
