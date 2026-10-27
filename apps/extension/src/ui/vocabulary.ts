import { lucideIcon, renderLucideIcons } from "./icons";
import { requestRuntimeMessage } from "../shared/messaging";
import { onStorageChanged, readSync, writeSync } from "../shared/storage";
import { createPracticeQueue } from "./practice-queue";
import {
  errorMessage,
  isRecord,
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_HIGHLIGHT_STYLE,
  HIGHLIGHT_STYLE_LABELS,
  normalizeHighlightColor,
  normalizeHighlightStyle,
  normalizeDomain,
  siteAllowed as domainAllowed,
  wordKey as key,
  deckOf,
  libraryDecks as collectDecks,
  computeSm2Review,
  maskWordInContext,
  isWordDue as isReviewDue,
  normalizeTranslationEngine as normalizeEngine,
} from "@lingora/shared";

const ENGINE_LABELS = {
  google: "Google",
  siliconflow: "SiliconFlow",
  mymemory: "MyMemory",
  libretranslate: "Libre",
  microsoft: "MS Edge",
};

export function mountVocabulary() {
  const defaults = {
    vocabularyDecks: ["My words"],
    activeDeck: "My words",
    knownWords: [] as string[],
    sourceLanguage: "en",
    targetLanguage: "vi",
    translationEngine: "google",
    captionEngine: "google",
    subtitleMode: "bilingual",
    subtitleSpeed: 1.0,
    subtitleSecondaryLanguage: "ja",
    pronunciationAccent: "US",
    newWordsEnabled: false,
    siteMode: "blacklist",
    siteRules: { blacklist: [] as string[], whitelist: [] as string[] },
    highlightStyle: DEFAULT_HIGHLIGHT_STYLE,
    highlightColor: DEFAULT_HIGHLIGHT_COLOR,
  };
  const $ = (selector: string): HTMLInputElement => document.querySelector<HTMLInputElement>(selector) as HTMLInputElement;
  let settings: typeof defaults & Record<string, any> = { ...defaults };
  let words: any[] = [];
  let pageWords: any[] = [];
  let activeTab: ChromeTab | null = null;
  let currentDeck = "all";
  let currentScope = "library"; // "library" | "page" | "due"
  let deckAction = "create";
  let practiceMode = "flashcard"; // "flashcard" | "cloze" | "dictation" | "reverse"
  let practiceIndex = 0;
  let practiceQueue: typeof words = [];
  let practiceRevealed = false;
  const lookupCache = new Map();

  renderLucideIcons();

  function activateTab(tabName: any) {
    document.querySelectorAll<HTMLElement>(".rail-button").forEach(item => {
      const active = item.dataset.tab === tabName;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll<HTMLElement>("[data-panel]").forEach(panel => {
      panel.hidden = panel.dataset.panel !== tabName;
    });
    if (tabName === "practice") {
      startPractice();
      renderPracticeStage();
    }
  }

  function showSettingsSubview(subviewName: string | null | undefined = null) {
    const home = $("#settings-home-view");
    const engines = $("#subview-engines");
    const highlights = $("#subview-highlights");
    const access = $("#subview-access");
    if (!home || !highlights || !access) return;
    home.hidden = Boolean(subviewName);
    if (engines) engines.hidden = subviewName !== "engines";
    highlights.hidden = subviewName !== "highlights";
    access.hidden = subviewName !== "access";
  }

  document.querySelectorAll<HTMLElement>("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      activateTab(tab);
      if (tab === "settings") showSettingsSubview(null);
    });
  });

  // Purposeful Sub-Scope Switcher (Library vs On This Page vs Due SRS)
  document.querySelectorAll<HTMLElement>("[data-vocab-scope]").forEach(btn => {
    btn.addEventListener("click", () => {
      currentScope = btn.dataset.vocabScope || "library";
      document.querySelectorAll<HTMLElement>("[data-vocab-scope]").forEach(pill => {
        pill.classList.toggle("active", pill.dataset.vocabScope === currentScope);
      });
      const pageView = $("#scope-view-page");
      const libSection = $("#library-section");
      if (pageView) pageView.hidden = currentScope !== "page";
      if (libSection) libSection.hidden = currentScope === "page";
      renderWords();
    });
  });

  // Practice Mode Switcher (Flashcard | Cloze | Audio Dictation | Reverse Recall)
  document.querySelectorAll<HTMLElement>("[data-practice-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      practiceMode = btn.dataset.practiceMode || "flashcard";
      startPractice();
      document.querySelectorAll<HTMLElement>("[data-practice-mode]").forEach(chip => {
        chip.classList.toggle("active", chip.dataset.practiceMode === practiceMode);
      });
      renderPracticeStage();
    });
  });

  document.querySelectorAll<HTMLElement>("[data-open-subview]").forEach(btn => {
    btn.addEventListener("click", () => {
      showSettingsSubview(btn.dataset.openSubview);
    });
  });

  document.querySelectorAll<HTMLElement>("[data-back-settings]").forEach(btn => {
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
      currentScope = "library";
      document.querySelectorAll<HTMLElement>("[data-vocab-scope]").forEach(pill => {
        pill.classList.toggle("active", pill.dataset.vocabScope === "library");
      });
      const pageView = $("#scope-view-page");
      const libSection = $("#library-section");
      if (pageView) pageView.hidden = true;
      if (libSection) libSection.hidden = false;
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

  const exportBtn = $("#export-words-btn");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      if (!words.length) {
        setStatus("No saved words to export yet.");
        return;
      }
      const csvRows = [
        ["Word", "Translation", "Phonetic", "Deck", "Context", "URL", "SavedAt", "SRS_Stage"].join(","),
        ...words.map(w =>
          [
            `"${String(w.word || "").replace(/"/g, '""')}"`,
            `"${String(w.translation || "").replace(/"/g, '""')}"`,
            `"${String(w.phonetic || "").replace(/"/g, '""')}"`,
            `"${String(deckOf(w)).replace(/"/g, '""')}"`,
            `"${String(w.context || "").replace(/"/g, '""')}"`,
            `"${String(w.url || "").replace(/"/g, '""')}"`,
            `"${new Date(w.savedAt || Date.now()).toISOString()}"`,
            `"${w.srs?.stage || "new"}"`,
          ].join(","),
        ),
      ];
      const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lingora-vocabulary-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`Exported ${words.length} words to CSV.`);
    });
  }

  const closeButton = document.querySelector(".rail-close");
  if (closeButton) closeButton.addEventListener("click", () => window.close());

  function send(message: unknown) {
    return requestRuntimeMessage<Record<string, any>>(message);
  }

  function setStatus(message = "") {
    const statusEl = $("#status");
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.hidden = !message;
  }

  function siteAllowed(domain: any) {
    return domainAllowed(domain, settings.siteMode, settings.siteRules);
  }

  function libraryDecks() {
    return collectDecks(settings.vocabularyDecks || [], words);
  }

  async function saveSettings(patch: any, sync = true) {
    settings = { ...settings, ...patch };
    await writeSync(patch);
    try {
      if (sync) {
      await send({ type: "sync-preferences", patch });
      }
    } catch (error) {
      setStatus(`Saved locally; sync pending. ${errorMessage(error)}`);
    }
    renderSettings();
  }

  function renderDecks() {
    const select = $("#deck-select");
    const decks = libraryDecks();
    if (currentDeck !== "all" && !decks.includes(currentDeck)) currentDeck = "all";
    select.replaceChildren(
      new Option("All decks", "all"),
      ...decks.map(name => new Option(name, name)),
    );
    select.value = currentDeck;
    const isCustom = currentDeck !== "all" && currentDeck !== "My words";
    const renameBtn = $("#rename-deck");
    const deleteBtn = $("#delete-deck");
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

    const txEngine = normalizeEngine(settings.translationEngine);
    const capEngine = normalizeEngine(settings.captionEngine);
    const panelTx = $("#panel-translation-engine");
    if (panelTx) panelTx.value = txEngine;
    const panelCap = $("#panel-caption-engine");
    if (panelCap) panelCap.value = capEngine;
    const panelSubMode = $("#panel-subtitle-mode");
    if (panelSubMode && settings.subtitleMode) panelSubMode.value = settings.subtitleMode;
    const panelSubSpeed = $("#panel-subtitle-speed");
    if (panelSubSpeed && settings.subtitleSpeed) {
      panelSubSpeed.value = String(settings.subtitleSpeed);
    }
    const panelSecondary = $("#panel-subtitle-secondary-language");
    if (panelSecondary) panelSecondary.value = settings.subtitleSecondaryLanguage || "ja";
    const menuEngineSummary = $("#menu-engine-summary");
    if (menuEngineSummary) {
      menuEngineSummary.textContent =
        txEngine === capEngine
          ? `${ENGINE_LABELS[txEngine]} · ${settings.subtitleSpeed || 1}x`
          : `${ENGINE_LABELS[txEngine]} · ${ENGINE_LABELS[capEngine]}`;
    }

    const mode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
    const modeInput = $(`input[name="site-mode"][value="${mode}"]`);
    if (modeInput) modeInput.checked = true;

    const style = normalizeHighlightStyle(settings.highlightStyle);
    const styleInput = $(`input[name="highlight-style"][value="${style}"]`);
    if (styleInput) styleInput.checked = true;

    const color = normalizeHighlightColor(settings.highlightColor);
    $("#highlight-color").value = color;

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

    const menuHighlightSummary = $("#menu-highlight-summary");
    if (menuHighlightSummary) {
      menuHighlightSummary.textContent = HIGHLIGHT_STYLE_LABELS[style] || "Color";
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

  async function updateRule(mode: any, domain: any, add: any) {
    const current = settings.siteRules || { blacklist: [], whitelist: [] };
    const rules = new Set(current[mode as "blacklist" | "whitelist"] || []);
    if (add) rules.add(domain);
    else rules.delete(domain);
    await saveSettings({ siteRules: { ...current, [mode]: [...rules].sort() } });
    await refreshPageWords();
  }

  function speak(word: any, result: any) {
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

  function renderLookup(details: any, entry: any) {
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
    if (result.lemma && result.lemma.toLocaleLowerCase() !== entry.word.toLocaleLowerCase()) {
      const lemmaRow = document.createElement("p");
      lemmaRow.className = "sense";
      const b = document.createElement("b");
      b.textContent = "base";
      const s = document.createElement("span");
      s.textContent = result.lemma;
      lemmaRow.append(b, s);
      details.append(lemmaRow);
    }
    for (const definition of (result.definitions || []).slice(0, 3)) {
      const row = document.createElement("p");
      row.className = "sense";
      const part = document.createElement("b");
      part.textContent =
        ({ noun: "n.", verb: "v.", adjective: "adj.", adverb: "adv." } as Record<string, string>)[definition.partOfSpeech] ||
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

  async function expandWord(expandBtn: any, details: any, entry: any) {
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
          engine: settings.translationEngine,
        });
        lookupCache.set(wordKey, result);
      } catch (error) {
        lookupCache.set(wordKey, { error: errorMessage(error) });
      }
    }
    if (!details.hidden) renderLookup(details, entry);
  }

  function isWordDue(entry: any) {
    const knownState = (settings.knownWords || []).some(item => key(item) === key(entry.word));
    if (knownState) return false;
    return isReviewDue(entry);
  }

  function wordRow(entry: any) {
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
    const srsBadge = document.createElement("span");
    srsBadge.className = `srs-pill srs-${entry.srs?.stage || "new"}`;
    srsBadge.textContent = entry.srs?.stage || "new";
    const chevron = document.createElement("span");
    chevron.innerHTML = lucideIcon("chevronDown");
    chevron.setAttribute("aria-hidden", "true");
    expand.append(word, srsBadge, chevron);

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
        await send({ type: "delete-word", id: entry.id, word: entry.word, targetLanguage: entry.targetLanguage });
        await loadWords();
      } catch (error) {
        setStatus(errorMessage(error));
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
    moveLabel.textContent = "Move to deck";
    const move = document.createElement("select");
    move.setAttribute("aria-label", `Move ${entry.word} to deck`);
    move.replaceChildren(...libraryDecks().map(deck => new Option(deck, deck)));
    move.value = deckOf(entry);
    move.addEventListener("change", async () => {
      try {
        await send({ type: "move-word", id: entry.id, word: entry.word, deck: move.value });
        entry.deck = move.value;
        menu.open = false;
        await loadWords();
      } catch (error) {
        setStatus(errorMessage(error));
        move.value = deckOf(entry);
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
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit word & context";
    const form = document.createElement("form");
    form.hidden = true;
    const meaning = document.createElement("input");
    meaning.value = entry.translation || "";
    meaning.maxLength = 500;
    meaning.placeholder = "Meaning";
    meaning.setAttribute("aria-label", `Meaning of ${entry.word}`);
    const context = document.createElement("textarea");
    context.value = entry.context || "";
    context.maxLength = 2000;
    context.placeholder = "Example sentence";
    context.setAttribute("aria-label", `Context for ${entry.word}`);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Save changes";
    form.append(meaning, context, submit);
    edit.addEventListener("click", () => { form.hidden = !form.hidden; if (!form.hidden) meaning.focus(); });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const result = await send({ type: "update-word", id: entry.id, word: entry.word, context: context.value, translation: meaning.value });
        await loadWords();
        if (result.pending) setStatus("Saved locally; sync pending.");
      } catch (error) { setStatus(errorMessage(error)); submit.disabled = false; }
    });
    menuContent.append(moveLabel, edit, form, copy);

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

    if (entry.translation) {
      const meaning = document.createElement("p");
      meaning.className = "word-context";
      meaning.textContent = entry.translation;
      row.append(meaning);
    }

    if (entry.context) {
      const context = document.createElement("p");
      context.className = "word-context";
      context.textContent = `“${entry.context}”`;
      row.append(context);
    }
    row.append(details);
    return row;
  }

  function updateEmptyBox(container: any, titleText: any, hintText: any) {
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
    renderDecks();
    $("#total-count").textContent = String(words.length);
    const inDeck = words.filter(entry => currentDeck === "all" || deckOf(entry) === currentDeck);
    const dueWords = inDeck.filter(isWordDue);
    const dueCountEl = $("#due-count");
    if (dueCountEl) dueCountEl.textContent = String(dueWords.length);
    const practiceDuePill = $("#practice-due-pill");
    if (practiceDuePill) practiceDuePill.textContent = `${dueWords.length} due`;

    const basePool = currentScope === "due" ? dueWords : inDeck;
    const query = key($("#word-search").value.trim());
    const visible = basePool.filter(entry =>
      key(`${entry.word} ${entry.translation || ""} ${entry.context || ""}`).includes(query),
    );
    $("#library-count").textContent = String(inDeck.length);
    $("#all-words").replaceChildren(...visible.map(wordRow));

    const libEmpty = $("#library-empty");
    libEmpty.hidden = visible.length > 0;
    if (words.length === 0) {
      updateEmptyBox(
        libEmpty,
        "No saved words yet.",
        "Select text on any webpage to start building your vocabulary.",
      );
    } else if (currentScope === "due" && dueWords.length === 0) {
      updateEmptyBox(
        libEmpty,
        "All caught up!",
        "You have reviewed all due words in this deck.",
      );
    } else if (query) {
      updateEmptyBox(libEmpty, "No matches.", "Try another search keyword.");
    } else {
      updateEmptyBox(
        libEmpty,
        "No words in this deck.",
        "Move words here using the ⋮ menu on any word.",
      );
    }

    const pageSet = new Set(pageWords.map(key));
    const onPage = inDeck.filter(entry => pageSet.has(key(entry.word)));
    $("#page-count").textContent = String(onPage.length);
    $("#page-words").replaceChildren(...onPage.map(wordRow));
    $("#page-empty").hidden = onPage.length > 0;
  }

  function startPractice() {
    practiceQueue = createPracticeQueue(words, entry => currentDeck === "all" || deckOf(entry) === currentDeck,
      entry => isWordDue(entry) || ((!entry.srs || entry.srs.stage === "new") && !(settings.knownWords || []).some(item => key(item) === key(entry.word))));
    practiceIndex = 0;
    practiceRevealed = false;
  }

  function renderPracticeStage() {
    const stage = $("#practice-stage");
    if (!stage) return;
    stage.replaceChildren();
    const activePool = practiceQueue;
    if (!activePool.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.innerHTML =
        '<p class="empty-title">Save words to start practicing</p><p class="empty-hint">Select words on YouTube captions or webpages to unlock 3D Flashcards, Cloze Context, Audio Dictation, and Reverse Recall.</p>';
      stage.append(empty);
      return;
    }
    if (practiceIndex >= activePool.length) {
      const complete = document.createElement("div");
      complete.className = "empty-state";
      complete.textContent = "Practice complete!";
      const restart = document.createElement("button");
      restart.type = "button";
      restart.textContent = "Start another session";
      restart.addEventListener("click", () => { startPractice(); renderPracticeStage(); });
      complete.append(restart);
      stage.append(complete);
      return;
    }
    const current = activePool[practiceIndex];
    const cached = lookupCache.get(key(current.word));

    const card = document.createElement("div");
    card.className = "srs-card";

    const meta = document.createElement("div");
    meta.className = "srs-meta";
    const stepText = document.createElement("span");
    stepText.textContent = `Card ${practiceIndex + 1} of ${activePool.length}`;
    const deckBadge = document.createElement("span");
    deckBadge.className = "plan-pill";
    deckBadge.textContent = deckOf(current);
    meta.append(stepText, deckBadge);
    card.append(meta);

    if (practiceMode === "flashcard") {
      const wordTitle = document.createElement("h2");
      wordTitle.className = "srs-word";
      wordTitle.textContent = current.word;
      const audioBtn = document.createElement("button");
      audioBtn.type = "button";
      audioBtn.className = "text-button";
      audioBtn.innerHTML = `${lucideIcon("volume2")} Listen pronunciation`;
      audioBtn.addEventListener("click", () => speak(current.word, cached));
      card.append(wordTitle, audioBtn);

      if (current.context) {
        const ctx = document.createElement("p");
        ctx.className = "srs-context";
        ctx.textContent = `“${current.context}”`;
        card.append(ctx);
      }

      if (!practiceRevealed) {
        const revealBtn = document.createElement("button");
        revealBtn.type = "button";
        revealBtn.className = "srs-reveal-btn";
        revealBtn.textContent = "Flip Card (Show Meaning & Answer)";
        revealBtn.addEventListener("click", async () => {
          practiceRevealed = true;
          if (!current.translation && !lookupCache.has(key(current.word))) {
            try {
              const res = await send({
                type: "lookup-word",
                word: current.word,
                sourceLanguage: settings.sourceLanguage,
                language: settings.targetLanguage,
                engine: settings.translationEngine,
              });
              lookupCache.set(key(current.word), res);
            } catch {}
          }
          renderPracticeStage();
        });
        card.append(revealBtn);
      } else {
        const answerBox = document.createElement("div");
        answerBox.className = "srs-answer";
        const trans = document.createElement("strong");
        trans.textContent = current.translation || cached?.translation || "Meaning unlocked";
        answerBox.append(trans);
        if (cached?.definitions?.[0]?.definition) {
          const def = document.createElement("p");
          def.textContent = cached.definitions[0].definition;
          answerBox.append(def);
        }
        card.append(answerBox, buildGradeBar(current));
      }
    } else if (practiceMode === "cloze") {
      const masked = maskWordInContext(current.word, current.context || "", "_______");
      const prompt = document.createElement("p");
      prompt.className = "srs-context";
      prompt.textContent = masked ? `Fill in the missing word:\n“${masked}”` :
        current.translation ? `No matching context. Recall the word from its meaning:\n${current.translation}` :
        "No matching context is available for this word. Reveal it to continue.";
      if (!masked && !current.translation) {
        const reveal = document.createElement("button");
        reveal.type = "button";
        reveal.textContent = "Reveal word";
        reveal.addEventListener("click", () => {
          prompt.textContent = current.word;
          reveal.remove();
          card.append(buildGradeBar(current));
        });
        card.append(prompt, reveal);
        stage.append(card);
        return;
      }
      const form = document.createElement("form");
      form.className = "inline-form";
      const input = document.createElement("input");
      input.placeholder = "Type the missing word…";
      input.autocomplete = "off";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = "Check";
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = ok
          ? `✓ Correct! "${current.word}"`
          : `✗ Expected "${current.word}"`;
        practiceRevealed = true;
        card.append(buildGradeBar(current));
      });
      card.append(prompt, form, feedback);
    } else if (practiceMode === "reverse") {
      const hintMeaning = cached?.translation || current.translation;
      const prompt = document.createElement("p");
      prompt.className = "srs-context";
      prompt.textContent = hintMeaning
        ? `Active Reverse Recall — Produce the target word:\n${hintMeaning}`
        : "Load the meaning before starting reverse recall.";
      if (!hintMeaning) {
        const loadButton = document.createElement("button");
        loadButton.type = "button";
        loadButton.className = "srs-reveal-btn";
        loadButton.textContent = "Load meaning";
        loadButton.addEventListener("click", async () => {
          loadButton.disabled = true;
          try {
            const res = await send({
              type: "lookup-word", word: current.word,
              sourceLanguage: settings.sourceLanguage, language: settings.targetLanguage,
              engine: settings.translationEngine,
            });
            if (!res?.translation) throw new Error("Meaning unavailable");
            lookupCache.set(key(current.word), res);
            if (practiceMode === "reverse") renderPracticeStage();
          } catch {
            prompt.textContent = "Meaning unavailable. Try again later.";
            loadButton.disabled = false;
          }
        });
        card.append(prompt, loadButton);
        stage.append(card);
        return;
      }
      const form = document.createElement("form");
      form.className = "inline-form";
      const input = document.createElement("input");
      input.placeholder = "Type the target word…";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = "Recall";
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = ok
          ? `✓ Active recall success: "${current.word}"`
          : `✗ Target word: "${current.word}"`;
        practiceRevealed = true;
        card.append(buildGradeBar(current));
      });
      card.append(prompt, form, feedback);
    } else {
      // dictation
      const playPrompt = document.createElement("button");
      playPrompt.type = "button";
      playPrompt.className = "srs-reveal-btn";
      playPrompt.innerHTML = `${lucideIcon("volume2")} Play Audio & Type Word`;
      playPrompt.addEventListener("click", () => speak(current.word, cached));
      const form = document.createElement("form");
      form.className = "inline-form";
      const input = document.createElement("input");
      input.placeholder = "Type what you hear…";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = "Verify";
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = ok
          ? `✓ Spot on! "${current.word}"`
          : `✗ Answer: "${current.word}"`;
        practiceRevealed = true;
        card.append(buildGradeBar(current));
      });
      card.append(playPrompt, form, feedback);
    }

    stage.append(card);
  }

  function buildGradeBar(entry: any) {
    const bar = document.createElement("div");
    bar.className = "srs-grade-bar";
    let submitted = false;
    const grades = (["again", "hard", "good", "easy"] as const).map(grade => {
      const next = computeSm2Review(entry.srs, grade);
      const time = next.intervalDays ? `${next.intervalDays}d` : "10m";
      return [grade, `${grade[0]!.toUpperCase()}${grade.slice(1)} · ${time}`] as const;
    });
    for (const [grade, label] of grades) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `srs-grade-btn grade-${grade}`;
      btn.textContent = label;
      btn.addEventListener("click", async () => {
        if (submitted) return;
        submitted = true;
        for (const button of bar.querySelectorAll<HTMLButtonElement>("button")) button.disabled = true;
        try {
          const res = await send({ type: "review-word", id: entry.id, word: entry.word, grade });
          if (!res?.ok) throw new Error(res?.error || "Review unavailable");
          if (res?.srs) entry.srs = res.srs;
        } catch (error) {
          submitted = false;
          for (const button of bar.querySelectorAll<HTMLButtonElement>("button")) button.disabled = false;
          setStatus(error instanceof Error ? errorMessage(error) : "Review unavailable");
          return;
        }
        practiceRevealed = false;
        practiceIndex++;
        renderWords();
        renderPracticeStage();
      });
      bar.append(btn);
    }
    return bar;
  }

  async function loadWords() {
    try {
      const result = await send({ type: "list-words" });
      words = Array.isArray(result.words) ? result.words : [];
      if (Array.isArray(result.decks)) {
        settings.vocabularyDecks = [...new Set([...settings.vocabularyDecks, ...result.decks])];
        await writeSync({ vocabularyDecks: settings.vocabularyDecks });
      }
      if (result.error) setStatus(result.error);
      else if (result.rejectedCount) setStatus(`${result.rejectedCount} item(s) could not be synced and were kept separately.`);
      else if (result.online === false) setStatus("Offline. Changes will sync later.");
      else setStatus();
      renderWords();
      const practicePanel = document.querySelector<HTMLElement>('[data-panel="practice"]');
      if (practicePanel && !practicePanel.hidden && !practiceQueue.length) {
        startPractice();
        renderPracticeStage();
      }
    } catch (error) {
      setStatus(errorMessage(error));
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
      const result = await chrome.tabs.sendMessage(tab.id, { type: "get-page-vocabulary" }) as { words?: unknown } | null;
      pageWords = Array.isArray(result?.words) ? result.words : [];
    } catch {
      pageWords = [];
    }
    renderWords();
  }

  $("#deck-select").addEventListener("change", async event => {
    currentDeck = (event.target as HTMLInputElement).value;
    startPractice();
    await saveSettings({ activeDeck: currentDeck === "all" ? "My words" : currentDeck });
    renderWords();
  });
  $("#word-search").addEventListener("input", renderWords);
  $("#refresh-page").addEventListener("click", refreshPageWords);
  $("#new-deck").addEventListener("click", () => {
    deckAction = "create";
    $("#deck-name").value = "";
    $("#deck-form").hidden = false;
    $("#deck-name").focus();
  });
  $("#rename-deck").addEventListener("click", () => {
    deckAction = "rename";
    $("#deck-name").value = currentDeck;
    $("#deck-form").hidden = false;
    $("#deck-name").focus();
  });
  $("#cancel-deck").addEventListener("click", () => {
    $("#deck-form").hidden = true;
  });
  $("#deck-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = $("#deck-name").value.trim().normalize("NFC");
    if (
      !name ||
      name.length > 60 ||
      (libraryDecks().some(deck => key(deck) === key(name)) && name !== currentDeck)
    ) {
      setStatus("Use a unique name, up to 60 characters.");
      return;
    }
    try {
      if (deckAction === "rename") {
        await send({ type: "rename-deck", deck: currentDeck, newName: name });
        settings.vocabularyDecks = settings.vocabularyDecks.filter(deck => deck !== currentDeck);
      }
      const creation = deckAction === "create" ? await send({ type: "create-deck", deck: name }) : null;
      const decks = [...new Set([...(settings.vocabularyDecks || []), name])];
      currentDeck = name;
      await saveSettings({ vocabularyDecks: decks, activeDeck: name }, Boolean(creation?.pending));
      if (!creation?.pending) {
        try { await send({ type: "sync-preferences", patch: { activeDeck: name } }); }
        catch { setStatus("Deck saved; active deck could not sync."); }
      }
      $("#deck-form").hidden = true;
      await loadWords();
    } catch (error) {
      setStatus(errorMessage(error));
    }
  });
  $("#delete-deck").addEventListener("click", async () => {
    const name = currentDeck;
    if (!confirm(`Delete “${name}”? Its words will move to My words.`)) return;
    try {
      await send({ type: "delete-deck", deck: name });
      currentDeck = "all";
      await saveSettings({
        vocabularyDecks: settings.vocabularyDecks.filter(deck => deck !== name),
        activeDeck: "My words",
      }, false);
      await loadWords();
    } catch (error) {
      setStatus(errorMessage(error));
    }
  });
  $("#site-toggle").addEventListener("change", async event => {
    const domain = normalizeDomain(activeTab?.url || "");
    if (!domain) return;
    const mode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
    await updateRule(
      mode,
      domain,
      mode === "whitelist" ? (event.target as HTMLInputElement).checked : !(event.target as HTMLInputElement).checked,
    );
  });
  $("#new-words-enabled").addEventListener("change", event =>
    saveSettings({ newWordsEnabled: (event.target as HTMLInputElement).checked }),
  );
  const panelTx = $("#panel-translation-engine");
  if (panelTx) {
    panelTx.addEventListener("change", event =>
      saveSettings({ translationEngine: (event.target as HTMLInputElement).value }),
    );
  }
  const panelCap = $("#panel-caption-engine");
  if (panelCap) {
    panelCap.addEventListener("change", event =>
      saveSettings({ captionEngine: (event.target as HTMLInputElement).value }),
    );
  }
  const panelSubMode = $("#panel-subtitle-mode");
  if (panelSubMode) {
    panelSubMode.addEventListener("change", event =>
      saveSettings({ subtitleMode: (event.target as HTMLInputElement).value }),
    );
  }
  const panelSubSpeed = $("#panel-subtitle-speed");
  if (panelSubSpeed) {
    panelSubSpeed.addEventListener("change", event =>
      saveSettings({ subtitleSpeed: Number((event.target as HTMLInputElement).value) || 1.0 }),
    );
  }
  const panelSecondary = $("#panel-subtitle-secondary-language");
  if (panelSecondary) {
    panelSecondary.addEventListener("change", event =>
      saveSettings({ subtitleSecondaryLanguage: (event.target as HTMLInputElement).value }),
    );
  }
  document.querySelectorAll<HTMLElement>('input[name="site-mode"]').forEach(input =>
    input.addEventListener("change", event => saveSettings({ siteMode: (event.target as HTMLInputElement).value })),
  );
  document.querySelectorAll<HTMLElement>('input[name="highlight-style"]').forEach(input =>
    input.addEventListener("change", event =>
      saveSettings({ highlightStyle: (event.target as HTMLInputElement).value }),
    ),
  );
  $("#highlight-color").addEventListener("input", event =>
    saveSettings({ highlightColor: (event.target as HTMLInputElement).value }),
  );
  $("#domain-form").addEventListener("submit", async event => {
    event.preventDefault();
    const domain = normalizeDomain($("#domain-input").value.trim());
    if (!domain) {
      setStatus("Enter a valid website domain.");
      return;
    }
    await updateRule(
      settings.siteMode === "whitelist" ? "whitelist" : "blacklist",
      domain,
      true,
    );
    $("#domain-input").value = "";
  });

  const syncSigninBtn = $("#sync-signin");
  if (syncSigninBtn) {
    syncSigninBtn.addEventListener("click", async () => {
      try {
        if (chrome.action?.openPopup) await chrome.action.openPopup();
        else await chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") });
      } catch {
        await chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") });
      }
    });
  }

  function updateAccountStatus() {
    return send({ type: "auth-state" })
    .then(result => {
      const label = $("#sync-status-label");
      const badge = $("#sync-badge-pill");
      if (label) label.textContent = result?.email || "Local only";
      if (badge) badge.textContent = result?.email ? "Synced" : "Free";
    })
    .catch(() => {});
  }
  void updateAccountStatus();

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
    if (area === "local" && (changes.savedWords || changes.session || changes.wordSrsMap)) {
      const previousOwner = isRecord(changes.session?.oldValue) ? changes.session.oldValue.userId : undefined;
      const currentOwner = isRecord(changes.session?.newValue) ? changes.session.newValue.userId : undefined;
      if (changes.session && previousOwner !== currentOwner) {
        practiceQueue = [];
        practiceIndex = 0;
        practiceRevealed = false;
        renderPracticeStage();
      }
      loadWords();
      if (changes.session) void updateAccountStatus();
    }
  });

  (async () => {
    settings = await readSync(defaults);
    renderSettings();
    await loadWords();
    await refreshPageWords();
  })();
}
