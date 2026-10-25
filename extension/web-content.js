"use strict";
(() => {
  // src/shared/types.ts
  function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  // src/shared/messaging.ts
  function sendRuntimeMessageWithCallback(message, callback) {
    const onResponse = typeof callback === "function" ? callback : () => {
    };
    try {
      const runtime = globalThis.chrome?.runtime;
      if (!runtime || typeof runtime.sendMessage !== "function") {
        onResponse({ error: runtimeErrorMessage("Extension context invalidated.") });
        return false;
      }
      runtime.sendMessage(message, (response) => {
        let lastError;
        try {
          lastError = runtime.lastError;
        } catch (error) {
          lastError = error;
        }
        onResponse(lastError ? { error: runtimeErrorMessage(lastError) } : isRecord(response) ? response : {});
      });
      return true;
    } catch (error) {
      onResponse({ error: runtimeErrorMessage(error) });
      return false;
    }
  }
  function runtimeErrorMessage(error) {
    const message = isRecord(error) && typeof error.message === "string" ? error.message : String(error || "Extension context invalidated.");
    return /extension context invalidated/i.test(message) ? "The extension was updated. Reload this page to continue." : message;
  }

  // src/shared/storage.ts
  function readSyncWithCallback(defaults, callback) {
    chrome.storage.sync.get(defaults, (settings) => callback(settings));
  }
  function onStorageChanged(listener) {
    chrome.storage.onChanged.addListener(listener);
  }

  // src/features/preferences/site-rules.ts
  function siteAllowed(domain, siteMode, siteRules) {
    if (!domain) return false;
    const mode = siteMode === "whitelist" ? "whitelist" : "blacklist";
    const rules = Array.isArray(siteRules?.[mode]) ? siteRules[mode] : [];
    const listed = rules.some((rule) => domain === rule || domain.endsWith(`.${rule}`));
    return mode === "whitelist" ? listed : !listed;
  }

  // src/features/vocabulary/page-terms.ts
  function escapeRegExp(value) {
    return value.split("").map((character) => "\\^$.*+?()[]{}|".includes(character) ? "\\" + character : character).join("");
  }
  function wordsOnPage(terms, text) {
    return terms.filter((word) => new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_])${escapeRegExp(word)}(?=$|[^\\p{L}\\p{M}\\p{N}_])`, "iu").test(text));
  }

  // src/content/web.js
  (() => {
    if (window.top !== window) return;
    let sourceLanguage = "en", targetLanguage = "vi", translationEngine = "google", pronunciationAccent = "US", autoTranslateSelection = true, savedWordHoverTranslation = true, activeBook = "My words";
    let newWordsEnabled = false, siteMode = "blacklist", siteRules = { blacklist: [], whitelist: [] }, highlightStyle = "color", highlightColor = "#e7853d";
    let knownWords = /* @__PURE__ */ new Set(), pendingSelection = null;
    let terms = [], candidateTerms = [], requestId = 0, hoverRequestId = 0, hoveredMark = null, hoverTipHovered = false, scheduled = false;
    let suppressSelection = false;
    const hoverCache = /* @__PURE__ */ new Map();
    const lingoraIconUrl = (() => {
      try {
        return chrome.runtime.getURL("lingora-app-icon.svg");
      } catch {
        return "";
      }
    })();
    const host = document.createElement("div");
    host.id = "trancy-web-tools-root";
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = ":host{all:initial;--color-bg-surface:#fbfbfb;--color-text-primary:#202124;--color-text-muted:#8b888f;--color-border-default:#eeeeee;--color-action-primary:#096de8;--font-fallback:Arial,sans-serif}.bubble{position:fixed;display:none;pointer-events:auto;width:min(340px,calc(100vw - 24px));max-height:min(420px,65vh);overflow:auto;padding:14px 16px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:var(--radius-control,4px);box-shadow:var(--shadow-menu);font:13px/1.45 var(--font-fallback);text-align:left}.bubble.open{display:block}.selection-trigger{position:fixed;display:none;place-items:center;pointer-events:auto;width:34px;height:34px;padding:4px;border:1px solid #e8e8e8;border-radius:10px;background:#fff;box-shadow:0 3px 12px #0002;cursor:pointer;z-index:1}.selection-trigger.open{display:grid}.selection-trigger img{display:block;width:25px;height:25px;object-fit:contain}.bubble.long{width:min(700px,calc(100vw - 24px));max-height:min(560px,80vh);padding:0;background:#fff;border-color:#eee;border-radius:20px;box-shadow:0 12px 34px #0002;font:16px/1.65 var(--font-fallback)}.long-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:12px;padding:10px 14px;background:#f6f8fc;border-bottom:1px solid #f0eef5}.long-brand{display:flex;align-items:center;gap:8px;flex:1;padding:0;border:0;background:transparent;color:#4e4a53;font:600 16px var(--font-fallback);text-align:left;cursor:pointer}.long-mark{display:block;width:25px;height:25px;object-fit:contain;flex:none}.long-tools{display:flex;align-items:center;gap:12px}.long-tool{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:6px;background:transparent;color:#716e78;font-size:18px;cursor:pointer}.long-tool:hover{background:#eeebf4}.long-content{padding:14px 24px 22px}.long-source{margin:0 0 10px;color:#45434a;font-size:16px;line-height:1.7;overflow-wrap:anywhere}.long-translation{margin:0;color:#161519;font-size:17px;font-weight:650;line-height:1.7;overflow-wrap:anywhere}.long-status{margin:0;color:#88848e;font-size:13px}.hover-tip{position:fixed;display:none;pointer-events:auto;width:min(388px,calc(100vw - 24px));max-height:min(420px,70vh);overflow:auto;padding:20px 24px;background:#fbfbfb;color:#202124;border:1px solid #eeeeee;border-radius:20px;box-shadow:0 12px 32px #0002;font:14px/1.45 var(--font-fallback);text-align:left}.hover-tip.open{display:block}.hover-header{display:flex;align-items:center;gap:10px}.hover-word{font-size:23px;font-weight:600;letter-spacing:-.03em;flex:1;overflow-wrap:anywhere}.hover-actions,.word-state-actions{display:flex;align-items:center;gap:10px}.known-status,.saved-word-button{position:relative;border:0;background:transparent;color:#68666d;font:22px/1 var(--font-fallback);padding:3px;cursor:pointer;border-radius:6px}.known-status.active{color:#66636b;background:#eeeaf4}.saved-word-button.active{color:#ff3039}.known-status:hover,.saved-word-button:hover{background:#eeeaf4}.query-count{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:14px;background:#e8f2ff;color:var(--color-action-primary);font-size:12px;font-weight:600}.lookup-footer{display:flex;align-items:center;justify-content:space-between;margin-top:13px}.pronunciation{display:flex;align-items:center;gap:8px;color:var(--color-text-muted);font-size:13px;margin:11px 0 20px}.pronunciation button{border:0;background:none;color:#77747b;padding:2px;cursor:pointer;font-size:15px}.accent-chip{border:0;border-radius:5px;background:#e9e9e9;color:#777;padding:3px 6px;font:10px var(--font-fallback);cursor:pointer}.accent-chip.static{cursor:default}.hover-translation{color:var(--color-text-primary);font-size:16px;margin:0 0 13px}.hover-sense{display:grid;grid-template-columns:50px 1fr;gap:9px;margin:8px 0}.hover-pos{display:inline-flex;align-items:center;justify-content:center;align-self:start;padding:3px 7px;border-radius:6px;background:#e8f2ff;color:var(--color-action-primary);font-size:12px;font-weight:700}.hover-definition{font-size:14px}.hover-source{color:var(--color-text-muted);font-size:10px;margin-top:13px}.hover-error{color:var(--color-text-muted);font-size:12px}.head{display:flex;align-items:center;gap:8px}.head strong{font-size:17px;overflow-wrap:anywhere;flex:1}.translate-logo{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;color:var(--color-text-primary);font:600 13px var(--font-fallback);cursor:pointer;padding:4px;white-space:nowrap}.translate-logo img{width:18px;height:18px;object-fit:contain}.close{border:0;background:transparent;color:#6b625e;font-size:18px;cursor:pointer}.translation{margin:6px 0;color:var(--color-action-primary);font-size:16px}.phonetic,.part,.source,.error{color:var(--color-text-muted);font-size:11px}.definition{margin:7px 0 0}.example{color:var(--color-text-muted);font-size:12px;margin:3px 0 0}.source{display:block;margin-top:8px}.actions{display:flex;justify-content:flex-end;margin-top:11px}.actions button{border:1px solid var(--color-action-primary);background:var(--color-action-primary);color:white;padding:7px 11px;border-radius:2px;cursor:pointer;font:600 12px var(--font-fallback)}.actions button:disabled{opacity:.65}mark[data-trancy-highlight]{background:var(--color-legacy-highlight)!important;color:inherit!important;border-radius:2px!important;box-shadow:0 0 0 1px #d4b55055!important}.bubble.word-card{width:min(388px,calc(100vw - 24px));max-height:min(420px,70vh);overflow:auto;padding:20px 24px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:20px;box-shadow:0 12px 32px #0002;font:14px/1.45 var(--font-fallback)}.word-card .close{font-size:20px;padding:0 3px;color:var(--color-text-muted)}.word-context{margin:12px 0 0;padding-top:10px;border-top:1px solid #ededed;color:#77747b;font-size:12px;line-height:1.4}.word-retry{border:0;background:transparent;color:var(--color-action-primary);font:600 12px var(--font-fallback);cursor:pointer}";
    const bubble = document.createElement("section");
    bubble.className = "bubble";
    bubble.setAttribute("role", "dialog");
    bubble.setAttribute("aria-live", "polite");
    const hoverTip = document.createElement("aside");
    hoverTip.className = "hover-tip word-card";
    hoverTip.setAttribute("aria-live", "polite");
    const selectionButton = document.createElement("button");
    selectionButton.className = "selection-trigger";
    selectionButton.type = "button";
    selectionButton.title = "Translate selection with Lingora";
    selectionButton.setAttribute("aria-label", "Translate selection with Lingora");
    const selectionIcon = document.createElement("img");
    selectionIcon.alt = "";
    if (lingoraIconUrl) selectionIcon.src = lingoraIconUrl;
    selectionButton.append(selectionIcon);
    selectionButton.addEventListener("click", () => {
      if (!pendingSelection) return;
      const selected = pendingSelection;
      pendingSelection = null;
      showBubble(selected.text, selected.context, selected.rect, true);
    });
    shadow.append(style, bubble, hoverTip, selectionButton);
    hoverTip.addEventListener("pointerenter", () => {
      hoverTipHovered = true;
    });
    hoverTip.addEventListener("pointerleave", () => {
      hoverTipHovered = false;
      hideHoverTip();
    });
    document.documentElement.append(host);
    readSyncWithCallback({ sourceLanguage: "en", targetLanguage: "vi", translationEngine: "google", pronunciationAccent: "US", autoTranslateSelection: true, savedWordHoverTranslation: true, knownWords: [], activeBook: "My words", newWordsEnabled: false, siteMode: "blacklist", siteRules: { blacklist: [], whitelist: [] }, highlightStyle: "color", highlightColor: "#e7853d" }, (settings) => {
      sourceLanguage = settings.sourceLanguage;
      targetLanguage = settings.targetLanguage;
      translationEngine = settings.translationEngine === "mymemory" ? "mymemory" : "google";
      pronunciationAccent = settings.pronunciationAccent === "UK" ? "UK" : "US";
      autoTranslateSelection = settings.autoTranslateSelection;
      savedWordHoverTranslation = settings.savedWordHoverTranslation;
      activeBook = settings.activeBook || "My words";
      newWordsEnabled = Boolean(settings.newWordsEnabled);
      siteMode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
      siteRules = settings.siteRules || { blacklist: [], whitelist: [] };
      highlightStyle = settings.highlightStyle || "color";
      highlightColor = settings.highlightColor || "#e7853d";
      knownWords = new Set((settings.knownWords || []).filter((word) => typeof word === "string").map((word) => word.toLocaleLowerCase()));
      refreshHighlights();
    });
    onStorageChanged((changes, area) => {
      if (area === "sync") {
        if (changes.sourceLanguage) sourceLanguage = changes.sourceLanguage.newValue;
        if (changes.targetLanguage) targetLanguage = changes.targetLanguage.newValue;
        if (changes.translationEngine) translationEngine = changes.translationEngine.newValue === "mymemory" ? "mymemory" : "google";
        if (changes.pronunciationAccent && ["US", "UK"].includes(changes.pronunciationAccent.newValue)) {
          pronunciationAccent = changes.pronunciationAccent.newValue;
        }
        if (changes.autoTranslateSelection) autoTranslateSelection = changes.autoTranslateSelection.newValue;
        if (changes.savedWordHoverTranslation) {
          savedWordHoverTranslation = changes.savedWordHoverTranslation.newValue;
          if (!savedWordHoverTranslation) hideHoverTip();
        }
        if (changes.activeBook) activeBook = changes.activeBook.newValue || "My words";
        if (changes.newWordsEnabled) newWordsEnabled = Boolean(changes.newWordsEnabled.newValue);
        if (changes.siteMode) siteMode = changes.siteMode.newValue === "whitelist" ? "whitelist" : "blacklist";
        if (changes.siteRules) siteRules = changes.siteRules.newValue || { blacklist: [], whitelist: [] };
        if (changes.highlightStyle) highlightStyle = changes.highlightStyle.newValue || "color";
        if (changes.highlightColor) highlightColor = changes.highlightColor.newValue || "#e7853d";
        if (changes.knownWords) {
          knownWords = new Set((changes.knownWords.newValue || []).filter((word) => typeof word === "string").map((word) => word.toLocaleLowerCase()));
          for (const button of [...hoverTip.querySelectorAll(".known-status"), ...bubble.querySelectorAll(".known-status")]) {
            updateKnownButton(button, button.dataset.word || "");
          }
        }
        if (["newWordsEnabled", "siteMode", "siteRules", "highlightStyle", "highlightColor", "knownWords"].some((name) => changes[name])) refreshHighlights();
      }
    });
    sendRuntimeMessageWithCallback({ type: "get-highlight-words" }, (response) => {
      if (!response?.error) setTerms(response?.words || []);
    });
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === "refresh-highlights") setTerms(message.words || []);
      if (message?.type === "open-word-card" && isSingleWord(message.word || "")) {
        hideHoverTip();
        showBubble(message.word, message.context || message.word, message.rect, true);
        sendResponse({ ok: true });
      }
      if (message?.type === "get-page-vocabulary") {
        sendResponse({ words: wordsOnPage2() });
      }
    });
    document.addEventListener("mouseup", (event) => {
      if (event?.composedPath?.().includes(host) === true) return;
      setTimeout(lookupSelection, 0);
    });
    document.addEventListener("click", (event) => {
      const mark = event.target?.closest?.("mark[data-lingora-new-word],mark[data-trancy-highlight]");
      if (!mark) return;
      suppressSelection = true;
      const word = (mark.textContent || "").trim();
      const context = markContext(mark);
      showBubble(word, context, mark.getBoundingClientRect(), true);
    });
    document.addEventListener("pointerover", showSavedWordTranslation);
    document.addEventListener("pointerout", hideSavedWordTranslation);
    document.addEventListener("keyup", (event) => {
      if (event.shiftKey || event.key === "ArrowLeft" || event.key === "ArrowRight") setTimeout(lookupSelection, 0);
      if (event.key === "Escape") closeBubble();
    });
    document.addEventListener("scroll", closeBubble, true);
    document.addEventListener("mousedown", (event) => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
    }, true);
    const observer = new MutationObserver((records) => {
      if (!terms.length && !candidateTerms.length || scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        for (const record of records) {
          if (record.type === "characterData") {
            highlightTree(record.target, terms, "saved");
            highlightTree(record.target, candidateTerms, "new");
          } else for (const node of record.addedNodes) {
            highlightTree(node, terms, "saved");
            highlightTree(node, candidateTerms, "new");
          }
        }
      });
    });
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
    function setTerms(values) {
      const next = [...new Set(values.filter((value) => typeof value === "string").map((value) => value.trim().normalize("NFC").replace(/\s+/g, " ")).filter((value) => value && value.length <= 100))].sort((a, b) => b.length - a.length);
      if (next.join("\n").toLowerCase() === terms.join("\n").toLowerCase()) return;
      terms = next;
      refreshHighlights();
      for (const button of [...hoverTip.querySelectorAll(".saved-word-button"), ...bubble.querySelectorAll(".saved-word-button")]) {
        updateSavedButton(button, button.dataset.word || "");
      }
    }
    function siteAllowed2() {
      const domain = globalThis.location?.hostname?.toLowerCase() || "";
      return siteAllowed(domain, siteMode, siteRules);
    }
    function wordsOnPage2() {
      const text = document.body?.innerText || document.body?.textContent || "";
      return wordsOnPage(terms, text);
    }
    function discoverCandidates() {
      if (!newWordsEnabled || sourceLanguage !== "en" || !document.body) return [];
      const common = new Set("about after again already also always another because before being between could different during enough every first found from going great having however important inside itself learning little making maybe might never other people really right should simple something through together under until using watch where which while without would your their there these those sentence language translation website browser selected words known saved".split(" "));
      const seen = new Set([...terms, ...knownWords].map((word) => word.toLocaleLowerCase()));
      const found = /* @__PURE__ */ new Set();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let scanned = 0;
      while (walker.nextNode() && scanned < 350 && found.size < 40) {
        const node = walker.currentNode;
        if (node.parentElement?.closest("script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],mark,[data-trancy-highlight],[data-lingora-new-word]")) continue;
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
      for (const mark of document.querySelectorAll("mark[data-trancy-highlight],mark[data-lingora-new-word]")) {
        mark.replaceWith(document.createTextNode(mark.textContent || ""));
      }
      candidateTerms = siteAllowed2() ? discoverCandidates() : [];
      if (siteAllowed2() && terms.length) highlightTree(document.body, terms, "saved");
      if (candidateTerms.length) highlightTree(document.body, candidateTerms, "new");
    }
    function highlightTree(root, vocabulary, kind) {
      if (!root || root === host || !vocabulary.length || !siteAllowed2()) return;
      const nodes = [];
      if (root.nodeType === Node.TEXT_NODE) nodes.push(root);
      else if (root.nodeType === Node.ELEMENT_NODE || root.nodeType === Node.DOCUMENT_NODE) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) nodes.push(walker.currentNode);
      }
      const alternatives = vocabulary.map(escapeRegExp).join("|");
      const matcher = new RegExp("(^|[^\\p{L}\\p{M}\\p{N}_])(" + alternatives + ")(?=$|[^\\p{L}\\p{M}\\p{N}_])", "giu");
      for (const node of nodes) {
        const parent = node.parentElement;
        if (!parent || parent.closest("script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],[data-trancy-highlight],[data-lingora-new-word]")) continue;
        const value = node.nodeValue || "";
        matcher.lastIndex = 0;
        const matches = [];
        let match;
        while ((match = matcher.exec(value)) !== null) matches.push({ index: match.index, prefix: match[1], word: match[2] });
        if (!matches.length) continue;
        const fragment = document.createDocumentFragment();
        let cursor = 0;
        for (const item of matches) {
          const start = item.index + item.prefix.length, end = start + item.word.length;
          if (start > cursor) fragment.append(document.createTextNode(value.slice(cursor, start)));
          const mark = document.createElement("mark");
          if (kind === "saved") mark.dataset.trancyHighlight = "true";
          else {
            mark.dataset.lingoraNewWord = "true";
            mark.dataset.style = highlightStyle;
            mark.style.setProperty("--lingora-highlight-color", /^#[0-9a-f]{6}$/i.test(highlightColor) ? highlightColor : "#e7853d");
            mark.title = "Suggested word \xB7 click to look up";
          }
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
      const text = selection?.toString().trim().normalize("NFC").replace(/\s+/g, " ") || "";
      if (!text || text.length > 1e3 || !selection.rangeCount) {
        if (!text) closeBubble();
        return;
      }
      const range = selection.getRangeAt(0);
      if (selection.anchorNode?.parentElement?.closest("input,textarea,select,[contenteditable='true']")) return;
      const contextElement = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      const contextRoot = contextElement?.closest("p,li,blockquote,td,th,h1,h2,h3,h4,article,section") || contextElement;
      const context = (contextRoot?.innerText || contextRoot?.textContent || text).trim().replace(/\s+/g, " ").slice(0, 2e3);
      hideHoverTip();
      const rect = range.getBoundingClientRect();
      if (autoTranslateSelection && !isSingleWord(text)) showBubble(text, context, rect);
      else showSelectionTrigger(text, context, rect);
    }
    function showSelectionTrigger(text, context, rect) {
      requestId++;
      bubble.classList.remove("open");
      pendingSelection = { text, context, rect };
      const left = Math.max(8, Math.min(innerWidth - 44, rect.right + 6));
      const top = Math.max(8, rect.top - 42);
      selectionButton.style.left = left + "px";
      selectionButton.style.top = top + "px";
      selectionButton.classList.add("open");
    }
    function showSavedWordTranslation(event) {
      if (!savedWordHoverTranslation) return;
      const mark = event.target?.closest?.("mark[data-trancy-highlight]");
      if (!mark || mark === hoveredMark) return;
      hoveredMark = mark;
      const request = ++hoverRequestId;
      const word = (mark.textContent || "").trim();
      const context = markContext(mark);
      const rect = mark.getBoundingClientRect();
      const left = Math.max(12, Math.min(innerWidth - Math.min(388, innerWidth - 24) - 12, rect.left));
      const below = rect.bottom + 7;
      const estimatedHeight = Math.min(360, innerHeight * 0.7);
      const top = below + estimatedHeight < innerHeight - 12 ? below : Math.max(12, rect.top - estimatedHeight - 8);
      hoverTip.style.left = left + "px";
      hoverTip.style.top = top + "px";
      hoverTip.classList.add("open");
      renderWordCard(hoverTip, word, context, null, "Translating\u2026", false);
      const key = sourceLanguage + ":" + targetLanguage + ":" + translationEngine + ":" + word.toLocaleLowerCase();
      if (hoverCache.has(key)) {
        renderWordCard(hoverTip, word, context, hoverCache.get(key), "", false);
        return;
      }
      sendRuntimeMessageWithCallback({ type: "translate-selection", text: word, sourceLanguage, language: targetLanguage, engine: translationEngine }, (response) => {
        if (request !== hoverRequestId || hoveredMark !== mark || !savedWordHoverTranslation) return;
        if (response?.error || !response?.translation && !response?.definitions?.length && !response?.phonetic) {
          renderWordCard(hoverTip, word, context, null, "Translation unavailable", false);
          return;
        }
        if (hoverCache.size >= 300) hoverCache.delete(hoverCache.keys().next().value);
        hoverCache.set(key, response);
        renderWordCard(hoverTip, word, context, response, "", false);
      });
    }
    function markContext(mark) {
      const block = mark.parentElement?.closest?.("p,li,blockquote,td,th,h1,h2,h3,h4") || mark.parentElement;
      return (block?.innerText || block?.textContent || mark.textContent || "").trim().replace(/\s+/g, " ").slice(0, 2e3);
    }
    function renderWordCard(container, word, context, result, error = "", recordLookup = false) {
      const header = document.createElement("div");
      header.className = "hover-header";
      const label = document.createElement("strong");
      label.className = "hover-word";
      label.textContent = word;
      const actions = document.createElement("div");
      actions.className = "hover-actions";
      const known = makeKnownButton(word);
      const saved = makeSavedButton(word, context);
      const close = document.createElement("button");
      close.type = "button";
      close.className = "close";
      close.textContent = "\xD7";
      close.setAttribute("aria-label", "Close lookup");
      close.addEventListener("click", container === hoverTip ? hideHoverTip : closeBubble);
      actions.append(known, saved, close);
      header.append(label, actions);
      container.replaceChildren(header);
      if (result?.phonetic || Object.keys(result?.pronunciations || {}).length) {
        renderPronunciation(word, result, container);
      }
      if (result?.translation) {
        const translation = document.createElement("p");
        translation.className = "hover-translation";
        translation.textContent = result.translation;
        container.append(translation);
      } else if (error) {
        const message = document.createElement("p");
        message.className = "hover-error";
        message.textContent = error;
        container.append(message);
      }
      for (const definition of (result?.definitions || []).slice(0, 3)) {
        const sense = document.createElement("div");
        sense.className = "hover-sense";
        const part = document.createElement("span");
        part.className = "hover-pos";
        part.textContent = abbreviatePartOfSpeech(definition.partOfSpeech);
        const meaning = document.createElement("span");
        meaning.className = "hover-definition";
        meaning.textContent = definition.definition;
        sense.append(part, meaning);
        container.append(sense);
      }
      if (result?.definitions?.length) {
        const source = document.createElement("small");
        source.className = "hover-source";
        source.textContent = "Definitions \xB7 Free Dictionary API";
        container.append(source);
      }
      if (context && context.toLocaleLowerCase() !== word.toLocaleLowerCase()) {
        const sentence = document.createElement("p");
        sentence.className = "word-context";
        sentence.textContent = `\u201C${context.length > 300 ? context.slice(0, 300).trimEnd() + "\u2026" : context}\u201D`;
        container.append(sentence);
      }
      const footer = document.createElement("div");
      footer.className = "lookup-footer";
      const queryCount = document.createElement("span");
      queryCount.className = "query-count";
      queryCount.textContent = "\u25F4 \u2026";
      queryCount.title = "S\u1ED1 l\u1EA7n truy v\u1EA5n";
      queryCount.setAttribute("aria-label", "S\u1ED1 l\u1EA7n truy v\u1EA5n");
      footer.append(queryCount);
      if (error && error !== "Translating\u2026") {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "word-retry";
        retry.textContent = "\u21BB Try again";
        retry.addEventListener("click", () => {
          renderWordCard(container, word, context, null, "Translating\u2026", false);
          if (container === bubble) {
            translateSelection(word, context, null);
            return;
          }
          const request = ++hoverRequestId;
          sendRuntimeMessageWithCallback({ type: "translate-selection", text: word, sourceLanguage, language: targetLanguage, engine: translationEngine }, (response) => {
            if (request !== hoverRequestId || !hoverTip.classList.contains("open")) return;
            renderWordCard(hoverTip, word, context, response?.error ? null : response, response?.error || "", false);
          });
        });
        footer.append(retry);
      }
      container.append(footer);
      if (result) {
        sendRuntimeMessageWithCallback({ type: recordLookup ? "record-word-lookup" : "get-word-lookup-count", word }, (response) => {
          if (!response?.error && Number.isInteger(response?.count)) queryCount.textContent = `\u25F4 ${response.count}`;
        });
      }
    }
    function abbreviatePartOfSpeech(value) {
      return { noun: "n.", verb: "v.", adjective: "adj.", adverb: "adv.", pronoun: "pron.", preposition: "prep.", conjunction: "conj.", interjection: "int." }[value] || value || "word";
    }
    function renderPronunciation(word, result, parent) {
      const available = ["US", "UK"].filter((accent2) => result.pronunciations?.[accent2] && (result.pronunciations[accent2].phonetic || result.pronunciations[accent2].audio));
      const row = document.createElement("div");
      row.className = "pronunciation";
      const accent = document.createElement(available.length > 1 ? "button" : "span");
      accent.className = "accent-chip" + (available.length > 1 ? "" : " static");
      accent.type = "button";
      accent.title = available.length > 1 ? "Switch pronunciation accent" : "Pronunciation accent";
      const phonetic = document.createElement("span");
      const speak = document.createElement("button");
      speak.type = "button";
      speak.textContent = "\u25D6";
      speak.title = "Play pronunciation";
      speak.setAttribute("aria-label", "Play pronunciation");
      let currentAccent = "";
      let currentPronunciation = null;
      const update = () => {
        currentAccent = available.includes(pronunciationAccent) ? pronunciationAccent : available[0] || "";
        currentPronunciation = result.pronunciations?.[currentAccent] || null;
        accent.textContent = currentAccent;
        accent.hidden = !currentAccent;
        phonetic.textContent = "/" + (currentPronunciation?.phonetic || result.phonetic || "") + "/";
        speak.dataset.accent = currentAccent;
        speak.dataset.audio = currentPronunciation?.audio || "";
      };
      if (available.length > 1) {
        accent.addEventListener("click", () => {
          pronunciationAccent = currentAccent === "US" ? "UK" : "US";
          try {
            const pending = globalThis.chrome?.storage?.sync?.set({ pronunciationAccent });
            pending?.catch?.(() => {
            });
            sendRuntimeMessageWithCallback({ type: "sync-preferences", patch: { pronunciationAccent } });
          } catch {
          }
          update();
        });
      }
      speak.addEventListener("click", () => speakWord(word, speak.dataset.accent, speak.dataset.audio));
      update();
      row.append(accent, phonetic, speak);
      parent.append(row);
    }
    function speakWord(word, accent = pronunciationAccent, audioUrl = "") {
      if (audioUrl && typeof Audio === "function") {
        try {
          const audio = new Audio(audioUrl);
          const playback = audio.play();
          if (playback?.catch) playback.catch(() => speakWithBrowserVoice(word, accent));
          return;
        } catch {
        }
      }
      speakWithBrowserVoice(word, accent);
    }
    function speakWithBrowserVoice(word, accent) {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      const utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = sourceLanguage === "en" ? accent === "UK" ? "en-GB" : "en-US" : sourceLanguage;
      window.speechSynthesis.speak(utterance);
    }
    function makeKnownButton(word) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "known-status";
      button.addEventListener("click", () => toggleKnownWord(word));
      updateKnownButton(button, word);
      return button;
    }
    function updateKnownButton(button, word) {
      const known = knownWords.has(word.toLocaleLowerCase());
      button.dataset.word = word.toLocaleLowerCase();
      button.classList.toggle("active", known);
      button.textContent = known ? "\u2611" : "\u2610";
      button.title = known ? "\u0110\xE3 bi\u1EBFt" : "\u0110\xE1nh d\u1EA5u l\xE0 \u0111\xE3 bi\u1EBFt";
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(known));
    }
    function makeSavedButton(word, context) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "saved-word-button";
      button.addEventListener("click", () => toggleSavedWord(word, context, button));
      updateSavedButton(button, word);
      return button;
    }
    function updateSavedButton(button, word) {
      const saved = terms.some((term) => term.toLocaleLowerCase() === word.toLocaleLowerCase());
      button.dataset.word = word.toLocaleLowerCase();
      button.classList.toggle("active", saved);
      button.textContent = saved ? "\u2665" : "\u2661";
      button.title = saved ? "X\xF3a t\u1EEB" : "L\u01B0u t\u1EEB";
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(saved));
    }
    function toggleKnownWord(word) {
      const key = word.toLocaleLowerCase();
      if (knownWords.has(key)) knownWords.delete(key);
      else knownWords.add(key);
      const next = [...knownWords].slice(-500);
      knownWords = new Set(next);
      try {
        const pending = globalThis.chrome?.storage?.sync?.set({ knownWords: next });
        pending?.catch?.(() => {
        });
        sendRuntimeMessageWithCallback({ type: "sync-preferences", patch: { knownWords: next } });
      } catch {
      }
      for (const button of [...hoverTip.querySelectorAll(".known-status"), ...bubble.querySelectorAll(".known-status")]) {
        if (button.dataset.word === key) updateKnownButton(button, word);
      }
    }
    function toggleSavedWord(word, context, button) {
      const saved = terms.some((term) => term.toLocaleLowerCase() === word.toLocaleLowerCase());
      button.disabled = true;
      const message = saved ? { type: "delete-word", word } : { type: "save-word", item: { word, context, book: activeBook } };
      sendRuntimeMessageWithCallback(message, (response) => {
        if (response?.error) {
          button.disabled = false;
          button.title = response.error;
          button.setAttribute("aria-label", response.error);
          return;
        }
        const next = saved ? terms.filter((term) => term.toLocaleLowerCase() !== word.toLocaleLowerCase()) : [...terms, word];
        setTerms(next);
        updateSavedButton(button, word);
        button.disabled = false;
      });
    }
    function hideSavedWordTranslation(event) {
      if (!hoveredMark) return;
      const mark = event.target?.closest?.("mark[data-trancy-highlight]");
      if (mark && mark !== hoveredMark) return;
      if (mark && event.relatedTarget && mark.contains(event.relatedTarget)) return;
      const current = hoveredMark;
      setTimeout(() => {
        if (hoveredMark === current && !hoverTipHovered) hideHoverTip();
      }, 80);
    }
    function hideHoverTip() {
      hoverTipHovered = false;
      hoveredMark = null;
      hoverRequestId++;
      hoverTip.classList.remove("open");
    }
    function showBubble(text, context, rect, translateImmediately = false) {
      requestId++;
      pendingSelection = null;
      hideHoverTip();
      selectionButton.classList.remove("open");
      bubble.replaceChildren();
      const longText = isLongText(text);
      const shouldTranslate = autoTranslateSelection || translateImmediately;
      bubble.classList.toggle("word-card", isSingleWord(text));
      bubble.classList.toggle("long", longText);
      bubble.classList.add("open");
      const width = longText ? Math.min(700, innerWidth - 24) : isSingleWord(text) ? Math.min(388, innerWidth - 24) : 340;
      bubble.style.left = Math.max(12, Math.min(innerWidth - width - 12, rect.left + rect.width / 2 - width / 2)) + "px";
      const popupHeight = longText ? Math.min(560, innerHeight * 0.8) : isSingleWord(text) ? Math.min(360, innerHeight * 0.7) : 130;
      const below = rect.bottom + 10;
      bubble.style.top = (below + popupHeight < innerHeight - 12 ? below : Math.max(12, rect.top - popupHeight - 10)) + "px";
      if (isSingleWord(text)) {
        renderWordCard(bubble, text, context, null, shouldTranslate ? "Translating\u2026" : "Click to translate.", false);
        if (shouldTranslate) translateSelection(text, context, null);
        return;
      }
      const head = document.createElement("div");
      head.className = longText ? "long-head" : "head";
      if (longText) {
        const brand = document.createElement("div");
        brand.className = "long-brand";
        brand.setAttribute("role", "button");
        brand.setAttribute("tabindex", "0");
        brand.setAttribute("aria-label", "Translate selected text");
        brand.title = "Translate selected text";
        brand.addEventListener("click", () => translateSelection(text, context, status2));
        brand.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            translateSelection(text, context, status2);
          }
        });
        const mark = document.createElement("img");
        mark.className = "long-mark";
        mark.alt = "";
        if (lingoraIconUrl) mark.src = lingoraIconUrl;
        brand.append(mark, document.createTextNode("Lingora"));
        const tools = document.createElement("div");
        tools.className = "long-tools";
        const translate2 = makeLongTool("Translate selection", "\u21BB", () => translateSelection(text, context, status2));
        const speak = makeLongTool("Read selected text", "\u25D6", () => speakText(text, sourceLanguage));
        const copy = makeLongTool("Copy translation", "\u25A4", () => {
          const translated = bubble.querySelector(".long-translation")?.textContent;
          if (!translated) return;
          const result = navigator.clipboard?.writeText(translated);
          result?.then?.(() => {
            const copyStatus = bubble.querySelector(".long-status");
            if (copyStatus) copyStatus.textContent = "Translation copied.";
          }).catch?.(() => {
            const copyStatus = bubble.querySelector(".long-status");
            if (copyStatus) copyStatus.textContent = "Copy failed. Check clipboard permissions.";
          });
        });
        const close2 = makeLongTool("Close translation", "\xD7", closeBubble);
        tools.append(translate2, speak, copy, close2);
        head.append(brand, tools);
        bubble.append(head);
        const content = document.createElement("div");
        content.className = "long-content";
        const source = document.createElement("p");
        source.className = "long-source";
        source.textContent = text;
        const status2 = document.createElement("p");
        status2.className = "long-status";
        status2.textContent = shouldTranslate ? "Translating\u2026" : "Click the Lingora icon to translate.";
        content.append(source, status2);
        bubble.append(content);
        if (shouldTranslate) translateSelection(text, context, status2);
        return;
      }
      const title = document.createElement("strong");
      title.textContent = text;
      const translate = document.createElement("button");
      translate.className = "translate-logo";
      translate.type = "button";
      translate.setAttribute("aria-label", "Translate selected text");
      translate.title = "Translate selected text";
      const logo = document.createElement("img");
      logo.alt = "";
      if (lingoraIconUrl) logo.src = lingoraIconUrl;
      translate.append(logo, document.createTextNode("Lingora"));
      const status = document.createElement("p");
      status.className = "error";
      status.textContent = shouldTranslate ? "Translating selection\u2026" : "Click the Lingora logo to translate.";
      translate.addEventListener("click", () => translateSelection(text, context, status));
      const close = document.createElement("button");
      close.className = "close";
      close.type = "button";
      close.textContent = "\xD7";
      close.setAttribute("aria-label", "Close lookup");
      close.addEventListener("click", closeBubble);
      head.append(title, translate, close);
      bubble.append(head, status);
      if (shouldTranslate) translateSelection(text, context, status);
    }
    function translateSelection(text, context, status) {
      const currentRequest = ++requestId;
      if (status) status.textContent = "Translating selection\u2026";
      sendRuntimeMessageWithCallback({ type: "translate-selection", text, sourceLanguage, language: targetLanguage, engine: translationEngine }, (response) => {
        if (currentRequest !== requestId || !bubble.classList.contains("open")) return;
        if (response?.error) {
          if (isSingleWord(text)) renderWordCard(bubble, text, context, null, response.error, false);
          else status.textContent = response?.error || "Translation unavailable. Check your connection and try again.";
          return;
        }
        if (isLongText(text)) renderLongTranslation(response || {});
        else if (isSingleWord(text)) renderWordCard(bubble, text, context, response || {}, "", true);
        else renderLookup(text, context, response || {});
      });
    }
    function isLongText(text) {
      return text.length > 100 || text.split(/\s+/).length >= 12;
    }
    function isSingleWord(text) {
      return new RegExp("^\\p{L}[\\p{L}\\p{M}'\u2019\\-]*$", "u").test(text);
    }
    function makeLongTool(label, icon, onClick) {
      const button = document.createElement("button");
      button.className = "long-tool";
      button.type = "button";
      button.textContent = icon;
      button.title = label;
      button.setAttribute("aria-label", label);
      button.addEventListener("click", onClick);
      return button;
    }
    function renderLongTranslation(result) {
      const content = bubble.querySelector(".long-content");
      if (!content) return;
      const source = content.querySelector(".long-source");
      const translation = document.createElement("p");
      translation.className = "long-translation";
      translation.textContent = result.translation || "Translation unavailable. Check your connection and try again.";
      content.replaceChildren(source, translation);
      if (!result.translation) {
        translation.className = "long-status";
        translation.setAttribute("role", "status");
      }
    }
    function speakText(text, language) {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === "en" ? "en-US" : language;
      window.speechSynthesis.speak(utterance);
    }
    function renderLookup(text, context, result) {
      const head = bubble.querySelector(".head");
      bubble.replaceChildren(head);
      if (result.phonetic || Object.keys(result.pronunciations || {}).length) {
        renderPronunciation(text, result, bubble);
      }
      if (result.translation) {
        const translation = document.createElement("p");
        translation.className = "translation";
        translation.textContent = result.translation;
        bubble.append(translation);
      }
      for (const item of (result.definitions || []).slice(0, 2)) {
        const definition = document.createElement("p");
        definition.className = "definition";
        if (item.partOfSpeech) {
          const part = document.createElement("span");
          part.className = "part";
          part.textContent = item.partOfSpeech + " \xB7 ";
          definition.append(part);
        }
        definition.append(document.createTextNode(item.definition));
        bubble.append(definition);
        if (item.example) {
          const example = document.createElement("p");
          example.className = "example";
          example.textContent = "\u201C" + item.example + "\u201D";
          bubble.append(example);
        }
      }
      if (result.definitions?.length) {
        const source = document.createElement("small");
        source.className = "source";
        source.textContent = "Definitions: Free Dictionary API";
        bubble.append(source);
      } else if (result.dictionaryUnavailable !== null && result.dictionaryUnavailable !== void 0) {
        const note = document.createElement("p");
        note.className = "error";
        note.textContent = result.dictionaryUnavailable ? "Dictionary unavailable right now." : "No dictionary entry found.";
        bubble.append(note);
      }
      if (text.length <= 100) {
        const actions = document.createElement("div");
        actions.className = "actions";
        const save = document.createElement("button");
        save.type = "button";
        save.textContent = "\uFF0B Save to vocabulary";
        save.addEventListener("click", () => {
          save.disabled = true;
          save.textContent = "Saving\u2026";
          sendRuntimeMessageWithCallback({ type: "save-word", item: { word: text, context, book: activeBook } }, (response) => {
            if (response?.error) {
              save.disabled = false;
              save.textContent = "Try saving again";
              return;
            }
            save.textContent = "Saved";
            setTerms([...terms, text]);
          });
        });
        actions.append(save);
        bubble.append(actions);
      }
    }
    function closeBubble() {
      requestId++;
      pendingSelection = null;
      bubble.classList.remove("open");
      selectionButton.classList.remove("open");
      hideHoverTip();
    }
  })();
})();
