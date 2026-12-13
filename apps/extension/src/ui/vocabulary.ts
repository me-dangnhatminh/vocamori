import { lucideIcon, renderLucideIcons } from "./icons";
import { speakPronunciation } from "./pronunciation";
import { requestRuntimeMessage, requestSavedWords } from "../shared/messaging";
import { onStorageChanged, readSync, writeSync } from "../shared/storage";
import { createPracticeQueue } from "./practice-queue";
import { createUiLocalizer } from "./localize";
import { restoreUndoDeletions, showUndoDeletion } from "./undo-deletion";
import { bindVocabularyExport } from "./export-vocabulary";
import { createStorageQuotaWarning } from "./storage-quota";
import { initialVocabularyFilters, type VocabularyFilters, type VocabularyScope } from "./vocabulary-filters";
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
const LIBRARY_INCREMENT = 50;

export function mountVocabulary({ onFilters, requestSearchFocus }: {
  onFilters: (filters: VocabularyFilters) => void;
  requestSearchFocus: () => void;
}) {
  const localize = createUiLocalizer(document.body, "[data-vocabulary-react]");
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
  const storageWarning = createStorageQuotaWarning(document.querySelector("#storage-quota-warning"), chrome.storage.local, () => resolveUiLanguage(settings.uiLanguage));
  void storageWarning.refresh();
  let words: any[] = [];
  let wordsOwnerId: string | null = null;
  let wordsRequestVersion = 0;
  let wordLoadState: "loading" | "ready" | "error" = "loading";
  let rejectedCount = 0;
  let showingRejectedStatus = false;
  restoreUndoDeletions(document.body, ui, () => { void loadWords(); });
  let pageWords: any[] = [];
  let pageRequestVersion = 0;
  let pageState: "loading" | "ready" | "unsupported" | "error" = "loading";
  let activeTab: ChromeTab | null = null;
  let currentDeck = "all";
  let filters = initialVocabularyFilters;
  let disposed = false;
  let visibleWordLimit = LIBRARY_INCREMENT;
  let selectingWords = false;
  const selectedWords = new Set<string>();
  let batchBusy = false;
  let deckAction = "create";
  let wordToMoveAfterCreate: { entry: any; ownerId: string | null } | null = null;
  let practiceMode = "flashcard"; // "flashcard" | "cloze" | "dictation" | "reverse"
  let practiceIndex = 0;
  let practiceQueue: typeof words = [];
  let practiceRevealed = false;
  let practiceStarted = false;
  let grading = false;
  const lookupCache = new Map();

  renderLucideIcons();

  const railTabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".rail-button"));
  function activateTab(tabName?: string) {
    railTabs.forEach(item => {
      const active = item.dataset.tab === tabName;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
      item.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll<HTMLElement>("[data-panel]").forEach(panel => {
      panel.hidden = panel.dataset.panel !== tabName;
    });
    if (tabName === "practice" && !practiceStarted) {
      startPractice();
      renderPracticeStage();
    }
  }

  function showSettingsSubview(subviewName: string | null | undefined = null, focus = false) {
    const home = $("#settings-home-view");
    const engines = $("#subview-engines");
    const highlights = $("#subview-highlights");
    const access = $("#subview-access");
    if (!home || !highlights || !access) return;
    home.hidden = Boolean(subviewName);
    if (engines) engines.hidden = subviewName !== "engines";
    highlights.hidden = subviewName !== "highlights";
    access.hidden = subviewName !== "access";
    if (focus && subviewName) {
      document.querySelector<HTMLButtonElement>(`#subview-${subviewName} [data-back-settings]`)?.focus();
    }
  }

  railTabs.forEach(button => {
    button.addEventListener("click", event => {
      const tab = button.dataset.tab;
      activateTab(tab);
      if (tab === "settings") showSettingsSubview(null);
      if (!event.detail) document.getElementById(button.getAttribute("aria-controls") || "")?.focus();
    });
  });

  document.querySelector(".rail-nav")?.addEventListener("keydown", event => {
    if (!(event instanceof KeyboardEvent)) return;
    const current = railTabs.indexOf(document.activeElement as HTMLButtonElement);
    if (current === -1) return;
    const last = railTabs.length - 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? last
      : event.key === "ArrowUp" ? (current + last) % railTabs.length
      : event.key === "ArrowDown" ? (current + 1) % railTabs.length : -1;
    if (next === -1) return;
    event.preventDefault();
    const button = railTabs[next];
    activateTab(button?.dataset.tab);
    if (button?.dataset.tab === "settings") showSettingsSubview(null);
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
    if (scope === "page") void refreshPageWords();
  }

  // Practice Mode Switcher (Flashcard | Cloze | Audio Dictation | Reverse Recall)
  document.querySelectorAll<HTMLElement>("[data-practice-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (grading || btn.dataset.practiceMode === practiceMode) return;
      practiceMode = btn.dataset.practiceMode || "flashcard";
      practiceRevealed = false;
      document.querySelectorAll<HTMLElement>("[data-practice-mode]").forEach(chip => {
        const active = chip.dataset.practiceMode === practiceMode;
        chip.classList.toggle("active", active);
        chip.setAttribute("aria-pressed", String(active));
      });
      renderPracticeStage();
    });
  });

  let subviewOpener: HTMLElement | null = null;
  document.querySelectorAll<HTMLElement>("[data-open-subview]").forEach(btn => {
    btn.addEventListener("click", () => {
      subviewOpener = btn;
      showSettingsSubview(btn.dataset.openSubview, true);
    });
  });

  document.querySelectorAll<HTMLElement>("[data-back-settings]").forEach(btn => {
    btn.addEventListener("click", () => {
      showSettingsSubview(null);
      (subviewOpener || document.getElementById("tab-btn-settings"))?.focus();
    });
  });

  const railHighlights = $("#rail-open-highlights");
  if (railHighlights) {
    railHighlights.addEventListener("click", () => {
      activateTab("settings");
      subviewOpener = document.querySelector('[data-open-subview="highlights"]');
      showSettingsSubview("highlights", true);
    });
  }

  const railAccess = $("#rail-open-access");
  if (railAccess) {
    railAccess.addEventListener("click", () => {
      activateTab("settings");
      subviewOpener = document.querySelector('[data-open-subview="access"]');
      showSettingsSubview("access", true);
    });
  }

  const jumpToRules = $("#jump-to-rules");
  if (jumpToRules) {
    jumpToRules.addEventListener("click", () => {
      activateTab("settings");
      subviewOpener = document.querySelector('[data-open-subview="access"]');
      showSettingsSubview("access", true);
    });
  }

  const bentoOpenLibrary = $("#bento-open-library");
  function openLibrary() {
    requestSearchFocus();
    selectScope("library");
  }
  bentoOpenLibrary?.addEventListener("click", openLibrary);

  const togglePageWordsBtn = $("#toggle-page-words");
  if (togglePageWordsBtn) {
    togglePageWordsBtn.addEventListener("click", () => {
      const body = $("#page-words-body");
      if (!body) return;
      body.hidden = !body.hidden;
      togglePageWordsBtn.setAttribute("aria-expanded", String(!body.hidden));
      const label = togglePageWordsBtn.firstElementChild;
      if (label) label.textContent = ui(body.hidden ? "View saved words" : "Collapse");
    });
  }

  const exportBtn = $("#export-words-btn");
  if (exportBtn) {
    bindVocabularyExport(exportBtn, () => words,
      () => setStatus("No saved words to export yet."),
      count => setStatus(t(resolveUiLanguage(settings.uiLanguage), "exportedWords", { count })));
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
  const retryLibrary = $("#retry-library");
  retryLibrary.addEventListener("click", () => { void loadWords(); });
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
  function confirmDeletion(heading: string, message: string): Promise<boolean> {
    return new Promise(resolve => {
      const trigger = document.activeElement as HTMLElement | null;
      const dialog = document.createElement("dialog");
      dialog.className = "confirm-deck-dialog";
      const title = document.createElement("h2"); title.id = "confirm-deletion-title"; title.textContent = heading;
      dialog.setAttribute("aria-labelledby", title.id);
      const text = document.createElement("p"); text.textContent = message;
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
    select.title = currentDeck === "all" ? ui("All decks") : currentDeck;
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
    const text = pageState === "loading" ? ui("Scanning this page…") : domain || ui("Open an HTTP(S) page to scan.");
    const pageDomain = $("#page-domain");
    if (pageDomain.textContent !== text) pageDomain.textContent = text;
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
    const stage = entry.srs?.stage;
    const label = stage === "learning" ? "Learning" : stage === "review" ? "Review" : stage === "mastered" ? "Mastered" : "New";
    srsBadge.textContent = ui(label);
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
    if (selectingWords && allowSelect && filters.scope !== "page") {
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
    const query = key(filters.search.trim());
    return words.filter(entry =>
      (currentDeck === "all" || deckOf(entry) === currentDeck) &&
      (filters.scope !== "due" || isWordDue(entry)) &&
      key(`${entry.word} ${entry.translation || ""} ${entry.context || ""}`).includes(query),
    );
  }

  function renderWords() {
    if (disposed) return;
    renderDecks();
    renderBatchBar();
    $("#total-count").textContent = String(words.length);
    const inDeck = words.filter(entry => currentDeck === "all" || deckOf(entry) === currentDeck);
    const dueWords = inDeck.filter(isWordDue);
    const practiceDuePill = $("#practice-due-pill");
    if (practiceDuePill) practiceDuePill.textContent = t(resolveUiLanguage(settings.uiLanguage), "dueCount", { count: dueWords.length });
    $("#practice-deck").textContent = currentDeck === "all" ? ui("All decks") : currentDeck;

    const visible = getVisibleLibraryWords();
    $("#all-words").replaceChildren(...visible.slice(0, visibleWordLimit).map(entry => wordRow(entry)));
    $("#more-words").hidden = visible.length <= visibleWordLimit;

    filters = {
      ...filters,
      language: resolveUiLanguage(settings.uiLanguage),
      counts: { ...filters.counts, library: inDeck.length, due: dueWords.length },
      empty: { ...libraryEmptyMessage(dueWords.length), hidden: visible.length > 0 },
    };
    renderPageWords();
  }

  function libraryEmptyMessage(dueCount: number) {
    if (wordLoadState === "loading") {
      return { title: "Loading saved words…" };
    }
    if (words.length === 0) {
      return wordLoadState === "error"
        ? { title: "Saved words could not load." }
        : { title: "No saved words yet.", hint: "Select a word on a webpage, then choose Save." };
    }
    if (filters.scope === "due" && dueCount === 0) {
      return { title: "All caught up!", hint: "You have reviewed all due words in this deck." };
    }
    if (key(filters.search.trim())) {
      return { title: "No matches.", hint: "Try another search keyword." };
    }
    return { title: "No words in this deck.", hint: "Move words here using the ⋮ menu on any word." };
  }

  function renderPageWords() {
    if (disposed) return;
    const inDeck = words.filter(entry => currentDeck === "all" || deckOf(entry) === currentDeck);
    const pageSet = new Set(pageWords.map(key));
    const onPage = inDeck.filter(entry => pageSet.has(key(entry.word)));
    $("#page-words").replaceChildren(...onPage.map(entry => wordRow(entry, false)));
    const empty = $("#page-empty");
    empty.hidden = onPage.length > 0;
    if (pageState === "loading") updateEmptyBox(empty, "Scanning this page…", "");
    else if (pageState === "unsupported") updateEmptyBox(empty, "Open a website in the current tab, then try again.", "");
    else if (pageState === "error") updateEmptyBox(empty, "Page scan unavailable.", "Reload the webpage, then choose Rescan page.");
    else updateEmptyBox(empty, "No saved words on this page", "Select a word on a webpage, then choose Save.");
    filters = { ...filters, counts: { ...filters.counts, page: onPage.length } };
    onFilters(filters);
  }

  function startPractice() {
    practiceStarted = true;
    practiceQueue = createPracticeQueue(words, entry => currentDeck === "all" || deckOf(entry) === currentDeck,
      entry => isWordDue(entry) || ((!entry.srs || entry.srs.stage === "new") && !(settings.knownWords || []).some(item => key(item) === key(entry.word))));
    practiceIndex = 0;
    practiceRevealed = false;
  }

  function renderPracticeStage(focus = false) {
    const stage = $("#practice-stage");
    if (!stage) return;
    stage.replaceChildren();
    const activePool = practiceQueue;
    if (!activePool.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const title = document.createElement("p");
      title.className = "empty-title";
      title.tabIndex = -1;
      title.textContent = ui(wordLoadState === "loading" ? "Loading saved words…" :
        wordLoadState === "error" && !words.length ? "Saved words could not load." :
        words.length ? "No words ready to review here" : "Save words to start practicing");
      const hint = document.createElement("p");
      hint.className = "empty-hint";
      hint.textContent = wordLoadState === "ready" ? ui(words.length
        ? "Choose another deck or come back when a review is due."
        : "Select a word on a webpage, then choose Save.") : "";
      empty.append(title, hint);
      stage.append(empty);
      if (focus) title.focus();
      return;
    }
    if (practiceIndex >= activePool.length) {
      const complete = document.createElement("div");
      complete.className = "empty-state";
      const title = document.createElement("p");
      title.className = "empty-title";
      title.tabIndex = -1;
      title.textContent = ui("Practice complete!");
      const restart = document.createElement("button");
      restart.type = "button";
      restart.className = "text-button";
      restart.textContent = ui("Start another session");
      restart.addEventListener("click", () => { startPractice(); renderPracticeStage(true); });
      complete.append(title, restart);
      stage.append(complete);
      if (focus) title.focus();
      return;
    }
    const current = activePool[practiceIndex];
    const cached = lookupCache.get(key(current.word));

    const card = document.createElement("div");
    card.className = "srs-card";

    const meta = document.createElement("div");
    meta.className = "srs-meta";
    meta.tabIndex = -1;
    if (focus) requestAnimationFrame(() => { if (meta.isConnected) meta.focus(); });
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
        revealBtn.textContent = ui("Show meaning");
        revealBtn.addEventListener("click", async () => {
          revealBtn.disabled = true;
          if (!current.translation && !lookupCache.has(key(current.word))) {
            revealBtn.textContent = ui("Loading meaning…");
            try {
              const res = await send({
                type: "lookup-word",
                word: current.word,
                sourceLanguage: current.sourceLanguage || settings.sourceLanguage,
                language: current.targetLanguage || settings.targetLanguage,
                engine: settings.translationEngine,
              });
              lookupCache.set(key(current.word), res);
            } catch {}
          }
          if (!revealBtn.isConnected) return;
          practiceRevealed = true;
          renderPracticeStage();
          stage.querySelector<HTMLElement>(".srs-answer")?.focus();
        });
        card.append(revealBtn);
      } else {
        const answerBox = document.createElement("div");
        answerBox.className = "srs-answer";
        answerBox.tabIndex = -1;
        const trans = document.createElement("strong");
        trans.textContent = current.translation || cached?.translation || ui("Meaning unavailable");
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
      input.setAttribute("aria-label", input.placeholder);
      input.required = true;
      input.autocomplete = "off";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = ui("Check");
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      feedback.setAttribute("role", "status");
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(resolveUiLanguage(settings.uiLanguage), ok ? "answerCorrect" : "answerExpected", { word: current.word });
        practiceRevealed = true;
        input.readOnly = true;
        checkBtn.disabled = true;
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
              sourceLanguage: current.sourceLanguage || settings.sourceLanguage,
              language: current.targetLanguage || settings.targetLanguage,
              engine: settings.translationEngine,
            });
            if (!res?.translation) throw new Error("Meaning unavailable");
            lookupCache.set(key(current.word), res);
            if (loadButton.isConnected) {
              renderPracticeStage();
              stage.querySelector<HTMLInputElement>(".inline-form input")?.focus();
            }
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
      input.setAttribute("aria-label", input.placeholder);
      input.required = true;
      input.autocomplete = "off";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = ui("Recall");
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      feedback.setAttribute("role", "status");
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(resolveUiLanguage(settings.uiLanguage), ok ? "answerCorrect" : "answerExpected", { word: current.word });
        practiceRevealed = true;
        input.readOnly = true;
        checkBtn.disabled = true;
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
      input.setAttribute("aria-label", input.placeholder);
      input.required = true;
      input.autocomplete = "off";
      const checkBtn = document.createElement("button");
      checkBtn.type = "submit";
      checkBtn.textContent = ui("Verify");
      const feedback = document.createElement("p");
      feedback.className = "srs-feedback";
      feedback.setAttribute("role", "status");
      form.append(input, checkBtn);
      form.addEventListener("submit", e => {
        e.preventDefault();
        if (practiceRevealed) return;
        const ok = key(input.value.trim()) === key(current.word);
        feedback.textContent = t(resolveUiLanguage(settings.uiLanguage), ok ? "answerCorrect" : "answerExpected", { word: current.word });
        practiceRevealed = true;
        input.readOnly = true;
        checkBtn.disabled = true;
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
      if (practiceMode === "flashcard") reveal.textContent = ui((reveal as HTMLButtonElement).disabled ? "Loading meaning…" : "Show meaning");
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
    if (input) {
      input.placeholder = ui(practiceMode === "cloze" ? "Type the missing word…" : practiceMode === "reverse" ? "Type the target word…" : "Type what you hear…");
      input.setAttribute("aria-label", input.placeholder);
    }
    const check = stage.querySelector(".inline-form button");
    if (check) check.textContent = ui(practiceMode === "cloze" ? "Check" : practiceMode === "reverse" ? "Recall" : "Verify");
    const feedback = stage.querySelector(".srs-feedback");
    if (feedback?.textContent && input) feedback.textContent = t(language, key(input.value.trim()) === key(current.word) ? "answerCorrect" : "answerExpected", { word: current.word });
    stage.querySelectorAll<HTMLElement>(".grade-name").forEach(label => { label.textContent = ui(label.dataset.label || ""); });
    stage.querySelector(".srs-grade-bar")?.setAttribute("aria-label", ui("Rate your recall"));
  }

  function buildGradeBar(entry: any) {
    const bar = document.createElement("div");
    bar.className = "srs-grade-bar";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", ui("Rate your recall"));
    const queue = practiceQueue;
    const index = practiceIndex;
    let submitted = false;
    for (const grade of ["again", "hard", "good", "easy"] as const) {
      const next = computeSm2Review(entry.srs, grade);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `srs-grade-btn grade-${grade}`;
      const name = document.createElement("span");
      name.className = "grade-name";
      name.dataset.label = grade[0]!.toUpperCase() + grade.slice(1);
      name.textContent = ui(name.dataset.label);
      const interval = document.createElement("span");
      interval.className = "grade-interval";
      interval.textContent = new Intl.NumberFormat(resolveUiLanguage(settings.uiLanguage), {
        style: "unit", unit: next.intervalDays ? "day" : "minute", unitDisplay: "short",
      }).format(next.intervalDays || 10);
      btn.append(name, interval);
      btn.addEventListener("click", async () => {
        if (submitted || grading) return;
        submitted = true;
        grading = true;
        for (const button of bar.querySelectorAll<HTMLButtonElement>("button")) button.disabled = true;
        try {
          const res = await send({ type: "review-word", id: entry.id, word: entry.word, grade });
          if (!res?.ok) throw new Error(res?.error || "Review unavailable");
          if (res?.srs) entry.srs = res.srs;
        } catch (error) {
          if (queue !== practiceQueue || index !== practiceIndex) return;
          submitted = false;
          for (const button of bar.querySelectorAll<HTMLButtonElement>("button")) button.disabled = false;
          setStatus(error instanceof Error ? errorMessage(error) : "Review unavailable");
          if (!$("#practice-tab").hidden && document.activeElement === document.body) btn.focus();
          return;
        } finally {
          grading = false;
        }
        if (queue !== practiceQueue || index !== practiceIndex) return;
        practiceRevealed = false;
        practiceIndex++;
        renderWords();
        renderPracticeStage(!$("#practice-tab").hidden && (document.activeElement === document.body || bar.contains(document.activeElement)));
      });
      bar.append(btn);
    }
    return bar;
  }

  async function loadWords() {
    if (disposed) return;
    const version = ++wordsRequestVersion;
    retryLibrary.hidden = true;
    if (wordLoadState === "error") {
      wordLoadState = words.length ? "ready" : "loading";
      setStatus("Loading saved words…");
      renderWords();
    }
    try {
      const result = await requestSavedWords();
      if (version !== wordsRequestVersion) return;
      wordsOwnerId = typeof result.ownerId === "string" ? result.ownerId : null;
      wordLoadState = "ready";
      rejectedCount = Number(result.rejectedCount) || 0;
      if (inspectSync) inspectSync.hidden = !rejectedCount;
      words = Array.isArray(result.words) ? result.words : [];
      if (Array.isArray(result.decks)) {
        settings.vocabularyDecks = [...new Set([...settings.vocabularyDecks, ...result.decks])];
        await writeSync({ vocabularyDecks: settings.vocabularyDecks });
      }
      if (version !== wordsRequestVersion) return;
      if (result.authExpired) setStatus("Session expired. Sign in again.");
      else if (rejectedCount) {
        setStatus(t(resolveUiLanguage(settings.uiLanguage), "rejectedItems", { count: rejectedCount }));
        showingRejectedStatus = true;
      }
      else if (wordsOwnerId && result.online === false) setStatus("Offline. Changes will sync later.");
      else if (typeof result.error === "string") setStatus(result.error);
      else setStatus();
      retryLibrary.hidden = !result.error && !(wordsOwnerId && result.online === false);
      renderWords();
      const practicePanel = document.querySelector<HTMLElement>('[data-panel="practice"]');
      if (practicePanel && !practicePanel.hidden && !practiceQueue.length) {
        startPractice();
        renderPracticeStage();
      }
    } catch (error) {
      if (version !== wordsRequestVersion) return;
      wordLoadState = "error";
      setStatus(words.length ? "Saved words could not load." : "");
      retryLibrary.hidden = false;
      renderWords();
      if (!$("#practice-tab").hidden && !practiceQueue.length) renderPracticeStage();
    }
  }

  async function refreshPageWords() {
    if (disposed) return;
    const version = ++pageRequestVersion;
    pageState = "loading";
    pageWords = [];
    renderPageWords();
    renderSettings();
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (version !== pageRequestVersion) return;
      activeTab = tab || null;
      if (!tab?.id || !/^https?:\/\//i.test(tab.url || "")) {
        pageState = "unsupported";
      } else {
        const result = await chrome.tabs.sendMessage(tab.id, { type: "get-page-vocabulary" }) as { words?: unknown } | null;
        if (version !== pageRequestVersion) return;
        pageWords = Array.isArray(result?.words) ? result.words : [];
        pageState = Array.isArray(result?.words) ? "ready" : "error";
      }
    } catch {
      if (version !== pageRequestVersion) return;
      pageState = "error";
    }
    renderPageWords();
    renderSettings();
  }

  $("#deck-select").addEventListener("change", async event => {
    selectedWords.clear();
    visibleWordLimit = LIBRARY_INCREMENT;
    currentDeck = (event.target as HTMLInputElement).value;
    practiceStarted = false;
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
    const owner = wordsOwnerId;
    if (action === "delete" && !await confirmDeletion(ui("Delete"), ui("Delete selected words?"))) return;
    if (owner !== wordsOwnerId || batchBusy) return;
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
  function setSearch(search: string) {
    filters = { ...filters, search };
    visibleWordLimit = LIBRARY_INCREMENT;
    renderWords();
  }
  $("#more-words").addEventListener("click", () => {
    const visible = getVisibleLibraryWords();
    const appended = visible.slice(visibleWordLimit, visibleWordLimit + LIBRARY_INCREMENT).map(entry => wordRow(entry));
    $("#all-words").append(...appended);
    visibleWordLimit += LIBRARY_INCREMENT;
    $("#more-words").hidden = visible.length <= visibleWordLimit;
    appended[0]?.querySelector("button")?.focus();
  });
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
    if (!await confirmDeletion(ui("Delete Deck"), t(resolveUiLanguage(settings.uiLanguage), "deleteDeckPrompt", { deck: name }))) return;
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

  const onTabUpdated = (tabId: number, change: { status?: string }) => {
    if (tabId === activeTab?.id && change.status === "complete") refreshPageWords();
  };
  chrome.tabs.onActivated.addListener(refreshPageWords);
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  const unsubscribeStorage = onStorageChanged((changes, area) => {
    if (area === "sync") {
      for (const [name, change] of Object.entries(changes)) settings[name] = change.newValue;
      if (changes.uiLanguage) {
        settings.uiLanguage = resolveUiLanguage(changes.uiLanguage.newValue, typeof navigator === "undefined" ? "en" : navigator.language);
        localize(settings.uiLanguage);
        storageWarning.render();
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
    if (area === "local") void storageWarning.refresh();
    if (area === "local" && (changes.savedWords || changes.session || changes.wordSrsMap)) {
      const previousOwner = isRecord(changes.session?.oldValue) ? changes.session.oldValue.userId : undefined;
      const currentOwner = isRecord(changes.session?.newValue) ? changes.session.newValue.userId : undefined;
      if (changes.session && previousOwner !== currentOwner) {
        wordsRequestVersion++;
        wordLoadState = "loading";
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
        practiceStarted = false;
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
      bentoOpenLibrary?.removeEventListener("click", openLibrary);
      chrome.tabs.onActivated.removeListener(refreshPageWords);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
      unsubscribeStorage();
    },
  };
}
