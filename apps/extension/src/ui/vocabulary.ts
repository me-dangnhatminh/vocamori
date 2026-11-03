import { lucideIcon, renderLucideIcons } from "./icons";
import { speakPronunciation } from "./pronunciation";
import { requestRuntimeMessage } from "../shared/messaging";
import { onStorageChanged, readSync, writeSync } from "../shared/storage";
import { createPracticeQueue } from "./practice-queue";
import { createUiLocalizer } from "./localize";
import { restoreUndoDeletions, showUndoDeletion } from "./undo-deletion";
import {
  errorMessage,
  vocabularyIdentity,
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
  resolveUiLanguage,
  translateFixedUi,
  t,
} from "@lingora/shared";

const ENGINE_LABELS = {
  google: "Google",
  siliconflow: "SiliconFlow",
  mymemory: "MyMemory",
  libretranslate: "Libre",
  microsoft: "MS Edge",
};

export function mountVocabulary() {
  const localize = createUiLocalizer(document.body);
  const defaults = {
    vocabularyDecks: ["My words"],
    activeDeck: "My words",
    knownWords: [] as string[],
    sourceLanguage: "en",
    targetLanguage: "vi",
    uiLanguage: resolveUiLanguage(undefined, typeof navigator === "undefined" ? "en" : navigator.language),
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
  const ui = (text: string) => translateFixedUi(text, resolveUiLanguage(settings.uiLanguage));
  let words: any[] = [];
  let wordsOwnerId: string | null = null;
  let wordsRequestVersion = 0;
  let rejectedCount = 0;
  let showingRejectedStatus = false;
  restoreUndoDeletions(document.body, ui, () => { void loadWords(); });
  let pageWords: any[] = [];
  let activeTab: ChromeTab | null = null;
  let currentDeck = "all";
  let currentScope = "library"; // "library" | "page" | "due"
  let selectingWords = false;
  const selectedWords = new Set<string>();
  let batchBusy = false;
  let deckAction = "create";
  let wordToMoveAfterCreate: { entry: any; ownerId: string | null } | null = null;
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
      if (currentScope === "page") {
        selectingWords = false;
        selectedWords.clear();
      }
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
      setStatus(t(resolveUiLanguage(settings.uiLanguage), "exportedWords", { count: words.length }));
    });
  }

  const closeButton = document.querySelector(".rail-close");
  if (closeButton) closeButton.addEventListener("click", () => window.close());

  function send(message: unknown) {
    return requestRuntimeMessage<Record<string, any>>(message);
  }

  function setStatus(message = "") {
    showingRejectedStatus = false;
    const statusEl = $("#status");
    if (!statusEl) return;
    statusEl.textContent = ui(message);
    statusEl.hidden = !message;
  }

  const rejectedDialog = document.querySelector<HTMLDialogElement>("#rejected-sync-dialog");
  const rejectedList = document.querySelector<HTMLElement>("#rejected-sync-items");
  const rejectedFeedback = document.querySelector<HTMLElement>("#rejected-sync-feedback");
  const inspectSync = document.querySelector<HTMLButtonElement>("#inspect-sync");
  let rejectedIds: string[] = [];
  let rejectedOwnerGeneration = 0;
  let rejectedRenderGeneration = 0;
  function clearRejectedView() {
    rejectedRenderGeneration++;
    rejectedIds = [];
    rejectedList?.replaceChildren();
    if (rejectedFeedback) rejectedFeedback.textContent = "";
  }
  async function renderRejected() {
    if (!rejectedList || !rejectedFeedback) return;
    const ownerGeneration = rejectedOwnerGeneration;
    const renderGeneration = ++rejectedRenderGeneration;
    try {
      const result = await send({ type: "list-rejected-sync" });
      if (ownerGeneration !== rejectedOwnerGeneration || renderGeneration !== rejectedRenderGeneration || !rejectedDialog?.open) return;
      const items = Array.isArray(result.items) ? result.items.filter(isRecord) : [];
      rejectedIds = items.map((item: Record<string, any>) => String(item.id));
      rejectedList.replaceChildren();
      rejectedFeedback.textContent = items.length ? "" : ui("No sync errors.");
      for (const entry of items) {
        if (!isRecord(entry.item) || typeof entry.id !== "string") continue;
        const originalItem = entry.item;
        const section = document.createElement("section");
        const heading = document.createElement("h3");
        heading.textContent = `${ui(entry.kind === "sentence" ? "Sentence" : entry.kind === "edit" ? "Word edit" : "Word")} · ${ui(String(entry.error || "Invalid item"))}`;
        section.append(heading);
        const fields = entry.kind === "sentence" ? ["sourceText", "translatedText", "sourceLanguage", "targetLanguage", "sourceUrl", "timestampMs"] : entry.kind === "edit" ? ["id", "context", "translation"] : ["word", "context", "translation", "phonetic", "deck", "url", "sourceLanguage", "targetLanguage", "lemma", "partOfSpeech"];
        const controls = new Map<string, HTMLInputElement>();
        for (const field of fields) {
          const label = document.createElement("label");
          label.textContent = ui(({ sourceText: "Original text", translatedText: "Translation", word: "Word", context: "Example sentence", translation: "Meaning / Translation", phonetic: "Pronunciation", deck: "Deck", url: "Source URL", sourceUrl: "Source URL", sourceLanguage: "Source language", targetLanguage: "Target language", lemma: "Lemma", partOfSpeech: "Part of speech", timestampMs: "Timestamp (milliseconds)", id: "Word ID" } as Record<string, string>)[field] || field);
          const input = document.createElement("input"); input.value = entry.item[field] == null ? "" : String(entry.item[field]);
          controls.set(field, input); label.append(input); section.append(label);
        }
        const action = (text: string, run: () => Promise<void>) => {
          const button = document.createElement("button"); button.type = "button"; button.textContent = ui(text);
          button.addEventListener("click", () => {
            if (ownerGeneration !== rejectedOwnerGeneration || !rejectedDialog?.open) return;
            button.disabled = true;
            void run().catch(error => { if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open) rejectedFeedback.textContent = ui(errorMessage(error)); }).finally(() => { button.disabled = false; });
          });
          section.append(button);
        };
        action("Retry", async () => {
          const patch = Object.fromEntries([...controls].filter(([field, control]) => control.value !== "" || Object.prototype.hasOwnProperty.call(originalItem, field)).map(([field, control]) => [field, control.value]));
          await send({ type: "retry-rejected-sync", id: entry.id, patch });
          if (ownerGeneration !== rejectedOwnerGeneration || !rejectedDialog?.open) return;
          await renderRejected();
          if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open) rejectedFeedback.textContent = ui("Queued for sync.");
          void loadWords();
        });
        action("Copy JSON", async () => { await navigator.clipboard.writeText(JSON.stringify(entry.item, null, 2)); if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open) rejectedFeedback.textContent = ui("Copied."); });
        action("Clear", async () => { await send({ type: "clear-rejected-sync", id: entry.id }); if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open) { await renderRejected(); void loadWords(); } });
        rejectedList.append(section);
      }
    } catch (error) { if (ownerGeneration === rejectedOwnerGeneration && renderGeneration === rejectedRenderGeneration && rejectedDialog?.open) rejectedFeedback.textContent = ui(errorMessage(error)); }
  }
  function confirmDeckDeletion(name: string): Promise<boolean> {
    return new Promise(resolve => {
      const trigger = document.activeElement as HTMLElement | null;
      const dialog = document.createElement("dialog");
      dialog.className = "confirm-deck-dialog";
      const title = document.createElement("h2"); title.textContent = ui("Delete Deck");
      const text = document.createElement("p"); text.textContent = t(resolveUiLanguage(settings.uiLanguage), "deleteDeckPrompt", { deck: name });
      const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = ui("Cancel");
      const remove = document.createElement("button"); remove.type = "button"; remove.textContent = ui("Delete");
      let confirmed = false;
      cancel.addEventListener("click", () => dialog.close());
      remove.addEventListener("click", () => { confirmed = true; dialog.close(); });
      dialog.addEventListener("close", () => { dialog.remove(); trigger?.focus(); resolve(confirmed); }, { once: true });
      dialog.append(title, text, cancel, remove); document.body.append(dialog); dialog.showModal(); cancel.focus();
    });
  }
  inspectSync?.addEventListener("click", () => { if (rejectedDialog && !rejectedDialog.open) rejectedDialog.showModal(); void renderRejected(); });
  rejectedDialog?.addEventListener("close", clearRejectedView);
  document.querySelector<HTMLButtonElement>("#close-rejected-sync")?.addEventListener("click", () => { rejectedDialog?.close(); inspectSync?.focus(); });
  document.querySelector<HTMLButtonElement>("#clear-rejected-sync")?.addEventListener("click", () => {
    if (!rejectedIds.length) return;
    const ownerGeneration = rejectedOwnerGeneration;
    void send({ type: "clear-rejected-sync", ids: rejectedIds }).then(() => {
      if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open) return renderRejected().then(() => loadWords());
    }).catch(error => { if (ownerGeneration === rejectedOwnerGeneration && rejectedDialog?.open && rejectedFeedback) rejectedFeedback.textContent = ui(errorMessage(error)); });
  });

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
      setStatus(t(resolveUiLanguage(settings.uiLanguage), "syncPendingError", { error: ui(errorMessage(error)) }));
    }
    renderSettings();
  }

  function renderDecks() {
    const select = $("#deck-select");
    const decks = libraryDecks();
    if (currentDeck !== "all" && !decks.includes(currentDeck)) currentDeck = "all";
    select.replaceChildren(
      new Option(ui("All decks"), "all"),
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
    if (blacklistLabel) blacklistLabel.textContent = t(resolveUiLanguage(settings.uiLanguage), "blacklistCount", { count: blacklistRules.length });
    const whitelistLabel = $("#whitelist-label");
    if (whitelistLabel) whitelistLabel.textContent = t(resolveUiLanguage(settings.uiLanguage), "whitelistCount", { count: whitelistRules.length });

    const modeSummaryText = `${ui(mode === "whitelist" ? "Whitelist" : "Blacklist")} · ${rules.length}`;
    const ruleSummaryBadge = $("#rule-summary-badge");
    if (ruleSummaryBadge) ruleSummaryBadge.textContent = modeSummaryText;
    const menuAccessSummary = $("#menu-access-summary");
    if (menuAccessSummary) menuAccessSummary.textContent = modeSummaryText;

    const menuHighlightSummary = $("#menu-highlight-summary");
    if (menuHighlightSummary) {
      menuHighlightSummary.textContent = ui(HIGHLIGHT_STYLE_LABELS[style] || "Text color");
    }

    const list = $("#domain-list");
    list.replaceChildren();
    for (const rule of rules) {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = rule;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = ui("Remove");
      remove.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "removeRule", { rule }));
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

  function speak(word: string, result: any, sourceLanguage?: string) {
    const preferred = settings.pronunciationAccent === "UK" ? "UK" : "US";
    const language = sourceLanguage || settings.sourceLanguage || "en";
    speakPronunciation(word, result, language, preferred, () => setStatus("Audio unavailable."));
  }

  function renderLookup(details: any, entry: any) {
    const result = lookupCache.get(key(entry.word));
    details.replaceChildren();
    if (!result) {
      details.textContent = ui("Looking up…");
      return;
    }
    if (result.error) {
      const error = document.createElement("p");
      error.textContent = result.error;
      details.append(error);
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
    {
      const label = document.createElement("span");
      label.textContent = `${variant?.accent ? variant.accent + "  " : ""}${ipa ? `/${ipa}/` : ""}`;
      const audio = document.createElement("button");
      audio.type = "button";
      audio.innerHTML = `${lucideIcon("play")}<span>${ui("Listen")}</span>`;
      audio.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "pronunciationFor", { word: entry.word }));
      audio.addEventListener("click", () => speak(entry.word, result, entry.sourceLanguage));
      pronunciation.append(label, audio);
      details.append(pronunciation);
    }
    if (result.lemma && result.lemma.toLocaleLowerCase() !== entry.word.toLocaleLowerCase()) {
      const lemmaRow = document.createElement("p");
      lemmaRow.className = "sense";
      const b = document.createElement("b");
      b.textContent = ui("base");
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
    if (!result.error && !result.translation && !(result.definitions || []).length) {
      const empty = document.createElement("p");
      empty.textContent = ui("No definition available.");
      details.append(empty);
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
          sourceLanguage: entry.sourceLanguage || settings.sourceLanguage,
          language: entry.targetLanguage || settings.targetLanguage,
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

  function wordRow(entry: any, allowSelect = true) {
    const expectedOwnerId = wordsOwnerId;
    const row = document.createElement("li");
    row.className = "word-card";
    const head = document.createElement("div");
    head.className = "word-head";

    const expand = document.createElement("button");
    expand.className = "word-expand";
    expand.type = "button";
    expand.setAttribute("aria-expanded", "false");
    expand.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "definitionFor", { word: entry.word }));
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
    known.innerHTML = lucideIcon(knownState ? "squareCheck" : "square");
    known.title = ui(knownState ? "Known word" : "Mark as known");
    known.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), knownState ? "unmarkKnownFor" : "markKnownFor", { word: entry.word }));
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
    save.innerHTML = lucideIcon("heart");
    save.title = ui("Remove saved word");
    save.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "removeFromVocabulary", { word: entry.word }));
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        const result = await send({ type: "stage-word-deletion", id: entry.id, word: entry.word, targetLanguage: entry.targetLanguage, sourceLanguage: entry.sourceLanguage || "en", lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", revision: entry.revision, savedAt: entry.savedAt, queueMutationId: entry.queueMutationId, expectedOwnerId });
        showUndoDeletion(document.body, result.operation, ui, () => { void loadWords(); });
        await loadWords();
      } catch (error) {
        setStatus(errorMessage(error));
        save.disabled = false;
      }
    });

    const menu = document.createElement("details");
    menu.className = "row-menu";
    const summary = document.createElement("summary");
    summary.innerHTML = lucideIcon("ellipsisVertical");
    summary.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "moreActions", { word: entry.word }));
    const menuContent = document.createElement("div");
    menuContent.className = "row-menu-content";

    const moveLabel = document.createElement("label");
    moveLabel.textContent = ui("Move to deck");
    const move = document.createElement("select");
    move.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "moveWord", { word: entry.word }));
    move.replaceChildren(...libraryDecks().map(deck => new Option(deck, `deck:${deck}`)), new Option(ui("+ Create new deck…"), "__new__"));
    move.value = `deck:${deckOf(entry)}`;
    move.addEventListener("change", async () => {
      if (move.value === "__new__") {
        move.value = `deck:${deckOf(entry)}`;
        wordToMoveAfterCreate = { entry, ownerId: expectedOwnerId };
        deckAction = "create";
        $("#deck-name").value = "";
        $("#deck-form").hidden = false;
        $("#deck-name").focus();
        menu.open = false;
        return;
      }
      try {
        await send({ type: "move-word", id: entry.id, word: entry.word, deck: move.value.slice("deck:".length), sourceLanguage: entry.sourceLanguage || "en", targetLanguage: entry.targetLanguage, lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", queueMutationId: entry.queueMutationId, expectedOwnerId });
        entry.deck = move.value.slice("deck:".length);
        menu.open = false;
        await loadWords();
      } catch (error) {
        setStatus(errorMessage(error));
        move.value = `deck:${deckOf(entry)}`;
      }
    });
    moveLabel.append(move);

    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = ui("Copy word");
    copy.addEventListener("click", async () => {
      menu.open = false;
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
        await navigator.clipboard.writeText(entry.word);
        setStatus("Copied.");
      } catch {
        setStatus("Copy failed. Check clipboard permissions.");
      }
    });
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = ui("Edit word & context");
    const form = document.createElement("form");
    form.hidden = true;
    const meaning = document.createElement("input");
    meaning.value = entry.translation || "";
    meaning.maxLength = 500;
    meaning.placeholder = ui("Meaning");
    meaning.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "meaningFor", { word: entry.word }));
    const context = document.createElement("textarea");
    context.value = entry.context || "";
    context.maxLength = 2000;
    context.placeholder = ui("Example sentence");
    context.setAttribute("aria-label", t(resolveUiLanguage(settings.uiLanguage), "contextFor", { word: entry.word }));
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = ui("Save changes");
    form.append(meaning, context, submit);
    edit.addEventListener("click", () => { form.hidden = !form.hidden; if (!form.hidden) meaning.focus(); });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const result = await send({ type: "update-word", id: entry.id, word: entry.word, context: context.value, translation: meaning.value, sourceLanguage: entry.sourceLanguage || "en", targetLanguage: entry.targetLanguage, lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", queueMutationId: entry.queueMutationId, expectedOwnerId });
        await loadWords();
        if (result.pending) setStatus("Saved locally; sync pending.");
      } catch (error) { setStatus(errorMessage(error)); submit.disabled = false; }
    });
    menuContent.append(moveLabel, edit, form, copy);

    if (entry.url && /^https?:\/\//i.test(entry.url)) {
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = ui("Open source page");
      open.addEventListener("click", () => chrome.tabs.create({ url: entry.url }));
      menuContent.append(open);
    }
    menu.append(summary, menuContent);
    if (selectingWords && allowSelect && currentScope !== "page") {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selectedWords.has(vocabularyIdentity(entry));
      checkbox.setAttribute("aria-label", `${ui("Select word")}: ${entry.word}`);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selectedWords.add(vocabularyIdentity(entry));
        else selectedWords.delete(vocabularyIdentity(entry));
        renderBatchBar();
      });
      head.append(checkbox);
    }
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
      titleEl.textContent = ui(titleText);
      hintEl.textContent = ui(hintText);
    } else {
      container.textContent = ui(titleText);
    }
  }

  function renderBatchBar() {
    const toggle = $("#toggle-word-selection");
    toggle.textContent = ui(selectingWords ? "Cancel" : "Select multiple");
    toggle.setAttribute("aria-pressed", String(selectingWords));
    const bar = $("#batch-action-bar");
    bar.hidden = !selectingWords;
    const visibleSelectedCount = getVisibleLibraryWords().filter(entry => selectedWords.has(vocabularyIdentity(entry))).length;
    $("#batch-selection-count").textContent = `${ui("Selected")}: ${visibleSelectedCount}`;
    const target = $("#batch-target-deck");
    const previous = target.value;
    target.replaceChildren(...libraryDecks().map(deck => new Option(deck, deck)));
    if (libraryDecks().includes(previous)) target.value = previous;
    $("#batch-move").disabled = batchBusy || !visibleSelectedCount;
    $("#batch-delete").disabled = batchBusy || !visibleSelectedCount;
    toggle.disabled = batchBusy;
  }

  function getVisibleLibraryWords() {
    const query = key($("#word-search").value.trim());
    return words.filter(entry =>
      (currentDeck === "all" || deckOf(entry) === currentDeck) &&
      (currentScope !== "due" || isWordDue(entry)) &&
      key(`${entry.word} ${entry.translation || ""} ${entry.context || ""}`).includes(query),
    );
  }

  function renderWords() {
    renderDecks();
    renderBatchBar();
    $("#total-count").textContent = String(words.length);
    const inDeck = words.filter(entry => currentDeck === "all" || deckOf(entry) === currentDeck);
    const dueWords = inDeck.filter(isWordDue);
    const dueCountEl = $("#due-count");
    if (dueCountEl) dueCountEl.textContent = String(dueWords.length);
    const practiceDuePill = $("#practice-due-pill");
    if (practiceDuePill) practiceDuePill.textContent = t(resolveUiLanguage(settings.uiLanguage), "dueCount", { count: dueWords.length });

    const query = key($("#word-search").value.trim());
    const visible = getVisibleLibraryWords();
    $("#library-count").textContent = String(inDeck.length);
    $("#all-words").replaceChildren(...visible.map(entry => wordRow(entry)));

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
    $("#page-words").replaceChildren(...onPage.map(entry => wordRow(entry, false)));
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
      const title = document.createElement("p");
      title.className = "empty-title";
      title.textContent = ui("Save words to start practicing");
      const hint = document.createElement("p");
      hint.className = "empty-hint";
      hint.textContent = ui("Select words on YouTube captions or webpages to unlock 3D Flashcards, Cloze Context, Audio Dictation, and Reverse Recall.");
      empty.append(title, hint);
      stage.append(empty);
      return;
    }
    if (practiceIndex >= activePool.length) {
      const complete = document.createElement("div");
      complete.className = "empty-state";
      complete.textContent = ui("Practice complete!");
      const restart = document.createElement("button");
      restart.type = "button";
      restart.textContent = ui("Start another session");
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
    stepText.textContent = t(resolveUiLanguage(settings.uiLanguage), "cardPosition", { current: practiceIndex + 1, total: activePool.length });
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
      audioBtn.innerHTML = `${lucideIcon("volume2")} ${ui("Listen pronunciation")}`;
      audioBtn.addEventListener("click", () => speak(current.word, cached, current.sourceLanguage));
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
        revealBtn.textContent = ui("Flip Card (Show Meaning & Answer)");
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
        trans.textContent = current.translation || cached?.translation || ui("Meaning unlocked");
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
      prompt.textContent = masked ? t(resolveUiLanguage(settings.uiLanguage), "fillContext", { context: masked }) :
        current.translation ? t(resolveUiLanguage(settings.uiLanguage), "reverseContext", { meaning: current.translation }) :
        ui("No matching context is available for this word. Reveal it to continue.");
      if (!masked && !current.translation) {
        const reveal = document.createElement("button");
        reveal.type = "button";
        reveal.textContent = ui("Reveal word");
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
      input.placeholder = ui("Type the missing word…");
      input.autocomplete = "off";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = ui("Check");
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(resolveUiLanguage(settings.uiLanguage), ok ? "answerCorrect" : "answerExpected", { word: current.word });
        practiceRevealed = true;
        card.append(buildGradeBar(current));
      });
      card.append(prompt, form, feedback);
    } else if (practiceMode === "reverse") {
      const hintMeaning = cached?.translation || current.translation;
      const prompt = document.createElement("p");
      prompt.className = "srs-context";
      prompt.textContent = hintMeaning
        ? t(resolveUiLanguage(settings.uiLanguage), "reversePrompt", { meaning: hintMeaning })
        : ui("Load the meaning before starting reverse recall.");
      if (!hintMeaning) {
        const loadButton = document.createElement("button");
        loadButton.type = "button";
        loadButton.className = "srs-reveal-btn";
        loadButton.textContent = ui("Load meaning");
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
            prompt.textContent = ui("Meaning unavailable. Try again later.");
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
      input.placeholder = ui("Type the target word…");
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = ui("Recall");
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(resolveUiLanguage(settings.uiLanguage), ok ? "answerCorrect" : "answerExpected", { word: current.word });
        practiceRevealed = true;
        card.append(buildGradeBar(current));
      });
      card.append(prompt, form, feedback);
    } else {
      // dictation
      const playPrompt = document.createElement("button");
      playPrompt.type = "button";
      playPrompt.className = "srs-reveal-btn";
      playPrompt.innerHTML = `${lucideIcon("volume2")} ${ui("Play Audio & Type Word")}`;
      playPrompt.addEventListener("click", () => speak(current.word, cached, current.sourceLanguage));
      const form = document.createElement("form");
      form.className = "inline-form";
      const input = document.createElement("input");
      input.placeholder = ui("Type what you hear…");
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = ui("Verify");
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(resolveUiLanguage(settings.uiLanguage), ok ? "answerCorrect" : "answerExpected", { word: current.word });
        practiceRevealed = true;
        card.append(buildGradeBar(current));
      });
      card.append(playPrompt, form, feedback);
    }

    stage.append(card);
  }

  // Update UI-only nodes in place so a language switch does not erase a typed answer.
  function localizePracticeStage() {
    const stage = $("#practice-stage");
    if (!stage) return;
    const language = resolveUiLanguage(settings.uiLanguage, typeof navigator === "undefined" ? "en" : navigator.language);
    const emptyTitle = stage.querySelector(".empty-title");
    const emptyHint = stage.querySelector(".empty-hint");
    if (emptyTitle?.textContent) emptyTitle.textContent = ui(emptyTitle.textContent);
    if (emptyHint?.textContent) emptyHint.textContent = ui(emptyHint.textContent);
    const current = practiceQueue[practiceIndex];
    if (!current) {
      const complete = stage.querySelector(".empty-state");
      if (complete?.firstChild?.nodeType === Node.TEXT_NODE) complete.firstChild.textContent = ui(complete.firstChild.textContent || "");
      const restart = complete?.querySelector("button");
      if (restart) restart.textContent = ui("Start another session");
      return;
    }
    const position = stage.querySelector(".srs-meta span");
    if (position) position.textContent = t(language, "cardPosition", { current: practiceIndex + 1, total: practiceQueue.length });
    const audio = stage.querySelector(".srs-card > .text-button");
    if (audio) audio.innerHTML = `${lucideIcon("volume2")} ${ui("Listen pronunciation")}`;
    const reveal = stage.querySelector(".srs-reveal-btn");
    if (reveal) {
      if (practiceMode === "flashcard") reveal.textContent = ui("Flip Card (Show Meaning & Answer)");
      else if (practiceMode === "reverse") reveal.textContent = ui("Load meaning");
      else reveal.innerHTML = `${lucideIcon("volume2")} ${ui("Play Audio & Type Word")}`;
    }
    const prompt = stage.querySelector(".srs-context");
    if (prompt && practiceMode === "cloze") {
      const masked = maskWordInContext(current.word, current.context || "", "_______");
      if (masked) prompt.textContent = t(language, "fillContext", { context: masked });
      else if (current.translation) prompt.textContent = t(language, "reverseContext", { meaning: current.translation });
      else if (!stage.querySelector(".srs-grade-bar")) prompt.textContent = ui("No matching context is available for this word. Reveal it to continue.");
    } else if (prompt && practiceMode === "reverse") {
      const meaning = lookupCache.get(key(current.word))?.translation || current.translation;
      prompt.textContent = meaning ? t(language, "reversePrompt", { meaning }) : ui("Load the meaning before starting reverse recall.");
    }
    const input = stage.querySelector(".inline-form input") as HTMLInputElement | null;
    if (input) input.placeholder = ui(practiceMode === "cloze" ? "Type the missing word…" : practiceMode === "reverse" ? "Type the target word…" : "Type what you hear…");
    const check = stage.querySelector(".inline-form button");
    if (check) check.textContent = ui(practiceMode === "cloze" ? "Check" : practiceMode === "reverse" ? "Recall" : "Verify");
    const feedback = stage.querySelector(".srs-feedback");
    if (feedback?.textContent && input) feedback.textContent = t(language, key(input.value.trim()) === key(current.word) ? "answerCorrect" : "answerExpected", { word: current.word });
    for (const grade of ["again", "hard", "good", "easy"] as const) {
      const button = stage.querySelector(`.grade-${grade}`);
      if (!button) continue;
      const time = button.textContent?.split("·").pop()?.trim() || "";
      button.textContent = `${ui(`${grade[0]!.toUpperCase()}${grade.slice(1)}`)} · ${time}`;
    }
  }

  function buildGradeBar(entry: any) {
    const bar = document.createElement("div");
    bar.className = "srs-grade-bar";
    let submitted = false;
    const grades = (["again", "hard", "good", "easy"] as const).map(grade => {
      const next = computeSm2Review(entry.srs, grade);
      const time = next.intervalDays ? `${next.intervalDays}d` : "10m";
      return [grade, `${ui(`${grade[0]!.toUpperCase()}${grade.slice(1)}`)} · ${time}`] as const;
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
    const version = ++wordsRequestVersion;
    try {
      const result = await send({ type: "list-words" });
      if (version !== wordsRequestVersion) return;
      wordsOwnerId = typeof result.ownerId === "string" ? result.ownerId : null;
      rejectedCount = Number(result.rejectedCount) || 0;
      if (inspectSync) inspectSync.hidden = !rejectedCount;
      words = Array.isArray(result.words) ? result.words : [];
      if (Array.isArray(result.decks)) {
        settings.vocabularyDecks = [...new Set([...settings.vocabularyDecks, ...result.decks])];
        await writeSync({ vocabularyDecks: settings.vocabularyDecks });
      }
      if (version !== wordsRequestVersion) return;
      if (result.error) setStatus(result.error);
      else if (rejectedCount) {
        setStatus(t(resolveUiLanguage(settings.uiLanguage), "rejectedItems", { count: rejectedCount }));
        showingRejectedStatus = true;
      }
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
    selectedWords.clear();
    currentDeck = (event.target as HTMLInputElement).value;
    startPractice();
    await saveSettings({ activeDeck: currentDeck === "all" ? "My words" : currentDeck });
    renderWords();
  });
  $("#toggle-word-selection").addEventListener("click", () => {
    selectingWords = !selectingWords;
    selectedWords.clear();
    renderWords();
  });
  async function runBatch(action: "move" | "delete") {
    if (batchBusy || !selectedWords.size) return;
    const selected = getVisibleLibraryWords().filter(entry => selectedWords.has(vocabularyIdentity(entry)));
    if (!selected.length) return;
    if (action === "delete" && !window.confirm(ui("Delete selected words?"))) return;
    const owner = wordsOwnerId;
    const target = $("#batch-target-deck").value;
    batchBusy = true;
    renderBatchBar();
    let failure = "";
    try {
      for (const entry of selected) {
        if (action === "move") {
          await send({ type: "move-word", id: entry.id, word: entry.word, deck: target, sourceLanguage: entry.sourceLanguage || "en", targetLanguage: entry.targetLanguage, lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", queueMutationId: entry.queueMutationId, expectedOwnerId: owner });
        } else {
          const result = await send({ type: "stage-word-deletion", id: entry.id, word: entry.word, targetLanguage: entry.targetLanguage, sourceLanguage: entry.sourceLanguage || "en", lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", revision: entry.revision, savedAt: entry.savedAt, queueMutationId: entry.queueMutationId, expectedOwnerId: owner });
          showUndoDeletion(document.body, result.operation, ui, () => { void loadWords(); });
        }
        selectedWords.delete(vocabularyIdentity(entry));
      }
    } catch (error) {
      failure = errorMessage(error);
    } finally {
      batchBusy = false;
      await loadWords();
      if (failure) setStatus(`${failure} — ${selectedWords.size} ${ui("words not processed")}`);
    }
  }
  $("#batch-move").addEventListener("click", () => { void runBatch("move"); });
  $("#batch-delete").addEventListener("click", () => { void runBatch("delete"); });
  $("#word-search").addEventListener("input", renderWords);
  $("#refresh-page").addEventListener("click", refreshPageWords);
  $("#new-deck").addEventListener("click", () => {
    wordToMoveAfterCreate = null;
    deckAction = "create";
    $("#deck-name").value = "";
    $("#deck-form").hidden = false;
    $("#deck-name").focus();
  });
  $("#rename-deck").addEventListener("click", () => {
    wordToMoveAfterCreate = null;
    deckAction = "rename";
    $("#deck-name").value = currentDeck;
    $("#deck-form").hidden = false;
    $("#deck-name").focus();
  });
  $("#cancel-deck").addEventListener("click", () => {
    wordToMoveAfterCreate = null;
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
      if (wordToMoveAfterCreate) {
        const pendingMove = wordToMoveAfterCreate;
        const entry = pendingMove.entry;
        const creation = await send({ type: "create-deck", deck: name, expectedOwnerId: pendingMove.ownerId });
        await send({ type: "move-word", id: entry.id, word: entry.word, deck: name, sourceLanguage: entry.sourceLanguage || "en", targetLanguage: entry.targetLanguage, lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", queueMutationId: entry.queueMutationId, expectedOwnerId: pendingMove.ownerId });
        const decks = collectDecks([...(settings.vocabularyDecks || []), name], words);
        await saveSettings({ vocabularyDecks: decks, activeDeck: name }, Boolean(creation?.pending));
        wordToMoveAfterCreate = null;
        $("#deck-form").hidden = true;
        await loadWords();
        return;
      }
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
    if (!await confirmDeckDeletion(name)) return;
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
      if (label) label.textContent = result?.email || ui("Local only");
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
      if (changes.uiLanguage) {
        settings.uiLanguage = resolveUiLanguage(changes.uiLanguage.newValue, typeof navigator === "undefined" ? "en" : navigator.language);
        localize(settings.uiLanguage);
        if (showingRejectedStatus && rejectedCount) {
          setStatus(t(settings.uiLanguage, "rejectedItems", { count: rejectedCount }));
          showingRejectedStatus = true;
        }
        localizePracticeStage();
        void updateAccountStatus();
      }
      renderSettings();
      renderWords();
      if (changes.siteRules || changes.siteMode || changes.newWordsEnabled) refreshPageWords();
    }
    if (area === "local" && (changes.savedWords || changes.session || changes.wordSrsMap)) {
      const previousOwner = isRecord(changes.session?.oldValue) ? changes.session.oldValue.userId : undefined;
      const currentOwner = isRecord(changes.session?.newValue) ? changes.session.newValue.userId : undefined;
      if (changes.session && previousOwner !== currentOwner) {
        wordsRequestVersion++;
        words = [];
        selectedWords.clear();
        wordToMoveAfterCreate = null;
        wordsOwnerId = null;
        renderWords();
        rejectedOwnerGeneration++;
        clearRejectedView();
        if (rejectedDialog?.open) rejectedDialog.close();
        if (inspectSync) inspectSync.hidden = true;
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
    localize(resolveUiLanguage(settings.uiLanguage));
    renderSettings();
    await loadWords();
    await refreshPageWords();
  })();
}
