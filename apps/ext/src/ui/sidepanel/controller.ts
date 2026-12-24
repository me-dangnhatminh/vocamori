import type { VoicePreferences } from '@vocamori/learning-ui/voice-settings';
import { mountPanelTabs } from './tabs';
import { savedWordText } from './saved';
import { API_BASE_URL } from '../../platform/api';
import { listenForDestination } from '../navigation';
import { mountReadingHistory } from './reading-history';
import { mountAccount } from './account';
import { applyHighlightAppearance } from '../../features/highlighting/mark';
import { lucideIcon, renderLucideIcons } from '../icons';
import { speakPronunciation } from '../../features/dictionary/pronunciation';
import { requestRuntimeMessage, requestTabMessage } from '../../platform/messaging';
import { requestSavedWords } from '../../features/vocabulary/client';
import { onStorageChanged } from '../../platform/storage';
import { changedPreferences, readPreferences, writePreferencePatch } from '../../features/preferences/client';
import type { ReactNode } from 'react';
import { planPractice, type PracticePlan, type PracticeScope } from '../../features/practice/queue';
import { mountPractice } from './practice';
import { lookupWord, type WordLookup } from '../../features/dictionary/client';
import { createUiLocalizer } from '../localize';
import { selectSavedLanguage } from '../language-select';
import { mountUndoNotices } from '../undo-notices';
import { bindVocabularyExport } from '../../features/vocabulary/export';
import { createStorageQuotaWarning } from './storage-quota';
import { initialVocabularyFilters, type VocabularyFilters, type VocabularyScope } from './filters';
import { createHighlightPreviewContrast } from './highlight-preview';
import {
  errorMessage,
  vocabularyIdentity,
  matchesSavedWordQuery,
  formatPhonetic,
  selectPronunciation,
  senseGroups,
  isRecord,
  DEFAULT_PREFERENCES,
  TRANSLATION_ENGINE_SHORT_LABELS,
  HIGHLIGHT_STYLE_LABELS,
  isSelectableLanguageCode,
  normalizeDomain,
  siteAllowed as domainAllowed,
  wordKey as key,
  deckOf,
  libraryDecks as collectDecks,
  isWordDue as isReviewDue,
  readPreferenceSettings,
  type PreferenceSettings,
  type DataRecord,
  resolveUiLanguage,
  translateFixedUi,
  t,
} from '@vocamori/shared';

const LIBRARY_INCREMENT = 50;

export function mountVocabulary({
  onFilters,
  onVoiceSettings,
  onStage,
  requestSearchFocus,
}: {
  onFilters: (filters: VocabularyFilters) => void;
  onVoiceSettings: (value: PreferenceSettings | null) => void;
  onStage: (stage: ReactNode, focus?: boolean) => void;
  requestSearchFocus: () => void;
}) {
  const localize = createUiLocalizer(document.body, '[data-vocabulary-react]');
  const $ = (selector: string): HTMLInputElement =>
    document.querySelector<HTMLInputElement>(selector) as HTMLInputElement;
  const highlightPreview = $('#style-preview');
  const highlightPreviewNote = $('#highlight-preview-note');
  const updatePreviewContrast = createHighlightPreviewContrast(highlightPreview, $('#highlight-preview'));
  const previewMedia = ['(prefers-color-scheme: dark)', '(forced-colors: active)'].map((query) => matchMedia(query));
  const previewThemeObserver = new MutationObserver(refreshPreviewContrast);
  previewThemeObserver.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  for (const media of previewMedia) media.addEventListener('change', refreshPreviewContrast);

  function refreshPreviewContrast() {
    if (highlightPreview.closest('[hidden]')) return;
    highlightPreviewNote.hidden = !updatePreviewContrast();
  }

  let settings = {
    ...DEFAULT_PREFERENCES,
    uiLanguage: resolveUiLanguage(undefined, typeof navigator === 'undefined' ? 'en' : navigator.language),
  };
  const ui = (text: string) => translateFixedUi(text, resolveUiLanguage(settings.uiLanguage));
  const panelSecondary = document.querySelector<HTMLSelectElement>('#panel-subtitle-secondary-language');
  const secondaryLanguageRow = panelSecondary?.closest('label');
  const isAvailableSecondaryLanguage = (code: string) =>
    isSelectableLanguageCode(code) && code !== settings.sourceLanguage && code !== settings.targetLanguage;
  const storageWarning = createStorageQuotaWarning(
    document.querySelector('#storage-quota-warning'),
    chrome.storage.local,
    () => resolveUiLanguage(settings.uiLanguage),
  );
  void storageWarning.refresh();
  let words: any[] = [];
  let knownKeys = new Set<string>();
  let wordsOwnerId: string | null = null;
  let wordsRequestVersion = 0;
  let wordLoadState: 'loading' | 'ready' | 'error' = 'loading';
  let rejectedCount = 0;
  let showingRejectedStatus = false;
  const undoNotices = mountUndoNotices(document.body, ui, () => {
    void loadWords();
  });
  let pageWords: any[] = [];
  let pageRequestVersion = 0;
  let pageState: 'loading' | 'ready' | 'unsupported' | 'error' = 'loading';
  let activeTab: ChromeTab | null = null;
  let currentDeck = 'all';
  let filters = initialVocabularyFilters;
  let disposed = false;
  let visibleWordLimit = LIBRARY_INCREMENT;
  let selectingWords = false;
  const selectedWords = new Set<string>();
  let batchBusy = false;
  let deckAction = 'create';
  let wordToMoveAfterCreate: { entry: any; ownerId: string | null } | null = null;
  const lookupCache = new (class extends Map<string, WordLookup> {
    private expiry = new Map<string, number>();
    private version?: string;
    override clear() {
      super.clear();
      this.expiry.clear();
    }
    override has(key: string) {
      return !!this.get(key);
    }
    override get(key: string) {
      const value = super.get(key);
      if (value) {
        super.delete(key);
        if ((this.expiry.get(key) || 0) <= Date.now()) {
          this.expiry.delete(key);
          return;
        }
        super.set(key, value);
      }
      return value;
    }
    override set(key: string, value: WordLookup) {
      if (value.datasetVersion && typeof value.datasetVersion === 'string') {
        if (this.version && value.datasetVersion !== this.version) this.clear();
        this.version = value.datasetVersion;
      }
      if (value.error || value.partial || value.fallback || !value.translation) return this;
      super.delete(key);
      if (this.size >= 100) {
        const oldest = this.keys().next().value!;
        this.expiry.delete(oldest);
        super.delete(oldest);
      }
      this.expiry.set(key, Date.now() + 300000);
      return super.set(key, value);
    }
  })();
  const lookupLanguages = (entry: { sourceLanguage?: string; targetLanguage?: string }) =>
    [
      entry.sourceLanguage || settings.sourceLanguage,
      entry.targetLanguage || settings.targetLanguage,
      settings.translationEngine,
    ] as const;
  const lookupKey = (entry: { word: string; sourceLanguage?: string; targetLanguage?: string }) =>
    JSON.stringify([key(entry.word), ...lookupLanguages(entry), settings.siliconflowModel]);
  const lookupEntry = (entry: { word: string; sourceLanguage?: string; targetLanguage?: string }) =>
    lookupWord(entry.word, ...lookupLanguages(entry));
  const practice = mountPractice({
    getWords: () => words,
    onCurrent(entry, plan, paused, grading) {
      const deckLabel = (name: string) => (name === 'all' ? ui('All decks') : name);
      $('#practice-deck').textContent = deckLabel(plan.deck);
      const stats = planPractice(words, settings.knownWords, plan);
      $('#practice-due-pill').textContent = counts(stats);
      $('#practice-notice').textContent = entry
        ? [
            plan.scope === 'selected'
              ? ui('Practice selected')
              : plan.scope === 'filtered'
                ? ui('Practice results')
                : '',
            !isReviewDue(entry) && entry.srs && entry.srs.stage !== 'new' ? ui('Extra practice') : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
      $('#resume-session').hidden = !paused;
      if (paused) $('#resume-session').textContent = ui('Resume paused session') + ' · ' + deckLabel(paused);
      $('#resume-session').disabled = grading;
      previewSession();
      const actions = $('#practice-actions');
      if (!entry || grading) {
        actions.replaceChildren();
        return;
      }
      const { menu, save } = wordActions(entry, true);
      const summary = menu.querySelector('summary')!;
      summary.textContent = ui('Word actions');
      summary.setAttribute('aria-label', ui('Word actions'));
      save.textContent = ui('Remove saved word');
      save.className = 'remove-practice-word';
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = ui('Open in Word Shelf');
      open.onclick = () => {
        currentDeck = 'all';
        activateTab('vocabulary');
        selectScope('library');
        setSearch(entry.word);
        $('#word-search').focus();
      };
      menu.querySelector('.row-menu-content')!.append(open, save);
      actions.replaceChildren(menu);
    },
    getWordLoadState: () => wordLoadState,
    getDeck: () => currentDeck,
    getKnownWords: () => settings.knownWords || [],
    getLanguage: () => resolveUiLanguage(settings.uiLanguage),
    lookupCache,
    lookupKey,
    lookup: lookupEntry,
    getOwner: () => wordsOwnerId,
    review: (entry, grade, expectedOwnerId) =>
      send({
        type: 'review-word',
        id: entry.id,
        word: entry.word,
        wordIdentity: entry.id ? undefined : vocabularyIdentity(entry),
        grade,
        expectedOwnerId,
      }),
    speak,
    renderWords,
    onStage,
    openLibrary: () => {
      activateTab('vocabulary');
      $('#deck-select').focus();
    },
  });

  renderLucideIcons();

  const lifetime = new AbortController();
  const content = $('.panel-content');
  let section = 'vocabulary';
  const scrollPositions = new Map<string, number>();
  const activateTab = mountPanelTabs(
    document,
    matchMedia('(max-width: 520px)'),
    (tabName) => {
      section = tabName;
      renderVoiceSettings();
      if (tabName === 'practice') {
        practice.activate();
        configurePractice(practice.currentPlan().deck);
      }
      if (tabName === 'vocabulary') updatePracticeStart();
      content.scrollTop = scrollPositions.get(section) ?? 0;
    },
    lifetime.signal,
    () => {
      scrollPositions.set(section, content.scrollTop);
    },
  );

  function renderVoiceSettings() {
    $('#menu-voice-summary').textContent = settings.pronunciationAccent + ' · ' + settings.speechRate + '×';
    onVoiceSettings(section === 'settings' && !$('#subview-voice').hidden ? settings : null);
  }

  function showSettingsSubview(subviewName: string | null | undefined = null, focus = false) {
    $('#settings-home-view').hidden = !!subviewName;
    for (const view of document.querySelectorAll<HTMLElement>('.settings-subview'))
      view.hidden = view.id !== 'subview-' + subviewName;
    renderVoiceSettings();
    content.scrollTop = 0;
    $('#settings-feedback').hidden = true;
    if (subviewName === 'highlights') refreshPreviewContrast();
    if (focus && subviewName) {
      document.querySelector<HTMLButtonElement>(`#subview-${subviewName} [data-back-settings]`)?.focus();
    }
  }

  const switchDialog = document.querySelector<HTMLDialogElement>('#change-session')!;
  const setup = document.querySelector<HTMLDetailsElement>('#session-options')!;
  const picker = $('#practice-picker');
  const size = $('#session-size');
  const limit = $('#session-limit');
  const scope = $('#practice-scope');
  function counts(stats: ReturnType<typeof planPractice>) {
    return settings.uiLanguage === 'vi'
      ? `${stats.due} đến hạn · ${stats.fresh} mới`
      : `${stats.due} due · ${stats.fresh} new`;
  }
  function requestedPlan(): PracticePlan {
    return {
      deck: picker.value,
      scope: scope.value as PracticeScope,
      limit: size.value === 'custom' ? limit.valueAsNumber : Number(size.value) || undefined,
    };
  }
  function previewSession() {
    limit.hidden = limit.disabled = size.value !== 'custom';
    const stats = planPractice(words, settings.knownWords, requestedPlan());
    $('#session-preview').textContent = [
      counts(stats),
      stats.extra ? ui('Extra practice') : '',
      ui('Known words are excluded.'),
      ui('Ratings update your review schedule.'),
    ]
      .filter(Boolean)
      .join(' · ');
    $('#session-start').disabled = !stats.queue.length || practice.busy();
    $('#session-start').textContent = ui('Start session') + ' · ' + stats.queue.length;
  }
  function configurePractice(deck: string) {
    picker.replaceChildren(new Option(ui('All decks'), 'all'), ...libraryDecks().map((name) => new Option(name, name)));
    picker.value = deck;
    if (!picker.value) picker.value = 'all';
    previewSession();
  }
  function beginSession(plan: PracticePlan) {
    if (practice.busy() || switchDialog.open) return;
    const owner = wordsOwnerId;
    function begin(pause: boolean) {
      if (owner !== wordsOwnerId || !planPractice(words, settings.knownWords, plan).queue.length) return;
      if (!practice.begin(plan, pause)) return;
      setup.open = false;
      activateTab('practice');
      updatePracticeStart();
    }
    if (!practice.inProgress()) return begin(false);
    $('#pause-session').hidden = practice.hasPaused();
    $('#change-session p').textContent = practice.hasPaused()
      ? ui('Another session is paused. End this session to switch. Your ratings are saved.')
      : ui('Keep this session paused or end it. Your ratings are saved.');
    switchDialog.returnValue = 'cancel';
    switchDialog.addEventListener(
      'close',
      () => {
        if (switchDialog.returnValue === 'pause' || switchDialog.returnValue === 'end')
          begin(switchDialog.returnValue === 'pause');
        else configurePractice(practice.currentPlan().deck);
      },
      { once: true },
    );
    switchDialog.showModal();
    switchDialog.querySelector('button')?.focus();
  }
  $('#session-form').addEventListener('input', previewSession);
  $('#session-form').addEventListener('submit', (event) => {
    event.preventDefault();
    beginSession(requestedPlan());
  });
  $('#resume-session').onclick = () => {
    practice.resume();
    setup.open = false;
    configurePractice(practice.currentPlan().deck);
    updatePracticeStart();
  };
  $('#practice-start').addEventListener('click', () => {
    if (practice.inProgress()) {
      activateTab('practice');
      $('#practice-tab').focus();
    } else beginSession({ deck: currentDeck, scope: 'auto' });
  });
  function subsetPlan(selected: boolean): PracticePlan {
    const subset = getVisibleLibraryWords().filter(
      (entry) => !selected || selectedWords.has(vocabularyIdentity(entry)),
    );
    return {
      deck: currentDeck,
      scope: selected ? 'selected' : 'filtered',
      identities: new Set(subset.map((entry) => vocabularyIdentity(entry))),
    };
  }
  $('#practice-selected').onclick = () => beginSession(subsetPlan(true));
  $('#practice-filtered').onclick = () => beginSession(subsetPlan(false));
  $('#clear-search').onclick = () => {
    setSearch('');
    $('#word-search').focus();
  };
  function selectScope(scope: VocabularyScope) {
    if (filters.scope !== scope) {
      selectingWords = false;
      selectedWords.clear();
      visibleWordLimit = LIBRARY_INCREMENT;
    }
    filters = { ...filters, scope };
    renderWords();
    if (scope === 'page') void refreshPageWords();
  }

  let subviewOpener: HTMLElement | null = null;
  document.querySelectorAll<HTMLElement>('[data-open-subview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      subviewOpener = btn;
      showSettingsSubview(btn.dataset.openSubview, true);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-back-settings]').forEach((btn) => {
    btn.addEventListener('click', () => {
      showSettingsSubview(null);
      (subviewOpener || document.getElementById('tab-btn-settings'))?.focus();
    });
  });

  $('#settings-tab').addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && $('#settings-home-view').hidden) {
      event.preventDefault();
      document.querySelector<HTMLButtonElement>('.settings-subview:not([hidden]) [data-back-settings]')?.click();
    }
  });
  const jumpToRules = $('#jump-to-rules');
  if (jumpToRules) {
    jumpToRules.addEventListener('click', () => {
      activateTab('settings');
      subviewOpener = document.querySelector('[data-open-subview="access"]');
      showSettingsSubview('access', true);
    });
  }

  const bentoOpenLibrary = $('#bento-open-library');
  function openLibrary() {
    requestSearchFocus();
    selectScope('library');
  }
  bentoOpenLibrary?.addEventListener('click', openLibrary);

  const togglePageWordsBtn = $('#toggle-page-words');
  if (togglePageWordsBtn) {
    togglePageWordsBtn.addEventListener('click', () => {
      const body = $('#page-words-body');
      if (!body) return;
      body.hidden = !body.hidden;
      togglePageWordsBtn.setAttribute('aria-expanded', String(!body.hidden));
      const label = togglePageWordsBtn.firstElementChild;
      if (label) label.textContent = ui(body.hidden ? 'View saved words' : 'Collapse');
    });
  }

  const exportBtn = $('#export-words-btn');
  if (exportBtn) {
    bindVocabularyExport(
      exportBtn,
      () => words,
      () => setStatus('No saved words to export yet.'),
      (count) => setStatus(t(resolveUiLanguage(settings.uiLanguage), 'exportedWords', { count })),
    );
  }

  const closeButton = document.querySelector('.rail-close');
  if (closeButton) closeButton.addEventListener('click', () => window.close());

  function send(message: unknown) {
    return requestRuntimeMessage<Record<string, any>>(message);
  }

  function setStatus(message = '') {
    showingRejectedStatus = false;
    const statusEl = $('#status');
    if (!statusEl) return;
    statusEl.textContent = ui(message);
    statusEl.hidden = !message;
  }

  const rejectedDialog = document.querySelector<HTMLDialogElement>('#rejected-sync-dialog');
  const rejectedList = document.querySelector<HTMLElement>('#rejected-sync-items');
  const rejectedFeedback = document.querySelector<HTMLElement>('#rejected-sync-feedback');
  const inspectSync = document.querySelector<HTMLButtonElement>('#inspect-sync');
  const retryLibrary = $('#retry-library');
  retryLibrary.addEventListener('click', () => {
    void loadWords();
  });
  let rejectedIds: string[] = [];
  let rejectedOwnerGeneration = 0;
  let rejectedRenderGeneration = 0;
  function clearRejectedView() {
    rejectedRenderGeneration++;
    rejectedIds = [];
    rejectedList?.replaceChildren();
    if (rejectedFeedback) rejectedFeedback.textContent = '';
  }
  async function renderRejected() {
    if (!rejectedList || !rejectedFeedback) return;
    const ownerGeneration = rejectedOwnerGeneration;
    const renderGeneration = ++rejectedRenderGeneration;
    try {
      const result = await send({ type: 'list-rejected-sync' });
      if (
        ownerGeneration !== rejectedOwnerGeneration ||
        renderGeneration !== rejectedRenderGeneration ||
        !rejectedDialog?.open
      )
        return;
      const items = Array.isArray(result.items) ? result.items.filter(isRecord) : [];
      rejectedIds = items.map((item: Record<string, any>) => String(item.id));
      rejectedList.replaceChildren();
      rejectedFeedback.textContent = items.length ? '' : ui('No sync errors.');
      for (const entry of items) {
        if (!isRecord(entry.item) || typeof entry.id !== 'string') continue;
        const originalItem = entry.item;
        const section = document.createElement('section');
        const heading = document.createElement('h3');
        heading.textContent = `${ui(entry.kind === 'sentence' ? 'Sentence' : entry.kind === 'edit' ? 'Word edit' : 'Word')} · ${ui(String(entry.error || 'Invalid item'))}`;
        section.append(heading);
        const fields =
          entry.kind === 'sentence'
            ? ['sourceText', 'translatedText', 'sourceLanguage', 'targetLanguage', 'sourceUrl', 'timestampMs']
            : entry.kind === 'edit'
              ? ['id', 'context', 'translation']
              : [
                  'word',
                  'context',
                  'translation',
                  'phonetic',
                  'deck',
                  'url',
                  'sourceLanguage',
                  'targetLanguage',
                  'lemma',
                  'partOfSpeech',
                ];
        const controls = new Map<string, HTMLInputElement>();
        for (const field of fields) {
          const label = document.createElement('label');
          label.textContent = ui(
            (
              {
                sourceText: 'Original text',
                translatedText: 'Translation',
                word: 'Word',
                context: 'Example sentence',
                translation: 'Meaning / Translation',
                phonetic: 'Pronunciation',
                deck: 'Deck',
                url: 'Source URL',
                sourceUrl: 'Source URL',
                sourceLanguage: 'Source language',
                targetLanguage: 'Target language',
                lemma: 'Lemma',
                partOfSpeech: 'Part of speech',
                timestampMs: 'Timestamp (milliseconds)',
                id: 'Word ID',
              } as Record<string, string>
            )[field] || field,
          );
          const input = document.createElement('input');
          input.value = entry.item[field] == null ? '' : String(entry.item[field]);
          controls.set(field, input);
          label.append(input);
          section.append(label);
        }
        const action = (text: string, run: () => Promise<void>) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = ui(text);
          button.addEventListener('click', () => {
            if (ownerGeneration !== rejectedOwnerGeneration || !rejectedDialog?.open) return;
            button.disabled = true;
            void run()
              .catch((error) => {
                if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open)
                  rejectedFeedback.textContent = ui(errorMessage(error));
              })
              .finally(() => {
                button.disabled = false;
              });
          });
          section.append(button);
        };
        const deleted = entry.kind === 'word' && typeof originalItem.deletionId === 'string';
        action(deleted ? 'Save again' : 'Retry', async () => {
          const patch = Object.fromEntries(
            [...controls]
              .filter(
                ([field, control]) => control.value !== '' || Object.prototype.hasOwnProperty.call(originalItem, field),
              )
              .map(([field, control]) => [field, control.value]),
          );
          await send({ type: 'retry-rejected-sync', id: entry.id, patch });
          if (ownerGeneration !== rejectedOwnerGeneration || !rejectedDialog?.open) return;
          await renderRejected();
          if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open)
            rejectedFeedback.textContent = ui('Queued for sync.');
          void loadWords();
        });
        action('Copy JSON', async () => {
          await navigator.clipboard.writeText(JSON.stringify(entry.item, null, 2));
          if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open)
            rejectedFeedback.textContent = ui('Copied.');
        });
        action('Clear', async () => {
          await send({ type: 'clear-rejected-sync', id: entry.id });
          if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open) {
            await renderRejected();
            void loadWords();
          }
        });
        rejectedList.append(section);
      }
    } catch (error) {
      if (
        ownerGeneration === rejectedOwnerGeneration &&
        renderGeneration === rejectedRenderGeneration &&
        rejectedDialog?.open
      )
        rejectedFeedback.textContent = ui(errorMessage(error));
    }
  }
  function confirmDeletion(heading: string, message: string): Promise<boolean> {
    return new Promise((resolve) => {
      const trigger = document.activeElement as HTMLElement | null;
      const dialog = document.createElement('dialog');
      dialog.className = 'confirm-deck-dialog';
      const title = document.createElement('h2');
      title.id = 'confirm-deletion-title';
      title.textContent = heading;
      dialog.setAttribute('aria-labelledby', title.id);
      const text = document.createElement('p');
      text.textContent = message;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = ui('Cancel');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = ui('Delete');
      let confirmed = false;
      cancel.addEventListener('click', () => dialog.close());
      remove.addEventListener('click', () => {
        confirmed = true;
        dialog.close();
      });
      dialog.addEventListener(
        'close',
        () => {
          dialog.remove();
          trigger?.focus();
          resolve(confirmed);
        },
        { once: true },
      );
      dialog.append(title, text, cancel, remove);
      document.body.append(dialog);
      dialog.showModal();
      cancel.focus();
    });
  }
  inspectSync?.addEventListener('click', () => {
    if (rejectedDialog && !rejectedDialog.open) rejectedDialog.showModal();
    void renderRejected();
  });
  rejectedDialog?.addEventListener('close', clearRejectedView);
  document.querySelector<HTMLButtonElement>('#close-rejected-sync')?.addEventListener('click', () => {
    rejectedDialog?.close();
    inspectSync?.focus();
  });
  document.querySelector<HTMLButtonElement>('#clear-rejected-sync')?.addEventListener('click', () => {
    if (!rejectedIds.length) return;
    const ownerGeneration = rejectedOwnerGeneration;
    void send({ type: 'clear-rejected-sync', ids: rejectedIds })
      .then(() => {
        if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open)
          return renderRejected().then(() => loadWords());
      })
      .catch((error) => {
        if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open && rejectedFeedback)
          rejectedFeedback.textContent = ui(errorMessage(error));
      });
  });

  function siteAllowed(domain: any) {
    return domainAllowed(domain, settings.siteMode, settings.siteRules);
  }

  function libraryDecks() {
    return collectDecks(settings.vocabularyDecks || [], words);
  }

  let preferenceRequest = 0;
  async function saveSettings(patch: DataRecord, sync = true) {
    const request = ++preferenceRequest;
    const feedback = $('#settings-feedback');
    function report(message: string) {
      if (request !== preferenceRequest) return;
      if (section === 'settings') {
        feedback.textContent = message;
        feedback.hidden = false;
      } else if (message) setStatus(message);
    }
    try {
      const clean = await writePreferencePatch(patch);
      settings = { ...settings, ...readPreferenceSettings(clean) };
      if (sync) {
        try {
          await send({ type: 'sync-preferences', patch: clean });
          if (section === 'settings') report(ui('Settings saved'));
        } catch (error) {
          report(
            ui(
              errorMessage(error) === 'Sign in to sync settings'
                ? 'Saved on this device'
                : 'Saved locally. Sync pending.',
            ),
          );
        }
      }
    } catch (error) {
      report(ui(errorMessage(error)));
    }
    renderSettings();
  }

  const settingFields = document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]');
  for (const field of settingFields)
    field.addEventListener('change', () => {
      const key = field.dataset.setting!;
      const value = field.value;
      if (key === 'selection-mode')
        return void saveSettings({
          autoTranslateSelection: value !== 'manual',
          instantWordSelection: value === 'instant',
        });
      if (key === 'sourceLanguage' || key === 'targetLanguage') {
        if (!isSelectableLanguageCode(value)) return;
        const other = key === 'sourceLanguage' ? 'targetLanguage' : 'sourceLanguage';
        return void saveSettings({
          [key]: value,
          [other]: settings[other] === value ? (value === 'en' ? 'vi' : 'en') : settings[other],
        });
      }
      void saveSettings({ [key]: field instanceof HTMLInputElement ? field.checked : value });
    });
  $('#save-destination').addEventListener('change', async () => {
    try {
      await send({ type: 'select-save-deck', deck: $('#save-destination').value, expectedOwnerId: wordsOwnerId });
    } catch (error) {
      setStatus(errorMessage(error));
      renderDecks();
    }
  });
  function renderDecks() {
    const select = $('#deck-select');
    const decks = libraryDecks();
    const saveDeck = $('#save-destination');
    saveDeck.replaceChildren(...decks.map((name) => new Option(name, name)));
    saveDeck.value = decks.includes(settings.activeDeck) ? settings.activeDeck : 'My words';
    saveDeck.disabled = wordLoadState !== 'ready';

    if (currentDeck !== 'all' && !decks.includes(currentDeck)) {
      currentDeck = 'all';
    }
    select.replaceChildren(new Option(ui('All decks'), 'all'), ...decks.map((name) => new Option(name, name)));
    select.value = currentDeck;
    select.title = currentDeck === 'all' ? ui('All decks') : currentDeck;
    const isCustom = currentDeck !== 'all' && currentDeck !== 'My words';
    const renameBtn = $('#rename-deck');
    const deleteBtn = $('#delete-deck');
    if (renameBtn) {
      renameBtn.disabled = !isCustom;
      renameBtn.hidden = !isCustom;
    }
    if (deleteBtn) {
      deleteBtn.disabled = !isCustom;
      deleteBtn.hidden = !isCustom;
    }
  }

  function renderSettings() {
    renderVoiceSettings();
    for (const field of settingFields) {
      const key = field.dataset.setting!;
      const value = settings[key as keyof typeof settings];
      if (field instanceof HTMLInputElement) field.checked = Boolean(value);
      else if (key === 'selection-mode')
        field.value = !settings.autoTranslateSelection ? 'manual' : settings.instantWordSelection ? 'instant' : 'smart';
      else if (key === 'sourceLanguage' || key === 'targetLanguage') selectSavedLanguage(field, String(value), ui);
      else field.value = String(value);
    }
    const domain = activeTab?.url ? normalizeDomain(activeTab.url) : '';
    const text = pageState === 'loading' ? ui('Scanning this page…') : domain || ui('Open an HTTP(S) page to scan.');
    const pageDomain = $('#page-domain');
    if (pageDomain.textContent !== text) pageDomain.textContent = text;
    $('#site-toggle').checked = siteAllowed(domain);
    $('#site-toggle').disabled = !domain;
    $('#new-words-enabled').checked = Boolean(settings.newWordsEnabled);

    const txEngine = settings.translationEngine;
    const capEngine = settings.captionEngine;
    const panelTx = $('#panel-translation-engine');
    if (panelTx) panelTx.value = txEngine;
    const panelCap = $('#panel-caption-engine');
    if (panelCap) panelCap.value = capEngine;
    const panelSubMode = $('#panel-subtitle-mode');
    if (panelSubMode && settings.subtitleMode) panelSubMode.value = settings.subtitleMode;
    const panelSubSpeed = $('#panel-subtitle-speed');
    if (panelSubSpeed && settings.subtitleSpeed) {
      panelSubSpeed.value = String(settings.subtitleSpeed);
    }
    if (panelSecondary && secondaryLanguageRow) {
      secondaryLanguageRow.hidden = settings.subtitleMode !== 'multilingual';
      if (!secondaryLanguageRow.hidden) {
        selectSavedLanguage(panelSecondary, settings.subtitleSecondaryLanguage, ui);
        const options = Array.from(panelSecondary.options);
        for (const option of options) {
          const unavailable = !isAvailableSecondaryLanguage(option.value);
          option.hidden = unavailable;
          option.disabled = unavailable;
        }
        panelSecondary.disabled = options.every((option) => option.disabled);
      }
    }
    const menuEngineSummary = $('#menu-engine-summary');
    if (menuEngineSummary) {
      menuEngineSummary.textContent =
        txEngine === capEngine
          ? `${TRANSLATION_ENGINE_SHORT_LABELS[txEngine]} · ${settings.subtitleSpeed}x`
          : `${TRANSLATION_ENGINE_SHORT_LABELS[txEngine]} · ${TRANSLATION_ENGINE_SHORT_LABELS[capEngine]}`;
    }

    const mode = settings.siteMode === 'whitelist' ? 'whitelist' : 'blacklist';
    const modeInput = $(`input[name="site-mode"][value="${mode}"]`);
    if (modeInput) modeInput.checked = true;

    const style = settings.highlightStyle;
    const styleInput = $(`input[name="highlight-style"][value="${style}"]`);
    if (styleInput) styleInput.checked = true;

    const color = settings.highlightColor;
    $('#highlight-color').value = color;

    applyHighlightAppearance(highlightPreview, style, color);
    refreshPreviewContrast();

    const blacklistRules = settings.siteRules?.blacklist || [];
    const whitelistRules = settings.siteRules?.whitelist || [];
    const rules = settings.siteRules?.[mode] || [];

    const blacklistLabel = $('#blacklist-label');
    if (blacklistLabel)
      blacklistLabel.textContent = t(resolveUiLanguage(settings.uiLanguage), 'blacklistCount', {
        count: blacklistRules.length,
      });
    const whitelistLabel = $('#whitelist-label');
    if (whitelistLabel)
      whitelistLabel.textContent = t(resolveUiLanguage(settings.uiLanguage), 'whitelistCount', {
        count: whitelistRules.length,
      });

    const modeSummaryText = `${ui(mode === 'whitelist' ? 'Whitelist' : 'Blacklist')} · ${rules.length}`;
    const ruleSummaryBadge = $('#rule-summary-badge');
    if (ruleSummaryBadge) ruleSummaryBadge.textContent = modeSummaryText;
    const menuAccessSummary = $('#menu-access-summary');
    if (menuAccessSummary) menuAccessSummary.textContent = modeSummaryText;

    const menuHighlightSummary = $('#menu-highlight-summary');
    if (menuHighlightSummary) {
      menuHighlightSummary.textContent = ui(HIGHLIGHT_STYLE_LABELS[style] || 'Text color');
    }

    const list = $('#domain-list');
    list.replaceChildren();
    for (const rule of rules) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = rule;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = ui('Remove');
      remove.setAttribute('aria-label', t(resolveUiLanguage(settings.uiLanguage), 'removeRule', { rule }));
      remove.addEventListener('click', () => updateRule(mode, rule, false));
      row.append(label, remove);
      list.append(row);
    }

    const domainEmpty = $('#domain-empty');
    if (domainEmpty) domainEmpty.hidden = rules.length > 0;
  }

  async function updateRule(mode: any, domain: any, add: any) {
    const current = settings.siteRules || { blacklist: [], whitelist: [] };
    const rules = new Set(current[mode as 'blacklist' | 'whitelist'] || []);
    if (add) rules.add(domain);
    else rules.delete(domain);
    await saveSettings({ siteRules: { ...current, [mode]: [...rules].sort() } });
    await refreshPageWords();
  }

  let cancelWord: (() => void) | undefined;
  function speak(word: string, result: WordLookup | undefined, sourceLanguage?: string) {
    const language = sourceLanguage || settings.sourceLanguage || 'en';
    cancelWord = speakPronunciation(word, result, language, settings, {
      onError: () => setStatus('Audio unavailable.'),
    });
  }

  function renderLookup(details: any, entry: any, result = lookupCache.get(lookupKey(entry))) {
    details.replaceChildren();
    if (!result) {
      details.textContent = ui('Looking up…');
      return;
    }
    if (result.error) {
      const error = document.createElement('p');
      error.textContent = result.error;
      details.append(error);
    }
    if (result.translation) {
      const translated = document.createElement('p');
      translated.className = 'translation';
      translated.textContent = result.translation;
      details.append(translated);
      for (const [label, items] of senseGroups(result.senses ?? [])) {
        const group = document.createElement('p');
        group.className = 'sense';
        const tag = document.createElement('b');
        tag.textContent = label;
        const text = document.createElement('span');
        text.textContent = items.map((s) => s.text).join('; ');
        group.append(tag, text);
        details.append(group);
      }
    }
    const pronunciation = document.createElement('div');
    pronunciation.className = 'pronunciation';
    const variant = selectPronunciation(result.pronunciations, settings.pronunciationAccent === 'UK' ? 'UK' : 'US');
    const ipa = formatPhonetic(variant?.phonetic || result.phonetic);
    {
      const label = document.createElement('span');
      label.textContent = `${variant?.accent ? variant.accent + '  ' : ''}${ipa}`;
      const audio = document.createElement('button');
      audio.type = 'button';
      audio.innerHTML = `${lucideIcon('play')}<span>${ui('Listen')}</span>`;
      audio.setAttribute(
        'aria-label',
        t(resolveUiLanguage(settings.uiLanguage), 'pronunciationFor', { word: entry.word }),
      );
      audio.addEventListener('click', () => speak(entry.word, result, entry.sourceLanguage));
      pronunciation.append(label, audio);
      details.append(pronunciation);
    }
    if (result.lemma && result.lemma.toLocaleLowerCase() !== entry.word.toLocaleLowerCase()) {
      const lemmaRow = document.createElement('p');
      lemmaRow.className = 'sense';
      const b = document.createElement('b');
      b.textContent = ui('base');
      const s = document.createElement('span');
      s.textContent = result.lemma;
      lemmaRow.append(b, s);
      details.append(lemmaRow);
    }
    for (const definition of (result.definitions || []).slice(0, 3)) {
      const row = document.createElement('p');
      row.className = 'sense';
      const part = document.createElement('b');
      part.textContent =
        ({ noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.' } as Record<string, string>)[
          definition.partOfSpeech
        ] ||
        definition.partOfSpeech ||
        '·';
      const meaning = document.createElement('span');
      meaning.textContent = definition.definition;
      row.append(part, meaning);
      details.append(row);
    }
    if (!result.error && !result.translation && !(result.definitions || []).length) {
      const empty = document.createElement('p');
      empty.textContent = ui('No definition available.');
      details.append(empty);
    }
  }

  async function expandWord(expandBtn: any, details: any, entry: any) {
    details.hidden = !details.hidden;
    expandBtn.setAttribute('aria-expanded', String(!details.hidden));
    if (details.hidden) return;
    const wordKey = lookupKey(entry);
    const requestOwner = wordsOwnerId;
    if (!lookupCache.has(wordKey)) {
      renderLookup(details, entry);
      try {
        const result = await lookupEntry(entry);
        if (disposed || wordsOwnerId !== requestOwner || wordKey !== lookupKey(entry) || !details.isConnected) return;
        lookupCache.set(wordKey, result);
        if (!details.hidden) renderLookup(details, entry, result);
        return;
      } catch (error) {
        if (disposed || wordsOwnerId !== requestOwner || wordKey !== lookupKey(entry) || !details.isConnected) return;
        if (!details.hidden) renderLookup(details, entry, { error: errorMessage(error) });
        return;
      }
    }
    if (!details.hidden) renderLookup(details, entry);
  }

  function isWordDue(entry: any) {
    const knownState = knownKeys.has(key(entry.word));
    if (knownState) return false;
    return isReviewDue(entry);
  }

  const editorDrafts = new Map<string, { meaning: string; context: string }>();
  function wordRow(entry: any, allowSelect = true) {
    const expectedOwnerId = wordsOwnerId;
    const row = document.createElement('li');
    row.className = 'word-card';
    const head = document.createElement('div');
    head.className = 'word-head';

    const expand = document.createElement('button');
    expand.className = 'word-expand';
    expand.type = 'button';
    expand.setAttribute('aria-expanded', 'false');
    expand.setAttribute('aria-label', t(resolveUiLanguage(settings.uiLanguage), 'definitionFor', { word: entry.word }));
    const { word, meaning, context } = savedWordText(entry);
    const srsBadge = document.createElement('span');
    srsBadge.className = `srs-pill srs-${entry.srs?.stage || 'new'}`;
    const stage = entry.srs?.stage;
    const label =
      stage === 'learning' ? 'Learning' : stage === 'review' ? 'Review' : stage === 'mastered' ? 'Mastered' : 'New';
    srsBadge.textContent = ui(label);
    const chevron = document.createElement('span');
    chevron.innerHTML = lucideIcon('chevronDown');
    chevron.setAttribute('aria-hidden', 'true');
    expand.append(word, chevron);

    const details = document.createElement('div');
    details.className = 'word-details';
    details.hidden = true;
    expand.addEventListener('click', () => expandWord(expand, details, entry));

    const known = document.createElement('button');
    known.type = 'button';
    known.className = 'icon-button';
    const knownState = knownKeys.has(key(entry.word));
    known.classList.toggle('known', knownState);
    known.innerHTML = lucideIcon(knownState ? 'squareCheck' : 'square');
    known.title = ui(knownState ? 'Known word' : 'Mark as known');
    known.setAttribute(
      'aria-label',
      t(resolveUiLanguage(settings.uiLanguage), knownState ? 'unmarkKnownFor' : 'markKnownFor', { word: entry.word }),
    );
    known.addEventListener('click', async () => {
      const next = new Set((settings.knownWords || []).map(key));
      if (next.has(key(entry.word))) next.delete(key(entry.word));
      else next.add(key(entry.word));
      await saveSettings({ knownWords: [...next].slice(0, 500) });
      renderWords();
    });

    const { menu, save } = wordActions(entry, false);
    const listen = document.createElement('button');
    listen.type = 'button';
    listen.className = 'icon-button listen-button';
    listen.innerHTML = lucideIcon('volume2');
    listen.setAttribute(
      'aria-label',
      t(resolveUiLanguage(settings.uiLanguage), 'pronunciationFor', { word: entry.word }),
    );
    listen.onclick = () => speak(entry.word, lookupCache.get(lookupKey(entry)), entry.sourceLanguage);
    if (selectingWords && allowSelect && filters.scope !== 'page') {
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = selectedWords.has(vocabularyIdentity(entry));
      checkbox.setAttribute('aria-label', `${ui('Select word')}: ${entry.word}`);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selectedWords.add(vocabularyIdentity(entry));
        else selectedWords.delete(vocabularyIdentity(entry));
        renderBatchBar();
      });
      head.append(checkbox);
    }
    head.append(expand, listen, known, save, menu);
    row.append(head);
    const info = document.createElement('div');
    info.className = 'word-info';
    info.append(srsBadge);
    if (isWordDue(entry)) {
      const due = document.createElement('span');
      due.className = 'srs-pill due';
      due.textContent = ui('Due');
      info.append(due);
    }
    if (currentDeck === 'all') {
      const deck = document.createElement('span');
      deck.textContent = deckOf(entry);
      info.append(deck);
    }
    row.append(info);

    if (meaning) row.append(meaning);
    if (context) row.append(context);
    row.append(details);
    return row;
  }

  function wordActions(entry: any, inPractice: boolean) {
    const expectedOwnerId = wordsOwnerId;
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'icon-button saved';
    save.innerHTML = lucideIcon('heart');
    save.title = ui('Remove saved word');
    save.setAttribute(
      'aria-label',
      t(resolveUiLanguage(settings.uiLanguage), 'removeFromVocabulary', { word: entry.word }),
    );
    save.addEventListener('click', async () => {
      save.disabled = true;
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
          expectedOwnerId,
        });
        undoNotices.refresh();
        await loadWords();
      } catch (error) {
        setStatus(errorMessage(error));
        save.disabled = false;
      }
    });

    const menu = document.createElement('details');
    menu.className = 'row-menu';
    const summary = document.createElement('summary');
    summary.innerHTML = lucideIcon('ellipsisVertical');
    summary.setAttribute('aria-label', t(resolveUiLanguage(settings.uiLanguage), 'moreActions', { word: entry.word }));
    const menuContent = document.createElement('div');
    menuContent.className = 'row-menu-content';

    const moveLabel = document.createElement('label');
    moveLabel.textContent = ui('Move to deck');
    const move = document.createElement('select');
    move.setAttribute('aria-label', t(resolveUiLanguage(settings.uiLanguage), 'moveWord', { word: entry.word }));
    // Deck discovery scans the library. Only build options for the menu being used.
    menu.addEventListener('toggle', () => {
      if (!menu.open) return;
      move.replaceChildren(
        ...libraryDecks().map((deck) => new Option(deck, `deck:${deck}`)),
        ...(inPractice ? [] : [new Option(ui('+ Create new deck…'), '__new__')]),
      );
      move.value = `deck:${deckOf(entry)}`;
    });
    move.addEventListener('change', async () => {
      if (move.value === '__new__') {
        move.value = `deck:${deckOf(entry)}`;
        wordToMoveAfterCreate = { entry, ownerId: expectedOwnerId };
        deckAction = 'create';
        $('#deck-name').value = '';
        shelfTools.open = true;
        $('#deck-form').hidden = false;
        $('#deck-name').focus();
        menu.open = false;
        return;
      }
      try {
        await send({
          type: 'move-word',
          id: entry.id,
          word: entry.word,
          deck: move.value.slice('deck:'.length),
          sourceLanguage: entry.sourceLanguage || 'en',
          targetLanguage: entry.targetLanguage,
          lemma: entry.lemma || entry.word,
          partOfSpeech: entry.partOfSpeech || 'unknown',
          queueMutationId: entry.queueMutationId,
          expectedOwnerId,
        });
        entry.deck = move.value.slice('deck:'.length);
        menu.open = false;
        await loadWords();
      } catch (error) {
        setStatus(errorMessage(error));
        move.value = `deck:${deckOf(entry)}`;
      }
    });
    moveLabel.append(move);

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = ui('Copy word');
    copy.addEventListener('click', async () => {
      menu.open = false;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(entry.word);
        setStatus('Copied.');
      } catch {
        setStatus('Copy failed. Check clipboard permissions.');
      }
    });
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = ui('Edit word & context');
    const form = document.createElement('form');
    form.hidden = true;
    const meaning = document.createElement('input');
    meaning.value = entry.translation || '';
    meaning.maxLength = 500;
    meaning.placeholder = ui('Meaning');
    meaning.setAttribute('aria-label', t(resolveUiLanguage(settings.uiLanguage), 'meaningFor', { word: entry.word }));
    const context = document.createElement('textarea');
    context.value = entry.context || '';
    context.maxLength = 2000;
    context.placeholder = ui('Example sentence');
    context.setAttribute('aria-label', t(resolveUiLanguage(settings.uiLanguage), 'contextFor', { word: entry.word }));
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = ui('Save changes');
    const draftKey = vocabularyIdentity(entry);
    const draft = editorDrafts.get(draftKey);
    if (draft) {
      meaning.value = draft.meaning;
      context.value = draft.context;
      form.hidden = false;
      menu.open = true;
    }
    form.oninput = () => editorDrafts.set(draftKey, { meaning: meaning.value, context: context.value });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = ui('Cancel');
    cancel.onclick = () => {
      editorDrafts.delete(draftKey);
      form.hidden = true;
      meaning.value = entry.translation || '';
      context.value = entry.context || '';
      edit.focus();
    };
    const meaningLabel = document.createElement('label');
    meaningLabel.append(ui('Meaning'), meaning);
    const contextLabel = document.createElement('label');
    contextLabel.append(ui('Example sentence'), context);
    form.append(meaningLabel, contextLabel, submit, cancel);
    menu.onkeydown = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        menu.open = false;
        summary.focus();
      }
    };

    edit.addEventListener('click', () => {
      form.hidden = !form.hidden;
      if (!form.hidden) meaning.focus();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const result = await send({
          type: 'update-word',
          id: entry.id,
          word: entry.word,
          context: context.value,
          translation: meaning.value,
          sourceLanguage: entry.sourceLanguage || 'en',
          targetLanguage: entry.targetLanguage,
          lemma: entry.lemma || entry.word,
          partOfSpeech: entry.partOfSpeech || 'unknown',
          queueMutationId: entry.queueMutationId,
          expectedOwnerId,
        });
        if (expectedOwnerId !== wordsOwnerId) return;
        editorDrafts.delete(draftKey);
        await loadWords();
        if (inPractice) document.querySelector<HTMLElement>('#practice-actions summary')?.focus();
        if (result.pending) setStatus('Saved locally; sync pending.');
      } catch (error) {
        setStatus(errorMessage(error));
        submit.disabled = false;
      }
    });
    menuContent.append(moveLabel, edit, form, copy);

    if (entry.url && /^https?:\/\//i.test(entry.url)) {
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = ui('Open source page');
      open.addEventListener('click', () => chrome.tabs.create({ url: entry.url }));
      menuContent.append(open);
    }
    menu.append(summary, menuContent);
    return { menu, save };
  }
  function updateEmptyBox(container: any, titleText: any, hintText: any) {
    if (!container) return;
    const titleEl = container.querySelector('.empty-title');
    const hintEl = container.querySelector('.empty-hint');
    if (titleEl && hintEl) {
      titleEl.textContent = ui(titleText);
      hintEl.textContent = ui(hintText);
    } else {
      container.textContent = ui(titleText);
    }
  }

  function renderBatchBar() {
    const toggle = $('#toggle-word-selection');
    toggle.textContent = ui(selectingWords ? 'Cancel' : 'Select multiple');
    toggle.setAttribute('aria-pressed', String(selectingWords));
    const bar = $('#batch-action-bar');
    bar.hidden = !selectingWords;
    toggle.disabled = batchBusy;
    const filtered = $('#practice-filtered');
    filtered.hidden = selectingWords || (!filters.search.trim() && filters.scope !== 'due');
    $('#clear-search').hidden = !filters.search;
    for (const selected of [false, true]) {
      if (selected ? !selectingWords : filtered.hidden) continue;
      const action = selected ? $('#practice-selected') : filtered;
      const count = planPractice(words, settings.knownWords, subsetPlan(selected)).queue.length;
      action.textContent = ui(selected ? 'Practice selected' : 'Practice results') + ' · ' + count;
      action.disabled = batchBusy || !count || practice.busy();
    }
    if (!selectingWords) return;
    const visibleSelectedCount = getVisibleLibraryWords().filter((entry) =>
      selectedWords.has(vocabularyIdentity(entry)),
    ).length;
    $('#batch-selection-count').textContent = `${ui('Selected')}: ${visibleSelectedCount}`;
    const target = $('#batch-target-deck');
    const previous = target.value;
    target.replaceChildren(...libraryDecks().map((deck) => new Option(deck, deck)));
    if (libraryDecks().includes(previous)) target.value = previous;
    $('#batch-move').disabled = batchBusy || !visibleSelectedCount;
    $('#batch-delete').disabled = batchBusy || !visibleSelectedCount;
  }

  function getVisibleLibraryWords() {
    return words.filter(
      (entry) =>
        (currentDeck === 'all' || deckOf(entry) === currentDeck) &&
        (filters.scope !== 'due' || isWordDue(entry)) &&
        matchesSavedWordQuery(entry, filters.search),
    );
  }

  function updatePracticeStart() {
    const stats = planPractice(words, settings.knownWords, { deck: currentDeck, scope: 'auto' });
    const practiceCount = stats.queue.length;
    $('#practice-start').hidden = !practiceCount && !practice.inProgress();
    const vi = settings.uiLanguage === 'vi';
    const deck = practice.currentPlan().deck;
    $('#practice-start-label').textContent = practice.inProgress()
      ? (vi ? 'Tiếp tục' : 'Resume') + ' · ' + (deck === 'all' ? ui('All decks') : deck)
      : (stats.extra ? ui('Extra practice') : vi ? 'Luyện tập' : 'Practice') +
        ' · ' +
        practiceCount +
        (vi ? ' thẻ' : practiceCount === 1 ? ' card' : ' cards');
  }

  function renderWords() {
    if (disposed) return;
    knownKeys = new Set((settings.knownWords || []).map(key));
    renderDecks();
    $('#total-count').textContent = String(words.length);
    const inDeck = words.filter((entry) => currentDeck === 'all' || deckOf(entry) === currentDeck);
    const dueWords = inDeck.filter(isWordDue);
    updatePracticeStart();
    if (section === 'practice') configurePractice(picker.value || practice.currentPlan().deck);
    filters = {
      ...filters,
      language: resolveUiLanguage(settings.uiLanguage),
      counts: { ...filters.counts, library: inDeck.length, due: dueWords.length },
    };
    renderLibraryResults();
    renderPageWords();
  }

  function renderLibraryResults() {
    renderBatchBar();
    const visible = getVisibleLibraryWords();
    $('#all-words').replaceChildren(...visible.slice(0, visibleWordLimit).map((entry) => wordRow(entry)));
    $('#more-words').hidden = visible.length <= visibleWordLimit;
    filters = {
      ...filters,
      empty: { ...libraryEmptyMessage(filters.counts.due), hidden: visible.length > 0 },
    };
  }

  function libraryEmptyMessage(dueCount: number) {
    if (wordLoadState === 'loading') {
      return { title: 'Loading saved words…' };
    }
    if (words.length === 0) {
      return wordLoadState === 'error'
        ? { title: 'Saved words could not load.' }
        : { title: 'No saved words yet.', hint: 'Select a word on a webpage, then choose Save.' };
    }
    if (filters.scope === 'due' && dueCount === 0) {
      return { title: 'All caught up!', hint: 'You have reviewed all due words in this deck.' };
    }
    if (key(filters.search.trim())) {
      return { title: 'No matches.', hint: 'Try another search keyword.' };
    }
    return { title: 'No words in this deck.', hint: 'Move words here using the ⋮ menu on any word.' };
  }

  function renderPageWords() {
    if (disposed) return;
    const inDeck = words.filter((entry) => currentDeck === 'all' || deckOf(entry) === currentDeck);
    const pageSet = new Set(pageWords.map(key));
    const onPage = inDeck.filter((entry) => pageSet.has(key(entry.word)));
    $('#page-words').replaceChildren(...onPage.map((entry) => wordRow(entry, false)));
    const empty = $('#page-empty');
    empty.hidden = onPage.length > 0;
    if (pageState === 'loading') updateEmptyBox(empty, 'Scanning this page…', '');
    else if (pageState === 'unsupported')
      updateEmptyBox(empty, 'Open a website in the current tab, then try again.', '');
    else if (pageState === 'error')
      updateEmptyBox(empty, 'Page scan unavailable.', 'Reload the webpage, then choose Rescan page.');
    else updateEmptyBox(empty, 'No saved words on this page', 'Select a word on a webpage, then choose Save.');
    filters = { ...filters, counts: { ...filters.counts, page: onPage.length } };
    onFilters(filters);
  }

  async function loadWords() {
    if (disposed) return;
    const version = ++wordsRequestVersion;
    retryLibrary.hidden = true;
    if (wordLoadState === 'error') {
      wordLoadState = words.length ? 'ready' : 'loading';
      setStatus('Loading saved words…');
      renderWords();
    }
    try {
      const result = await requestSavedWords();
      if (version !== wordsRequestVersion) return;
      wordsOwnerId = typeof result.ownerId === 'string' ? result.ownerId : null;
      wordLoadState = 'ready';
      rejectedCount = Number(result.rejectedCount) || 0;
      if (inspectSync) inspectSync.hidden = !rejectedCount;
      $('#account-errors').hidden = !rejectedCount;
      words = Array.isArray(result.words) ? result.words : [];
      if (Array.isArray(result.decks)) {
        settings.vocabularyDecks = [...new Set([...settings.vocabularyDecks, ...result.decks])];
        await writePreferencePatch({ vocabularyDecks: settings.vocabularyDecks });
      }
      if (version !== wordsRequestVersion) return;
      if (result.authExpired) setStatus('Session expired. Sign in again.');
      else if (rejectedCount) {
        setStatus(t(resolveUiLanguage(settings.uiLanguage), 'rejectedItems', { count: rejectedCount }));
        showingRejectedStatus = true;
      } else if (wordsOwnerId && result.online === false) setStatus('Offline. Changes will sync later.');
      else if (typeof result.error === 'string') setStatus(result.error);
      else setStatus();
      retryLibrary.hidden = !result.error && !(wordsOwnerId && result.online === false);
      renderWords();
      practice.reconcile();
      practice.refreshEmptySession();
    } catch (error) {
      if (version !== wordsRequestVersion) return;
      wordLoadState = 'error';
      setStatus(words.length ? 'Saved words could not load.' : '');
      retryLibrary.hidden = false;
      renderWords();
      practice.refreshEmptySession();
    }
  }

  async function refreshPageWords() {
    if (disposed) return;
    const version = ++pageRequestVersion;
    pageState = 'loading';
    pageWords = [];
    renderPageWords();
    renderSettings();
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (version !== pageRequestVersion) return;
      activeTab = tab || null;
      if (!tab?.id || !/^https?:\/\//i.test(tab.url || '')) {
        pageState = 'unsupported';
      } else {
        const result = await requestTabMessage(tab.id, { type: 'get-page-vocabulary' });
        if (version !== pageRequestVersion) return;
        pageWords = Array.isArray(result?.words) ? result.words : [];
        pageState = Array.isArray(result?.words) ? 'ready' : 'error';
      }
    } catch {
      if (version !== pageRequestVersion) return;
      pageState = 'error';
    }
    renderPageWords();
    renderSettings();
  }

  $('#deck-select').addEventListener('change', async (event) => {
    selectedWords.clear();
    visibleWordLimit = LIBRARY_INCREMENT;
    currentDeck = (event.target as HTMLInputElement).value;
    renderWords();
  });
  $('#toggle-word-selection').addEventListener('click', () => {
    selectingWords = !selectingWords;
    selectedWords.clear();
    renderWords();
  });
  async function runBatch(action: 'move' | 'delete') {
    if (batchBusy || !selectedWords.size) return;
    const selected = getVisibleLibraryWords().filter((entry) => selectedWords.has(vocabularyIdentity(entry)));
    if (!selected.length) return;
    const owner = wordsOwnerId;
    if (action === 'delete' && !(await confirmDeletion(ui('Delete'), ui('Delete selected words?')))) return;
    if (owner !== wordsOwnerId || batchBusy) return;
    const target = $('#batch-target-deck').value;
    batchBusy = true;
    renderBatchBar();
    let failure = '';
    try {
      for (const entry of selected) {
        if (action === 'move') {
          await send({
            type: 'move-word',
            id: entry.id,
            word: entry.word,
            deck: target,
            sourceLanguage: entry.sourceLanguage || 'en',
            targetLanguage: entry.targetLanguage,
            lemma: entry.lemma || entry.word,
            partOfSpeech: entry.partOfSpeech || 'unknown',
            queueMutationId: entry.queueMutationId,
            expectedOwnerId: owner,
          });
        } else {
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
            expectedOwnerId: owner,
          });
          undoNotices.refresh();
        }
        selectedWords.delete(vocabularyIdentity(entry));
      }
    } catch (error) {
      failure = errorMessage(error);
    } finally {
      batchBusy = false;
      await loadWords();
      if (failure) setStatus(`${failure} — ${selectedWords.size} ${ui('words not processed')}`);
    }
  }
  $('#batch-move').addEventListener('click', () => {
    void runBatch('move');
  });
  $('#batch-delete').addEventListener('click', () => {
    void runBatch('delete');
  });
  function setSearch(search: string) {
    filters = { ...filters, search };
    visibleWordLimit = LIBRARY_INCREMENT;
    renderLibraryResults();
    onFilters(filters);
  }
  $('#more-words').addEventListener('click', () => {
    const visible = getVisibleLibraryWords();
    const appended = visible
      .slice(visibleWordLimit, visibleWordLimit + LIBRARY_INCREMENT)
      .map((entry) => wordRow(entry));
    $('#all-words').append(...appended);
    visibleWordLimit += LIBRARY_INCREMENT;
    $('#more-words').hidden = visible.length <= visibleWordLimit;
    appended[0]?.querySelector('button')?.focus();
  });
  $('#refresh-page').addEventListener('click', refreshPageWords);
  $('#new-deck').addEventListener('click', () => {
    wordToMoveAfterCreate = null;
    deckAction = 'create';
    $('#deck-name').value = '';
    $('#deck-form').hidden = false;
    $('#deck-name').focus();
  });
  $('#rename-deck').addEventListener('click', () => {
    wordToMoveAfterCreate = null;
    deckAction = 'rename';
    $('#deck-name').value = currentDeck;
    $('#deck-form').hidden = false;
    $('#deck-name').focus();
  });
  $('#cancel-deck').addEventListener('click', () => {
    wordToMoveAfterCreate = null;
    $('#deck-form').hidden = true;
  });
  $('#deck-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('#deck-name').value.trim().normalize('NFC');
    if (!name || name.length > 60 || (libraryDecks().some((deck) => key(deck) === key(name)) && name !== currentDeck)) {
      setStatus('Use a unique name, up to 60 characters.');
      return;
    }
    try {
      if (wordToMoveAfterCreate) {
        const pendingMove = wordToMoveAfterCreate;
        const entry = pendingMove.entry;
        const creation = await send({ type: 'create-deck', deck: name, expectedOwnerId: pendingMove.ownerId });
        await send({
          type: 'move-word',
          id: entry.id,
          word: entry.word,
          deck: name,
          sourceLanguage: entry.sourceLanguage || 'en',
          targetLanguage: entry.targetLanguage,
          lemma: entry.lemma || entry.word,
          partOfSpeech: entry.partOfSpeech || 'unknown',
          queueMutationId: entry.queueMutationId,
          expectedOwnerId: pendingMove.ownerId,
        });
        const decks = collectDecks([...(settings.vocabularyDecks || []), name], words);
        await saveSettings({ vocabularyDecks: decks }, Boolean(creation?.pending));
        wordToMoveAfterCreate = null;
        $('#deck-form').hidden = true;
        await loadWords();
        return;
      }
      if (deckAction === 'rename') {
        await send({ type: 'rename-deck', deck: currentDeck, newName: name });
        settings.vocabularyDecks = settings.vocabularyDecks.filter((deck) => deck !== currentDeck);
      }
      const creation = deckAction === 'create' ? await send({ type: 'create-deck', deck: name }) : null;
      const decks = [...new Set([...(settings.vocabularyDecks || []), name])];
      const renameDefault = deckAction === 'rename' && currentDeck === settings.activeDeck;
      currentDeck = name;
      selectedWords.clear();
      await saveSettings(
        { vocabularyDecks: decks, ...(renameDefault ? { activeDeck: name } : {}) },
        Boolean(creation?.pending),
      );
      $('#deck-form').hidden = true;
      await loadWords();
    } catch (error) {
      setStatus(errorMessage(error));
    }
  });
  $('#delete-deck').addEventListener('click', async () => {
    const name = currentDeck;
    if (
      !(await confirmDeletion(
        ui('Delete Deck'),
        t(resolveUiLanguage(settings.uiLanguage), 'deleteDeckPrompt', { deck: name }),
      ))
    )
      return;
    try {
      await send({ type: 'delete-deck', deck: name });
      currentDeck = 'all';
      selectedWords.clear();
      await saveSettings(
        {
          vocabularyDecks: settings.vocabularyDecks.filter((deck) => deck !== name),
          ...(settings.activeDeck === name ? { activeDeck: 'My words' } : {}),
        },
        false,
      );
      await loadWords();
    } catch (error) {
      setStatus(errorMessage(error));
    }
  });
  $('#site-toggle').addEventListener('change', async (event) => {
    const domain = normalizeDomain(activeTab?.url || '');
    if (!domain) return;
    const mode = settings.siteMode === 'whitelist' ? 'whitelist' : 'blacklist';
    await updateRule(
      mode,
      domain,
      mode === 'whitelist' ? (event.target as HTMLInputElement).checked : !(event.target as HTMLInputElement).checked,
    );
  });
  $('#new-words-enabled').addEventListener('change', (event) =>
    saveSettings({ newWordsEnabled: (event.target as HTMLInputElement).checked }),
  );
  const panelTx = $('#panel-translation-engine');
  if (panelTx) {
    panelTx.addEventListener('change', (event) =>
      saveSettings({ translationEngine: (event.target as HTMLInputElement).value }),
    );
  }
  const panelCap = $('#panel-caption-engine');
  if (panelCap) {
    panelCap.addEventListener('change', (event) =>
      saveSettings({ captionEngine: (event.target as HTMLInputElement).value }),
    );
  }
  const panelSubMode = $('#panel-subtitle-mode');
  if (panelSubMode) {
    panelSubMode.addEventListener('change', () => {
      if (panelSubMode.value !== 'multilingual') void saveSettings({ subtitleMode: panelSubMode.value });
    });
  }
  const panelSubSpeed = $('#panel-subtitle-speed');
  if (panelSubSpeed) {
    panelSubSpeed.addEventListener('change', (event) =>
      saveSettings({ subtitleSpeed: Number((event.target as HTMLInputElement).value) || 1.0 }),
    );
  }
  panelSecondary?.addEventListener('change', () => {
    const value = panelSecondary.value;
    if (settings.subtitleMode === 'multilingual' && isAvailableSecondaryLanguage(value)) {
      void saveSettings({ subtitleSecondaryLanguage: value });
    }
  });
  document
    .querySelectorAll<HTMLElement>('input[name="site-mode"]')
    .forEach((input) =>
      input.addEventListener('change', (event) => saveSettings({ siteMode: (event.target as HTMLInputElement).value })),
    );
  document
    .querySelectorAll<HTMLElement>('input[name="highlight-style"]')
    .forEach((input) =>
      input.addEventListener('change', (event) =>
        saveSettings({ highlightStyle: (event.target as HTMLInputElement).value }),
      ),
    );
  $('#highlight-color').addEventListener('input', (event) =>
    saveSettings({ highlightColor: (event.target as HTMLInputElement).value }),
  );
  $('#domain-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const domain = normalizeDomain($('#domain-input').value.trim());
    if (!domain) {
      setStatus('Enter a valid website domain.');
      return;
    }
    await updateRule(settings.siteMode === 'whitelist' ? 'whitelist' : 'blacklist', domain, true);
    $('#domain-input').value = '';
  });

  const updateAccountStatus = mountAccount(() => resolveUiLanguage(settings.uiLanguage), loadWords, lifetime.signal);
  const shelfTools = document.querySelector<HTMLDetailsElement>('#shelf-tools')!;
  const reading = document.querySelector<HTMLDetailsElement>('#reading-history')!;
  for (const details of [shelfTools, reading, setup]) {
    details.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || event.isComposing || !details.open) return;
        event.preventDefault();
        event.stopPropagation();
        details.open = false;
        details.querySelector('summary')?.focus();
      },
      { signal: lifetime.signal },
    );
  }
  const refreshReading = mountReadingHistory(reading, () => resolveUiLanguage(settings.uiLanguage), lifetime.signal);
  $('#open-reading').addEventListener('click', () => {
    activateTab('vocabulary');
    shelfTools.open = true;
    reading.open = true;
    reading.querySelector('summary')?.focus();
  });
  $('#open-sentences').addEventListener(
    'click',
    () =>
      void chrome.tabs
        .create({ url: API_BASE_URL + '/learning/vocab?tab=sentences' })
        .catch((error) => setStatus(errorMessage(error))),
  );
  $('#open-lookup').addEventListener('click', async () => {
    try {
      if (!chrome.action?.openPopup) throw new Error();
      await chrome.action.openPopup();
    } catch {
      await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html') });
    }
  });
  void listenForDestination((destination) => {
    if (destination === 'settings') {
      activateTab('settings');
      showSettingsSubview();
      $('#tab-btn-settings').focus();
    } else {
      activateTab('vocabulary');
      openLibrary();
    }
  }, lifetime.signal).catch((error) => setStatus(errorMessage(error)));
  void updateAccountStatus();

  const onTabUpdated = (tabId: number, change: { status?: string }) => {
    if (tabId === activeTab?.id && change.status === 'complete') refreshPageWords();
  };
  chrome.tabs.onActivated.addListener(refreshPageWords);
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  const unsubscribeStorage = onStorageChanged((changes, area) => {
    if (area === 'sync') {
      if (changes.siteRules || changes.siteMode) lookupCache.clear();
      settings = { ...settings, ...changedPreferences(changes) };
      if (changes.uiLanguage) {
        localize(settings.uiLanguage);
        undoNotices.refreshLabels();
        storageWarning.render();
        if (showingRejectedStatus && rejectedCount) {
          setStatus(t(settings.uiLanguage, 'rejectedItems', { count: rejectedCount }));
          showingRejectedStatus = true;
        }
        practice.localize();
        refreshReading();
        void updateAccountStatus();
      }
      renderSettings();
      renderWords();
      if (changes.siteRules || changes.siteMode || changes.newWordsEnabled) refreshPageWords();
    }
    if (area === 'local') void storageWarning.refresh();
    if (area === 'local' && (changes.savedWords || changes.session || changes.wordSrsMap)) {
      const previousOwner = isRecord(changes.session?.oldValue) ? changes.session.oldValue.userId : undefined;
      const currentOwner = isRecord(changes.session?.newValue) ? changes.session.newValue.userId : undefined;
      if (changes.session && previousOwner !== currentOwner) {
        cancelWord?.();
        preferenceRequest++;
        scrollPositions.clear();
        filters = { ...initialVocabularyFilters, language: resolveUiLanguage(settings.uiLanguage) };
        selectingWords = false;
        reading.open = false;
        refreshReading();
        $('#settings-feedback').hidden = true;
        $('#account-errors').hidden = true;
        $('#deck-form').hidden = true;
        $('#deck-name').value = '';
        void updateAccountStatus(true);
        wordsRequestVersion++;
        wordLoadState = 'loading';
        words = [];
        selectedWords.clear();
        wordToMoveAfterCreate = null;
        wordsOwnerId = null;
        currentDeck = 'all';
        if (switchDialog.open) switchDialog.close('cancel');
        editorDrafts.clear();
        scope.value = 'auto';
        size.value = '';
        limit.value = '10';
        setup.open = false;
        practice.reset();
        renderWords();
        rejectedOwnerGeneration++;
        clearRejectedView();
        if (rejectedDialog?.open) rejectedDialog.close();
        if (inspectSync) inspectSync.hidden = true;
        lookupCache.clear();
      }
      loadWords();
      if (changes.session) void updateAccountStatus();
    }
  });

  (async () => {
    settings = await readPreferences();
    if (disposed) return;
    const language = resolveUiLanguage(settings.uiLanguage);
    localize(language);
    filters = { ...filters, language };
    onFilters(filters);
    storageWarning.render();
    renderSettings();
    void updateAccountStatus();
    await loadWords();
    await refreshPageWords();
  })();

  return {
    selectScope,
    setSearch,
    saveVoiceSettings(patch: Partial<VoicePreferences>) {
      void saveSettings(patch);
    },
    dispose() {
      cancelWord?.();
      lifetime.abort();
      disposed = true;
      wordsRequestVersion++;
      pageRequestVersion++;
      bentoOpenLibrary?.removeEventListener('click', openLibrary);
      chrome.tabs.onActivated.removeListener(refreshPageWords);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
      unsubscribeStorage();
      previewThemeObserver.disconnect();
      for (const media of previewMedia) media.removeEventListener('change', refreshPreviewContrast);
      practice.dispose();
      undoNotices.dispose();
    },
  };
}
