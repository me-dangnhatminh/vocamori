import { applyHighlightAppearance } from '../../features/highlighting/mark';
import { lucideIcon, renderLucideIcons } from '../icons';
import { speakPronunciation } from '../../features/dictionary/pronunciation';
import { requestRuntimeMessage, requestTabMessage } from '../../platform/messaging';
import { requestSavedWords } from '../../features/vocabulary/client';
import { onStorageChanged } from '../../platform/storage';
import { changedPreferences, readPreferences, writePreferencePatch } from '../../features/preferences/client';
import type { ReactNode } from 'react';
import { selectSidePanelPracticeQueue } from '../../features/practice/queue';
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
  type DataRecord,
  resolveUiLanguage,
  translateFixedUi,
  t,
} from '@vocamori/shared';

const LIBRARY_INCREMENT = 50;

export function mountVocabulary({
  onFilters,
  onStage,
  requestSearchFocus,
}: {
  onFilters: (filters: VocabularyFilters) => void;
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
  const lookupCache = new Map<string, WordLookup>();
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

  const railTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.rail-button'));
  function activateTab(tabName?: string) {
    railTabs.forEach((item) => {
      const active = item.dataset.tab === tabName;
      item.classList.toggle('active', active);
      item.setAttribute('aria-selected', String(active));
      item.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll<HTMLElement>('[data-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.panel !== tabName;
    });
    if (tabName === 'practice') practice.activate();
    if (tabName === 'vocabulary') updatePracticeStart();
    const content = document.querySelector('.panel-content');
    if (content) content.scrollTop = 0;
  }

  function showSettingsSubview(subviewName: string | null | undefined = null, focus = false) {
    const home = $('#settings-home-view');
    const engines = $('#subview-engines');
    const highlights = $('#subview-highlights');
    const access = $('#subview-access');
    if (!home || !highlights || !access) return;
    home.hidden = Boolean(subviewName);
    if (engines) engines.hidden = subviewName !== 'engines';
    highlights.hidden = subviewName !== 'highlights';
    access.hidden = subviewName !== 'access';
    if (subviewName === 'highlights') refreshPreviewContrast();
    if (focus && subviewName) {
      document.querySelector<HTMLButtonElement>(`#subview-${subviewName} [data-back-settings]`)?.focus();
    }
  }

  railTabs.forEach((button) => {
    button.addEventListener('click', (event) => {
      const tab = button.dataset.tab;
      activateTab(tab);
      if (tab === 'settings') showSettingsSubview(null);
      if (!event.detail) document.getElementById(button.getAttribute('aria-controls') || '')?.focus();
    });
  });

  const narrow = matchMedia('(max-width: 520px)');
  const orientTabs = () =>
    document.querySelector('.rail-nav')?.setAttribute('aria-orientation', narrow.matches ? 'horizontal' : 'vertical');
  orientTabs();
  narrow.addEventListener('change', orientTabs);
  $('#practice-start').addEventListener('click', () => {
    if (!practice.inProgress()) practice.reset();
    activateTab('practice');
    $('#practice-tab').focus();
  });
  document.querySelector('.rail-nav')?.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    const current = railTabs.indexOf(document.activeElement as HTMLButtonElement);
    if (current === -1) return;
    const last = railTabs.length - 1;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowUp' || (narrow.matches && event.key === 'ArrowLeft')
            ? (current + last) % railTabs.length
            : event.key === 'ArrowDown' || (narrow.matches && event.key === 'ArrowRight')
              ? (current + 1) % railTabs.length
              : -1;
    if (next === -1) return;
    event.preventDefault();
    const button = railTabs[next];
    activateTab(button?.dataset.tab);
    if (button?.dataset.tab === 'settings') showSettingsSubview(null);
    button?.focus();
  });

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

  const railHighlights = $('#rail-open-highlights');
  if (railHighlights) {
    railHighlights.addEventListener('click', () => {
      activateTab('settings');
      subviewOpener = document.querySelector('[data-open-subview="highlights"]');
      showSettingsSubview('highlights', true);
    });
  }

  const railAccess = $('#rail-open-access');
  if (railAccess) {
    railAccess.addEventListener('click', () => {
      activateTab('settings');
      subviewOpener = document.querySelector('[data-open-subview="access"]');
      showSettingsSubview('access', true);
    });
  }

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

  async function saveSettings(patch: DataRecord, sync = true) {
    try {
      const settingsPatch = await writePreferencePatch(patch);
      settings = { ...settings, ...readPreferenceSettings(settingsPatch) };
      if (sync) await send({ type: 'sync-preferences', patch: settingsPatch });
    } catch (error) {
      setStatus(t(settings.uiLanguage, 'syncPendingError', { error: ui(errorMessage(error)) }));
    }
    renderSettings();
  }

  function renderDecks() {
    const select = $('#deck-select');
    const decks = libraryDecks();
    if (currentDeck !== 'all' && !decks.includes(currentDeck)) {
      currentDeck = 'all';
      practice.invalidate();
      practice.refreshEmptySession();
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

  function speak(word: string, result: any, sourceLanguage?: string) {
    const preferred = settings.pronunciationAccent;
    const language = sourceLanguage || settings.sourceLanguage || 'en';
    speakPronunciation(word, result, language, preferred, () => setStatus('Audio unavailable.'));
  }

  function renderLookup(details: any, entry: any) {
    const result = lookupCache.get(lookupKey(entry));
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
      } catch (error) {
        if (disposed || wordsOwnerId !== requestOwner || wordKey !== lookupKey(entry) || !details.isConnected) return;
        lookupCache.set(wordKey, { error: errorMessage(error) });
      }
    }
    if (!details.hidden) renderLookup(details, entry);
  }

  function isWordDue(entry: any) {
    const knownState = knownKeys.has(key(entry.word));
    if (knownState) return false;
    return isReviewDue(entry);
  }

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
    const word = document.createElement('strong');
    word.textContent = entry.word;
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
        new Option(ui('+ Create new deck…'), '__new__'),
      );
      move.value = `deck:${deckOf(entry)}`;
    });
    move.addEventListener('change', async () => {
      if (move.value === '__new__') {
        move.value = `deck:${deckOf(entry)}`;
        wordToMoveAfterCreate = { entry, ownerId: expectedOwnerId };
        deckAction = 'create';
        $('#deck-name').value = '';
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
    form.append(meaning, context, submit);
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
        await loadWords();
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
    head.append(expand, known, save, menu);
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

    if (entry.translation) {
      const meaning = document.createElement('p');
      meaning.className = 'word-context word-translation';
      meaning.textContent = entry.translation;
      row.append(meaning);
    }

    if (entry.context) {
      const context = document.createElement('p');
      context.className = 'word-context';
      context.textContent = `“${entry.context}”`;
      row.append(context);
    }
    row.append(details);
    return row;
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
    const practiceCount = selectSidePanelPracticeQueue(words, currentDeck, settings.knownWords || []).length;
    $('#practice-start').hidden = !practiceCount && !practice.inProgress();
    const vi = settings.uiLanguage === 'vi';
    $('#practice-start-label').textContent = practice.inProgress()
      ? vi
        ? 'Tiếp tục luyện tập'
        : 'Continue practice'
      : vi
        ? `Luyện tập · ${practiceCount} thẻ`
        : `Practice · ${practiceCount} ${practiceCount === 1 ? 'card' : 'cards'}`;
  }

  function renderWords() {
    if (disposed) return;
    knownKeys = new Set((settings.knownWords || []).map(key));
    renderDecks();
    $('#total-count').textContent = String(words.length);
    const inDeck = words.filter((entry) => currentDeck === 'all' || deckOf(entry) === currentDeck);
    const dueWords = inDeck.filter(isWordDue);
    updatePracticeStart();
    const practiceDuePill = $('#practice-due-pill');
    if (practiceDuePill)
      practiceDuePill.textContent = t(resolveUiLanguage(settings.uiLanguage), 'dueCount', { count: dueWords.length });
    $('#practice-deck').textContent = currentDeck === 'all' ? ui('All decks') : currentDeck;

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
    practice.invalidate();
    renderWords();
    await saveSettings({ activeDeck: currentDeck === 'all' ? 'My words' : currentDeck });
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
        await saveSettings({ vocabularyDecks: decks, activeDeck: name }, Boolean(creation?.pending));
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
      currentDeck = name;
      practice.invalidate();
      await saveSettings({ vocabularyDecks: decks, activeDeck: name }, Boolean(creation?.pending));
      if (!creation?.pending) {
        try {
          await send({ type: 'sync-preferences', patch: { activeDeck: name } });
        } catch {
          setStatus('Deck saved; active deck could not sync.');
        }
      }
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
      practice.invalidate();
      await saveSettings(
        {
          vocabularyDecks: settings.vocabularyDecks.filter((deck) => deck !== name),
          activeDeck: 'My words',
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

  const syncSigninBtn = $('#sync-signin');
  if (syncSigninBtn) {
    syncSigninBtn.addEventListener('click', async () => {
      try {
        if (chrome.action?.openPopup) await chrome.action.openPopup();
        else await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html') });
      } catch {
        await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html') });
      }
    });
  }

  function updateAccountStatus() {
    return send({ type: 'auth-state' })
      .then((result) => {
        const label = $('#sync-status-label');
        if (label) label.textContent = result?.email || ui('Local only');
      })
      .catch(() => {});
  }
  void updateAccountStatus();

  const onTabUpdated = (tabId: number, change: { status?: string }) => {
    if (tabId === activeTab?.id && change.status === 'complete') refreshPageWords();
  };
  chrome.tabs.onActivated.addListener(refreshPageWords);
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  const unsubscribeStorage = onStorageChanged((changes, area) => {
    if (area === 'sync') {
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
        wordsRequestVersion++;
        wordLoadState = 'loading';
        words = [];
        selectedWords.clear();
        wordToMoveAfterCreate = null;
        wordsOwnerId = null;
        currentDeck = 'all';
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
    await loadWords();
    await refreshPageWords();
  })();

  return {
    selectScope,
    setSearch,
    dispose() {
      disposed = true;
      wordsRequestVersion++;
      pageRequestVersion++;
      bentoOpenLibrary?.removeEventListener('click', openLibrary);
      chrome.tabs.onActivated.removeListener(refreshPageWords);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
      unsubscribeStorage();
      previewThemeObserver.disconnect();
      for (const media of previewMedia) media.removeEventListener('change', refreshPreviewContrast);
      narrow.removeEventListener('change', orientTabs);
      practice.dispose();
      undoNotices.dispose();
    },
  };
}
