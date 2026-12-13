import {
  resolveSpeechLocale, normalizeTranslationEngine as normalizeEngine,
  DEFAULT_HIGHLIGHT_COLOR, DEFAULT_HIGHLIGHT_STYLE, DEFAULT_AUTO_TRANSLATE_SELECTION, MAX_SELECTION_TRANSLATION_CHARS,
  normalizeHighlightColor, normalizeHighlightStyle,
  siteAllowed as domainAllowed,
  CJK_CHAR, escapeRegExp, wordsOnPage as matchingWordsOnPage, isRecord,
  resolveUiLanguage, t, translateFixedUi,
} from "@lingora/shared";
import { sendRuntimeMessageWithCallback } from "../shared/messaging";

function sendRuntimeMessage(message: unknown, callback?: (response: Record<string, any>) => void): boolean {
  return sendRuntimeMessageWithCallback(message, callback);
}
import { onStorageChanged, readSyncWithCallback } from "../shared/storage";
import { makeDraggableCard } from "./drag-card";
import { WEB_BUBBLE_STYLES } from "./web-bubble-styles";
import { showUndoDeletion } from "../ui/undo-deletion";
import { abbreviatePartOfSpeech, isSingleWord, selectedWordToken, usesSentenceCard, wordIcon } from "./web-bubble-helpers";

export function startWebContent() {
  if (window.top !== window) return;
  let uiLanguage = resolveUiLanguage(undefined, typeof navigator === "undefined" ? "en" : navigator.language);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  let sourceLanguage = "en",
    targetLanguage = "vi",
    translationEngine = "google",
    pronunciationAccent = "US",
    autoTranslateSelection = DEFAULT_AUTO_TRANSLATE_SELECTION,
    savedWordHoverTranslation = true,
    activeDeck = "My words";
  let newWordsEnabled = false,
    siteMode = "blacklist",
    siteRules: { blacklist: string[]; whitelist: string[] } = { blacklist: [], whitelist: [] },
    highlightStyle: string = DEFAULT_HIGHLIGHT_STYLE,
    highlightColor: string = DEFAULT_HIGHLIGHT_COLOR;
  let deckRevision = 0, accountRevision = 0;
  let knownWords = new Set<string>(),
    pendingSelection: any = null;
  let terms: any[] = [],
    candidateTerms: any[] = [],
    requestId = 0,
    hoverRequestId = 0,
    hoveredMark: any = null,
    hoverTipHovered = false,
    scheduled = false;
  let suppressSelection = false;
  const hoverCache = new Map();
  const lingoraIconUrl = (() => {
    try {
      return chrome.runtime.getURL("lingora-app-icon.png");
    } catch {
      return "";
    }
  })();

  const host = document.createElement("div");
  host.id = "lingora-web-tools-root";
  host.lang = uiLanguage;
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
  const shadow = host.attachShadow({ mode: "open" });
  const syncTheme = () => { host.setAttribute("data-theme", document.documentElement?.dataset?.theme || "system"); };
  syncTheme();
  if (typeof MutationObserver === "function") new MutationObserver(syncTheme)
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const style = document.createElement("style");
  style.textContent = WEB_BUBBLE_STYLES;

  const bubble = document.createElement("section");
  bubble.className = "bubble";
  bubble.setAttribute("role", "dialog");
  bubble.tabIndex = -1;
  bubble.setAttribute("aria-label", ui("Translation"));
  bubble.setAttribute("aria-live", "polite");
  makeDraggableCard(bubble, () => ({ width: innerWidth, height: innerHeight }));

  const refreshWordCard = new WeakMap<object, () => void>();
  const savedButtonRequests = new WeakMap<HTMLButtonElement, number>();
  const hoverTip = document.createElement("aside");
  hoverTip.className = "hover-tip word-card";
  hoverTip.setAttribute("aria-live", "polite");

  const selectionButton = document.createElement("button");
  selectionButton.className = "selection-trigger";
  selectionButton.type = "button";
  selectionButton.title = ui("Translate selected text");
  selectionButton.setAttribute("aria-label", ui("Translate selected text"));
  selectionButton.append(createLingoraIcon("selection-icon"));
  selectionButton.addEventListener("click", event => {
    if (!pendingSelection) return;
    const selected = pendingSelection;
    pendingSelection = null;
    showBubble(selected.text, selected.context, selected.rect, true);
    if (event?.detail === 0) bubble.focus?.();
  });
  shadow.append(style, bubble, hoverTip, selectionButton);

  hoverTip.addEventListener("pointerenter", () => {
    hoverTipHovered = true;
  });
  hoverTip.addEventListener("pointerleave", () => {
    hoverTipHovered = false;
    if (!isHoverTipBusy()) hideHoverTip();
  });
  hoverTip.addEventListener("focusout", () => {
    setTimeout(() => { if (!hoverTipHovered && !isHoverTipBusy()) hideHoverTip(); }, 0);
  });
  function isHoverTipBusy() {
    return hoverTip.classList.contains("word-detail-open") ||
      Boolean(shadow.activeElement && hoverTip.contains(shadow.activeElement)) ||
      Boolean(hoverTip.querySelector(".word-move-picker, .word-delete-picker"));
  }
  document.documentElement.append(host);

  function syncQueuedSentences() {
    sendRuntimeMessage({ type: "sync-pending-sentences" });
  }
  window.addEventListener?.("online", syncQueuedSentences);
  syncQueuedSentences();

  readSyncWithCallback(
    {
      sourceLanguage: "en",
      targetLanguage: "vi",
      uiLanguage,
      translationEngine: "google",
      pronunciationAccent: "US",
      autoTranslateSelection: DEFAULT_AUTO_TRANSLATE_SELECTION,
      savedWordHoverTranslation: true,
      knownWords: [] as string[],
      activeDeck: "My words",
      newWordsEnabled: false,
      siteMode: "blacklist",
      siteRules: { blacklist: [], whitelist: [] },
      highlightStyle: DEFAULT_HIGHLIGHT_STYLE,
      highlightColor: DEFAULT_HIGHLIGHT_COLOR,
    },
    settings => {
      sourceLanguage = settings.sourceLanguage;
      targetLanguage = settings.targetLanguage;
      uiLanguage = resolveUiLanguage(settings.uiLanguage, typeof navigator === "undefined" ? "en" : navigator.language);
      host.lang = uiLanguage;
      bubble.setAttribute("aria-label", ui("Translation"));
      selectionButton.title = ui("Translate selected text");
      selectionButton.setAttribute("aria-label", ui("Translate selected text"));
      translationEngine = normalizeEngine(settings.translationEngine);
      pronunciationAccent = settings.pronunciationAccent === "UK" ? "UK" : "US";
      autoTranslateSelection = settings.autoTranslateSelection;
      savedWordHoverTranslation = settings.savedWordHoverTranslation;
      activeDeck = settings.activeDeck || "My words";
      newWordsEnabled = Boolean(settings.newWordsEnabled);
      siteMode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
      siteRules = settings.siteRules || { blacklist: [], whitelist: [] };
      highlightStyle = normalizeHighlightStyle(settings.highlightStyle);
      highlightColor = normalizeHighlightColor(settings.highlightColor);
      knownWords = new Set(
        (settings.knownWords || [])
          .filter(word => typeof word === "string")
          .map(word => word.toLocaleLowerCase()),
      );
      refreshHighlights();
    },
  );

  onStorageChanged((changes, area) => {
    if (area === "local" && changes.session) {
      accountRevision++;
      deckRevision++;
      shadow.querySelectorAll(".word-delete-picker").forEach(picker => picker.remove());
      shadow.querySelectorAll(".word-move-picker").forEach(picker => picker.remove());
      shadow.querySelectorAll<HTMLSelectElement>(".word-deck-select").forEach(select => { delete select.dataset.savedDeck; select.disabled = false; select.value = activeDeck; });
      shadow.querySelectorAll<HTMLButtonElement>(".saved-word-button").forEach(button => updateSavedButton(button, button.dataset.word || ""));
    }
    if (area === "sync") {
      if (changes.uiLanguage) {
        uiLanguage = resolveUiLanguage(changes.uiLanguage.newValue, typeof navigator === "undefined" ? "en" : navigator.language);
        host.lang = uiLanguage;
        bubble.setAttribute("aria-label", ui("Translation"));
        selectionButton.title = ui("Translate selected text");
        selectionButton.setAttribute("aria-label", ui("Translate selected text"));
        document.querySelectorAll<HTMLElement>("[data-lingora-new-word]").forEach(mark => { mark.title = ui("Suggested word · click to look up"); });
        if (bubble.classList.contains("open")) {
          if (bubble.classList.contains("long")) refreshLongCardLanguage();
          else refreshWordCard.get(bubble)?.();
        }
        if (hoverTip.classList.contains("open")) refreshWordCard.get(hoverTip)?.();
      }
      if (typeof changes.sourceLanguage?.newValue === "string") sourceLanguage = changes.sourceLanguage.newValue;
      if (typeof changes.targetLanguage?.newValue === "string") targetLanguage = changes.targetLanguage.newValue;
      if (changes.targetLanguage) {
        deckRevision++;
        shadow.querySelectorAll(".word-delete-picker, .word-move-picker").forEach(picker => picker.remove());
        shadow.querySelectorAll<HTMLSelectElement>(".word-deck-select").forEach(select => { delete select.dataset.savedDeck; select.value = activeDeck; });
        shadow.querySelectorAll<HTMLButtonElement>(".saved-word-button").forEach(button => updateSavedButton(button, button.dataset.word || ""));
      }
      if (changes.translationEngine) {
        translationEngine = normalizeEngine(changes.translationEngine.newValue);
      }
      if (
        typeof changes.pronunciationAccent?.newValue === "string" &&
        ["US", "UK"].includes(changes.pronunciationAccent.newValue)
      ) {
        pronunciationAccent = changes.pronunciationAccent.newValue;
      }
      if (typeof changes.autoTranslateSelection?.newValue === "boolean") {
        autoTranslateSelection = changes.autoTranslateSelection.newValue;
      }
      if (typeof changes.savedWordHoverTranslation?.newValue === "boolean") {
        savedWordHoverTranslation = changes.savedWordHoverTranslation.newValue;
        if (!savedWordHoverTranslation) hideHoverTip();
      }
      if (changes.activeDeck) {
        deckRevision++;
        shadow.querySelectorAll(".word-move-picker").forEach(picker => picker.remove());
        activeDeck = typeof changes.activeDeck.newValue === "string" ? changes.activeDeck.newValue : "My words";
        for (const select of shadow.querySelectorAll<HTMLSelectElement>(".word-deck-select")) {
          if (![...select.options].some(option => option.value === activeDeck)) {
            const option = document.createElement("option"); option.value = activeDeck; option.textContent = activeDeck; select.append(option);
          }
          select.value = select.dataset.savedDeck ?? activeDeck;
        }
        shadow.querySelectorAll<HTMLButtonElement>(".saved-word-button").forEach(button => updateSavedButton(button, button.dataset.word || ""));
      }
      if (changes.newWordsEnabled) newWordsEnabled = Boolean(changes.newWordsEnabled.newValue);
      if (changes.siteMode) {
        siteMode = changes.siteMode.newValue === "whitelist" ? "whitelist" : "blacklist";
      }
      if (changes.siteRules) {
        const value = changes.siteRules.newValue as typeof siteRules | undefined;
        siteRules = value || { blacklist: [], whitelist: [] };
      }
      if (changes.highlightStyle) {
        highlightStyle = normalizeHighlightStyle(changes.highlightStyle.newValue);
      }
      if (changes.highlightColor) {
        highlightColor = normalizeHighlightColor(changes.highlightColor.newValue);
      }
      if (changes.knownWords) {
        knownWords = new Set(
          (Array.isArray(changes.knownWords.newValue) ? changes.knownWords.newValue : [])
            .filter((word): word is string => typeof word === "string")
            .map(word => word.toLocaleLowerCase()),
        );
        for (const button of [
          ...hoverTip.querySelectorAll<HTMLButtonElement>(".known-status"),
          ...bubble.querySelectorAll<HTMLButtonElement>(".known-status"),
        ]) {
          updateKnownButton(button, button.dataset.word || "");
        }
      }
      if (
        [
          "newWordsEnabled",
          "siteMode",
          "siteRules",
          "highlightStyle",
          "highlightColor",
          "knownWords",
        ].some(name => changes[name])
      ) {
        refreshHighlights();
      }
    }
  });

  sendRuntimeMessage({ type: "get-highlight-words" }, response => {
    if (!response?.error) setTerms(response?.words || []);
  });

  chrome.runtime.onMessage.addListener((value, _sender, sendResponse) => {
    if (!isRecord(value)) return;
    const message = value as { type?: string; words?: string[]; word?: string; context?: string; rect?: DOMRect };
    if (message?.type === "refresh-highlights") setTerms(message.words || []);
    if (message?.type === "open-word-card" && isSingleWord(message.word || "")) {
      hideHoverTip();
      showBubble(message.word, message.context || message.word, message.rect, true);
      sendResponse({ ok: true });
    }
    if (message?.type === "get-page-vocabulary") {
      sendResponse({ words: wordsOnPage() });
    }
  });

  document.addEventListener("mouseup", event => {
    if (event?.composedPath?.().includes(host) === true) return;
    setTimeout(lookupSelection, 0);
  });
  document.addEventListener("click", event => {
    const mark = (event.target as Element | null)?.closest?.("mark[data-lingora-new-word],mark[data-lingora-highlight]");
    if (!mark) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (mark.closest("a[href]")) { event.preventDefault(); event.stopPropagation(); }
    suppressSelection = true;
    const word = (mark.textContent || "").trim();
    const context = markContext(mark);
    showBubble(word, context, mark.getBoundingClientRect(), true);
  });
  document.addEventListener("pointerover", showSavedWordTranslation);
  document.addEventListener("pointerout", hideSavedWordTranslation);
  document.addEventListener("keyup", event => {
    if (event.shiftKey || event.key === "ArrowLeft" || event.key === "ArrowRight") {
      setTimeout(lookupSelection, 0);
    }
    if (event.key === "Escape") closeBubble();
  });
  document.addEventListener(
    "scroll",
    event => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
    },
    true,
  );
  document.addEventListener(
    "mousedown",
    event => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
    },
    true,
  );

  const pendingMutationNodes = new Set<Node>();
  const observer = new MutationObserver(records => {
    if (!terms.length && !candidateTerms.length) return;
    for (const record of records) {
      if (record.type === "characterData") pendingMutationNodes.add(record.target);
      else for (const node of record.addedNodes) pendingMutationNodes.add(node);
    }
    if (scheduled || !pendingMutationNodes.size) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const batch = [...pendingMutationNodes];
      pendingMutationNodes.clear();
      for (const node of batch) {
        if (node.isConnected === false) continue;
        highlightTree(node, terms, "saved");
        highlightTree(node, candidateTerms, "new");
      }
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    characterData: true,
    subtree: true,
  });

  function setTerms(values: unknown) {
    if (!Array.isArray(values)) return;
    const next = [
      ...new Set(
        values
          .filter((value): value is string => typeof value === "string")
          .map(value => value.trim().normalize("NFC").replace(/\s+/g, " "))
          .filter(value => value && value.length <= 100),
      ),
    ].sort((a, b) => b.length - a.length);
    if (next.join("\n").toLowerCase() === terms.join("\n").toLowerCase()) return;
    terms = next;
    refreshHighlights();
    for (const button of [
      ...hoverTip.querySelectorAll<HTMLButtonElement>(".saved-word-button"),
      ...bubble.querySelectorAll<HTMLButtonElement>(".saved-word-button"),
    ]) {
      updateSavedButton(button, button.dataset.word || "");
    }
  }

  function siteAllowed() {
    const domain = globalThis.location?.hostname?.toLowerCase() || "";
    return domainAllowed(domain, siteMode, siteRules);
  }

  function wordsOnPage() {
    const text = document.body?.innerText || document.body?.textContent || "";
    return matchingWordsOnPage(terms, text);
  }

  function discoverCandidates() {
    if (!newWordsEnabled || sourceLanguage !== "en" || !document.body) return [];
    const common = new Set(
      "about after again already also always another because before being between could different during enough every first found from going great having however important inside itself learning little making maybe might never other people really right should simple something through together under until using watch where which while without would your their there these those sentence language translation website browser selected words known saved".split(
        " ",
      ),
    );
    const seen = new Set([...terms, ...knownWords].map(word => word.toLocaleLowerCase()));
    const found = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let scanned = 0;
    while (walker.nextNode() && scanned < 350 && found.size < 40) {
      const node = walker.currentNode;
      if (
        node.parentElement?.closest(
          "a,script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],mark,[data-lingora-highlight],[data-lingora-new-word]",
        )
      ) {
        continue;
      }
      scanned++;
      for (const token of (node.nodeValue || "").match(/[a-zA-Z]{8,}/g) || []) {
        const word = token.toLowerCase();
        if (!common.has(word) && !seen.has(word)) found.add(word);
        if (found.size >= 40) break;
      }
    }
    return [...found];
  }

  function refreshHighlights() {
    hideHoverTip();
    const parents = new Set<Node>();
    for (const mark of document.querySelectorAll(
      "mark[data-lingora-highlight],mark[data-lingora-new-word]",
    )) {
      if (mark.parentNode) parents.add(mark.parentNode);
      mark.replaceWith(document.createTextNode(mark.textContent || ""));
    }
    for (const parent of parents) parent.normalize();
    candidateTerms = siteAllowed() ? discoverCandidates() : [];
    if (siteAllowed() && terms.length) highlightTree(document.body, terms, "saved");
    if (candidateTerms.length) highlightTree(document.body, candidateTerms, "new");
  }

  function highlightTree(root: any, vocabulary: any, kind: any) {
    if (!root || root === host || !vocabulary.length || !siteAllowed()) return;
    const matchingTerms = matchingWordsOnPage(vocabulary, root.nodeValue || root.textContent || "");
    if (!matchingTerms.length) return;
    const nodes = [];
    if (root.nodeType === Node.TEXT_NODE) nodes.push(root);
    else if (root.nodeType === Node.ELEMENT_NODE || root.nodeType === Node.DOCUMENT_NODE) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) nodes.push(walker.currentNode);
    }
    const alternatives = matchingTerms.sort((a, b) => b.length - a.length).map(term =>
      CJK_CHAR.test(term) ? escapeRegExp(term) : `(?<![\\p{L}\\p{M}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{M}\\p{N}_])`,
    ).join("|");
    const matcher = new RegExp(alternatives, "giu");
    for (const node of nodes) {
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest(
          "a,script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],[data-lingora-highlight],[data-lingora-new-word]",
        )
      ) {
        continue;
      }
      const value = node.nodeValue || "";
      matcher.lastIndex = 0;
      const matches = [];
      let match;
      while ((match = matcher.exec(value)) !== null) {
        matches.push({ index: match.index, word: match[0] });
      }
      if (!matches.length) continue;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      for (const item of matches) {
        const start = item.index,
          end = start + item.word.length;
        if (start > cursor) fragment.append(document.createTextNode(value.slice(cursor, start)));
        const mark = document.createElement("mark");
        if (kind === "saved") mark.dataset.lingoraHighlight = "true";
        else mark.dataset.lingoraNewWord = "true";
        mark.dataset.style = highlightStyle;
        mark.style.setProperty(
          "--lingora-highlight-color",
          normalizeHighlightColor(highlightColor),
        );
        if (kind === "new") mark.title = ui("Suggested word · click to look up");
        mark.textContent = value.slice(start, end);
        fragment.append(mark);
        cursor = end;
      }
      if (cursor < value.length) fragment.append(document.createTextNode(value.slice(cursor)));
      node.replaceWith(fragment);
    }
  }

  function lookupSelection() {
    if (suppressSelection) {
      suppressSelection = false;
      return;
    }
    const selection = window.getSelection();
    const text =
      selection
        ?.toString()
        .trim()
        .normalize("NFC")
        .replace(/\s+/g, " ") || "";
    if (!text || text.length > MAX_SELECTION_TRANSLATION_CHARS || !selection?.rangeCount) {
      if (!text) closeBubble();
      return;
    }
    const range = selection.getRangeAt(0);
    if (
      selection.anchorNode?.parentElement?.closest(
        "input,textarea,select,[contenteditable='true']",
      )
    ) {
      return;
    }
    const contextElement =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer as Element
        : range.commonAncestorContainer.parentElement;
    const contextRoot =
      contextElement?.closest("p,li,blockquote,td,th,h1,h2,h3,h4,article,section") ||
      contextElement;
    const context = ((contextRoot as HTMLElement | null)?.innerText || contextRoot?.textContent || text)
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 2000);
    hideHoverTip();
    const rect = range.getBoundingClientRect();
    const word = selectedWordToken(text);
    if (autoTranslateSelection && !word) showBubble(text, context, rect);
    else showSelectionTrigger(word || text, context, rect);
  }

  function showSelectionTrigger(text: any, context: any, rect: any) {
    requestId++;
    bubble.classList.remove("open");
    pendingSelection = { text, context, rect };
    const left = Math.max(8, Math.min(innerWidth - 44, rect.right + 6));
    const top = Math.max(8, rect.top - 42);
    selectionButton.style.left = left + "px";
    selectionButton.style.top = top + "px";
    selectionButton.classList.add("open");
  }

  function showSavedWordTranslation(event: any) {
    if (!savedWordHoverTranslation || hoverTip.classList.contains("word-detail-open")) return;
    const mark = (event.target as Element | null)?.closest?.("mark[data-lingora-highlight]");
    if (!mark || mark === hoveredMark) return;
    hoveredMark = mark;
    const request = ++hoverRequestId;
    const word = (mark.textContent || "").trim();
    const context = markContext(mark);
    const rect = mark.getBoundingClientRect();
    const left = Math.max(
      12,
      Math.min(innerWidth - Math.min(380, innerWidth - 24) - 12, rect.left),
    );
    const below = rect.bottom + 7;
    const estimatedHeight = Math.min(250, innerHeight * 0.7);
    const top =
      below + estimatedHeight < innerHeight - 12
        ? below
        : Math.max(12, rect.top - estimatedHeight - 8);
    hoverTip.style.left = left + "px";
    hoverTip.style.top = top + "px";
    hoverTip.classList.add("open");
    renderWordCard(hoverTip, word, context, null, "Translating…", false);

    const key =
      sourceLanguage +
      ":" +
      targetLanguage +
      ":" +
      translationEngine +
      ":" +
      word.toLocaleLowerCase();
    if (hoverCache.has(key)) {
      renderWordCard(hoverTip, word, context, hoverCache.get(key), "", false);
      return;
    }
    sendRuntimeMessage(
      {
        type: "translate-selection",
        text: word,
        sourceLanguage,
        language: targetLanguage,
        engine: translationEngine,
      },
      response => {
        if (request !== hoverRequestId || hoveredMark !== mark || !savedWordHoverTranslation) {
          return;
        }
        if (
          response?.error ||
          (!response?.translation && !response?.definitions?.length && !response?.phonetic)
        ) {
          renderWordCard(hoverTip, word, context, null, "Translation unavailable", false);
          return;
        }
        if (hoverCache.size >= 300) {
          const oldest = hoverCache.keys().next().value;
          if (oldest !== undefined) hoverCache.delete(oldest);
        }
        hoverCache.set(key, response);
        renderWordCard(hoverTip, word, context, response, "", false);
      },
    );
  }

  function markContext(mark: any) {
    const block =
      mark.parentElement?.closest?.("p,li,blockquote,td,th,h1,h2,h3,h4") || mark.parentElement;
    return (block?.innerText || block?.textContent || mark.textContent || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 2000);
  }


  function renderWordCard(
    container: any,
    word: any,
    context: any,
    result: any,
    error = "",
    recordLookup = false,
    detail = false,
  ) {
    refreshWordCard.set(container, () => renderWordCard(container, word, context, result, error, false, detail));
    const header = document.createElement("div");
    header.className = "hover-header";
    if (detail) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "word-back";
      back.innerHTML = wordIcon("back");
      back.title = t(uiLanguage, "back");
      back.setAttribute("aria-label", t(uiLanguage, "back"));
      back.addEventListener("click", () => renderWordCard(container, word, context, result));
      header.append(back);
    }
    const label = document.createElement("strong");
    label.className = "hover-word";
    label.textContent = detail ? t(uiLanguage, "wordDetails") : word;
    const actions = document.createElement("div");
    actions.className = "hover-actions";
    const known = makeKnownButton(word);
    const saved = makeSavedButton(container, word, context, result, () => deckSelect.value || activeDeck);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.innerHTML = wordIcon("close");
    close.setAttribute("aria-label", ui("Close lookup"));
    close.addEventListener("click", container === hoverTip ? hideHoverTip : closeBubble);
    const saveGroup = document.createElement("div");
    saveGroup.className = "word-save-group";
    const deckSelect = document.createElement("select");
    deckSelect.setAttribute("aria-label", ui("Save to Deck"));
    deckSelect.className = "word-deck-select";
    const initialOption = document.createElement("option");
    initialOption.value = activeDeck;
    initialOption.textContent = activeDeck;
    deckSelect.append(initialOption);
    saveGroup.append(saved, deckSelect);
    actions.append(known, saveGroup, close);
    header.append(label, actions);
    container.replaceChildren(header);
    updateSavedButton(saved, word);
    const requestedRevision = deckRevision;
    sendRuntimeMessage({ type: "list-save-decks" }, response => {
      if (!deckSelect.isConnected || !Array.isArray(response.decks)) return;
      if (requestedRevision === deckRevision && typeof response.activeDeck === "string" && response.decks.includes(response.activeDeck)) activeDeck = response.activeDeck;
      const selected = deckSelect.dataset.savedDeck ?? (requestedRevision === deckRevision ? activeDeck : deckSelect.value);
      deckSelect.replaceChildren(...response.decks.filter((name: unknown): name is string => typeof name === "string").map((name: string) => {
        const option = document.createElement("option"); option.value = name; option.textContent = name; return option;
      }));
      if (![...deckSelect.options].some(option => option.value === activeDeck)) {
        const option = document.createElement("option"); option.value = activeDeck; option.textContent = activeDeck; deckSelect.append(option);
      }
      if (selected === "") {
        const option = document.createElement("option"); option.value = ""; option.disabled = true; option.textContent = uiLanguage === "vi" ? "Nhiều bộ từ" : "Multiple decks"; deckSelect.prepend(option);
      } else if (![...deckSelect.options].some(option => option.value === selected)) {
        const option = document.createElement("option"); option.value = selected; option.textContent = selected; deckSelect.append(option);
      }
      deckSelect.value = selected;
    });
    deckSelect.addEventListener("change", () => {
      const chosen = deckSelect.value;
      const previous = deckSelect.dataset.savedDeck ?? activeDeck;
      const requestedAccount = accountRevision;
      const requestedRevision = ++deckRevision;
      const restore = (error?: string) => {
        if (requestedRevision !== deckRevision || requestedAccount !== accountRevision) return;
        deckSelect.value = previous;
        deckSelect.disabled = false;
        const status = container.querySelector(".word-move-status");
        if (status) status.textContent = error || "";
      };
      const selectDestination = (moved = false) => {
        sendRuntimeMessage({ type: "select-save-deck", deck: chosen }, response => {
          if (requestedRevision !== deckRevision || requestedAccount !== accountRevision) return;
          if (response.error) {
            const detail = String(response.error);
            restore(moved ? (uiLanguage === "vi" ? `Đã chuyển từ, nhưng chưa đổi bộ từ lưu mặc định: ${detail}` : `Word moved, but the default save deck was not changed: ${detail}`) : detail);
            return;
          }
          activeDeck = chosen;
          deckSelect.disabled = false;
        });
      };
      if (saved.dataset.saved !== "true") { selectDestination(); return; }
      deckSelect.disabled = true;
      container.querySelector(".word-delete-picker")?.remove();
      saved.disabled = false;
      container.querySelector(".word-move-picker")?.remove();
      let status = container.querySelector(".word-move-status") as HTMLElement | null;
      if (!status) {
        status = document.createElement("p");
        status.className = "word-move-status";
        status.setAttribute("role", "status");
        container.append(status);
      }
      status.textContent = "";
      sendRuntimeMessage({ type: "list-word-deletion-candidates", word, targetLanguage }, response => {
        if (deckSelect.isConnected === false || requestedAccount !== accountRevision || requestedRevision !== deckRevision) return;
        if (response.error || response.complete === false || !Array.isArray(response.items) || (response.ownerId !== null && typeof response.ownerId !== "string")) {
          restore(String(response.error || ui("Unable to move this word."))); return;
        }
        const items = response.items.filter((item: unknown) => isRecord(item) && typeof item.word === "string");
        const move = (item: Record<string, any>, picker?: HTMLElement) => {
          if (requestedAccount !== accountRevision || requestedRevision !== deckRevision) return;
          picker?.querySelectorAll("button").forEach(option => { option.disabled = true; });
          sendRuntimeMessage({ type: "move-word", ...item, deck: chosen, expectedOwnerId: response.ownerId }, result => {
            if (requestedAccount !== accountRevision || requestedRevision !== deckRevision) return;
            if (result.error || !result.ok) {
              picker?.remove(); restore(String(result.error || ui("Unable to move this word."))); return;
            }
            picker?.remove();
            if (status) status.textContent = uiLanguage === "vi" ? `Đã chuyển từ sang ${chosen}.` : `Moved word to ${chosen}.`;
            updateSavedButton(saved, word);
            selectDestination(true);
          });
        };
        if (!items.length) { restore(ui("No saved words match this search.")); return; }
        if (items.length === 1) { move(items[0]); return; }
        const picker = document.createElement("div");
        picker.className = "word-move-picker";
        picker.setAttribute("role", "group");
        const label = uiLanguage === "vi" ? "Chọn từ cần chuyển" : "Choose a saved word to move";
        picker.setAttribute("aria-label", label);
        const title = document.createElement("p"); title.textContent = label; picker.append(title);
        for (const item of items) {
          const option = document.createElement("button"); option.type = "button";
          option.textContent = `${item.word} · ${item.lemma || item.word} · ${item.partOfSpeech || "unknown"} · ${item.sourceLanguage || "en"} → ${item.targetLanguage || "vi"}`;
          option.addEventListener("click", () => move(item, picker)); picker.append(option);
        }
        const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = ui("Cancel");
        cancel.addEventListener("click", () => { picker.remove(); restore(); deckSelect.focus(); }); picker.append(cancel);
        picker.addEventListener("keydown", event => { if (event.key === "Escape") { event.stopPropagation(); picker.remove(); restore(); deckSelect.focus(); } });
        container.append(picker);
      });
    });
    if (detail) {
      const heading = document.createElement("h2");
      heading.className = "word-detail-heading";
      heading.textContent = word;
      container.append(heading);
    }

    if (result?.phonetic || Object.keys(result?.pronunciations || {}).length) {
      renderPronunciation(word, result, container);
    }
    if (result?.translation) {
      const row = document.createElement("div");
      row.className = "translation-row";
      const language = document.createElement("span");
      language.className = "translation-label";
      language.textContent = targetLanguage.toUpperCase();
      const translation = document.createElement("p");
      translation.className = "hover-translation";
      translation.textContent = result.translation;
      row.append(language, translation);
      container.append(row);
    } else if (error) {
      const message = document.createElement("p");
      message.className = "hover-error";
      message.textContent = ui(error);
      container.append(message);
    }
    const definitions = result?.definitions || [];
    const hasContext = Boolean(
      context && context.toLocaleLowerCase() !== word.toLocaleLowerCase(),
    );
    if (detail) {
      if (result?.lemma || (result?.synonyms && result.synonyms.length)) {
        const morphRow = document.createElement("div");
        morphRow.className = "word-morphology";
        if (result.lemma && result.lemma.toLocaleLowerCase() !== word.toLocaleLowerCase()) {
          const lemmaTag = document.createElement("span");
          lemmaTag.className = "morph-tag";
          lemmaTag.textContent = t(uiLanguage, "wordRoot", { word: result.lemma });
          morphRow.append(lemmaTag);
        }
        for (const syn of (result.synonyms || []).slice(0, 3)) {
          const synTag = document.createElement("span");
          synTag.className = "morph-tag";
          synTag.textContent = `≈ ${syn}`;
          morphRow.append(synTag);
        }
        if (morphRow.children.length) container.append(morphRow);
      }

      const sectionTitle = document.createElement("h3");
      sectionTitle.className = "word-detail-section-title";
      sectionTitle.textContent = t(uiLanguage, "englishDefinitions");
      container.append(sectionTitle);
      if (!definitions.length) {
        const empty = document.createElement("p");
        empty.className = "word-detail-empty";
        empty.textContent = t(uiLanguage, "noDefinitions");
        container.append(empty);
      }
      for (const definition of definitions) {
        const sense = document.createElement("div");
        sense.className = "hover-sense";
        const part = document.createElement("span");
        part.className = "hover-pos";
        part.textContent = abbreviatePartOfSpeech(definition.partOfSpeech);
        const meaning = document.createElement("span");
        meaning.textContent = definition.definition;
        meaning.className = "hover-definition";
        sense.append(part, meaning);
        container.append(sense);
        if (definition.example) {
          const example = document.createElement("p");
          example.className = "word-detail-example";
          example.textContent = `“${definition.example}”`;
          container.append(example);
        }
      }
      if (definitions.length) {
        const source = document.createElement("small");
        source.className = "hover-source";
        source.textContent = ui("Definitions · Free Dictionary API");
        container.append(source);
      }
      if (hasContext) {
        const sentence = document.createElement("p");
        sentence.className = "word-context";
        sentence.textContent = `“${
          context.length > 500 ? context.slice(0, 500).trimEnd() + "…" : context
        }”`;
        container.append(sentence);
      }
    }
    const footer = document.createElement("div");
    footer.className = "lookup-footer";
    const queryCount = document.createElement("span");
    queryCount.className = "query-count";
    const countIcon = document.createElement("span");
    countIcon.innerHTML = wordIcon("history");
    const countValue = document.createElement("span");
    countValue.textContent = "…";
    queryCount.append(countIcon, countValue);
    queryCount.title = t(uiLanguage, "lookupCount");
    queryCount.setAttribute("aria-label", t(uiLanguage, "lookupCount"));
    footer.append(queryCount);
    if (error && error !== "Translating…") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "word-retry";
      retry.textContent = `↻ ${t(uiLanguage, "tryAgain")}`;
      retry.addEventListener("click", () => {
        renderWordCard(container, word, context, null, "Translating…", false);
        if (container === bubble) {
          translateSelection(word, context, null);
          return;
        }
        const request = ++hoverRequestId;
        sendRuntimeMessage(
          {
            type: "translate-selection",
            text: word,
            sourceLanguage,
            language: targetLanguage,
            engine: translationEngine,
          },
          response => {
            if (request !== hoverRequestId || !hoverTip.classList.contains("open")) return;
            renderWordCard(
              hoverTip,
              word,
              context,
              response?.error ? null : response,
              response?.error || "",
              false,
            );
          },
        );
      });
      footer.append(retry);
    }
    if (result && !detail) {
      const openDetail = document.createElement("button");
      openDetail.type = "button";
      openDetail.className = "word-detail-button";
      openDetail.innerHTML = `${t(uiLanguage, "details")} ${wordIcon("arrow")}`;
      openDetail.setAttribute("aria-label", t(uiLanguage, "detailsFor", { word }));
      openDetail.addEventListener("click", () =>
        renderWordCard(container, word, context, result, "", false, true),
      );
      footer.append(openDetail);
    }
    container.append(footer);
    setWordDetailMode(container, detail);
    if (result) {
      sendRuntimeMessage(
        { type: recordLookup ? "record-word-lookup" : "get-word-lookup-count", word },
        response => {
          if (!response?.error && Number.isInteger(response?.count)) {
            countValue.textContent = String(response.count);
          }
        },
      );
    }
  }

  function setWordDetailMode(container: any, detail: any) {
    if (detail) {
      if (!container.classList.contains("word-detail-open")) {
        container.dataset.compactLeft = container.style.left || "";
        container.dataset.compactTop = container.style.top || "";
      }
      container.classList.add("word-detail-open");
      const width = Math.min(500, innerWidth - 24);
      container.style.left =
        Math.max(
          12,
          Math.min(innerWidth - width - 12, Number.parseFloat(container.style.left) || 12),
        ) + "px";
      const height =
        container.getBoundingClientRect?.().height || Math.min(600, innerHeight * 0.85);
      container.style.top =
        Math.max(
          12,
          Math.min(innerHeight - height - 12, Number.parseFloat(container.style.top) || 12),
        ) + "px";
    } else if (container.classList.contains("word-detail-open")) {
      container.classList.remove("word-detail-open");
      container.style.left = container.dataset.compactLeft || "";
      container.style.top = container.dataset.compactTop || "";
      delete container.dataset.compactLeft;
      delete container.dataset.compactTop;
    }
  }


  function renderPronunciation(word: any, result: any, parent: any) {
    const available = ["US", "UK"].filter(
      accent =>
        result.pronunciations?.[accent] &&
        (result.pronunciations[accent].phonetic || result.pronunciations[accent].audio),
    );
    const row = document.createElement("div");
    row.className = "pronunciation";
    const accent = document.createElement(available.length > 1 ? "button" : "span");
    accent.className = "accent-chip" + (available.length > 1 ? "" : " static");
    if (available.length > 1) (accent as HTMLButtonElement).type = "button";
    accent.title = ui(available.length > 1 ? "Switch pronunciation accent" : "Pronunciation accent");
    const phonetic = document.createElement("span");
    const speak = document.createElement("button");
    speak.type = "button";
    speak.innerHTML = wordIcon("speaker");
    speak.title = ui("Play pronunciation");
    speak.setAttribute("aria-label", ui("Play pronunciation"));
    let currentAccent = "";
    let currentPronunciation = null;
    const update = () => {
      currentAccent = available.includes(pronunciationAccent)
        ? pronunciationAccent
        : available[0] || "";
      currentPronunciation = result.pronunciations?.[currentAccent] || null;
      accent.textContent = currentAccent;
      accent.hidden = !currentAccent;
      const rawPhonetic = String(currentPronunciation?.phonetic || result.phonetic || "").trim().replace(/^\/+|\/+$/g, "");
      phonetic.textContent = rawPhonetic ? `/${rawPhonetic}/` : "";
      speak.dataset.accent = currentAccent;
      speak.dataset.audio = currentPronunciation?.audio || "";
    };
    if (available.length > 1) {
      accent.addEventListener("click", () => {
        pronunciationAccent = currentAccent === "US" ? "UK" : "US";
        try {
          const pending = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome?.storage?.sync?.set({ pronunciationAccent });
          pending?.catch?.(() => {});
          sendRuntimeMessage({ type: "sync-preferences", patch: { pronunciationAccent } });
        } catch {}
        update();
      });
    }
    speak.addEventListener("click", () =>
      speakWord(word, speak.dataset.accent, speak.dataset.audio),
    );
    update();
    row.append(accent, phonetic, speak);
    parent.append(row);
  }

  function speakWord(word: any, accent = pronunciationAccent, audioUrl = "") {
    if (audioUrl && typeof Audio === "function") {
      try {
        const audio = new Audio(audioUrl);
        const playback = audio.play();
        if (playback?.catch) playback.catch(() => speakWithBrowserVoice(word, accent));
        return;
      } catch {}
    }
    speakWithBrowserVoice(word, accent);
  }

  function speakWithBrowserVoice(word: any, accent: any) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = sourceLanguage === "en" && accent === "UK" ? "en-GB" : resolveSpeechLocale(sourceLanguage);
    window.speechSynthesis.speak(utterance);
  }

  function makeKnownButton(word: any) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "known-status";
    button.addEventListener("click", () => toggleKnownWord(word));
    updateKnownButton(button, word);
    return button;
  }

  function updateKnownButton(button: any, word: any) {
    const known = knownWords.has(word.toLocaleLowerCase());
    button.dataset.word = word.toLocaleLowerCase();
    button.classList.toggle("active", known);
    button.innerHTML = wordIcon(known ? "known-active" : "known");
    button.title = t(uiLanguage, known ? "known" : "markKnown");
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(known));
  }

  function makeSavedButton(container: HTMLElement, word: any, context: any, result: any, selectedDeck: () => string) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "saved-word-button";
    button.addEventListener("click", () => toggleSavedWord(container, word, context, button, result, selectedDeck()));
    return button;
  }

  function updateSavedButton(button: HTMLButtonElement, word: string) {
    const generation = (savedButtonRequests.get(button) || 0) + 1;
    savedButtonRequests.set(button, generation);
    button.dataset.word = word.toLocaleLowerCase();
    button.innerHTML = wordIcon("heart");
    const apply = (saved: boolean, unavailable = false) => {
      button.dataset.saved = String(saved);
      button.classList.toggle("active", saved);
      button.disabled = unavailable;
      button.title = unavailable ? (uiLanguage === "vi" ? "Kết nối lại để xác định từ đã lưu." : "Reconnect to identify the saved word.") : t(uiLanguage, saved ? "removeWord" : "saveWord");
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(saved));
      const select = button.closest?.(".word-save-group")?.querySelector<HTMLSelectElement>(".word-deck-select");
      if (select) select.disabled = unavailable;
    };
    if (!terms.some(term => term.toLocaleLowerCase() === word.toLocaleLowerCase())) {
      const select = button.closest?.(".word-save-group")?.querySelector<HTMLSelectElement>(".word-deck-select");
      if (select) { delete select.dataset.savedDeck; select.value = activeDeck; }
      apply(false); return;
    }
    apply(false, true);
    const requestedAccount = accountRevision;
    const requestedTarget = targetLanguage;
    const requestedDeckRevision = deckRevision;
    sendRuntimeMessage({ type: "list-word-deletion-candidates", word, targetLanguage }, response => {
      if (button.isConnected === false || savedButtonRequests.get(button) !== generation || requestedAccount !== accountRevision || requestedTarget !== targetLanguage) return;
      if (response.error || !Array.isArray(response.items)) { apply(false, true); return; }
      const saved = response.items.some((item: unknown) => isRecord(item) && typeof item.word === "string");
      apply(saved, response.complete === false);
      const select = button.closest?.(".word-save-group")?.querySelector<HTMLSelectElement>(".word-deck-select");
      if (!select || requestedDeckRevision !== deckRevision || response.complete === false) return;
      if (!saved) { delete select.dataset.savedDeck; select.value = activeDeck; return; }
      const decks = [...new Set<string>(response.items.flatMap((item: unknown) => isRecord(item) && typeof item.deck === "string" && item.deck.trim() ? [item.deck.trim()] : []))];
      if (!decks.length) return;
      const value = decks.length === 1 ? decks[0]! : "";
      select.dataset.savedDeck = value;
      if (![...select.options].some(option => option.value === value)) {
        const option = document.createElement("option"); option.value = value;
        option.textContent = value || (uiLanguage === "vi" ? "Nhiều bộ từ" : "Multiple decks");
        option.disabled = !value;
        if (value) select.append(option); else select.prepend(option);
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
    try {
      const pending = (globalThis as typeof globalThis & { chrome?: typeof chrome }).chrome?.storage?.sync?.set({ knownWords: next });
      pending?.catch?.(() => {});
      sendRuntimeMessage({ type: "sync-preferences", patch: { knownWords: next } });
    } catch {}
    for (const button of [
      ...hoverTip.querySelectorAll<HTMLButtonElement>(".known-status"),
      ...bubble.querySelectorAll<HTMLButtonElement>(".known-status"),
    ]) {
      if (button.dataset.word === key) updateKnownButton(button, word);
    }
  }

  function toggleSavedWord(container: HTMLElement, word: any, context: any, button: HTMLButtonElement, result: any, deck: string) {
    const requestedRevision = ++deckRevision;
    const movePicker = container.querySelector(".word-move-picker");
    if (movePicker) {
      movePicker.remove();
      const select = container.querySelector<HTMLSelectElement>(".word-deck-select");
      if (select) { select.disabled = false; select.value = select.dataset.savedDeck ?? activeDeck; }
    }
    const saved = button.dataset.saved === "true";
    button.disabled = true;
    const fail = (error: unknown) => {
      button.disabled = false;
      button.title = typeof error === "string" ? error : ui("Could not delete the word.");
      button.setAttribute("aria-label", button.title);
    };
    if (saved) {
      const requestedAccount = accountRevision;
      const requestedTarget = targetLanguage;
      sendRuntimeMessage({ type: "list-word-deletion-candidates", word, targetLanguage }, response => {
        if (button.isConnected === false || requestedAccount !== accountRevision || requestedTarget !== targetLanguage || requestedRevision !== deckRevision) return;
        if (response.error || response.complete === false || !Array.isArray(response.items) || (response.ownerId !== null && typeof response.ownerId !== "string")) { fail(response.error || ui("Unable to identify this word.")); return; }
        const items = response.items.filter((item: unknown) => isRecord(item) && typeof item.word === "string");
        const stage = (item: Record<string, any>, picker?: HTMLElement) => {
          if (requestedAccount !== accountRevision || requestedTarget !== targetLanguage || requestedRevision !== deckRevision) return;
          button.disabled = true;
          if (picker) picker.querySelectorAll("button").forEach(option => { option.disabled = true; });
          sendRuntimeMessage({ type: "stage-word-deletion", ...item, expectedOwnerId: response.ownerId }, staged => {
            if (staged.error || !staged.operation) {
              fail(staged.error);
              if (picker) picker.querySelectorAll("button").forEach(option => { option.disabled = false; });
              const status = picker?.querySelector(".word-delete-error");
              if (status) status.textContent = button.title;
              return;
            }
            picker?.remove();
            showUndoDeletion(shadow, staged.operation, ui, () => {
              sendRuntimeMessage({ type: "get-highlight-words" }, latest => { if (!latest.error) { setTerms(latest.words || []); updateSavedButton(button, word); } });
            });
            button.disabled = false;
            sendRuntimeMessage({ type: "get-highlight-words" }, latest => { if (!latest.error) { setTerms(latest.words || []); updateSavedButton(button, word); } });
          });
        };
        if (items.length === 1) { stage(items[0]); return; }
        if (!items.length) {
          fail(ui("No saved words match this search."));
          sendRuntimeMessage({ type: "get-highlight-words" }, latest => { if (!latest.error) setTerms(latest.words || []); });
          return;
        }
        container.querySelector(".word-delete-picker")?.remove();
        const picker = document.createElement("div");
        picker.className = "word-delete-picker";
        picker.setAttribute("role", "group");
        picker.setAttribute("aria-label", uiLanguage === "vi" ? "Chọn từ cần xóa" : "Choose a saved word to remove");
        const title = document.createElement("p");
        title.textContent = uiLanguage === "vi" ? "Chọn từ cần xóa" : "Choose a saved word to remove";
        picker.append(title);
        for (const item of items) {
          const option = document.createElement("button");
          option.type = "button";
          option.textContent = `${item.word} · ${item.lemma || item.word} · ${item.partOfSpeech || "unknown"} · ${item.sourceLanguage || "en"} → ${item.targetLanguage || "vi"}`;
          option.addEventListener("click", () => stage(item, picker));
          picker.append(option);
        }
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = ui("Cancel");
        cancel.addEventListener("click", () => { picker.remove(); button.focus(); });
        picker.append(cancel);
        const status = document.createElement("p");
        status.className = "word-delete-error";
        status.setAttribute("role", "alert");
        picker.append(status);
        picker.addEventListener("keydown", event => {
          if (event.key === "Escape") { event.stopPropagation(); picker.remove(); button.focus(); }
        });
        container.append(picker);
        button.disabled = false;
        picker.querySelector<HTMLButtonElement>("button")?.focus();
      });
      return;
    }
    sendRuntimeMessage({ type: "save-word", item: { word, context, deck, sourceLanguage, targetLanguage,
      translation: result?.translation, phonetic: result?.phonetic, lemma: result?.lemma,
      partOfSpeech: result?.definitions?.[0]?.partOfSpeech } }, response => {
      if (response?.error) {
        fail(response.error);
        return;
      }
      setTerms([...terms, word]);
      button.disabled = false;
      updateSavedButton(button, word);
    });
  }

  function hideSavedWordTranslation(event: any) {
    if (isHoverTipBusy()) return;
    if (!hoveredMark) return;
    const mark = (event.target as Element | null)?.closest?.("mark[data-lingora-highlight]");
    if (mark && mark !== hoveredMark) return;
    if (mark && event.relatedTarget && mark.contains(event.relatedTarget)) return;
    const current = hoveredMark;
    setTimeout(() => {
      if (
        hoveredMark === current &&
        !hoverTipHovered &&
        !isHoverTipBusy()
      ) {
        hideHoverTip();
      }
    }, 80);
  }

  function hideHoverTip() {
    hoverTipHovered = false;
    hoveredMark = null;
    hoverRequestId++;
    hoverTip.classList.remove("open");
    hoverTip.classList.remove("word-detail-open");
  }

  function showBubble(text: any, context: any, rect: any, translateImmediately = false) {
    requestId++;
    pendingSelection = null;
    hideHoverTip();
    selectionButton.classList.remove("open");
    bubble.replaceChildren();
    bubble.classList.remove("word-detail-open");
    const sentenceCard = usesSentenceCard(text);
    if (sentenceCard) refreshWordCard.delete(bubble);
    const shouldTranslate = autoTranslateSelection || translateImmediately;
    bubble.classList.toggle("word-card", !sentenceCard);
    bubble.classList.toggle("long", sentenceCard);
    bubble.classList.add("open");
    const width = sentenceCard
      ? Math.min(680, innerWidth - 24)
      : Math.min(380, innerWidth - 24);
    bubble.style.left =
      Math.max(12, Math.min(innerWidth - width - 12, rect.left + rect.width / 2 - width / 2)) +
      "px";
    const popupHeight = sentenceCard
      ? Math.min(560, innerHeight * 0.8)
      : Math.min(250, innerHeight * 0.7);
    const below = rect.bottom + 10;
    bubble.style.top =
      (below + popupHeight < innerHeight - 12
        ? below
        : Math.max(12, rect.top - popupHeight - 10)) + "px";
    if (!sentenceCard) {
      renderWordCard(
        bubble,
        text,
        context,
        null,
        shouldTranslate ? "Translating…" : "Click to translate.",
        false,
      );
      if (shouldTranslate) translateSelection(text, context, null);
      return;
    }
    const head = document.createElement("div");
    head.className = "long-head";
    const brand = document.createElement("div");
    brand.className = "long-brand";
    brand.title = ui("Drag to move this card");
    const mark = document.createElement("img");
    mark.className = "long-mark";
    mark.alt = "";
    mark.addEventListener("error", () => { mark.hidden = true; });
    if (lingoraIconUrl) mark.src = lingoraIconUrl;
    brand.append(mark, document.createTextNode("Lingora"));
    const dragHint = document.createElement("span");
    dragHint.className = "drag-hint";
    dragHint.textContent = ui("Drag to move");
    brand.append(dragHint);
    const tools = document.createElement("div");
    tools.className = "long-tools";
    const translate = makeLongTool("Translate selected text", "languages", () =>
      translateSelection(text, context, status),
    );
    const speak = makeLongTool("Read selected text", "speaker", () =>
      speakText(text, sourceLanguage),
    );
    const copy = makeLongTool("Copy translation", "copy", async () => {
      const translated = bubble.querySelector(".long-translation")?.textContent;
      if (!translated) return;
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
        await navigator.clipboard.writeText(translated);
        status.textContent = ui("Translation copied.");
        copy.innerHTML = wordIcon("check");
        setTimeout(() => { if (copy.isConnected) copy.innerHTML = wordIcon("copy"); }, 1800);
      } catch {
        status.textContent = ui("Copy failed. Check clipboard permissions.");
      }
    });
    const save = makeLongTool("Save sentence to Learning Center", "heart", () => {});
    save.classList.add("sentence-save");
    save.disabled = true;
    save.setAttribute("aria-pressed", "false");
    const close = makeLongTool("Close", "close", closeBubble);
    tools.append(translate, speak, copy, save, close);
    head.append(brand, tools);
    bubble.append(head);
    const content = document.createElement("div");
    content.className = "long-content";
    const source = document.createElement("p");
    source.className = "long-source";
    source.textContent = text;
    const status = document.createElement("p");
    status.className = "long-status";
    status.setAttribute("role", "status");
    status.textContent = shouldTranslate
      ? ui("Translating…")
      : ui("Use the translate button above.");
    content.append(source, status);
    bubble.append(content);
    if (shouldTranslate) translateSelection(text, context, status);
  }

  function translateSelection(text: any, context: any, status: any) {
    const currentRequest = ++requestId;
    if (status) status.textContent = ui("Translating selection…");
    const previousSave = bubble.querySelector<HTMLButtonElement>(".sentence-save");
    if (previousSave) previousSave.disabled = true;
    sendRuntimeMessage(
      {
        type: "translate-selection",
        text,
        context,
        sourceLanguage,
        language: targetLanguage,
        engine: translationEngine,
      },
      response => {
        if (currentRequest !== requestId || !bubble.classList.contains("open")) return;
        if (response?.error) {
          if (isSingleWord(text)) {
            renderWordCard(bubble, text, context, null, response.error, false);
          } else if (status) {
            status.textContent =
              ui(response?.error || "Translation unavailable. Check your connection and try again.");
          }
          return;
        }
        if (usesSentenceCard(text)) renderLongTranslation(resultWithDefaults(response, text), context);
        else renderWordCard(bubble, text, context, response || {}, "", true);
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
    const button = document.createElement("button");
    button.className = icon === "languages" ? "long-tool translate-tool" : "long-tool";
    button.type = "button";
    button.innerHTML = wordIcon(icon);
    button.setAttribute("data-i18n-label", label);
    button.title = ui(label);
    button.setAttribute("aria-label", ui(label));
    button.addEventListener("click", onClick);
    return button;
  }

  function createLingoraIcon(className: any) {
    const icon = document.createElement("img");
    icon.className = className;
    icon.alt = "";
    icon.addEventListener("error", () => { icon.hidden = true; });
    if (lingoraIconUrl) icon.src = lingoraIconUrl;
    return icon;
  }

  function canSaveSentence(sourceText: any, translatedText: any) {
    return typeof sourceText === "string" && sourceText.trim().length > 0 && sourceText.trim().length <= 2000 &&
      typeof translatedText === "string" && translatedText.trim().length > 0 && translatedText.trim().length <= 2000;
  }

  function renderLongTranslation(result: any, context = "") {
    const content = bubble.querySelector(".long-content");
    if (!content) return;
    const source = content.querySelector(".long-source");
    const status = content.querySelector(".long-status");
    const translation = document.createElement("p");
    translation.className = "long-translation";
    translation.textContent =
      result.translation || ui("Translation unavailable. Check your connection and try again.");
    if (status) status.textContent = "";
    content.replaceChildren(...(source ? [source] : []), translation, ...(status ? [status] : []));
    if (!result.translation) {
      if (status) status.textContent = translation.textContent;
      translation.remove();
      return;
    }

    const metaBar = document.createElement("div");
    metaBar.className = "long-meta-bar";
    const engineBadge = document.createElement("span");
    engineBadge.className = "engine-pill";
    engineBadge.textContent = String(result.engine || translationEngine).toUpperCase();
    metaBar.append(engineBadge);

    if (result.analysis && Array.isArray(result.analysis.keyTerms) && result.analysis.keyTerms.length) {
      const levelInfo = document.createElement("span");
      levelInfo.className = "analysis-level";
      levelInfo.dataset.wordCount = String(result.analysis.wordCount || 0);
      levelInfo.dataset.level = String(result.analysis.estimatedLevel || "B1-B2");
      levelInfo.textContent = t(uiLanguage, "wordLevel", { count: result.analysis.wordCount || 0, level: result.analysis.estimatedLevel || "B1-B2" });
      metaBar.append(levelInfo);
      content.append(metaBar);

      const analysisBox = document.createElement("div");
      analysisBox.className = "analysis-box";
      const analysisHead = document.createElement("div");
      analysisHead.className = "analysis-head";
      analysisHead.textContent = t(uiLanguage, "keyVocabulary");
      const chipWrap = document.createElement("div");
      chipWrap.className = "term-chips";
      for (const item of result.analysis.keyTerms) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "term-chip";
        chip.textContent = `+ ${item.word} (${item.role || "term"})`;
        chip.addEventListener("click", () => {
          chip.disabled = true;
          sendRuntimeMessage(
            {
              type: "save-word",
              item: {
                word: item.word,
                lemma: item.lemma,
                partOfSpeech: item.role,
                context: context || result.sourceText || "",
                deck: activeDeck,
                sourceLanguage,
                targetLanguage,
              },
            },
            res => {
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
    const sourceText = result.sourceText || source?.textContent || "";
    const save = bubble.querySelector<HTMLButtonElement>(".sentence-save");
    if (save) {
      save.disabled = !canSaveSentence(sourceText, result.translation);
      save.classList.remove("active");
      save.setAttribute("aria-pressed", "false");
      save.title = t(uiLanguage, "saveSentenceLabel");
      save.setAttribute("aria-label", save.title);
      const translationRequest = requestId;
      save.onclick = () => {
        save.disabled = true;
        if (status) status.textContent = t(uiLanguage, "saving");
        sendRuntimeMessage({ type: "save-selection-sentence", sourceText, translatedText: result.translation, sourceLanguage, targetLanguage }, response => {
          if (save.isConnected === false || translationRequest !== requestId) return;
          if (response?.error) {
            save.disabled = false;
            if (status) status.textContent = String(response.error);
            return;
          }
          save.classList.add("active");
          save.setAttribute("aria-pressed", "true");
          save.title = t(uiLanguage, "savedSentence");
          save.setAttribute("aria-label", save.title);
          if (status) status.textContent = response?.pending ? t(uiLanguage, "willSync") : ui("Sentence saved to Learning Center");
        });
      };
    }
    const rect = bubble.getBoundingClientRect?.();
    if (rect && Number.isFinite(innerHeight) && innerHeight > 0) {
      const currentTop = parseFloat(bubble.style.top);
      const currentLeft = parseFloat(bubble.style.left);
      if (Number.isFinite(currentTop)) bubble.style.top = `${Math.min(currentTop, Math.max(12, innerHeight - rect.height - 12))}px`;
      if (Number.isFinite(currentLeft) && Number.isFinite(innerWidth)) bubble.style.left = `${Math.min(currentLeft, Math.max(12, innerWidth - rect.width - 12))}px`;
    }
  }

  function refreshLongCardLanguage() {
    const brand = bubble.querySelector<HTMLElement>(".long-brand");
    if (brand) brand.title = ui("Drag to move this card");
    const hint = bubble.querySelector(".drag-hint");
    if (hint) hint.textContent = ui("Drag to move");
    for (const button of bubble.querySelectorAll<HTMLButtonElement>(".long-tool[data-i18n-label]")) {
      const label = ui(button.dataset.i18nLabel || "");
      button.title = label;
      button.setAttribute("aria-label", label);
    }
    const status = bubble.querySelector(".long-status");
    if (status?.textContent) status.textContent = ui(status.textContent);
    const heading = bubble.querySelector(".analysis-head");
    if (heading) heading.textContent = t(uiLanguage, "keyVocabulary");
    const level = bubble.querySelector<HTMLElement>(".analysis-level");
    if (level) level.textContent = t(uiLanguage, "wordLevel", { count: level.dataset.wordCount || 0, level: level.dataset.level || "B1-B2" });
    const save = bubble.querySelector<HTMLButtonElement>(".sentence-save");
    if (save) {
      save.title = t(uiLanguage, save.classList.contains("active") ? "savedSentence" : "saveSentenceLabel");
      save.setAttribute("aria-label", save.title);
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
    bubble.classList.remove("open");
    selectionButton.classList.remove("open");
    hideHoverTip();
  }
}
