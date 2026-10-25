import { requestRuntimeMessage } from "../shared/messaging";
import { onStorageChanged, readSync, writeSync } from "../shared/storage";
import { normalizeDomain, siteAllowed as domainAllowed } from "../features/preferences/site-rules";
import { wordKey as key, bookOf, libraryBooks as collectBooks } from "../features/vocabulary/books";

export function mountVocabulary() {
  const defaults = {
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
  const $ = selector => document.querySelector(selector);
  let settings = { ...defaults };
  let words = [];
  let pageWords = [];
  let activeTab = null;
  let currentBook = "all";
  let bookAction = "create";
  const lookupCache = new Map();

  renderLucideIcons();

  // Switch between Vocabulary and Settings tabs
  function activateTab(tabName) {
    document.querySelectorAll(".rail-button").forEach(item => {
      const active = item.dataset.tab === tabName;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-panel]").forEach(panel => {
      panel.hidden = panel.dataset.panel !== tabName;
    });
  }

  // Trancy-style Settings Sub-view navigation
  function showSettingsSubview(subviewName = null) {
    const home = $("#settings-home-view");
    const highlights = $("#subview-highlights");
    const access = $("#subview-access");
    if (!home || !highlights || !access) return;
    home.hidden = Boolean(subviewName);
    highlights.hidden = subviewName !== "highlights";
    access.hidden = subviewName !== "access";
  }

  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      activateTab(tab);
      if (tab === "settings") showSettingsSubview(null);
    });
  });

  document.querySelectorAll("[data-open-subview]").forEach(btn => {
    btn.addEventListener("click", () => {
      showSettingsSubview(btn.dataset.openSubview);
    });
  });

  document.querySelectorAll("[data-back-settings]").forEach(btn => {
    btn.addEventListener("click", () => showSettingsSubview(null));
  });

  const railHighlights = $("#rail-open-highlights");
  if (railHighlights) {
    railHighlights.addEventListener("click", () => {
      activateTab("settings");
      showSettingsSubview("highlights");
    });
  }

  const railAccess = $("#rail-open-access");
  if (railAccess) {
    railAccess.addEventListener("click", () => {
      activateTab("settings");
      showSettingsSubview("access");
    });
  }

  const jumpToRules = $("#jump-to-rules");
  if (jumpToRules) {
    jumpToRules.addEventListener("click", () => {
      activateTab("settings");
      showSettingsSubview("access");
    });
  }

  const bentoOpenLibrary = $("#bento-open-library");
  if (bentoOpenLibrary) {
    bentoOpenLibrary.addEventListener("click", () => {
      const lib = $("#library-section");
      if (lib) lib.scrollIntoView({ behavior: "smooth", block: "start" });
      const search = $("#word-search");
      if (search) search.focus();
    });
  }

  const togglePageWordsBtn = $("#toggle-page-words");
  if (togglePageWordsBtn) {
    togglePageWordsBtn.addEventListener("click", () => {
      const body = $("#page-words-body");
      if (!body) return;
      body.hidden = !body.hidden;
      togglePageWordsBtn.setAttribute("aria-expanded", String(!body.hidden));
    });
  }

  document.querySelector(".rail-close").addEventListener("click", () => window.close());

  function send(message) {
    return requestRuntimeMessage(message);
  }

  function setStatus(message = "") {
    const statusEl = $("#status");
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.hidden = !message;
  }

  function siteAllowed(domain) {
    return domainAllowed(domain, settings.siteMode, settings.siteRules);
  }

  function libraryBooks() {
    return collectBooks(settings.vocabularyBooks || [], words);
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
    const books = libraryBooks();
    if (currentBook !== "all" && !books.includes(currentBook)) currentBook = "all";
    select.replaceChildren(
      new Option("All books", "all"),
      ...books.map(name => new Option(name, name))
    );
    select.value = currentBook;
    const isCustom = currentBook !== "all" && currentBook !== "My words";
    const renameBtn = $("#rename-book");
    const deleteBtn = $("#delete-book");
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
    const domain = activeTab?.url ? normalizeDomain(activeTab.url) : "";
    $("#page-domain").textContent = domain || "Open an HTTP(S) page to scan.";
    $("#site-toggle").checked = siteAllowed(domain);
    $("#site-toggle").disabled = !domain;
    $("#new-words-enabled").checked = Boolean(settings.newWordsEnabled);

    const mode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
    const modeInput = $(`input[name="site-mode"][value="${mode}"]`);
    if (modeInput) modeInput.checked = true;

    const style = ["annotation", "color", "opacity", "underline", "bold"].includes(
      settings.highlightStyle
    )
      ? settings.highlightStyle
      : "color";
    const styleInput = $(`input[name="highlight-style"][value="${style}"]`);
    if (styleInput) styleInput.checked = true;

    const color = /^#[0-9a-f]{6}$/i.test(settings.highlightColor)
      ? settings.highlightColor
      : "#e7853d";
    $("#highlight-color").value = color;
    $("#highlight-color-row").hidden = !["annotation", "color", "underline"].includes(style);

    const preview = $("#style-preview");
    preview.dataset.style = style;
    preview.style.setProperty("--lingora-highlight-color", color);

    const blacklistRules = settings.siteRules?.blacklist || [];
    const whitelistRules = settings.siteRules?.whitelist || [];
    const rules = settings.siteRules?.[mode] || [];

    const blacklistLabel = $("#blacklist-label");
    if (blacklistLabel) blacklistLabel.textContent = `Blacklist (${blacklistRules.length})`;
    const whitelistLabel = $("#whitelist-label");
    if (whitelistLabel) whitelistLabel.textContent = `Whitelist (${whitelistRules.length})`;

    const modeSummaryText = `${mode === "whitelist" ? "Whitelist" : "Blacklist"} · ${rules.length}`;
    const ruleSummaryBadge = $("#rule-summary-badge");
    if (ruleSummaryBadge) ruleSummaryBadge.textContent = modeSummaryText;
    const menuAccessSummary = $("#menu-access-summary");
    if (menuAccessSummary) menuAccessSummary.textContent = modeSummaryText;

    const styleNames = {
      annotation: "Marker",
      color: "Color",
      opacity: "Soft",
      underline: "Underline",
      bold: "Bold"
    };
    const menuHighlightSummary = $("#menu-highlight-summary");
    if (menuHighlightSummary) {
      menuHighlightSummary.textContent = styleNames[style] || "Color";
    }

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

    const domainEmpty = $("#domain-empty");
    if (domainEmpty) domainEmpty.hidden = rules.length > 0;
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
    const variant =
      result?.pronunciations?.[preferred] ||
      result?.pronunciations?.[preferred === "UK" ? "US" : "UK"];
    if (variant?.audio) {
      new Audio(variant.audio).play().catch(() => {});
      return;
    }
    if (window.speechSynthesis) {
      const speech = new SpeechSynthesisUtterance(word);
      speech.lang = preferred === "UK" ? "en-GB" : "en-US";
      window.speechSynthesis.speak(speech);
    }
  }

  function renderLookup(details, entry) {
    const result = lookupCache.get(key(entry.word));
    details.replaceChildren();
    if (!result) {
      details.textContent = "Looking up…";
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
    const variant =
      result.pronunciations?.[accent] ||
      result.pronunciations?.[accent === "UK" ? "US" : "UK"];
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
      part.textContent =
        { noun: "n.", verb: "v.", adjective: "adj.", adverb: "adv." }[definition.partOfSpeech] ||
        definition.partOfSpeech ||
        "·";
      const meaning = document.createElement("span");
      meaning.textContent = definition.definition;
      row.append(part, meaning);
      details.append(row);
    }
    if (!result.translation && !(result.definitions || []).length) {
      details.textContent = "No definition available.";
    }
  }

  async function expandWord(expandBtn, details, entry) {
    details.hidden = !details.hidden;
    expandBtn.setAttribute("aria-expanded", String(!details.hidden));
    if (details.hidden) return;
    const wordKey = key(entry.word);
    if (!lookupCache.has(wordKey)) {
      renderLookup(details, entry);
      try {
        const result = await send({
          type: "lookup-word",
          word: entry.word,
          sourceLanguage: settings.sourceLanguage,
          language: settings.targetLanguage,
          engine: settings.translationEngine
        });
        lookupCache.set(wordKey, result);
      } catch (error) {
        lookupCache.set(wordKey, { error: error.message });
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
    expand.setAttribute("aria-expanded", "false");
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
    expand.addEventListener("click", () => expandWord(expand, details, entry));

    const known = document.createElement("button");
    known.type = "button";
    known.className = "icon-button";
    const knownState = (settings.knownWords || []).some(item => key(item) === key(entry.word));
    known.classList.toggle("known", knownState);
    known.textContent = knownState ? "☑" : "☐";
    known.title = knownState ? "Known word" : "Mark as known";
    known.setAttribute("aria-label", `${knownState ? "Unmark" : "Mark"} ${entry.word} as known`);
    known.addEventListener("click", async () => {
      const next = new Set((settings.knownWords || []).map(key));
      if (next.has(key(entry.word))) next.delete(key(entry.word));
      else next.add(key(entry.word));
      await saveSettings({ knownWords: [...next].slice(0, 500) });
      renderWords();
    });

    const save = document.createElement("button");
    save.type = "button";
    save.className = "icon-button saved";
    save.textContent = "♥";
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
    summary.textContent = "⋮";
    summary.setAttribute("aria-label", `More actions for ${entry.word}`);
    const menuContent = document.createElement("div");
    menuContent.className = "row-menu-content";

    const moveLabel = document.createElement("label");
    moveLabel.textContent = "Move to book";
    const move = document.createElement("select");
    move.setAttribute("aria-label", `Move ${entry.word} to book`);
    move.replaceChildren(...libraryBooks().map(book => new Option(book, book)));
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
      context.textContent = `“${entry.context}”`;
      row.append(context);
    }
    row.append(details);
    return row;
  }

  function updateEmptyBox(container, titleText, hintText) {
    if (!container) return;
    const titleEl = container.querySelector(".empty-title");
    const hintEl = container.querySelector(".empty-hint");
    if (titleEl && hintEl) {
      titleEl.textContent = titleText;
      hintEl.textContent = hintText;
    } else {
      container.textContent = titleText;
    }
  }

  function renderWords() {
    renderBooks();
    $("#total-count").textContent = String(words.length);
    const inBook = words.filter(entry => currentBook === "all" || bookOf(entry) === currentBook);
    const query = key($("#word-search").value.trim());
    const visible = inBook.filter(entry =>
      key(`${entry.word} ${entry.context || ""}`).includes(query)
    );
    $("#library-count").textContent = `${inBook.length} ${inBook.length === 1 ? "word" : "words"}`;
    $("#all-words").replaceChildren(...visible.map(wordRow));

    const libEmpty = $("#library-empty");
    libEmpty.hidden = visible.length > 0;
    if (words.length === 0) {
      updateEmptyBox(
        libEmpty,
        "No saved words yet.",
        "Select text on any webpage to start building your vocabulary."
      );
    } else if (query) {
      updateEmptyBox(
        libEmpty,
        "No matches.",
        "Try another search keyword."
      );
    } else {
      updateEmptyBox(
        libEmpty,
        "No words in this book.",
        "Move words here using the ⋮ menu on any word."
      );
    }

    const pageSet = new Set(pageWords.map(key));
    const onPage = inBook.filter(entry => pageSet.has(key(entry.word)));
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

  $("#book-select").addEventListener("change", async event => {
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
  $("#book-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = $("#book-name").value.trim().normalize("NFC");
    if (
      !name ||
      name.length > 60 ||
      (libraryBooks().some(book => key(book) === key(name)) && name !== currentBook)
    ) {
      setStatus("Use a unique name, up to 60 characters.");
      return;
    }
    try {
      if (bookAction === "rename") {
        for (const entry of words.filter(item => bookOf(item) === currentBook)) {
          await send({ type: "move-word", id: entry.id, word: entry.word, book: name });
        }
        settings.vocabularyBooks = settings.vocabularyBooks.filter(book => book !== currentBook);
      }
      const books = [...new Set([...(settings.vocabularyBooks || []), name])];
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
    if (!confirm(`Delete “${name}”? Its words will move to My words.`)) return;
    try {
      for (const entry of words.filter(item => bookOf(item) === name)) {
        await send({ type: "move-word", id: entry.id, word: entry.word, book: "My words" });
      }
      currentBook = "all";
      await saveSettings({
        vocabularyBooks: settings.vocabularyBooks.filter(book => book !== name),
        activeBook: "My words"
      });
      await loadWords();
    } catch (error) {
      setStatus(error.message);
    }
  });
  $("#site-toggle").addEventListener("change", async event => {
    const domain = normalizeDomain(activeTab?.url || "");
    if (!domain) return;
    const mode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
    await updateRule(mode, domain, mode === "whitelist" ? event.target.checked : !event.target.checked);
  });
  $("#new-words-enabled").addEventListener("change", event =>
    saveSettings({ newWordsEnabled: event.target.checked })
  );
  document.querySelectorAll('input[name="site-mode"]').forEach(input =>
    input.addEventListener("change", event => saveSettings({ siteMode: event.target.value }))
  );
  document.querySelectorAll('input[name="highlight-style"]').forEach(input =>
    input.addEventListener("change", event => saveSettings({ highlightStyle: event.target.value }))
  );
  $("#highlight-color").addEventListener("input", event =>
    saveSettings({ highlightColor: event.target.value })
  );
  $("#domain-form").addEventListener("submit", async event => {
    event.preventDefault();
    const domain = normalizeDomain($("#domain-input").value.trim());
    if (!domain) {
      setStatus("Enter a valid website domain.");
      return;
    }
    await updateRule(settings.siteMode === "whitelist" ? "whitelist" : "blacklist", domain, true);
    $("#domain-input").value = "";
  });

  const syncSigninBtn = $("#sync-signin");
  if (syncSigninBtn) {
    syncSigninBtn.addEventListener("click", () => {
      setStatus("Open the Lingora extension popup in the browser toolbar to sign in.");
    });
  }

  send({ type: "auth-state" })
    .then(result => {
      const label = $("#sync-status-label");
      const badge = $("#sync-badge-pill");
      if (result?.email) {
        if (label) label.textContent = result.email;
        if (badge) badge.textContent = "Synced";
      }
    })
    .catch(() => {});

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
}
