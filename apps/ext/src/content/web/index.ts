import {
  isSupportedLanguageCode,
  senseFields,
  senseGroups,
  mergeSenses,
  classifySelection,
  readingForms,
  readingSurface,
  DEFAULT_PREFERENCES,
  libraryDecks,
  resolveSaveDeck,
  availablePronunciationAccents,
  formatPhonetic,
  selectPronunciation,
  type EnglishAccent,
  siteAllowed as domainAllowed,
  wordsOnPage as matchingWordsOnPage,
  isRecord,
  resolveUiLanguage,
  t,
  translateFixedUi,
} from '@vocamori/shared';
import { onRuntimeMessage, sendRuntimeMessageWithCallback as sendRuntimeMessage } from '../../platform/messaging';
import { onStorageChanged } from '../../platform/storage';
import {
  changedPreferences,
  readPreferencesWithCallback,
  saveContentPreferences,
} from '../../features/preferences/client';
import { nearbyContext, markContext, readSelection, selectionNavigation, type ReadingSelection } from './selection';
import { passageCard } from './passage-card';
import { pinButton, cardButton, comparisonTools } from './card-tools';
import { placeSelectionCard, type Anchor } from './selection-position';
import { makeDraggableCard } from './drag-card';
import { clearHighlights, discoverCandidates, highlightTree, isInEditableRegion } from './scan';
import type { HighlightKind } from '../../features/highlighting/mark';
import { SELECTION_TRIGGER_SIZE, WEB_BUBBLE_STYLES } from './bubble-styles';
import { isStagedWord, mountUndoNotices } from '../../ui/undo-notices';
import { createReadingAudio } from './reading-audio';
import { readingPair } from './insight';
import { createSelectionExpansion, EXPANSION_CSS } from './expand-selection';
import { createReadingTools } from './learning';
import { abbreviatePartOfSpeech, isSingleWord, wordIcon } from './bubble-helpers';

type MouseRelease = Pick<MouseEvent, 'clientX' | 'clientY'>;

export function startWebContent({
  undoCss = '',
  onDispose,
}: { undoCss?: string; onDispose?: (cleanup: () => void) => void } = {}) {
  if (window.top !== window) return;
  let uiLanguage = resolveUiLanguage(undefined, typeof navigator === 'undefined' ? 'en' : navigator.language);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  let {
    sourceLanguage,
    targetLanguage,
    translationEngine,
    pronunciationAccent,
    voiceEngine,
    speechRate,
    autoTranslateSelection,
    instantWordSelection,
    readingLevel,
    detectReadingSource,
    savedWordHoverTranslation,
    activeDeck,
    newWordsEnabled,
    siteMode,
    siteRules,
    highlightStyle,
    highlightColor,
  } = DEFAULT_PREFERENCES;
  let configuredSource = sourceLanguage,
    configuredTarget = targetLanguage;
  const audio = createReadingAudio(() => ({ pronunciationAccent, voiceEngine, speechRate }));
  const reading = createReadingTools({ language: () => uiLanguage, open: followTerm });
  const expansion = createSelectionExpansion((next) => {
    anchor = next.rect;
    showBubble(next.text, next.context, next.rect, true, true);
    openedSelection = { request: requestId, text: next.text, context: next.context };
  });
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let deckRevision = 0,
    accountRevision = 0;
  let cardOwnerId: string | null | undefined;
  const reloadCardDecks = new WeakMap<HTMLSelectElement, () => void>();
  let knownWords = new Set<string>(),
    pendingSelection: ReadingSelection | null = null;
  let terms: string[] = [],
    candidateTerms: string[] = [],
    requestId = 0,
    hoverRequestId = 0,
    hoveredMark: any = null,
    hoverTipHovered = false,
    scheduled = false;
  let preferencesReady = false;
  let openedSelection: { request: number; text: string; context: string } | undefined;
  let selectionLookupTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const listeners = onDispose ? new AbortController() : null;
  const eventOptions = { signal: listeners?.signal };

  const vocaMoriIconUrl = (() => {
    try {
      return chrome.runtime.getURL('vocamori-app-icon.png');
    } catch {
      return '';
    }
  })();

  const host = document.createElement('div');
  host.id = 'vocamori-web-tools-root';
  host.lang = uiLanguage;
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const shadow = host.attachShadow({ mode: 'open' });
  const syncTheme = () => {
    host.setAttribute('data-theme', document.documentElement?.dataset?.theme || 'system');
  };
  syncTheme();
  const themeObserver = typeof MutationObserver === 'function' ? new MutationObserver(syncTheme) : null;
  themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const style = document.createElement('style');
  style.textContent = WEB_BUBBLE_STYLES + EXPANSION_CSS + undoCss;

  const bubble = document.createElement('section');
  bubble.className = 'bubble';
  bubble.setAttribute('role', 'dialog');
  bubble.tabIndex = -1;
  bubble.setAttribute('aria-label', ui('Translation'));
  bubble.setAttribute('aria-live', 'polite');
  let anchor: Anchor | undefined;
  let captionBox: HTMLElement | undefined;
  function watchCaption(box?: HTMLElement) {
    if (captionBox) measure?.unobserve(captionBox);
    captionBox = box;
    if (box) measure?.observe(box);
  }
  let pinned = false;
  let moved = false;
  let passage: ReturnType<typeof passageCard> | undefined;
  const trail: Array<() => void> = [];
  const pin = (value: boolean) => {
    pinned = value;
  };
  makeDraggableCard(
    bubble,
    () => ({ width: innerWidth, height: innerHeight }),
    () => {
      moved = true;
    },
  );
  const measure =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (bubble.classList.contains('open')) positionBubble();
          if (hoverTip.classList.contains('open') && hoveredMark)
            placeSelectionCard(hoverTip, hoveredMark.getBoundingClientRect());
        })
      : null;

  const refreshWordCard = new WeakMap<object, () => void>();
  const savedButtonRequests = new WeakMap<HTMLButtonElement, number>();
  const hoverTip = document.createElement('aside');
  hoverTip.className = 'hover-tip word-card';
  measure?.observe(bubble);
  measure?.observe(hoverTip);
  hoverTip.setAttribute('aria-live', 'polite');

  const selectionButton = document.createElement('button');
  selectionButton.className = 'selection-trigger';
  selectionButton.type = 'button';
  selectionButton.title = ui('Translate selected text');
  selectionButton.setAttribute('aria-label', ui('Translate selected text'));
  selectionButton.append(createVocaMoriIcon('selection-icon'));
  selectionButton.addEventListener('click', (event) => {
    if (!pendingSelection || !siteAllowed()) return;
    const selected = pendingSelection;
    pendingSelection = null;
    showBubble(selected.text, selected.context, selected.rect, true);
    if (event?.detail === 0) bubble.focus?.();
  });
  const selectionLimit = document.createElement('div');
  selectionLimit.className = 'selection-limit';
  selectionLimit.setAttribute('role', 'status');
  shadow.append(style, bubble, hoverTip, selectionButton, selectionLimit);
  let undoNotices: ReturnType<typeof mountUndoNotices> | undefined;

  hoverTip.addEventListener('pointerenter', () => {
    hoverTipHovered = true;
  });
  hoverTip.addEventListener('pointerleave', () => {
    hoverTipHovered = false;
    if (!isHoverTipBusy()) hideHoverTip();
  });
  hoverTip.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!hoverTipHovered && !isHoverTipBusy()) hideHoverTip();
    }, 0);
  });
  function isHoverTipBusy() {
    return (
      hoverTip.classList.contains('word-detail-open') ||
      Boolean(shadow.activeElement && hoverTip.contains(shadow.activeElement)) ||
      Boolean(hoverTip.querySelector('.word-move-picker, .word-delete-picker'))
    );
  }
  // A browser fullscreen element is in the top layer, above every page z-index.
  // Move the existing shadow host so the card, its handlers and Undo stay together.
  function syncPlayerLayer() {
    const full = document.fullscreenElement;
    const player = full && document.getElementById('vocamori-extension-root')?.closest('#movie_player');
    const parent = full && player && full.contains(player) ? full : document.documentElement;
    if (host.parentElement !== parent) parent.append(host);
    if (bubble.classList.contains('open')) positionBubble();
  }
  syncPlayerLayer();
  document.addEventListener('fullscreenchange', syncPlayerLayer, eventOptions);
  for (const name of ['click', 'dblclick', 'pointerdown', 'mousedown', 'keydown']) {
    host.addEventListener(name, (event) => {
      if (event instanceof KeyboardEvent && event.key === 'Escape') return;
      if (document.fullscreenElement?.contains(host)) event.stopPropagation();
    });
  }

  function syncQueuedSentences() {
    sendRuntimeMessage({ type: 'sync-pending-sentences' });
  }
  window.addEventListener?.('online', syncQueuedSentences, eventOptions);
  syncQueuedSentences();

  readPreferencesWithCallback((settings) => {
    if (disposed) return;
    ({
      sourceLanguage,
      targetLanguage,
      uiLanguage,
      translationEngine,
      pronunciationAccent,
      voiceEngine,
      speechRate,
      autoTranslateSelection,
      instantWordSelection,
      readingLevel,
      detectReadingSource,
      savedWordHoverTranslation,
      activeDeck,
      newWordsEnabled,
      siteMode,
      siteRules,
      highlightStyle,
      highlightColor,
    } = settings);
    configuredSource = sourceLanguage;
    configuredTarget = targetLanguage;
    preferencesReady = true;
    host.lang = uiLanguage;
    bubble.setAttribute('aria-label', ui('Translation'));
    selectionButton.title = ui('Translate selected text');
    selectionButton.setAttribute('aria-label', ui('Translate selected text'));
    knownWords = new Set(settings.knownWords.map((word) => word.toLocaleLowerCase()));
    refreshHighlights();
  });

  const unsubscribeStorage = onStorageChanged((changes, area) => {
    if (area === 'local' && changes.session) {
      accountRevision++;
      deckRevision++;
      hoverRequestId++;
      requestId++;

      const next = changes.session.newValue;
      const old = changes.session.oldValue;
      const owner = isRecord(next) && typeof next.userId === 'string' ? next.userId : null;
      const previousOwner = isRecord(old) && typeof old.userId === 'string' ? old.userId : null;
      cardOwnerId = owner;
      if (owner !== previousOwner) {
        reading.reset();
        activeDeck = DEFAULT_PREFERENCES.activeDeck;
        closeBubble();
      }
      shadow.querySelectorAll('.word-save-status').forEach((status) => {
        status.textContent = '';
      });
      shadow.querySelectorAll('.word-delete-picker').forEach((picker) => picker.remove());
      shadow.querySelectorAll('.word-move-picker').forEach((picker) => picker.remove());
      shadow.querySelectorAll<HTMLSelectElement>('.word-deck-select').forEach((select) => {
        delete select.dataset.savedDeck;
        select.disabled = false;
        select.value = activeDeck;
        reloadCardDecks.get(select)?.();
      });
      shadow
        .querySelectorAll<HTMLButtonElement>('.saved-word-button')
        .forEach((button) => updateSavedButton(button, button.dataset.word || ''));
    }
    if (area === 'sync') {
      const settings = changedPreferences(changes);
      if (settings.uiLanguage) {
        uiLanguage = settings.uiLanguage;
        undoNotices?.refreshLabels();
        host.lang = uiLanguage;
        bubble.setAttribute('aria-label', ui('Translation'));
        selectionButton.title = ui('Translate selected text');
        selectionButton.setAttribute('aria-label', ui('Translate selected text'));
        document.querySelectorAll<HTMLElement>('[data-vocamori-new-word]').forEach((mark) => {
          mark.title = ui('Suggested word · click to look up');
        });
        if (bubble.classList.contains('open')) {
          if (bubble.classList.contains('long') || trail.length) closeBubble();
          else refreshWordCard.get(bubble)?.();
        }
        if (hoverTip.classList.contains('open')) refreshWordCard.get(hoverTip)?.();
      }
      const nextSource = settings.sourceLanguage ?? configuredSource;
      const nextTarget = settings.targetLanguage ?? configuredTarget;
      const nextEngine = settings.translationEngine ?? translationEngine;
      if (
        nextSource !== configuredSource ||
        changes.readingLevel ||
        changes.detectReadingSource ||
        nextTarget !== configuredTarget ||
        nextEngine !== translationEngine ||
        changes.siliconflowModel
      ) {
        closeBubble();
        configuredSource = sourceLanguage = nextSource;
        configuredTarget = targetLanguage = nextTarget;
      }
      readingLevel = settings.readingLevel ?? readingLevel;
      detectReadingSource = settings.detectReadingSource ?? detectReadingSource;
      translationEngine = nextEngine;
      if (changes.targetLanguage) {
        deckRevision++;
        shadow.querySelectorAll('.word-delete-picker, .word-move-picker').forEach((picker) => picker.remove());
        shadow.querySelectorAll<HTMLSelectElement>('.word-deck-select').forEach((select) => {
          delete select.dataset.savedDeck;
          select.value = activeDeck;
        });
        shadow
          .querySelectorAll<HTMLButtonElement>('.saved-word-button')
          .forEach((button) => updateSavedButton(button, button.dataset.word || ''));
      }
      voiceEngine = settings.voiceEngine ?? voiceEngine;
      speechRate = settings.speechRate ?? speechRate;
      pronunciationAccent = settings.pronunciationAccent ?? pronunciationAccent;
      autoTranslateSelection = settings.autoTranslateSelection ?? autoTranslateSelection;
      instantWordSelection = settings.instantWordSelection ?? instantWordSelection;
      if (settings.savedWordHoverTranslation !== undefined) {
        savedWordHoverTranslation = settings.savedWordHoverTranslation;
        if (!savedWordHoverTranslation) hideHoverTip();
      }
      if (changes.activeDeck) {
        deckRevision++;
        shadow.querySelectorAll('.word-move-picker').forEach((picker) => picker.remove());
        activeDeck = settings.activeDeck ?? DEFAULT_PREFERENCES.activeDeck;
        for (const select of shadow.querySelectorAll<HTMLSelectElement>('.word-deck-select')) {
          if (![...select.options].some((option) => option.value === activeDeck)) {
            const option = document.createElement('option');
            option.value = activeDeck;
            option.textContent = activeDeck;
            select.append(option);
          }
          select.value = select.dataset.savedDeck ?? activeDeck;
        }
        shadow
          .querySelectorAll<HTMLButtonElement>('.saved-word-button')
          .forEach((button) => updateSavedButton(button, button.dataset.word || ''));
      }
      newWordsEnabled = settings.newWordsEnabled ?? newWordsEnabled;
      siteMode = settings.siteMode ?? siteMode;
      siteRules = settings.siteRules ?? siteRules;
      if (changes.siteMode || changes.siteRules || changes.instantWordSelection || changes.autoTranslateSelection) {
        reading.reset();
        closeBubble();
      }
      highlightStyle = settings.highlightStyle ?? highlightStyle;
      highlightColor = settings.highlightColor ?? highlightColor;
      if (settings.knownWords) {
        knownWords = new Set(settings.knownWords.map((word) => word.toLocaleLowerCase()));
        for (const button of [
          ...hoverTip.querySelectorAll<HTMLButtonElement>('.known-status'),
          ...bubble.querySelectorAll<HTMLButtonElement>('.known-status'),
        ]) {
          updateKnownButton(button, button.dataset.word || '');
        }
      }
      if (
        ['newWordsEnabled', 'siteMode', 'siteRules', 'highlightStyle', 'highlightColor', 'knownWords'].some(
          (name) => changes[name],
        )
      ) {
        refreshHighlights();
      }
    }
  });

  // A single-page reader can switch articles without unloading the script.
  const article = () => (globalThis.location?.pathname || '') + (globalThis.location?.search || '');
  let currentArticle = article();
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  navigation?.addEventListener(
    'currententrychange',
    () => {
      if (currentArticle === article()) return;
      currentArticle = article();
      reading.reset();
      closeBubble();
      bubble.replaceChildren();
      hoverTip.replaceChildren();
    },
    eventOptions,
  );

  function ensureUndoNotices() {
    undoNotices ??= mountUndoNotices(shadow, ui, () => {
      const account = accountRevision;
      sendRuntimeMessage({ type: 'get-highlight-words' }, (latest) => {
        if (disposed || accountRevision !== account || latest.error) return;
        // A different sense may already keep the same surface term highlighted.
        if (!setTerms(latest.words || [])) refreshVisibleSaveButtons();
      });
    });
    return undoNotices;
  }
  const initialAccount = accountRevision;
  // Recover the original deadline after a reload, without mounting React
  // or reading the queue on ordinary page visits.
  if (
    typeof performance !== 'undefined' &&
    (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload'
  ) {
    sendRuntimeMessage({ type: 'list-pending-undo' }, (response) => {
      if (
        !disposed &&
        initialAccount === accountRevision &&
        Array.isArray(response?.items) &&
        response.items.some(isStagedWord)
      )
        ensureUndoNotices();
    });
  }
  sendRuntimeMessage({ type: 'get-highlight-words' }, (response) => {
    if (!disposed && initialAccount === accountRevision && !response?.error) setTerms(response?.words || []);
  });

  const unsubscribeMessages = onRuntimeMessage((value, _sender, sendResponse) => {
    if (!isRecord(value)) return;
    const message = value as {
      type?: string;
      words?: string[];
      word?: string;
      context?: string;
      rect?: DOMRect;
      sourceLanguage?: string;
      language?: string;
    };
    if (message.type === 'reading-account-changed') {
      accountRevision++;
      deckRevision++;
      cardOwnerId = undefined;
      activeDeck = DEFAULT_PREFERENCES.activeDeck;
      reading.reset();
      closeBubble();
      bubble.replaceChildren();
      hoverTip.replaceChildren();
      undoNotices?.dispose();
      undoNotices = undefined;
      setTerms([]);
      return;
    }
    if (message?.type === 'refresh-highlights') setTerms(message.words || []);
    if (
      message?.type === 'open-word-card' &&
      message.word &&
      (isSingleWord(message.word) || classifySelection(message.word, sourceLanguage) === 'phrase')
    ) {
      // The caption click's mouseup may have queued a page selection check.
      cancelSelectionLookup();
      if (!siteAllowed()) {
        sendResponse({ ok: false });
        return;
      }
      hideHoverTip();
      expansion.clear();
      const pair =
        isSupportedLanguageCode(message.sourceLanguage) && isSupportedLanguageCode(message.language)
          ? { source: message.sourceLanguage, target: message.language }
          : undefined;
      syncPlayerLayer();
      const box = document
        .getElementById?.('vocamori-extension-root')
        ?.shadowRoot?.querySelector<HTMLElement>('.caption');
      showBubble(message.word, message.context || message.word, message.rect, true, false, pair, box ?? undefined);
      sendResponse({ ok: true });
    }
    if (message?.type === 'get-page-vocabulary') {
      sendResponse({ words: wordsOnPage() });
    }
  });

  document.addEventListener(
    'mouseup',
    (event) => {
      if (event?.composedPath?.().includes(host) === true) return;
      scheduleSelectionLookup(0, event);
    },
    eventOptions,
  );
  document.addEventListener(
    'click',
    (event) => {
      const mark = (event.target as Element | null)?.closest?.<HTMLElement>(
        'mark[data-vocamori-new-word],mark[data-vocamori-highlight]',
      );
      if (!mark || !siteAllowed() || isInEditableRegion(mark)) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (mark.closest('a[href]')) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (window.getSelection()?.isCollapsed === false) return;
      cancelSelectionLookup();
      const { word, context } = markContext(mark);
      expansion.capture(mark);
      showBubble(word, context, mark.getBoundingClientRect(), true);
    },
    eventOptions,
  );
  document.addEventListener('pointerover', showSavedWordTranslation, eventOptions);
  document.addEventListener('pointerout', hideSavedWordTranslation, eventOptions);
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.composedPath?.().includes(host)) return;
      if (selectionNavigation(event)) scheduleSelectionLookup(300);
    },
    eventOptions,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (lookupShortcut(event)) return;
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      // Consume Escape once so a second listener cannot also dismiss a lesson.
      if (bubble.classList.contains('open')) event.preventDefault?.();
      if (bubble.classList.contains('word-detail-open')) {
        bubble.querySelector<HTMLButtonElement>('.word-back')?.click();
        bubble.querySelector<HTMLButtonElement>('.word-detail-button')?.focus();
      } else if (bubble.classList.contains('open') && trail.length) trail.pop()?.();
      else closeBubble();
    },
    eventOptions,
  );
  window.addEventListener?.(
    'resize',
    () => {
      if (bubble.classList.contains('open')) {
        positionBubble();
      }
      if (hoverTip.classList.contains('open')) keepCardInViewport(hoverTip);
    },
    eventOptions,
  );
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.composedPath?.().includes(host)) return;
      if (pinned && bubble.classList.contains('open')) {
        moved = true;
        hideHoverTip();
        return;
      }
      closeBubble();
    },
    { ...eventOptions, capture: true },
  );
  document.addEventListener(
    'mousedown',
    (event) => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
    },
    { ...eventOptions, capture: true },
  );

  const pendingMutationNodes = new Set<Node>();
  const observer = new MutationObserver((records) => {
    if (!siteAllowed() || (!terms.length && !candidateTerms.length)) return;
    for (const record of records) {
      if (record.type === 'attributes' || record.type === 'characterData') pendingMutationNodes.add(record.target);
      else for (const node of record.addedNodes) pendingMutationNodes.add(node);
    }
    if (scheduled || !pendingMutationNodes.size) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (disposed) return;
      const batch = [...pendingMutationNodes];
      pendingMutationNodes.clear();
      for (const node of batch) {
        if (node.isConnected === false) continue;
        if (isInEditableRegion(node)) {
          if (node.nodeType === Node.ELEMENT_NODE) clearHighlights(node as HTMLElement);
          continue;
        }
        renderHighlights(node, terms, 'saved');
        renderHighlights(node, candidateTerms, 'new');
      }
    });
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['contenteditable'],
    childList: true,
    characterData: true,
    subtree: true,
  });

  onDispose?.(() => {
    disposed = true;
    closeBubble();
    reading.reset();
    cancelSelectionLookup();
    requestId++;
    hoverRequestId++;
    accountRevision++;
    listeners?.abort();
    unsubscribeStorage();
    unsubscribeMessages();
    undoNotices?.dispose();
    measure?.disconnect();
    observer.disconnect();
    themeObserver?.disconnect();
    pendingMutationNodes.clear();
    clearHighlights();
    host.remove();
  });

  function setTerms(values: unknown): boolean {
    if (!Array.isArray(values)) return false;
    const next = [
      ...new Set(
        values
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim().normalize('NFC').replace(/\s+/g, ' '))
          .filter((value) => value && value.length <= 100),
      ),
    ].sort((a, b) => b.length - a.length);
    if (next.join('\n').toLowerCase() === terms.join('\n').toLowerCase()) return false;
    terms = next;
    refreshHighlights();
    refreshVisibleSaveButtons();
    return true;
  }

  function refreshVisibleSaveButtons() {
    for (const button of [
      ...hoverTip.querySelectorAll<HTMLButtonElement>('.saved-word-button'),
      ...bubble.querySelectorAll<HTMLButtonElement>('.saved-word-button'),
    ]) {
      updateSavedButton(button, button.dataset.word || '');
    }
  }

  function siteAllowed() {
    const domain = globalThis.location?.hostname?.toLowerCase() || '';
    return preferencesReady && !disposed && domainAllowed(domain, siteMode, siteRules);
  }

  function wordsOnPage() {
    const text = document.body?.innerText || document.body?.textContent || '';
    return matchingWordsOnPage(terms, text);
  }

  function renderHighlights(root: Node | null, vocabulary: string[], kind: HighlightKind) {
    if (root === host || !siteAllowed()) return;
    highlightTree(root, vocabulary, kind, {
      style: highlightStyle,
      color: highlightColor,
      suggestedTitle: ui('Suggested word · click to look up'),
    });
  }

  function refreshHighlights() {
    hideHoverTip();
    clearHighlights();
    const allowed = siteAllowed();
    candidateTerms =
      allowed && newWordsEnabled && configuredSource === 'en' && document.body
        ? discoverCandidates(document.body, terms, knownWords)
        : [];
    if (allowed) {
      renderHighlights(document.body, terms, 'saved');
      renderHighlights(document.body, candidateTerms, 'new');
    }
  }

  function scheduleSelectionLookup(delay: number, release?: MouseRelease) {
    cancelSelectionLookup();
    if (!siteAllowed()) return;
    selectionLookupTimer = setTimeout(() => {
      selectionLookupTimer = undefined;
      lookupSelection(false, release);
    }, delay);
  }

  function cancelSelectionLookup() {
    if (selectionLookupTimer !== undefined) clearTimeout(selectionLookupTimer);
    selectionLookupTimer = undefined;
  }

  function lookupShortcut(event: KeyboardEvent): boolean {
    if (event.defaultPrevented || event.isComposing || event.composedPath?.().includes(host)) return false;
    if (selectionNavigation(event)) cancelSelectionLookup();
    if (
      !event.altKey ||
      !event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.key.toLowerCase() !== 't' ||
      event.repeat ||
      !siteAllowed()
    )
      return false;
    cancelSelectionLookup();
    if (!lookupSelection(true)) return false;
    event.preventDefault();
    if (bubble.classList.contains('open')) bubble.focus({ preventScroll: true });
    return true;
  }

  function lookupSelection(immediate: boolean, release?: MouseRelease): boolean {
    if (!siteAllowed()) return false;
    const selected = readSelection(window.getSelection());
    if (!selected) {
      if (!immediate) closeBubble();
      return false;
    }
    const { rect } = selected;
    if ('limit' in selected) {
      closeBubble();
      selectionLimit.style.left = Math.max(8, Math.min(innerWidth - 308, rect.left)) + 'px';
      selectionLimit.style.top = Math.max(8, Math.min(innerHeight - 72, rect.top - 60)) + 'px';
      selectionLimit.textContent =
        uiLanguage === 'vi' ? 'Chọn tối đa 2.000 ký tự để dịch.' : 'Select up to 2,000 characters to translate.';
      return true;
    }
    selectionLimit.textContent = '';
    hideHoverTip();
    expansion.capture();
    const { text, context, word } = selected;
    if (immediate || (autoTranslateSelection && (!word || instantWordSelection))) {
      if (
        openedSelection?.request === requestId &&
        openedSelection.text === text &&
        openedSelection.context === context
      )
        return true;
      showBubble(text, context, rect, true);
      openedSelection = { request: requestId, text, context };
    } else {
      showSelectionTrigger(selected, release);
    }
    return true;
  }

  function showSelectionTrigger(selected: ReadingSelection, release?: MouseRelease) {
    requestId++;
    trail.length = 0;
    bubble.classList.remove('open');
    pendingSelection = selected;
    const { rect } = selected;
    const size = SELECTION_TRIGGER_SIZE;
    const margin = 8;
    let x = rect.right + 6;
    let y = rect.top - size - 6;
    if (release?.clientX != null && release.clientY != null) {
      // The centered image leaves about 6px between its edge and the button edge.
      x = release.clientX - size / 2;
      y = release.clientY - size;
      if (y < margin) {
        x = release.clientX + size + margin <= innerWidth ? release.clientX : release.clientX - size;
        y = release.clientY - size / 2;
      }
    }
    const left = Math.max(margin, Math.min(innerWidth - size - margin, x));
    const top = Math.max(margin, Math.min(innerHeight - size - margin, y));
    selectionButton.style.left = left + 'px';
    selectionButton.style.top = top + 'px';
    selectionButton.classList.add('open');
  }

  function showSavedWordTranslation(event: any) {
    if (bubble.classList.contains('open') || selectionButton.classList.contains('open')) return;
    if (!siteAllowed() || !savedWordHoverTranslation || hoverTip.classList.contains('word-detail-open')) return;
    const mark = (event.target as Element | null)?.closest?.<HTMLElement>('mark[data-vocamori-highlight]');
    if (!mark || mark === hoveredMark || isInEditableRegion(mark)) return;
    hideHoverTip();
    hoveredMark = mark;
    const request = ++hoverRequestId;
    hoverTimer = setTimeout(() => {
      if (request !== hoverRequestId || disposed || mark.isConnected === false || !siteAllowed()) return;
      hoverTimer = undefined;
      const { word, context } = markContext(mark);
      resolvePair(word, context);
      hoverTip.classList.add('open');
      renderWordCard(hoverTip, word, context, null, 'Translating…', false);
      reading.offline({ word, sourceLanguage, targetLanguage }, (cached) => {
        if (request !== hoverRequestId || hoveredMark !== mark || disposed) return;
        if (cached) {
          renderWordCard(hoverTip, word, context, cached);
          return;
        }
        sendRuntimeMessage(
          {
            type: 'translate-selection',
            text: word,
            context,
            hover: true,
            sourceLanguage,
            language: targetLanguage,
            engine: translationEngine,
          },
          (response) => {
            if (request !== hoverRequestId || hoveredMark !== mark || !savedWordHoverTranslation) {
              return;
            }
            if (
              response?.error ||
              (!response?.translation &&
                !(Array.isArray(response.definitions) && response.definitions.length) &&
                !response?.phonetic)
            ) {
              renderWordCard(hoverTip, word, context, null, 'Translation unavailable', false);
              return;
            }
            renderWordCard(hoverTip, word, context, response, '', false);
          },
        );
      });
    }, 300);
  }

  function renderWordCard(
    container: any,
    word: any,
    context: any,
    result: any,
    error = '',
    recordLookup = false,
    detail = false,
  ) {
    const vi = uiLanguage === 'vi';
    if (result && !result.translation && !error)
      error = 'Translation unavailable. Check your connection and try again.';
    const phrase = classifySelection(word, sourceLanguage) === 'phrase';
    container.classList.toggle('phrase-card', phrase);
    if (result?.senses?.length) result.chosen = result.translation;
    const studyItem = () => ({
      word,
      context,
      translation: result.translation,
      sourceLanguage,
      targetLanguage,
      lemma: result.lemma,
      partOfSpeech: result.partOfSpeech,
      expectedOwnerId: cardOwnerId,
    });
    if (recordLookup && result?.translation && container === bubble) reading.record(studyItem());
    refreshWordCard.set(container, () => renderWordCard(container, word, context, result, error, false, detail));
    const header = document.createElement('div');
    header.className = 'hover-header';
    header.title = ui('Drag to move this card');
    if (!detail && container === bubble && trail.length)
      header.append(cardButton(t(uiLanguage, 'back'), 'back', () => trail.pop()?.()));
    if (detail) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'word-back';
      back.innerHTML = wordIcon('back');
      back.title = t(uiLanguage, 'back');
      back.setAttribute('aria-label', t(uiLanguage, 'back'));
      back.addEventListener('click', () => {
        const wasFocused = shadow.activeElement === back;
        renderWordCard(container, word, context, result);
        if (wasFocused) container.querySelector('.word-detail-button')?.focus();
      });
      header.append(back);
    }
    const label = document.createElement('strong');
    label.className = 'hover-word';
    label.textContent = detail
      ? phrase
        ? vi
          ? 'Chi tiết cụm từ'
          : 'Phrase details'
        : t(uiLanguage, 'wordDetails')
      : word;
    const actions = document.createElement('div');
    actions.className = 'hover-actions';
    const known = makeKnownButton(word);
    let expectedOwnerId = cardOwnerId;
    const saved = makeSavedButton(container, word, context, result, () => ({
      deck: deckSelect.value || activeDeck,
      expectedOwnerId,
    }));
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.innerHTML = wordIcon('close');
    close.setAttribute('aria-label', ui('Close lookup'));
    close.addEventListener('click', container === hoverTip ? hideHoverTip : closeBubble);
    const saveGroup = document.createElement('div');
    saveGroup.className = 'word-save-group';
    const deckSelect = document.createElement('select');
    deckSelect.setAttribute('aria-label', ui('Save to Deck'));
    deckSelect.className = 'word-deck-select';
    const initialOption = document.createElement('option');
    initialOption.value = activeDeck;
    initialOption.textContent = activeDeck;
    deckSelect.append(initialOption);
    const revealDeck = cardButton(ui('Save to Deck'), 'arrow', () => {
      const opened = saveGroup.classList.toggle('selecting', !saveGroup.classList.contains('selecting'));
      revealDeck.setAttribute('aria-expanded', String(opened));
      if (opened) deckSelect.focus();
    });
    revealDeck.classList.add('deck-toggle');
    revealDeck.setAttribute('aria-expanded', 'false');
    saveGroup.append(saved);
    if (container !== hoverTip || detail) saveGroup.append(revealDeck, deckSelect);
    actions.append(saveGroup);
    if (container === bubble) actions.append(pinButton(uiLanguage, pinned, pin));
    actions.append(close);
    header.append(label, actions);
    container.replaceChildren(header);
    if (container !== hoverTip || detail) updateSavedButton(saved, word);
    else {
      saved.hidden = true;
      const manage = cardButton(vi ? 'Mở thẻ để quản lý' : 'Open to manage', 'arrow', () => {
        if (!hoveredMark) return;
        expansion.capture(hoveredMark);
        showBubble(word, context, hoveredMark.getBoundingClientRect(), true);
      });
      saveGroup.append(manage);
    }
    if (!result && error === 'Translating…') saved.disabled = true;
    const renderDeckOptions = (names: readonly string[], selected: string) => {
      deckSelect.replaceChildren(
        ...names.map((name) => {
          const option = document.createElement('option');
          option.value = name;
          option.textContent = name;
          return option;
        }),
      );
      if (selected === '') {
        const option = document.createElement('option');
        option.value = '';
        option.disabled = true;
        option.textContent = uiLanguage === 'vi' ? 'Nhiều bộ từ' : 'Multiple decks';
        deckSelect.prepend(option);
      }
      deckSelect.value = selected;
    };
    const loadCardDecks = () => {
      const requestedRevision = deckRevision;
      const requestedAccount = accountRevision;
      expectedOwnerId = cardOwnerId;
      sendRuntimeMessage({ type: 'list-save-decks' }, (response) => {
        if (deckSelect.isConnected === false || requestedAccount !== accountRevision || !Array.isArray(response.decks))
          return;
        if (typeof response.ownerId === 'string' || response.ownerId === null)
          expectedOwnerId = cardOwnerId = response.ownerId;
        const names = libraryDecks(
          response.decks.filter((name: unknown): name is string => typeof name === 'string'),
          [],
        );
        const sameSelection = requestedRevision === deckRevision;
        if (sameSelection) activeDeck = resolveSaveDeck(names, response.activeDeck);
        const selected = deckSelect.dataset.savedDeck;
        const preferred = sameSelection ? activeDeck : deckSelect.value;
        const finalNames = selected || !sameSelection ? libraryDecks([...names, selected || preferred], []) : names;
        renderDeckOptions(finalNames, selected ?? resolveSaveDeck(finalNames, preferred));
      });
    };
    reloadCardDecks.set(deckSelect, loadCardDecks);
    if (container !== hoverTip || detail) loadCardDecks();
    deckSelect.addEventListener('change', () => {
      const chosen = deckSelect.value;
      const previous = deckSelect.dataset.savedDeck ?? activeDeck;
      const requestedAccount = accountRevision;
      const requestedRevision = ++deckRevision;
      const restore = (error?: string) => {
        if (requestedRevision !== deckRevision || requestedAccount !== accountRevision) return;
        deckSelect.value = previous;
        deckSelect.disabled = false;
        const status = container.querySelector('.word-move-status') ?? container.querySelector('.word-save-status');
        if (status) status.textContent = error || '';
      };
      const selectDestination = (moved = false) => {
        sendRuntimeMessage({ type: 'select-save-deck', deck: chosen, expectedOwnerId }, (response) => {
          if (
            requestedRevision !== deckRevision ||
            requestedAccount !== accountRevision ||
            deckSelect.isConnected === false
          )
            return;
          if (response.superseded) {
            restore();
            return;
          }
          if (response.error) {
            const detail = String(response.error);
            restore(
              moved
                ? uiLanguage === 'vi'
                  ? `Đã chuyển từ, nhưng chưa đổi bộ từ lưu mặc định: ${detail}`
                  : `Word moved, but the default save deck was not changed: ${detail}`
                : detail,
            );
            return;
          }
          activeDeck = chosen;
          deckSelect.disabled = false;
        });
      };
      if (saved.dataset.saved !== 'true') {
        selectDestination();
        return;
      }
      deckSelect.disabled = true;
      container.querySelector('.word-delete-picker')?.remove();
      saved.disabled = false;
      container.querySelector('.word-move-picker')?.remove();
      let status = container.querySelector('.word-move-status') as HTMLElement | null;
      if (!status) {
        status = document.createElement('p');
        status.className = 'word-move-status';
        status.setAttribute('role', 'status');
        container.append(status);
      }
      status.textContent = '';
      sendRuntimeMessage(
        { type: 'list-word-deletion-candidates', word, lemma: result?.lemma, sourceLanguage, targetLanguage },
        (response) => {
          if (
            deckSelect.isConnected === false ||
            requestedAccount !== accountRevision ||
            requestedRevision !== deckRevision
          )
            return;
          if (
            response.error ||
            response.complete === false ||
            !Array.isArray(response.items) ||
            (response.ownerId !== null && typeof response.ownerId !== 'string')
          ) {
            restore(String(response.error || ui('Unable to move this word.')));
            return;
          }
          const items = response.items.filter((item: unknown) => isRecord(item) && typeof item.word === 'string');
          const move = (item: Record<string, any>, picker?: HTMLElement) => {
            if (requestedAccount !== accountRevision || requestedRevision !== deckRevision) return;
            picker?.querySelectorAll('button').forEach((option) => {
              option.disabled = true;
            });
            sendRuntimeMessage(
              { type: 'move-word', ...item, deck: chosen, expectedOwnerId: response.ownerId },
              (result) => {
                if (requestedAccount !== accountRevision || requestedRevision !== deckRevision) return;
                if (result.error || !result.ok) {
                  picker?.remove();
                  restore(String(result.error || ui('Unable to move this word.')));
                  return;
                }
                picker?.remove();
                if (status)
                  status.textContent =
                    uiLanguage === 'vi' ? `Đã chuyển từ sang ${chosen}.` : `Moved word to ${chosen}.`;
                updateSavedButton(saved, word);
                selectDestination(true);
              },
            );
          };
          if (!items.length) {
            restore(ui('No saved words match this search.'));
            return;
          }
          if (items.length === 1 && items[0].word.toLocaleLowerCase() === word.toLocaleLowerCase()) {
            move(items[0]);
            return;
          }
          const picker = document.createElement('div');
          picker.className = 'word-move-picker';
          picker.setAttribute('role', 'group');
          const label = uiLanguage === 'vi' ? 'Chọn từ cần chuyển' : 'Choose a saved word to move';
          picker.setAttribute('aria-label', label);
          const title = document.createElement('p');
          title.textContent = label;
          picker.append(title);
          for (const item of items) {
            const option = document.createElement('button');
            option.type = 'button';
            option.textContent = `${item.word} · ${item.lemma || item.word} · ${item.partOfSpeech || 'unknown'} · ${item.sourceLanguage || 'en'} → ${item.targetLanguage || 'vi'}`;
            option.addEventListener('click', () => move(item, picker));
            picker.append(option);
          }
          const cancel = document.createElement('button');
          cancel.type = 'button';
          cancel.textContent = ui('Cancel');
          cancel.addEventListener('click', () => {
            picker.remove();
            restore();
            deckSelect.focus();
          });
          picker.append(cancel);
          picker.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              picker.remove();
              restore();
              deckSelect.focus();
            }
          });
          container.append(picker);
        },
      );
    });
    if (detail) {
      const heading = document.createElement('h2');
      heading.className = 'word-detail-heading';
      heading.textContent = word;
      container.append(heading);
    }

    if (phrase) {
      const type = document.createElement('div');
      type.className = 'phrase-kind';
      type.textContent = vi ? 'Cụm từ' : 'Phrase';
      const play = cardButton(ui('Read selected text'), 'speaker', () => audio.play(play, word, sourceLanguage, vi));
      type.append(play);
      container.append(type);
    } else if (result || error !== 'Translating…') {
      renderPronunciation(word, result ?? {}, container);
    }
    if (result?.translation) {
      const row = document.createElement('div');
      row.className = 'translation-row';
      const language = document.createElement('span');
      language.className = 'translation-label';
      language.textContent = targetLanguage.toUpperCase();
      const translation = document.createElement('p');
      translation.className = 'hover-translation';
      translation.textContent = result.translation;
      row.append(language, translation);
      container.append(row);
      if (result.senses?.length) {
        const options = document.createElement('div');
        options.className = 'vm-senses';
        const renderChoices = () => {
          options.replaceChildren();
          for (const [label, items] of senseGroups(result.senses)) {
            const group = document.createElement('div');
            group.className = 'vm-sense-group';
            group.setAttribute('role', 'group');
            group.setAttribute('aria-label', label);
            const heading = document.createElement('span');
            heading.className = 'vm-sense-label';
            heading.textContent = label;
            const list = document.createElement('div');
            list.className = 'vm-sense-list';
            for (const sense of items) {
              const button = document.createElement('button');
              button.type = 'button';
              button.className = 'vm-sense-chip';
              button.textContent = sense.text;
              button.lang = targetLanguage;
              button.title = sense.sources.join(', ');
              const fields = senseFields(sense, word);
              button.setAttribute(
                'aria-pressed',
                String(
                  fields.translation === result.translation &&
                    fields.lemma === result.lemma &&
                    fields.partOfSpeech === result.partOfSpeech,
                ),
              );
              button.onclick = () => {
                Object.assign(result, fields, { chosen: sense.text });
                translation.textContent = sense.text;
                container.querySelector('.reading-study')?.replaceWith(reading.panel(studyItem()));
                options.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
                button.setAttribute('aria-pressed', 'true');
              };
              list.append(button);
            }
            group.append(heading, list);
            options.append(group);
          }
        };
        renderChoices();
        container.append(options);
        if (!result.withTranslationLoaded) {
          const more = document.createElement('button');
          more.type = 'button';
          more.className = 'vm-sense-more';
          more.textContent = vi ? 'Xem bản dịch' : 'Show translation';
          more.onclick = () => {
            const isBubble = container === bubble;
            const ticket = isBubble ? requestId : hoverRequestId;
            more.disabled = true;
            sendRuntimeMessage(
              {
                type: 'translate-selection',
                text: word,
                sourceLanguage,
                language: targetLanguage,
                engine: translationEngine,
                mode: 'withTranslation',
                hover: !isBubble,
              },
              (response) => {
                if ((isBubble ? ticket !== requestId : ticket !== hoverRequestId) || !more.isConnected) return;
                if (!Array.isArray(response.senses) || response.partial) {
                  more.textContent = vi ? 'Thử lại' : 'Retry';
                  more.disabled = false;
                  return;
                }
                result.senses = mergeSenses(result.senses, response.senses).senses;
                result.withTranslationLoaded = true;
                renderChoices();
                more.remove();
                if (isBubble) positionBubble();
              },
            );
          };
          container.append(more);
        }
      }
    } else if (error) {
      const message = document.createElement('p');
      message.className = 'hover-error';
      message.textContent = ui(error);
      container.append(message);
    }
    if (result?.translation) {
      const meta = [
        result.offline ? (vi ? 'Đã lưu trên máy' : 'Saved on device') : '',
        !result.senses?.length && !phrase && result.partOfSpeech ? abbreviatePartOfSpeech(result.partOfSpeech) : '',
      ].filter(Boolean);
      if (meta.length) {
        const caption = document.createElement('p');
        caption.className = 'reading-meta';
        caption.textContent = meta.join(' · ');
        container.append(caption);
      }
      if (container === bubble && detail) container.append(reading.panel(studyItem()));
    }
    const definitions = result?.definitions || [];
    const hasContext = Boolean(context && context.toLocaleLowerCase() !== word.toLocaleLowerCase());
    if (detail) {
      if (result?.lemma || (result?.synonyms && result.synonyms.length)) {
        const morphRow = document.createElement('div');
        morphRow.className = 'word-morphology';
        if (result.lemma && result.lemma.toLocaleLowerCase() !== word.toLocaleLowerCase()) {
          const lemmaTag = document.createElement('span');
          lemmaTag.className = 'morph-tag';
          lemmaTag.textContent = t(uiLanguage, 'wordRoot', { word: result.lemma });
          morphRow.append(lemmaTag);
        }
        for (const syn of (result.synonyms || []).slice(0, 3)) {
          const synTag = document.createElement('span');
          synTag.className = 'morph-tag';
          synTag.textContent = `≈ ${syn}`;
          morphRow.append(synTag);
        }
        if (morphRow.children.length) container.append(morphRow);
      }

      if (!phrase && sourceLanguage === 'en') {
        const sectionTitle = document.createElement('h3');
        sectionTitle.className = 'word-detail-section-title';
        sectionTitle.textContent = t(uiLanguage, 'englishDefinitions');
        container.append(sectionTitle);
        if (!definitions.length) {
          const empty = document.createElement('p');
          empty.className = 'word-detail-empty';
          empty.textContent = result?.dictionaryUnavailable
            ? vi
              ? 'Tạm thời không kết nối được từ điển.'
              : 'Dictionary temporarily unavailable.'
            : t(uiLanguage, 'noDefinitions');
          container.append(empty);
        }
        for (const definition of definitions) {
          const sense = document.createElement('div');
          sense.className = 'hover-sense';
          const part = document.createElement('span');
          part.className = 'hover-pos';
          part.textContent = abbreviatePartOfSpeech(definition.partOfSpeech);
          const meaning = document.createElement('span');
          meaning.textContent = definition.definition;
          meaning.className = 'hover-definition';
          sense.append(part, meaning);
          container.append(sense);
          if (definition.example) {
            const example = document.createElement('p');
            example.className = 'word-detail-example';
            example.textContent = `“${definition.example}”`;
            container.append(example);
          }
        }
        if (definitions.length) {
          const source = document.createElement('small');
          source.className = 'hover-source';
          source.textContent =
            result?.dictionarySource === 'google'
              ? ui('Definitions · Google Translate')
              : ui('Definitions · Free Dictionary API');
          container.append(source);
        }
      }
      if (hasContext) {
        const sentence = document.createElement('p');
        sentence.className = 'word-context';
        sentence.textContent = `“${context.length > 500 ? context.slice(0, 500).trimEnd() + '…' : context}”`;
        container.append(sentence);
      }
    }
    const footer = document.createElement('div');
    footer.className = 'lookup-footer';
    const queryCount = document.createElement('span');
    queryCount.className = 'query-count';
    const countIcon = document.createElement('span');
    countIcon.innerHTML = wordIcon('history');
    const countValue = document.createElement('span');
    countValue.textContent = '…';
    queryCount.append(countIcon, countValue);
    queryCount.title = t(uiLanguage, 'lookupCount');
    queryCount.setAttribute('aria-label', t(uiLanguage, 'lookupCount'));
    if (!phrase) {
      queryCount.hidden = !detail;
      footer.append(queryCount);
      if (word.length <= 60) footer.append(known);
    }
    if (detail && result)
      container.append(
        comparisonTools(
          { text: word, context, sourceLanguage, language: targetLanguage, engine: translationEngine },
          uiLanguage,
          result.engine || translationEngine,
        ),
      );
    if (error && error !== 'Translating…') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'word-retry';
      retry.textContent = `↻ ${t(uiLanguage, 'tryAgain')}`;
      retry.addEventListener('click', () => {
        if (!siteAllowed()) return;
        renderWordCard(container, word, context, null, 'Translating…', false);
        if (container === bubble) {
          translateSelection(word, context);
          return;
        }
        const request = ++hoverRequestId;
        sendRuntimeMessage(
          {
            type: 'translate-selection',
            text: word,
            context,
            hover: true,
            sourceLanguage,
            language: targetLanguage,
            engine: translationEngine,
          },
          (response) => {
            if (request !== hoverRequestId || !hoverTip.classList.contains('open')) return;
            renderWordCard(
              hoverTip,
              word,
              context,
              response?.error ? null : response,
              typeof response.error === 'string' ? response.error : '',
              false,
            );
          },
        );
      });
      footer.append(retry);
    }
    if (result && !detail) {
      const openDetail = document.createElement('button');
      openDetail.type = 'button';
      openDetail.className = 'word-detail-button';
      openDetail.innerHTML = `${t(uiLanguage, 'details')} ${wordIcon('arrow')}`;
      openDetail.setAttribute('aria-label', t(uiLanguage, 'detailsFor', { word }));
      openDetail.addEventListener('click', () => {
        const wasFocused = shadow.activeElement === openDetail;
        renderWordCard(container, word, context, result, '', false, true);
        if (wasFocused) container.querySelector('.word-back')?.focus();
      });
      footer.append(openDetail);
    }
    const saveStatus = document.createElement('p');
    saveStatus.className = 'word-save-status';
    saveStatus.setAttribute('role', 'status');
    container.append(footer, saveStatus);
    if (container === bubble && !trail.length && !detail && result) expansion.mount(bubble, uiLanguage);
    setWordDetailMode(container, detail);
    if (result && !phrase) {
      sendRuntimeMessage({ type: recordLookup ? 'record-word-lookup' : 'get-word-lookup-count', word }, (response) => {
        if (!response?.error && Number.isInteger(response?.count)) {
          countValue.textContent = String(response.count);
        }
      });
    }
  }

  function setWordDetailMode(container: any, detail: any) {
    if (detail) {
      if (!container.classList.contains('word-detail-open')) {
        container.dataset.compactLeft = container.style.left || '';
        container.dataset.compactTop = container.style.top || '';
      }
      container.classList.add('word-detail-open');
    } else if (container.classList.contains('word-detail-open')) {
      container.classList.remove('word-detail-open');
      container.style.left = container.dataset.compactLeft || '';
      container.style.top = container.dataset.compactTop || '';
      delete container.dataset.compactLeft;
      delete container.dataset.compactTop;
    }
    if (container === bubble) positionBubble();
    else if (hoveredMark) placeSelectionCard(hoverTip, hoveredMark.getBoundingClientRect());
    else keepCardInViewport(container);
  }

  function keepCardInViewport(card: HTMLElement) {
    const rect = card.getBoundingClientRect?.();
    if (!rect?.width || !rect.height) return;
    const left = Math.max(12, Math.min(rect.left, innerWidth - rect.width - 12));
    const top = Math.max(12, Math.min(rect.top, innerHeight - rect.height - 12));
    if (left !== rect.left) card.style.left = `${left}px`;
    if (top !== rect.top) card.style.top = `${top}px`;
  }

  function renderPronunciation(word: any, result: any, parent: any) {
    const available = availablePronunciationAccents(result.pronunciations);
    const row = document.createElement('div');
    row.className = 'pronunciation';
    const accent = document.createElement(available.length > 1 ? 'button' : 'span');
    accent.className = 'accent-chip' + (available.length > 1 ? '' : ' static');
    if (available.length > 1) (accent as HTMLButtonElement).type = 'button';
    accent.title = ui(available.length > 1 ? 'Switch pronunciation accent' : 'Pronunciation accent');
    const phonetic = document.createElement('span');
    phonetic.className = 'word-ipa';
    phonetic.lang = 'en';
    const speak = document.createElement('button');
    speak.type = 'button';
    speak.innerHTML = wordIcon('speaker');
    speak.title = ui('Play pronunciation');
    speak.setAttribute('aria-label', ui('Play pronunciation'));
    let currentAccent: EnglishAccent | undefined;
    const update = () => {
      const variant = selectPronunciation(result.pronunciations, pronunciationAccent);
      currentAccent = variant?.accent;
      accent.textContent = currentAccent || '';
      accent.hidden = !currentAccent;
      const ipa = formatPhonetic(variant?.phonetic || result.phonetic);
      phonetic.textContent =
        ipa || (sourceLanguage === 'en' ? (uiLanguage === 'vi' ? 'Chưa có IPA' : 'IPA unavailable') : '');
      phonetic.hidden = !phonetic.textContent;
      phonetic.classList.toggle('missing', !ipa);
      phonetic.setAttribute('aria-label', ipa ? 'IPA ' + ipa : phonetic.textContent);
    };
    if (available.length > 1) {
      accent.addEventListener('click', () => {
        pronunciationAccent = currentAccent === 'US' ? 'UK' : 'US';
        void saveContentPreferences({ pronunciationAccent }).catch(() => {});
        update();
      });
    }
    speak.addEventListener('click', () => audio.play(speak, word, sourceLanguage, uiLanguage === 'vi', result));
    update();
    row.append(accent, phonetic, speak);
    parent.append(row);
  }

  function makeKnownButton(word: any) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'known-status';
    button.addEventListener('click', () => toggleKnownWord(word));
    updateKnownButton(button, word);
    return button;
  }

  function updateKnownButton(button: any, word: any) {
    const known = knownWords.has(word.toLocaleLowerCase());
    button.dataset.word = word.toLocaleLowerCase();
    button.classList.toggle('active', known);
    button.innerHTML = wordIcon(known ? 'known-active' : 'known');
    button.title = t(uiLanguage, known ? 'known' : 'markKnown');
    button.append(document.createTextNode(uiLanguage === 'vi' ? 'Đã biết' : 'Known'));
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', String(known));
  }

  function makeSavedButton(
    container: HTMLElement,
    word: string,
    context: string,
    result: any,
    destination: () => { deck: string; expectedOwnerId?: string | null },
  ) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'saved-word-button';
    if (result?.lemma) button.dataset.lemma = result.lemma;
    button.addEventListener('click', () => toggleSavedWord(container, word, context, button, result, destination()));
    return button;
  }

  function updateSavedButton(button: HTMLButtonElement, word: string) {
    const generation = (savedButtonRequests.get(button) || 0) + 1;
    savedButtonRequests.set(button, generation);
    button.dataset.word = word.toLocaleLowerCase();
    button.innerHTML = wordIcon('heart');
    const apply = (saved: boolean, unavailable = false) => {
      button.dataset.saved = String(saved);
      button.classList.toggle('active', saved);
      button.title = unavailable
        ? uiLanguage === 'vi'
          ? 'Kết nối lại để xác định từ đã lưu.'
          : 'Reconnect to identify the saved word.'
        : t(uiLanguage, saved ? 'removeWord' : 'saveWord');
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(saved));
      if (!unavailable && classifySelection(word, sourceLanguage) === 'phrase') {
        button.title =
          uiLanguage === 'vi' ? (saved ? 'Xóa cụm từ' : 'Lưu cụm từ') : saved ? 'Remove phrase' : 'Save phrase';
        button.setAttribute('aria-label', button.title);
      }
      const select = button.closest?.('.word-save-group')?.querySelector<HTMLSelectElement>('.word-deck-select');
      const saving = button.dataset.saving === 'true';
      button.disabled = unavailable || saving;
      if (select) select.disabled = unavailable || saving;
    };
    const forms = readingForms(word, sourceLanguage);
    if (button.dataset.lemma) forms.push(button.dataset.lemma.toLocaleLowerCase());
    if (!terms.some((term) => forms.includes(term.toLocaleLowerCase()))) {
      const select = button.closest?.('.word-save-group')?.querySelector<HTMLSelectElement>('.word-deck-select');
      if (select) {
        delete select.dataset.savedDeck;
        select.value = activeDeck;
      }
      apply(false);
      return;
    }
    apply(false, true);
    const requestedAccount = accountRevision;
    const requestedTarget = targetLanguage;
    const requestedDeckRevision = deckRevision;
    sendRuntimeMessage(
      { type: 'list-word-deletion-candidates', word, lemma: button.dataset.lemma, sourceLanguage, targetLanguage },
      (response) => {
        if (
          button.isConnected === false ||
          savedButtonRequests.get(button) !== generation ||
          requestedAccount !== accountRevision ||
          requestedTarget !== targetLanguage
        )
          return;
        if (response.error || !Array.isArray(response.items)) {
          apply(false, true);
          return;
        }
        const saved = response.items.some((item: unknown) => isRecord(item) && typeof item.word === 'string');
        apply(saved, response.complete === false);
        const select = button.closest?.('.word-save-group')?.querySelector<HTMLSelectElement>('.word-deck-select');
        if (!select || requestedDeckRevision !== deckRevision || response.complete === false) return;
        if (!saved) {
          delete select.dataset.savedDeck;
          select.value = activeDeck;
          return;
        }
        const decks = [
          ...new Set<string>(
            response.items.flatMap((item: unknown) =>
              isRecord(item) && typeof item.deck === 'string' && item.deck.trim() ? [item.deck.trim()] : [],
            ),
          ),
        ];
        if (!decks.length) return;
        const value = decks.length === 1 ? decks[0]! : '';
        select.dataset.savedDeck = value;
        if (![...select.options].some((option) => option.value === value)) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = value || (uiLanguage === 'vi' ? 'Nhiều bộ từ' : 'Multiple decks');
          option.disabled = !value;
          if (value) select.append(option);
          else select.prepend(option);
        }
        select.value = value;
      },
    );
  }

  function toggleKnownWord(word: any) {
    const key = word.toLocaleLowerCase();
    if (knownWords.has(key)) knownWords.delete(key);
    else knownWords.add(key);
    const next = [...knownWords].slice(-500);
    knownWords = new Set(next);
    void saveContentPreferences({ knownWords: next }).catch(() => {});
    for (const button of [
      ...hoverTip.querySelectorAll<HTMLButtonElement>('.known-status'),
      ...bubble.querySelectorAll<HTMLButtonElement>('.known-status'),
    ]) {
      if (button.dataset.word === key) updateKnownButton(button, word);
    }
  }

  function toggleSavedWord(
    container: HTMLElement,
    word: string,
    context: string,
    button: HTMLButtonElement,
    result: any,
    { deck, expectedOwnerId }: { deck: string; expectedOwnerId?: string | null },
  ) {
    const requestedRevision = ++deckRevision;
    const movePicker = container.querySelector('.word-move-picker');
    if (movePicker) {
      movePicker.remove();
      const select = container.querySelector<HTMLSelectElement>('.word-deck-select');
      if (select) {
        select.disabled = false;
        select.value = select.dataset.savedDeck ?? activeDeck;
      }
    }
    const saved = button.dataset.saved === 'true';
    button.disabled = true;
    const fail = (error: unknown) => {
      button.disabled = false;
      button.title = typeof error === 'string' ? error : ui('Could not delete the word.');
      button.setAttribute('aria-label', button.title);
    };
    if (saved) {
      const requestedAccount = accountRevision;
      const requestedTarget = targetLanguage;
      sendRuntimeMessage(
        { type: 'list-word-deletion-candidates', word, lemma: result?.lemma, sourceLanguage, targetLanguage },
        (response) => {
          if (
            button.isConnected === false ||
            requestedAccount !== accountRevision ||
            requestedTarget !== targetLanguage ||
            requestedRevision !== deckRevision
          )
            return;
          if (
            response.error ||
            response.complete === false ||
            !Array.isArray(response.items) ||
            (response.ownerId !== null && typeof response.ownerId !== 'string')
          ) {
            fail(response.error || ui('Unable to identify this word.'));
            return;
          }
          const items = response.items.filter((item: unknown) => isRecord(item) && typeof item.word === 'string');
          const stage = (item: Record<string, any>, picker?: HTMLElement) => {
            if (
              requestedAccount !== accountRevision ||
              requestedTarget !== targetLanguage ||
              requestedRevision !== deckRevision
            )
              return;
            button.disabled = true;
            if (picker)
              picker.querySelectorAll('button').forEach((option) => {
                option.disabled = true;
              });
            sendRuntimeMessage(
              { type: 'stage-word-deletion', ...item, expectedOwnerId: response.ownerId },
              (staged) => {
                if (staged.error || !staged.operation) {
                  fail(staged.error);
                  if (picker)
                    picker.querySelectorAll('button').forEach((option) => {
                      option.disabled = false;
                    });
                  const status = picker?.querySelector('.word-delete-error');
                  if (status) status.textContent = button.title;
                  return;
                }
                picker?.remove();
                if (requestedAccount !== accountRevision || !host.isConnected) return;
                if (isStagedWord(staged.operation)) {
                  ensureUndoNotices().refresh();
                }
                button.disabled = false;
                sendRuntimeMessage({ type: 'get-highlight-words' }, (latest) => {
                  if (requestedAccount === accountRevision && !disposed && !latest.error) {
                    setTerms(latest.words || []);
                    updateSavedButton(button, word);
                  }
                });
              },
            );
          };
          if (items.length === 1 && items[0].word.toLocaleLowerCase() === word.toLocaleLowerCase()) {
            stage(items[0]);
            return;
          }
          if (!items.length) {
            fail(ui('No saved words match this search.'));
            sendRuntimeMessage({ type: 'get-highlight-words' }, (latest) => {
              if (requestedAccount === accountRevision && !disposed && !latest.error) setTerms(latest.words || []);
            });
            return;
          }
          container.querySelector('.word-delete-picker')?.remove();
          const picker = document.createElement('div');
          picker.className = 'word-delete-picker';
          picker.setAttribute('role', 'group');
          picker.setAttribute('aria-label', uiLanguage === 'vi' ? 'Chọn từ cần xóa' : 'Choose a saved word to remove');
          const title = document.createElement('p');
          title.textContent = uiLanguage === 'vi' ? 'Chọn từ cần xóa' : 'Choose a saved word to remove';
          picker.append(title);
          for (const item of items) {
            const option = document.createElement('button');
            option.type = 'button';
            option.textContent = `${item.word} · ${item.lemma || item.word} · ${item.partOfSpeech || 'unknown'} · ${item.sourceLanguage || 'en'} → ${item.targetLanguage || 'vi'}`;
            option.addEventListener('click', () => stage(item, picker));
            picker.append(option);
          }
          const cancel = document.createElement('button');
          cancel.type = 'button';
          cancel.textContent = ui('Cancel');
          cancel.addEventListener('click', () => {
            picker.remove();
            button.focus();
          });
          picker.append(cancel);
          const status = document.createElement('p');
          status.className = 'word-delete-error';
          status.setAttribute('role', 'alert');
          picker.append(status);
          picker.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              picker.remove();
              button.focus();
            }
          });
          container.append(picker);
          button.disabled = false;
          picker.querySelector<HTMLButtonElement>('button')?.focus();
        },
      );
      return;
    }
    const savedArticle = article();
    const requestedAccount = accountRevision;
    const requestedTarget = targetLanguage;
    const requestedSource = sourceLanguage;
    const status = container.querySelector('.word-save-status');
    const select = container.querySelector<HTMLSelectElement>('.word-deck-select');
    button.dataset.saving = 'true';
    button.setAttribute('aria-busy', 'true');
    if (select) select.disabled = true;
    if (status) status.textContent = t(uiLanguage, 'saving');
    sendRuntimeMessage(
      {
        type: 'save-word',
        expectedOwnerId,
        item: {
          word,
          context,
          deck,
          sourceLanguage,
          targetLanguage,
          translation: result?.translation,
          phonetic: result?.phonetic,
          lemma: result?.lemma,
          partOfSpeech: result?.partOfSpeech || result?.definitions?.[0]?.partOfSpeech,
        },
      },
      (response) => {
        delete button.dataset.saving;
        button.removeAttribute?.('aria-busy');
        if (requestedAccount !== accountRevision) {
          if (button.isConnected !== false) updateSavedButton(button, word);
          return;
        }
        const currentCard =
          button.isConnected !== false &&
          container.classList.contains('open') &&
          requestedSource === sourceLanguage &&
          requestedTarget === targetLanguage;
        if (response.saved !== true) {
          if (!currentCard) return;
          const message = String(response.error || 'Unable to save word. Please try again.');
          fail(ui(message));
          if (select) select.disabled = false;
          if (status) status.textContent = ui(message);
          return;
        }
        if (result?.translation && article() === savedArticle)
          reading.record({
            word,
            context,
            translation: result.translation,
            sourceLanguage: requestedSource,
            targetLanguage: requestedTarget,
            saved: true,
            expectedOwnerId,
          });
        setTerms([...terms, word]);
        if (!currentCard) return;
        if (status) status.textContent = response.pending ? t(uiLanguage, 'savedLocally') : ui('Saved');
        button.disabled = false;
        updateSavedButton(button, word);
      },
    );
  }

  function hideSavedWordTranslation(event: any) {
    if (isHoverTipBusy()) return;
    if (!hoveredMark) return;
    const mark = (event.target as Element | null)?.closest?.('mark[data-vocamori-highlight]');
    if (mark && mark !== hoveredMark) return;
    if (mark && event.relatedTarget && mark.contains(event.relatedTarget)) return;
    if (hoverTimer !== undefined) {
      hideHoverTip();
      return;
    }
    const current = hoveredMark;
    setTimeout(() => {
      if (hoveredMark === current && !hoverTipHovered && !isHoverTipBusy()) {
        hideHoverTip();
      }
    }, 80);
  }

  function hideHoverTip() {
    if (hoverTimer !== undefined) clearTimeout(hoverTimer);
    hoverTimer = undefined;
    if (hoveredMark) audio.stop();
    hoverTipHovered = false;
    hoveredMark = null;
    hoverRequestId++;
    hoverTip.classList.remove('open');
    hoverTip.classList.remove('word-detail-open');
  }

  function positionBubble() {
    if (anchor && !moved && !pinned && bubble.isConnected) placeSelectionCard(bubble, anchor, captionBox);
    else keepCardInViewport(bubble);
  }

  // Keep the original DOM and its handlers so returning to a passage preserves
  // its translation, expanded notes, save state, keyboard position and scroll.
  function followTerm(term: string, context: string, trigger: HTMLElement) {
    const nodes = Array.from(bubble.childNodes);
    const previousClasses = bubble.className;
    const previousPassage = passage;
    const previousRefresh = refreshWordCard.get(bubble);
    const scroll = bubble.scrollTop;
    trail.push(() => {
      audio.stop();
      requestId++;
      passage = previousPassage;
      bubble.className = previousClasses;
      bubble.replaceChildren(...nodes);
      if (previousRefresh) refreshWordCard.set(bubble, previousRefresh);
      else refreshWordCard.delete(bubble);
      const backPin = bubble.querySelector('.pin-card');
      backPin?.replaceWith(pinButton(uiLanguage, pinned, pin));
      refreshVisibleSaveButtons();
      positionBubble();
      bubble.scrollTop = scroll;
      trigger.focus({ preventScroll: true });
    });
    const offset = Number(trigger.dataset.offset ?? context.indexOf(term));
    showBubble(term, offset < 0 ? context : nearbyContext(context, term, offset), anchor, true, true);
    bubble.focus({ preventScroll: true });
  }

  function resolvePair(text: string, context: string) {
    const pair = readingPair(context || text, configuredSource, configuredTarget, detectReadingSource);
    sourceLanguage = pair.source;
    targetLanguage = pair.target;
  }

  function showBubble(
    text: string,
    context: string,
    rect: Anchor | undefined,
    translateImmediately = false,
    nested = false,
    captionPair?: { source: string; target: string },
    caption?: HTMLElement,
  ) {
    if (!siteAllowed()) return;
    audio.stop();
    if (captionPair) {
      sourceLanguage = captionPair.source;
      targetLanguage = captionPair.target;
    } else if (!nested || !trail.length) resolvePair(text, context);
    text = readingSurface(text, sourceLanguage);
    if (!nested) {
      trail.length = 0;
      pinned = false;
      moved = false;
      watchCaption(caption);
      anchor = rect;
    }
    pendingSelection = null;
    hideHoverTip();
    selectionButton.classList.remove('open');
    bubble.replaceChildren();
    const sentence = classifySelection(text, sourceLanguage) === 'sentence';
    bubble.className = sentence ? 'bubble long open' : 'bubble word-card open';
    bubble.scrollTop = 0;
    passage = undefined;
    if (sentence) {
      refreshWordCard.delete(bubble);
      passage = passageCard(
        bubble,
        { text, context, sourceLanguage, language: targetLanguage, engine: translationEngine },
        {
          lang: uiLanguage,
          pinned,
          pin,
          close: closeBubble,
          speak: (button) => audio.play(button, text, sourceLanguage, uiLanguage === 'vi'),
          study: (translation) => {
            const item = {
              word: text,
              context: context || text,
              translation,
              sourceLanguage,
              targetLanguage,
              expectedOwnerId: cardOwnerId,
            };
            reading.record(item);
            return reading.panel(item);
          },
          retry: () => translateSelection(text, context),
          follow: (term, trigger) => followTerm(term, text, trigger),
        },
      );
      if (!trail.length) expansion.mount(bubble, uiLanguage);
    } else renderWordCard(bubble, text, context, null, 'Translating…');
    positionBubble();
    if (translateImmediately || autoTranslateSelection) translateSelection(text, context);
  }

  function translateSelection(text: string, context: string) {
    const currentRequest = ++requestId;
    passage?.loading();
    sendRuntimeMessage(
      {
        type: 'translate-selection',
        text,
        context,
        sourceLanguage,
        language: targetLanguage,
        engine: translationEngine,
      },
      (response) => {
        if (currentRequest !== requestId || !bubble.classList.contains('open')) return;
        if (typeof response.error === 'string') {
          if (passage) passage.fail(response.error);
          else
            reading.offline({ word: text, sourceLanguage, targetLanguage }, (cache) => {
              if (currentRequest !== requestId || !bubble.classList.contains('open')) return;
              renderWordCard(bubble, text, context, cache, cache ? '' : String(response.error), !!cache);
              positionBubble();
            });
        } else if (passage) passage.ready(response);
        else {
          const phrase = classifySelection(text, sourceLanguage) === 'phrase';
          const result =
            phrase && !response.senses
              ? {
                  ...response,
                  partOfSpeech: 'phrase',
                  lemma: text,
                }
              : response;
          renderWordCard(bubble, text, context, result, '', true);
        }
        positionBubble();
      },
    );
  }

  function createVocaMoriIcon(className: any) {
    const icon = document.createElement('img');
    icon.className = className;
    icon.alt = '';
    icon.addEventListener('error', () => {
      icon.hidden = true;
    });
    if (vocaMoriIconUrl) icon.src = vocaMoriIconUrl;
    return icon;
  }

  function closeBubble() {
    watchCaption();
    expansion.clear();
    audio.stop();
    sourceLanguage = configuredSource;
    targetLanguage = configuredTarget;
    cancelSelectionLookup();
    selectionLimit.textContent = '';
    openedSelection = undefined;
    pinned = false;
    moved = false;
    trail.length = 0;
    passage = undefined;
    requestId++;
    pendingSelection = null;
    bubble.classList.remove('open');
    selectionButton.classList.remove('open');
    hideHoverTip();
  }
}
