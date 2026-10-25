"use strict";
(() => {
  // src/shared/types.ts
  function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }
  function errorMessage(error) {
    return error instanceof Error ? error.message : String(error || "Unknown error");
  }

  // src/shared/messaging.ts
  function requestRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          const runtimeError = chrome.runtime.lastError;
          if (runtimeError) return reject(new Error(runtimeError.message || "Extension request failed"));
          if (isRecord(response) && typeof response.error === "string") return reject(new Error(response.error));
          resolve(isRecord(response) ? response : {});
        });
      } catch (error) {
        reject(new Error(errorMessage(error)));
      }
    });
  }

  // src/shared/storage.ts
  function readSync(defaults2) {
    return chrome.storage.sync.get(defaults2);
  }
  function writeSync(values) {
    return chrome.storage.sync.set(values);
  }
  function onStorageChanged(listener) {
    chrome.storage.onChanged.addListener(listener);
  }

  // src/features/preferences/site-rules.ts
  function normalizeDomain(value) {
    try {
      const url = new URL(value.includes("://") ? value : `https://${value}`);
      return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.hostname.toLowerCase() : "";
    } catch {
      return "";
    }
  }
  function siteAllowed(domain, siteMode, siteRules) {
    if (!domain) return false;
    const mode = siteMode === "whitelist" ? "whitelist" : "blacklist";
    const rules = Array.isArray(siteRules?.[mode]) ? siteRules[mode] : [];
    const listed = rules.some((rule) => domain === rule || domain.endsWith(`.${rule}`));
    return mode === "whitelist" ? listed : !listed;
  }

  // src/features/vocabulary/books.ts
  function wordKey(word) {
    return String(word || "").normalize("NFC").toLocaleLowerCase();
  }
  function bookOf(word) {
    return word.book || "My words";
  }
  function libraryBooks(configuredBooks, words2) {
    const names = ["My words", ...configuredBooks, ...words2.map(bookOf)];
    return [...new Map(names.filter((name) => typeof name === "string" && name.trim()).map((name) => [name.toLocaleLowerCase(), name])).values()];
  }

  // src/ui/vocabulary.js
  var defaults = {
    vocabularyBooks: ["My words"],
    activeBook: "My words",
    knownWords: [],
    sourceLanguage: "en",
    targetLanguage: "vi",
    translationEngine: "google",
    pronunciationAccent: "US",
    newWordsEnabled: false,
    siteMode: "blacklist",
    siteRules: { blacklist: [], whitelist: [] },
    highlightStyle: "color",
    highlightColor: "#e7853d"
  };
  var $ = (selector) => document.querySelector(selector);
  var settings = { ...defaults };
  var words = [];
  var pageWords = [];
  var activeTab = null;
  var currentBook = "all";
  var bookAction = "create";
  var lookupCache = /* @__PURE__ */ new Map();
  renderLucideIcons();
  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      document.querySelectorAll(".rail-button").forEach((item) => {
        const active = item === button;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll("[data-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.panel !== tab;
      });
    });
  });
  document.querySelector(".rail-close").addEventListener("click", () => window.close());
  function send(message) {
    return requestRuntimeMessage(message);
  }
  function setStatus(message = "") {
    $("#status").textContent = message;
  }
  function siteAllowed2(domain) {
    return siteAllowed(domain, settings.siteMode, settings.siteRules);
  }
  function libraryBooks2() {
    return libraryBooks(settings.vocabularyBooks || [], words);
  }
  async function saveSettings(patch) {
    settings = { ...settings, ...patch };
    await writeSync(patch);
    try {
      await send({ type: "sync-preferences", patch });
    } catch (error) {
      setStatus(`Saved locally; sync pending. ${error.message}`);
    }
    renderSettings();
  }
  function renderBooks() {
    const select = $("#book-select");
    const books = libraryBooks2();
    if (currentBook !== "all" && !books.includes(currentBook)) currentBook = "all";
    select.replaceChildren(new Option("All books", "all"), ...books.map((name) => new Option(name, name)));
    select.value = currentBook;
    $("#rename-book").disabled = currentBook === "all" || currentBook === "My words";
    $("#delete-book").disabled = currentBook === "all" || currentBook === "My words";
  }
  function renderSettings() {
    const domain = activeTab?.url ? normalizeDomain(activeTab.url) : "";
    $("#page-domain").textContent = domain || "Open an HTTP(S) page to scan.";
    $("#site-toggle").checked = siteAllowed2(domain);
    $("#site-toggle").disabled = !domain;
    $("#new-words-enabled").checked = Boolean(settings.newWordsEnabled);
    const mode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
    $(`input[name="site-mode"][value="${mode}"]`).checked = true;
    const style = ["annotation", "color", "opacity", "underline", "bold"].includes(settings.highlightStyle) ? settings.highlightStyle : "color";
    $(`input[name="highlight-style"][value="${style}"]`).checked = true;
    const color = /^#[0-9a-f]{6}$/i.test(settings.highlightColor) ? settings.highlightColor : "#e7853d";
    $("#highlight-color").value = color;
    const preview = $("#style-preview");
    preview.dataset.style = style;
    preview.style.setProperty("--preview-color", color);
    const rules = settings.siteRules?.[mode] || [];
    const list = $("#domain-list");
    list.replaceChildren();
    for (const rule of rules) {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = rule;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove rule for ${rule}`);
      remove.addEventListener("click", () => updateRule(mode, rule, false));
      row.append(label, remove);
      list.append(row);
    }
  }
  async function updateRule(mode, domain, add) {
    const current = settings.siteRules || { blacklist: [], whitelist: [] };
    const rules = new Set(current[mode] || []);
    if (add) rules.add(domain);
    else rules.delete(domain);
    await saveSettings({ siteRules: { ...current, [mode]: [...rules].sort() } });
    await refreshPageWords();
  }
  function speak(word, result) {
    const preferred = settings.pronunciationAccent === "UK" ? "UK" : "US";
    const variant = result?.pronunciations?.[preferred] || result?.pronunciations?.[preferred === "UK" ? "US" : "UK"];
    if (variant?.audio) {
      new Audio(variant.audio).play().catch(() => {
      });
      return;
    }
    if (window.speechSynthesis) {
      const speech = new SpeechSynthesisUtterance(word);
      speech.lang = preferred === "UK" ? "en-GB" : "en-US";
      window.speechSynthesis.speak(speech);
    }
  }
  function renderLookup(details, entry) {
    const result = lookupCache.get(wordKey(entry.word));
    details.replaceChildren();
    if (!result) {
      details.textContent = "Looking up\u2026";
      return;
    }
    if (result.error) {
      details.textContent = result.error;
      return;
    }
    if (result.translation) {
      const translated = document.createElement("p");
      translated.className = "translation";
      translated.textContent = result.translation;
      details.append(translated);
    }
    const pronunciation = document.createElement("div");
    pronunciation.className = "pronunciation";
    const accent = settings.pronunciationAccent === "UK" ? "UK" : "US";
    const variant = result.pronunciations?.[accent] || result.pronunciations?.[accent === "UK" ? "US" : "UK"];
    const ipa = variant?.phonetic || result.phonetic;
    if (ipa || variant?.audio) {
      const label = document.createElement("span");
      label.textContent = `${variant?.accent ? variant.accent + "  " : ""}${ipa ? `/${ipa}/` : ""}`;
      const audio = document.createElement("button");
      audio.type = "button";
      audio.innerHTML = `${lucideIcon("play")}<span>Listen</span>`;
      audio.setAttribute("aria-label", `Play pronunciation for ${entry.word}`);
      audio.addEventListener("click", () => speak(entry.word, result));
      pronunciation.append(label, audio);
      details.append(pronunciation);
    }
    for (const definition of (result.definitions || []).slice(0, 3)) {
      const row = document.createElement("p");
      row.className = "sense";
      const part = document.createElement("b");
      part.textContent = { noun: "n.", verb: "v.", adjective: "adj.", adverb: "adv." }[definition.partOfSpeech] || definition.partOfSpeech || "\xB7";
      const meaning = document.createElement("span");
      meaning.textContent = definition.definition;
      row.append(part, meaning);
      details.append(row);
    }
    if (!result.translation && !(result.definitions || []).length) details.textContent = "No definition available.";
  }
  async function expandWord(details, entry) {
    details.hidden = !details.hidden;
    if (details.hidden) return;
    const wordKey2 = wordKey(entry.word);
    if (!lookupCache.has(wordKey2)) {
      renderLookup(details, entry);
      try {
        const result = await send({
          type: "lookup-word",
          word: entry.word,
          sourceLanguage: settings.sourceLanguage,
          language: settings.targetLanguage,
          engine: settings.translationEngine
        });
        lookupCache.set(wordKey2, result);
      } catch (error) {
        lookupCache.set(wordKey2, { error: error.message });
      }
    }
    if (!details.hidden) renderLookup(details, entry);
  }
  function wordRow(entry) {
    const row = document.createElement("li");
    row.className = "word-card";
    const head = document.createElement("div");
    head.className = "word-head";
    const expand = document.createElement("button");
    expand.className = "word-expand";
    expand.type = "button";
    expand.setAttribute("aria-label", `Show definition for ${entry.word}`);
    const word = document.createElement("strong");
    word.textContent = entry.word;
    const chevron = document.createElement("span");
    chevron.innerHTML = lucideIcon("chevronDown");
    chevron.setAttribute("aria-hidden", "true");
    expand.append(word, chevron);
    const details = document.createElement("div");
    details.className = "word-details";
    details.hidden = true;
    expand.addEventListener("click", () => expandWord(details, entry));
    const known = document.createElement("button");
    known.type = "button";
    known.className = "icon-button";
    const knownState = (settings.knownWords || []).some((item) => wordKey(item) === wordKey(entry.word));
    known.classList.toggle("known", knownState);
    known.textContent = knownState ? "\u2611" : "\u2610";
    known.title = knownState ? "Known word" : "Mark as known";
    known.setAttribute("aria-label", `${knownState ? "Unmark" : "Mark"} ${entry.word} as known`);
    known.addEventListener("click", async () => {
      const next = new Set((settings.knownWords || []).map(wordKey));
      if (next.has(wordKey(entry.word))) next.delete(wordKey(entry.word));
      else next.add(wordKey(entry.word));
      await saveSettings({ knownWords: [...next].slice(0, 500) });
      renderWords();
    });
    const save = document.createElement("button");
    save.type = "button";
    save.className = "icon-button saved";
    save.textContent = "\u2665";
    save.title = "Remove saved word";
    save.setAttribute("aria-label", `Remove ${entry.word} from vocabulary`);
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        await send({ type: "delete-word", id: entry.id, word: entry.word });
        await loadWords();
      } catch (error) {
        setStatus(error.message);
        save.disabled = false;
      }
    });
    const menu = document.createElement("details");
    menu.className = "row-menu";
    const summary = document.createElement("summary");
    summary.textContent = "\u22EF";
    summary.setAttribute("aria-label", `More actions for ${entry.word}`);
    const menuContent = document.createElement("div");
    menuContent.className = "row-menu-content";
    const moveLabel = document.createElement("label");
    moveLabel.textContent = "Move to book";
    const move = document.createElement("select");
    move.setAttribute("aria-label", `Move ${entry.word} to book`);
    move.replaceChildren(...libraryBooks2().map((book) => new Option(book, book)));
    move.value = bookOf(entry);
    move.addEventListener("change", async () => {
      try {
        await send({ type: "move-word", id: entry.id, word: entry.word, book: move.value });
        entry.book = move.value;
        menu.open = false;
        await loadWords();
      } catch (error) {
        setStatus(error.message);
        move.value = bookOf(entry);
      }
    });
    moveLabel.append(move);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy word";
    copy.addEventListener("click", async () => {
      await navigator.clipboard.writeText(entry.word);
      menu.open = false;
    });
    menuContent.append(moveLabel, copy);
    if (entry.url && /^https?:\/\//i.test(entry.url)) {
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = "Open source page";
      open.addEventListener("click", () => chrome.tabs.create({ url: entry.url }));
      menuContent.append(open);
    }
    menu.append(summary, menuContent);
    head.append(expand, known, save, menu);
    row.append(head);
    if (entry.context) {
      const context = document.createElement("p");
      context.className = "word-context";
      context.textContent = `\u201C${entry.context}\u201D`;
      row.append(context);
    }
    row.append(details);
    return row;
  }
  function renderWords() {
    renderBooks();
    $("#total-count").textContent = String(words.length);
    const inBook = words.filter((entry) => currentBook === "all" || bookOf(entry) === currentBook);
    const query = wordKey($("#word-search").value.trim());
    const visible = inBook.filter((entry) => wordKey(`${entry.word} ${entry.context || ""}`).includes(query));
    $("#library-count").textContent = `${inBook.length} ${inBook.length === 1 ? "word" : "words"}`;
    $("#all-words").replaceChildren(...visible.map(wordRow));
    $("#library-empty").hidden = visible.length > 0;
    $("#library-empty").textContent = words.length === 0 ? "No saved words yet." : query ? "No matches." : "No words in this book.";
    const pageSet = new Set(pageWords.map(wordKey));
    const onPage = inBook.filter((entry) => pageSet.has(wordKey(entry.word)));
    $("#page-count").textContent = String(onPage.length);
    $("#page-words").replaceChildren(...onPage.map(wordRow));
    $("#page-empty").hidden = onPage.length > 0;
  }
  async function loadWords() {
    try {
      const result = await send({ type: "list-words" });
      words = Array.isArray(result.words) ? result.words : [];
      if (result.error) setStatus(result.error);
      else if (result.online === false) setStatus("Offline. Changes will sync later.");
      else setStatus();
      renderWords();
    } catch (error) {
      setStatus(error.message);
    }
  }
  async function refreshPageWords() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      activeTab = tab || null;
      renderSettings();
      if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
        pageWords = [];
        renderWords();
        return;
      }
      const result = await chrome.tabs.sendMessage(tab.id, { type: "get-page-vocabulary" });
      pageWords = Array.isArray(result?.words) ? result.words : [];
    } catch {
      pageWords = [];
    }
    renderWords();
  }
  $("#book-select").addEventListener("change", async (event) => {
    currentBook = event.target.value;
    await saveSettings({ activeBook: currentBook === "all" ? "My words" : currentBook });
    renderWords();
  });
  $("#word-search").addEventListener("input", renderWords);
  $("#refresh-page").addEventListener("click", refreshPageWords);
  $("#new-book").addEventListener("click", () => {
    bookAction = "create";
    $("#book-name").value = "";
    $("#book-form").hidden = false;
    $("#book-name").focus();
  });
  $("#rename-book").addEventListener("click", () => {
    bookAction = "rename";
    $("#book-name").value = currentBook;
    $("#book-form").hidden = false;
    $("#book-name").focus();
  });
  $("#cancel-book").addEventListener("click", () => {
    $("#book-form").hidden = true;
  });
  $("#book-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("#book-name").value.trim().normalize("NFC");
    if (!name || name.length > 60 || libraryBooks2().some((book) => wordKey(book) === wordKey(name)) && name !== currentBook) {
      setStatus("Use a unique name, up to 60 characters.");
      return;
    }
    try {
      if (bookAction === "rename") {
        for (const entry of words.filter((item) => bookOf(item) === currentBook)) {
          await send({ type: "move-word", id: entry.id, word: entry.word, book: name });
        }
        settings.vocabularyBooks = settings.vocabularyBooks.filter((book) => book !== currentBook);
      }
      const books = [.../* @__PURE__ */ new Set([...settings.vocabularyBooks || [], name])];
      currentBook = name;
      await saveSettings({ vocabularyBooks: books, activeBook: name });
      $("#book-form").hidden = true;
      await loadWords();
    } catch (error) {
      setStatus(error.message);
    }
  });
  $("#delete-book").addEventListener("click", async () => {
    const name = currentBook;
    if (!confirm(`Delete \u201C${name}\u201D? Its words will move to My words.`)) return;
    try {
      for (const entry of words.filter((item) => bookOf(item) === name)) {
        await send({ type: "move-word", id: entry.id, word: entry.word, book: "My words" });
      }
      currentBook = "all";
      await saveSettings({ vocabularyBooks: settings.vocabularyBooks.filter((book) => book !== name), activeBook: "My words" });
      await loadWords();
    } catch (error) {
      setStatus(error.message);
    }
  });
  $("#site-toggle").addEventListener("change", async (event) => {
    const domain = normalizeDomain(activeTab?.url || "");
    if (!domain) return;
    const mode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
    await updateRule(mode, domain, mode === "whitelist" ? event.target.checked : !event.target.checked);
  });
  $("#new-words-enabled").addEventListener("change", (event) => saveSettings({ newWordsEnabled: event.target.checked }));
  document.querySelectorAll('input[name="site-mode"]').forEach((input) => input.addEventListener("change", (event) => saveSettings({ siteMode: event.target.value })));
  document.querySelectorAll('input[name="highlight-style"]').forEach((input) => input.addEventListener("change", (event) => saveSettings({ highlightStyle: event.target.value })));
  $("#highlight-color").addEventListener("input", (event) => saveSettings({ highlightColor: event.target.value }));
  $("#domain-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const domain = normalizeDomain($("#domain-input").value.trim());
    if (!domain) {
      setStatus("Enter a valid website domain.");
      return;
    }
    await updateRule(settings.siteMode === "whitelist" ? "whitelist" : "blacklist", domain, true);
    $("#domain-input").value = "";
  });
  chrome.tabs.onActivated.addListener(refreshPageWords);
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (tabId === activeTab?.id && change.status === "complete") refreshPageWords();
  });
  onStorageChanged((changes, area) => {
    if (area === "sync") {
      for (const [name, change] of Object.entries(changes)) settings[name] = change.newValue;
      renderSettings();
      renderWords();
      if (changes.siteRules || changes.siteMode || changes.newWordsEnabled) refreshPageWords();
    }
    if (area === "local" && (changes.savedWords || changes.session)) loadWords();
  });
  (async () => {
    settings = await readSync(defaults);
    renderSettings();
    await loadWords();
    await refreshPageWords();
  })();
})();
