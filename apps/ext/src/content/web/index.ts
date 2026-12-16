import {
  resolveSpeechLocale,
  DEFAULT_PREFERENCES,
  libraryDecks,
  resolveSaveDeck,
  availablePronunciationAccents,
  formatPhonetic,
  selectPronunciation,
  type EnglishAccent,
  MAX_SELECTION_TRANSLATION_CHARS,
  siteAllowed as domainAllowed,
  wordsOnPage as matchingWordsOnPage,
  isRecord,
  resolveUiLanguage,
  t,
  translateFixedUi,
} from '@lingora/shared';
import { onRuntimeMessage, sendRuntimeMessageWithCallback as sendRuntimeMessage } from '../../platform/messaging';
import { onStorageChanged } from '../../platform/storage';
import {
  changedPreferences,
  readPreferencesWithCallback,
  saveContentPreferences,
} from '../../features/preferences/client';
import { makeDraggableCard } from './drag-card';
import { clearHighlights, discoverCandidates, highlightTree, isInEditableRegion } from './scan';
import type { HighlightKind } from '../../features/highlighting/mark';
import { WEB_BUBBLE_STYLES } from './bubble-styles';
import { isStagedWord, mountUndoNotices } from '../../ui/undo-notices';
import { speakPronunciation } from '../../features/dictionary/pronunciation';
import { abbreviatePartOfSpeech, isSingleWord, selectedWordToken, usesSentenceCard, wordIcon } from './bubble-helpers';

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
    autoTranslateSelection,
    savedWordHoverTranslation,
    activeDeck,
    newWordsEnabled,
    siteMode,
    siteRules,
    highlightStyle,
    highlightColor,
  } = DEFAULT_PREFERENCES;
  let deckRevision = 0,
    accountRevision = 0;
  let cardOwnerId: string | null | undefined;
  const reloadCardDecks = new WeakMap<HTMLSelectElement, () => void>();
  let knownWords = new Set<string>(),
    pendingSelection: any = null;
  let terms: string[] = [],
    candidateTerms: string[] = [],
    requestId = 0,
    hoverRequestId = 0,
    hoveredMark: any = null,
    hoverTipHovered = false,
    scheduled = false;
  let suppressSelection = false;
  let selectionLookupTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const listeners = onDispose ? new AbortController() : null;
  const eventOptions = { signal: listeners?.signal };
  const hoverCache = new Map();
  const lingoraIconUrl = (() => {
    try {
      return chrome.runtime.getURL('lingora-app-icon.png');
    } catch {
      return '';
    }
  })();

  const host = document.createElement('div');
  host.id = 'lingora-web-tools-root';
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
  style.textContent = WEB_BUBBLE_STYLES + undoCss;

  const bubble = document.createElement('section');
  bubble.className = 'bubble';
  bubble.setAttribute('role', 'dialog');
  bubble.tabIndex = -1;
  bubble.setAttribute('aria-label', ui('Translation'));
  bubble.setAttribute('aria-live', 'polite');
  makeDraggableCard(bubble, () => ({ width: innerWidth, height: innerHeight }));

  const refreshWordCard = new WeakMap<object, () => void>();
  const savedButtonRequests = new WeakMap<HTMLButtonElement, number>();
  const hoverTip = document.createElement('aside');
  hoverTip.className = 'hover-tip word-card';
  hoverTip.setAttribute('aria-live', 'polite');

  const selectionButton = document.createElement('button');
  selectionButton.className = 'selection-trigger';
  selectionButton.type = 'button';
  selectionButton.title = ui('Translate selected text');
  selectionButton.setAttribute('aria-label', ui('Translate selected text'));
  selectionButton.append(createLingoraIcon('selection-icon'));
  selectionButton.addEventListener('click', (event) => {
    if (!pendingSelection) return;
    const selected = pendingSelection;
    pendingSelection = null;
    showBubble(selected.text, selected.context, selected.rect, true);
    if (event?.detail === 0) bubble.focus?.();
  });
  shadow.append(style, bubble, hoverTip, selectionButton);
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
  document.documentElement.append(host);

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
      autoTranslateSelection,
      savedWordHoverTranslation,
      activeDeck,
      newWordsEnabled,
      siteMode,
      siteRules,
      highlightStyle,
      highlightColor,
    } = settings);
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
      hoverCache.clear();
      const next = changes.session.newValue;
      const old = changes.session.oldValue;
      const owner = isRecord(next) && typeof next.userId === 'string' ? next.userId : null;
      const previousOwner = isRecord(old) && typeof old.userId === 'string' ? old.userId : null;
      cardOwnerId = owner;
      if (owner !== previousOwner) activeDeck = DEFAULT_PREFERENCES.activeDeck;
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
        document.querySelectorAll<HTMLElement>('[data-lingora-new-word]').forEach((mark) => {
          mark.title = ui('Suggested word · click to look up');
        });
        if (bubble.classList.contains('open')) {
          if (bubble.classList.contains('long')) refreshLongCardLanguage();
          else refreshWordCard.get(bubble)?.();
        }
        if (hoverTip.classList.contains('open')) refreshWordCard.get(hoverTip)?.();
      }
      const nextSource = settings.sourceLanguage ?? sourceLanguage;
      const nextTarget = settings.targetLanguage ?? targetLanguage;
      const nextEngine = settings.translationEngine ?? translationEngine;
      if (
        nextSource !== sourceLanguage ||
        nextTarget !== targetLanguage ||
        nextEngine !== translationEngine ||
        changes.siliconflowModel
      ) {
        closeBubble();
        hoverCache.clear();
      }
      sourceLanguage = nextSource;
      targetLanguage = nextTarget;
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
      pronunciationAccent = settings.pronunciationAccent ?? pronunciationAccent;
      autoTranslateSelection = settings.autoTranslateSelection ?? autoTranslateSelection;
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

  sendRuntimeMessage({ type: 'get-highlight-words' }, (response) => {
    if (!disposed && !response?.error) setTerms(response?.words || []);
  });

  const unsubscribeMessages = onRuntimeMessage((value, _sender, sendResponse) => {
    if (!isRecord(value)) return;
    const message = value as { type?: string; words?: string[]; word?: string; context?: string; rect?: DOMRect };
    if (message?.type === 'refresh-highlights') setTerms(message.words || []);
    if (message?.type === 'open-word-card' && isSingleWord(message.word || '')) {
      // The caption click's mouseup may have queued a page selection check.
      cancelSelectionLookup();
      suppressSelection = false;
      hideHoverTip();
      showBubble(message.word, message.context || message.word, message.rect, true);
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
      scheduleSelectionLookup();
    },
    eventOptions,
  );
  document.addEventListener(
    'click',
    (event) => {
      const mark = (event.target as Element | null)?.closest?.(
        'mark[data-lingora-new-word],mark[data-lingora-highlight]',
      );
      if (!mark) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (mark.closest('a[href]')) {
        event.preventDefault();
        event.stopPropagation();
      }
      suppressSelection = true;
      const word = (mark.textContent || '').trim();
      const context = markContext(mark);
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
      if (event.shiftKey || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        scheduleSelectionLookup();
      }
    },
    eventOptions,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeBubble();
    },
    eventOptions,
  );
  window.addEventListener?.(
    'resize',
    () => {
      if (bubble.classList.contains('open')) keepCardInViewport(bubble);
      if (hoverTip.classList.contains('open')) keepCardInViewport(hoverTip);
    },
    eventOptions,
  );
  document.addEventListener(
    'scroll',
    (event) => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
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
    if (!terms.length && !candidateTerms.length) return;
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
    cancelSelectionLookup();
    requestId++;
    hoverRequestId++;
    accountRevision++;
    listeners?.abort();
    unsubscribeStorage();
    unsubscribeMessages();
    undoNotices?.dispose();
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
    return domainAllowed(domain, siteMode, siteRules);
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
      allowed && newWordsEnabled && sourceLanguage === 'en' && document.body
        ? discoverCandidates(document.body, terms, knownWords)
        : [];
    if (allowed) {
      renderHighlights(document.body, terms, 'saved');
      renderHighlights(document.body, candidateTerms, 'new');
    }
  }

  function scheduleSelectionLookup() {
    cancelSelectionLookup();
    selectionLookupTimer = setTimeout(lookupSelection, 0);
  }

  function cancelSelectionLookup() {
    if (selectionLookupTimer === undefined) return;
    clearTimeout(selectionLookupTimer);
    selectionLookupTimer = undefined;
  }

  function lookupSelection() {
    selectionLookupTimer = undefined;
    if (disposed) return;
    if (suppressSelection) {
      suppressSelection = false;
      return;
    }
    const selection = window.getSelection();
    const text = selection?.toString().trim().normalize('NFC').replace(/\s+/g, ' ') || '';
    if (!text || text.length > MAX_SELECTION_TRANSLATION_CHARS || !selection?.rangeCount) {
      if (!text) closeBubble();
      return;
    }
    const range = selection.getRangeAt(0);
    if (
      isInEditableRegion(selection.anchorNode) ||
      isInEditableRegion(selection.focusNode) ||
      selection.anchorNode?.parentElement?.closest('input,textarea,select')
    ) {
      return;
    }
    const contextElement =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    const contextRoot = contextElement?.closest('p,li,blockquote,td,th,h1,h2,h3,h4,article,section') || contextElement;
    const context = ((contextRoot as HTMLElement | null)?.innerText || contextRoot?.textContent || text)
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 2000);
    hideHoverTip();
    const rect = range.getBoundingClientRect();
    const word = selectedWordToken(text);
    if (autoTranslateSelection && !word) showBubble(text, context, rect);
    else showSelectionTrigger(word || text, context, rect);
  }

  function showSelectionTrigger(text: any, context: any, rect: any) {
    requestId++;
    bubble.classList.remove('open');
    pendingSelection = { text, context, rect };
    const left = Math.max(8, Math.min(innerWidth - 44, rect.right + 6));
    const top = Math.max(8, rect.top - 42);
    selectionButton.style.left = left + 'px';
    selectionButton.style.top = top + 'px';
    selectionButton.classList.add('open');
  }

  function showSavedWordTranslation(event: any) {
    if (!savedWordHoverTranslation || hoverTip.classList.contains('word-detail-open')) return;
    const mark = (event.target as Element | null)?.closest?.('mark[data-lingora-highlight]');
    if (!mark || mark === hoveredMark) return;
    hoveredMark = mark;
    const request = ++hoverRequestId;
    const word = (mark.textContent || '').trim();
    const context = markContext(mark);
    const rect = mark.getBoundingClientRect();
    const left = Math.max(12, Math.min(innerWidth - Math.min(380, innerWidth - 24) - 12, rect.left));
    const below = rect.bottom + 7;
    const estimatedHeight = Math.min(250, innerHeight * 0.7);
    const top = below + estimatedHeight < innerHeight - 12 ? below : Math.max(12, rect.top - estimatedHeight - 8);
    hoverTip.style.left = left + 'px';
    hoverTip.style.top = top + 'px';
    hoverTip.classList.add('open');
    renderWordCard(hoverTip, word, context, null, 'Translating…', false);

    const key = sourceLanguage + ':' + targetLanguage + ':' + translationEngine + ':' + word.toLocaleLowerCase();
    if (hoverCache.has(key)) {
      renderWordCard(hoverTip, word, context, hoverCache.get(key), '', false);
      return;
    }
    sendRuntimeMessage(
      {
        type: 'translate-selection',
        text: word,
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
        if (hoverCache.size >= 300) {
          const oldest = hoverCache.keys().next().value;
          if (oldest !== undefined) hoverCache.delete(oldest);
        }
        hoverCache.set(key, response);
        renderWordCard(hoverTip, word, context, response, '', false);
      },
    );
  }

  function markContext(mark: any) {
    const block = mark.parentElement?.closest?.('p,li,blockquote,td,th,h1,h2,h3,h4') || mark.parentElement;
    return (block?.innerText || block?.textContent || mark.textContent || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 2000);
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
    refreshWordCard.set(container, () => renderWordCard(container, word, context, result, error, false, detail));
    const header = document.createElement('div');
    header.className = 'hover-header';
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
    label.textContent = detail ? t(uiLanguage, 'wordDetails') : word;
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
    saveGroup.append(saved, deckSelect);
    actions.append(known, saveGroup, close);
    header.append(label, actions);
    container.replaceChildren(header);
    updateSavedButton(saved, word);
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
    loadCardDecks();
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
      sendRuntimeMessage({ type: 'list-word-deletion-candidates', word, targetLanguage }, (response) => {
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
                status.textContent = uiLanguage === 'vi' ? `Đã chuyển từ sang ${chosen}.` : `Moved word to ${chosen}.`;
              updateSavedButton(saved, word);
              selectDestination(true);
            },
          );
        };
        if (!items.length) {
          restore(ui('No saved words match this search.'));
          return;
        }
        if (items.length === 1) {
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
      });
    });
    if (detail) {
      const heading = document.createElement('h2');
      heading.className = 'word-detail-heading';
      heading.textContent = word;
      container.append(heading);
    }

    if (result?.phonetic || Object.keys(result?.pronunciations || {}).length) {
      renderPronunciation(word, result, container);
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
    } else if (error) {
      const message = document.createElement('p');
      message.className = 'hover-error';
      message.textContent = ui(error);
      container.append(message);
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

      const sectionTitle = document.createElement('h3');
      sectionTitle.className = 'word-detail-section-title';
      sectionTitle.textContent = t(uiLanguage, 'englishDefinitions');
      container.append(sectionTitle);
      if (!definitions.length) {
        const empty = document.createElement('p');
        empty.className = 'word-detail-empty';
        empty.textContent = t(uiLanguage, 'noDefinitions');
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
        source.textContent = ui('Definitions · Free Dictionary API');
        container.append(source);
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
    footer.append(queryCount);
    if (error && error !== 'Translating…') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'word-retry';
      retry.textContent = `↻ ${t(uiLanguage, 'tryAgain')}`;
      retry.addEventListener('click', () => {
        renderWordCard(container, word, context, null, 'Translating…', false);
        if (container === bubble) {
          translateSelection(word, context, null);
          return;
        }
        const request = ++hoverRequestId;
        sendRuntimeMessage(
          {
            type: 'translate-selection',
            text: word,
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
    setWordDetailMode(container, detail);
    if (result) {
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
    keepCardInViewport(container);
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
      phonetic.textContent = formatPhonetic(variant?.phonetic || result.phonetic);
    };
    if (available.length > 1) {
      accent.addEventListener('click', () => {
        pronunciationAccent = currentAccent === 'US' ? 'UK' : 'US';
        void saveContentPreferences({ pronunciationAccent }).catch(() => {});
        update();
      });
    }
    speak.addEventListener('click', () =>
      speakPronunciation(
        word,
        result,
        sourceLanguage,
        currentAccent ?? pronunciationAccent,
        () => {},
        () => speak.isConnected !== false,
      ),
    );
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
      const select = button.closest?.('.word-save-group')?.querySelector<HTMLSelectElement>('.word-deck-select');
      const saving = button.dataset.saving === 'true';
      button.disabled = unavailable || saving;
      if (select) select.disabled = unavailable || saving;
    };
    if (!terms.some((term) => term.toLocaleLowerCase() === word.toLocaleLowerCase())) {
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
    sendRuntimeMessage({ type: 'list-word-deletion-candidates', word, targetLanguage }, (response) => {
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
    });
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
      sendRuntimeMessage({ type: 'list-word-deletion-candidates', word, targetLanguage }, (response) => {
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
          sendRuntimeMessage({ type: 'stage-word-deletion', ...item, expectedOwnerId: response.ownerId }, (staged) => {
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
              undoNotices ??= mountUndoNotices(shadow, ui, () => {
                const account = accountRevision;
                sendRuntimeMessage({ type: 'get-highlight-words' }, (latest) => {
                  if (disposed || accountRevision !== account || latest.error) return;
                  // A different sense may already keep the same surface term highlighted.
                  if (!setTerms(latest.words || [])) refreshVisibleSaveButtons();
                });
              });
              undoNotices.refresh();
            }
            button.disabled = false;
            sendRuntimeMessage({ type: 'get-highlight-words' }, (latest) => {
              if (!latest.error) {
                setTerms(latest.words || []);
                updateSavedButton(button, word);
              }
            });
          });
        };
        if (items.length === 1) {
          stage(items[0]);
          return;
        }
        if (!items.length) {
          fail(ui('No saved words match this search.'));
          sendRuntimeMessage({ type: 'get-highlight-words' }, (latest) => {
            if (!latest.error) setTerms(latest.words || []);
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
      });
      return;
    }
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
          partOfSpeech: result?.definitions?.[0]?.partOfSpeech,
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
    const mark = (event.target as Element | null)?.closest?.('mark[data-lingora-highlight]');
    if (mark && mark !== hoveredMark) return;
    if (mark && event.relatedTarget && mark.contains(event.relatedTarget)) return;
    const current = hoveredMark;
    setTimeout(() => {
      if (hoveredMark === current && !hoverTipHovered && !isHoverTipBusy()) {
        hideHoverTip();
      }
    }, 80);
  }

  function hideHoverTip() {
    hoverTipHovered = false;
    hoveredMark = null;
    hoverRequestId++;
    hoverTip.classList.remove('open');
    hoverTip.classList.remove('word-detail-open');
  }

  function showBubble(text: any, context: any, rect: any, translateImmediately = false) {
    requestId++;
    pendingSelection = null;
    hideHoverTip();
    selectionButton.classList.remove('open');
    bubble.replaceChildren();
    bubble.classList.remove('word-detail-open');
    const sentenceCard = usesSentenceCard(text);
    if (sentenceCard) refreshWordCard.delete(bubble);
    const shouldTranslate = autoTranslateSelection || translateImmediately;
    bubble.classList.toggle('word-card', !sentenceCard);
    bubble.classList.toggle('long', sentenceCard);
    bubble.classList.add('open');
    const width = sentenceCard ? Math.min(680, innerWidth - 24) : Math.min(380, innerWidth - 24);
    bubble.style.left = Math.max(12, Math.min(innerWidth - width - 12, rect.left + rect.width / 2 - width / 2)) + 'px';
    const popupHeight = sentenceCard ? Math.min(560, innerHeight * 0.8) : Math.min(250, innerHeight * 0.7);
    const below = rect.bottom + 10;
    bubble.style.top =
      (below + popupHeight < innerHeight - 12 ? below : Math.max(12, rect.top - popupHeight - 10)) + 'px';
    if (!sentenceCard) {
      renderWordCard(bubble, text, context, null, shouldTranslate ? 'Translating…' : 'Click to translate.', false);
      if (shouldTranslate) translateSelection(text, context, null);
      return;
    }
    const head = document.createElement('div');
    head.className = 'long-head';
    const brand = document.createElement('div');
    brand.className = 'long-brand';
    brand.title = ui('Drag to move this card');
    const mark = document.createElement('img');
    mark.className = 'long-mark';
    mark.alt = '';
    mark.addEventListener('error', () => {
      mark.hidden = true;
    });
    if (lingoraIconUrl) mark.src = lingoraIconUrl;
    brand.append(mark, document.createTextNode('Lingora'));
    const dragHint = document.createElement('span');
    dragHint.className = 'drag-hint';
    dragHint.textContent = ui('Drag to move');
    brand.append(dragHint);
    const tools = document.createElement('div');
    tools.className = 'long-tools';
    const translate = makeLongTool('Translate selected text', 'languages', () =>
      translateSelection(text, context, status),
    );
    const speak = makeLongTool('Read selected text', 'speaker', () => speakText(text, sourceLanguage));
    const copy = makeLongTool('Copy translation', 'copy', async () => {
      const translated = bubble.querySelector('.long-translation')?.textContent;
      if (!translated) return;
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(translated);
        status.textContent = ui('Translation copied.');
        copy.innerHTML = wordIcon('check');
        setTimeout(() => {
          if (copy.isConnected) copy.innerHTML = wordIcon('copy');
        }, 1800);
      } catch {
        status.textContent = ui('Copy failed. Check clipboard permissions.');
      }
    });
    const save = makeLongTool('Save sentence to Learning Center', 'heart', () => {});
    save.classList.add('sentence-save');
    save.disabled = true;
    save.setAttribute('aria-pressed', 'false');
    const close = makeLongTool('Close', 'close', closeBubble);
    tools.append(translate, speak, copy, save, close);
    head.append(brand, tools);
    bubble.append(head);
    const content = document.createElement('div');
    content.className = 'long-content';
    const source = document.createElement('p');
    source.className = 'long-source';
    source.textContent = text;
    const status = document.createElement('p');
    status.className = 'long-status';
    status.setAttribute('role', 'status');
    status.textContent = shouldTranslate ? ui('Translating…') : ui('Use the translate button above.');
    content.append(source, status);
    bubble.append(content);
    keepCardInViewport(bubble);
    if (shouldTranslate) translateSelection(text, context, status);
  }

  function translateSelection(text: any, context: any, status: any) {
    const currentRequest = ++requestId;
    if (status) status.textContent = ui('Translating selection…');
    const previousSave = bubble.querySelector<HTMLButtonElement>('.sentence-save');
    if (previousSave) previousSave.disabled = true;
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
          if (isSingleWord(text)) {
            renderWordCard(bubble, text, context, null, response.error, false);
          } else if (status) {
            status.textContent = ui(response?.error || 'Translation unavailable. Check your connection and try again.');
          }
          return;
        }
        if (usesSentenceCard(text)) renderLongTranslation(resultWithDefaults(response, text), context);
        else renderWordCard(bubble, text, context, response || {}, '', true);
      },
    );
  }

  function resultWithDefaults(response: any, text: any) {
    return {
      ...(response || {}),
      sourceText: text,
    };
  }

  function makeLongTool(label: any, icon: any, onClick: any) {
    const button = document.createElement('button');
    button.className = icon === 'languages' ? 'long-tool translate-tool' : 'long-tool';
    button.type = 'button';
    button.innerHTML = wordIcon(icon);
    button.setAttribute('data-i18n-label', label);
    button.title = ui(label);
    button.setAttribute('aria-label', ui(label));
    button.addEventListener('click', onClick);
    return button;
  }

  function createLingoraIcon(className: any) {
    const icon = document.createElement('img');
    icon.className = className;
    icon.alt = '';
    icon.addEventListener('error', () => {
      icon.hidden = true;
    });
    if (lingoraIconUrl) icon.src = lingoraIconUrl;
    return icon;
  }

  function canSaveSentence(sourceText: any, translatedText: any) {
    return (
      typeof sourceText === 'string' &&
      sourceText.trim().length > 0 &&
      sourceText.trim().length <= 2000 &&
      typeof translatedText === 'string' &&
      translatedText.trim().length > 0 &&
      translatedText.trim().length <= 2000
    );
  }

  function renderLongTranslation(result: any, context = '') {
    const content = bubble.querySelector('.long-content');
    if (!content) return;
    const source = content.querySelector('.long-source');
    const status = content.querySelector('.long-status');
    const translation = document.createElement('p');
    translation.className = 'long-translation';
    translation.textContent = result.translation || ui('Translation unavailable. Check your connection and try again.');
    if (status) status.textContent = '';
    content.replaceChildren(...(source ? [source] : []), translation, ...(status ? [status] : []));
    if (!result.translation) {
      if (status) status.textContent = translation.textContent;
      translation.remove();
      return;
    }

    const metaBar = document.createElement('div');
    metaBar.className = 'long-meta-bar';
    const engineBadge = document.createElement('span');
    engineBadge.className = 'engine-pill';
    engineBadge.textContent = String(result.engine || translationEngine).toUpperCase();
    metaBar.append(engineBadge);

    if (result.analysis && Array.isArray(result.analysis.keyTerms) && result.analysis.keyTerms.length) {
      const levelInfo = document.createElement('span');
      levelInfo.className = 'analysis-level';
      levelInfo.dataset.wordCount = String(result.analysis.wordCount || 0);
      levelInfo.dataset.level = String(result.analysis.estimatedLevel || 'B1-B2');
      levelInfo.textContent = t(uiLanguage, 'wordLevel', {
        count: result.analysis.wordCount || 0,
        level: result.analysis.estimatedLevel || 'B1-B2',
      });
      metaBar.append(levelInfo);
      content.append(metaBar);

      const analysisBox = document.createElement('div');
      analysisBox.className = 'analysis-box';
      const analysisHead = document.createElement('div');
      analysisHead.className = 'analysis-head';
      analysisHead.textContent = t(uiLanguage, 'keyVocabulary');
      const chipWrap = document.createElement('div');
      chipWrap.className = 'term-chips';
      for (const item of result.analysis.keyTerms) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'term-chip';
        chip.textContent = `+ ${item.word} (${item.role || 'term'})`;
        chip.addEventListener('click', () => {
          chip.disabled = true;
          sendRuntimeMessage(
            {
              type: 'save-word',
              item: {
                word: item.word,
                lemma: item.lemma,
                partOfSpeech: item.role,
                context: context || result.sourceText || '',
                deck: activeDeck,
                sourceLanguage,
                targetLanguage,
              },
            },
            (res) => {
              if (!res?.error) {
                chip.textContent = `✓ ${item.word}`;
                setTerms([...terms, item.word]);
              } else {
                chip.disabled = false;
              }
            },
          );
        });
        chipWrap.append(chip);
      }
      analysisBox.append(analysisHead, chipWrap);
      content.append(analysisBox);
    } else {
      content.append(metaBar);
    }
    const sourceText = result.sourceText || source?.textContent || '';
    const save = bubble.querySelector<HTMLButtonElement>('.sentence-save');
    if (save) {
      save.disabled = !canSaveSentence(sourceText, result.translation);
      save.classList.remove('active');
      save.setAttribute('aria-pressed', 'false');
      save.title = t(uiLanguage, 'saveSentenceLabel');
      save.setAttribute('aria-label', save.title);
      const translationRequest = requestId;
      save.onclick = () => {
        save.disabled = true;
        if (status) status.textContent = t(uiLanguage, 'saving');
        sendRuntimeMessage(
          {
            type: 'save-selection-sentence',
            sourceText,
            translatedText: result.translation,
            sourceLanguage,
            targetLanguage,
          },
          (response) => {
            if (save.isConnected === false || translationRequest !== requestId) return;
            if (response?.error) {
              save.disabled = false;
              if (status) status.textContent = ui(String(response.error));
              return;
            }
            save.classList.add('active');
            save.setAttribute('aria-pressed', 'true');
            save.title = t(uiLanguage, 'savedSentence');
            save.setAttribute('aria-label', save.title);
            if (status)
              status.textContent = response?.pending
                ? t(uiLanguage, 'willSync')
                : ui('Sentence saved to Learning Center');
          },
        );
      };
    }
    keepCardInViewport(bubble);
  }

  function refreshLongCardLanguage() {
    const brand = bubble.querySelector<HTMLElement>('.long-brand');
    if (brand) brand.title = ui('Drag to move this card');
    const hint = bubble.querySelector('.drag-hint');
    if (hint) hint.textContent = ui('Drag to move');
    for (const button of bubble.querySelectorAll<HTMLButtonElement>('.long-tool[data-i18n-label]')) {
      const label = ui(button.dataset.i18nLabel || '');
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    const status = bubble.querySelector('.long-status');
    if (status?.textContent) status.textContent = ui(status.textContent);
    const heading = bubble.querySelector('.analysis-head');
    if (heading) heading.textContent = t(uiLanguage, 'keyVocabulary');
    const level = bubble.querySelector<HTMLElement>('.analysis-level');
    if (level)
      level.textContent = t(uiLanguage, 'wordLevel', {
        count: level.dataset.wordCount || 0,
        level: level.dataset.level || 'B1-B2',
      });
    const save = bubble.querySelector<HTMLButtonElement>('.sentence-save');
    if (save) {
      save.title = t(uiLanguage, save.classList.contains('active') ? 'savedSentence' : 'saveSentenceLabel');
      save.setAttribute('aria-label', save.title);
    }
  }

  function speakText(text: any, language: any) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = resolveSpeechLocale(language);
    window.speechSynthesis.speak(utterance);
  }

  function closeBubble() {
    requestId++;
    pendingSelection = null;
    bubble.classList.remove('open');
    selectionButton.classList.remove('open');
    hideHoverTip();
  }
}
