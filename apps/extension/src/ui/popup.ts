import { mountPopupTabs } from "./popup-tabs";
import { matchesSavedWord, renderSavedWordDetails } from "./popup-saved";
import { renderLucideIcons } from "./icons";
import { DEFAULT_AUTO_TRANSLATE_SELECTION, errorMessage, resolveUiLanguage, t, translateFixedUi, type SavedWord, type UiLanguage } from "@lingora/shared";
import { requestRuntimeMessage, requestSavedWords } from "../shared/messaging";
import { onStorageChanged, readSyncWithCallback, writeSync } from "../shared/storage";
import { createUiLocalizer } from "./localize";
import { restoreUndoDeletions, showUndoDeletion } from "./undo-deletion";

const ENGINE_LABELS: Record<string, string> = {
  google: "Google",
  siliconflow: "SiliconFlow",
  mymemory: "MyMemory",
  libretranslate: "Libre",
  microsoft: "MS Edge",
};

function normalizeEngine(value: unknown) {
  return typeof value === "string" && ENGINE_LABELS[value] ? value : "google";
}

function qs(selector: string): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>(selector);
  if (!element) throw new Error(`Missing popup element: ${selector}`);
  return element;
}

export function mountPopup() {
  const localize = createUiLocalizer(document.body);
  const enabled = qs("#enabled");
  renderLucideIcons();
  const autoTranslateSelection = qs("#auto-translate-selection");
  const savedWordHoverTranslation = qs("#saved-word-hover-translation");
  const sourceLanguage = qs("#source-language");
  const language = qs("#language");
  const interfaceLanguage = qs("#ui-language");
  let uiLanguage: UiLanguage = resolveUiLanguage(undefined, typeof navigator === "undefined" ? "en" : navigator.language);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  const swapLanguages = qs("#swap-languages");
  const translationEngine = qs("#translation-engine");
  const captionEngine = qs("#caption-engine");
  const engineSummaryLabel = qs("#engine-summary-label");
  const accountSummaryLabel = qs("#account-summary-label");
  const list = qs("#words");
  const empty = qs("#empty");
  const noResults = qs("#no-results");
  const wordSearch = qs("#word-search");
  const count = qs("#count");
  const status = qs("#account-status");
  const popupStatus = qs("#popup-status");
  const shelfStatus = qs("#shelf-status");
  const retryShelf = qs("#retry-shelf");
  const shelfStartLookup = qs("#shelf-start-lookup");
  const signedIn = qs("#signed-in");
  const signedOut = qs("#signed-out");
  const localWordsChoice = qs("#local-words-choice");
  const localWordsMessage = qs("#local-words-message");
  const quickLookupForm = qs("#quick-lookup-form");
  const quickLookupInput = qs("#quick-lookup-input");
  const quickLookupResult = qs("#quick-lookup-result");
  const quickLookupHelp = qs("#quick-lookup-help");
  const lookupStatus = qs("#quick-lookup-status");
  let currentEmail: string | null = null;
  let localWordCount = 0;
  let savedItems: SavedWord[] = [];
  let wordsLoaded = false;
  let wordsRevision = 0;
  let accountRevision = 0;
  let savedOwnerId: string | null = null;
  let currentSourceLanguage = "en";
  let currentTargetLanguage = "vi";
  let lookupRevision = 0;

  function setLookupStatus(message: string, announcementOnly = false) {
    lookupStatus.classList.toggle("announcement-only", announcementOnly);
    lookupStatus.textContent = message;
  }

  function resetLookup() {
    lookupRevision++;
    quickLookupResult.replaceChildren();
    quickLookupHelp.hidden = false;
    setLookupStatus("");
  }

  mountPopupTabs(document);
  shelfStartLookup.addEventListener("click", () => {
    qs("#popup-tab-btn-lookup").click();
    quickLookupInput.focus();
  });
  retryShelf.addEventListener("click", () => { void loadWords(); });

  qs("#open-vocabulary").addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("Open a web page to view its vocabulary.");
      await chrome.sidePanel.open({ tabId: tab.id });
      window.close();
    } catch (error) {
      popupStatus.textContent = ui(errorMessage(error));
    }
  });

  function send(message: unknown) {
    return requestRuntimeMessage<Record<string, any>>(message);
  }
  restoreUndoDeletions(document.body, ui, () => { void loadWords(); });

  function showLocalWords(count: number) {
    localWordCount = count;
    localWordsChoice.hidden = !count;
    localWordsMessage.textContent = count ? t(uiLanguage, "localWordsPrompt", { count, email: currentEmail || "" }) : "";
  }

  function renderLanguage(language: UiLanguage) {
    uiLanguage = language;
    interfaceLanguage.value = language;
    localize(language);
    qs("#ui-language-label").textContent = t(language, "language");
    qs("#import-local-words").textContent = t(language, "importing");
    qs("#keep-local-words").textContent = t(language, "keepLocal");
    showLocalWords(localWordCount);
    showAccount(currentEmail);
    render(savedItems);
    if (status.textContent) status.textContent = ui(status.textContent);
    const lookupSave = quickLookupResult.querySelector?.(".ql-save-btn");
    if (lookupSave?.textContent) lookupSave.textContent = ui(lookupSave.textContent);
    if (!lookupStatus.classList.contains("announcement-only") && lookupStatus.textContent) lookupStatus.textContent = ui(lookupStatus.textContent);
    if (shelfStatus.textContent) shelfStatus.textContent = ui(shelfStatus.textContent);
  }

  for (const [selector, choice] of [["#import-local-words", "import"], ["#keep-local-words", "keep"]] as const) {
    qs(selector).addEventListener("click", async () => {
      try {
        await send({ type: "resolve-local-words", choice });
        showLocalWords(0);
        await loadWords();
      } catch (error) { status.textContent = ui(errorMessage(error)); }
    });
  }

  function updateEngineSummary() {
    if (!engineSummaryLabel) return;
    const textEngine = ENGINE_LABELS[translationEngine.value] || "Google";
    const capEngine = ENGINE_LABELS[captionEngine.value] || "Google";
    engineSummaryLabel.textContent =
      textEngine === capEngine ? textEngine : `${textEngine} · ${capEngine}`;
  }

  async function savePreference(patch: Record<string, unknown>) {
    try {
      await writeSync(patch);
    } catch (error) {
      popupStatus.textContent = ui(errorMessage(error));
      return;
    }
    try {
      await send({ type: "sync-preferences", patch });
      popupStatus.textContent = "";
    } catch (error) {
      popupStatus.textContent = t(uiLanguage, "syncPendingError", { error: ui(errorMessage(error)) });
    }
  }

  readSyncWithCallback(
    {
      enabled: true,
      autoTranslateSelection: DEFAULT_AUTO_TRANSLATE_SELECTION,
      savedWordHoverTranslation: true,
      sourceLanguage: "en",
      targetLanguage: "vi",
      uiLanguage,
      translationEngine: "google",
      captionEngine: "google",
    },
    settings => {
      enabled.checked = settings.enabled;
      autoTranslateSelection.checked = settings.autoTranslateSelection;
      savedWordHoverTranslation.checked = settings.savedWordHoverTranslation;
      sourceLanguage.value = settings.sourceLanguage;
      language.value = settings.targetLanguage;
      currentSourceLanguage = sourceLanguage.value;
      currentTargetLanguage = language.value;
      renderLanguage(resolveUiLanguage(settings.uiLanguage));
      translationEngine.value = normalizeEngine(settings.translationEngine);
      captionEngine.value = normalizeEngine(settings.captionEngine);
      updateEngineSummary();
    },
  );

  enabled.addEventListener("change", () => savePreference({ enabled: enabled.checked }));
  autoTranslateSelection.addEventListener("change", () =>
    savePreference({ autoTranslateSelection: autoTranslateSelection.checked }),
  );
  savedWordHoverTranslation.addEventListener("change", () =>
    savePreference({ savedWordHoverTranslation: savedWordHoverTranslation.checked }),
  );
  sourceLanguage.addEventListener("change", () => {
    resetLookup();
    if (sourceLanguage.value === language.value) language.value = currentSourceLanguage !== sourceLanguage.value ? currentSourceLanguage : (sourceLanguage.value === "en" ? "vi" : "en");
    currentSourceLanguage = sourceLanguage.value;
    currentTargetLanguage = language.value;
    void savePreference({ sourceLanguage: currentSourceLanguage, targetLanguage: currentTargetLanguage });
  });
  language.addEventListener("change", () => {
    resetLookup();
    if (language.value === sourceLanguage.value) sourceLanguage.value = currentTargetLanguage !== language.value ? currentTargetLanguage : (language.value === "en" ? "vi" : "en");
    currentSourceLanguage = sourceLanguage.value;
    currentTargetLanguage = language.value;
    void savePreference({ sourceLanguage: currentSourceLanguage, targetLanguage: currentTargetLanguage });
  });
  interfaceLanguage.addEventListener("change", () => {
    const next = resolveUiLanguage(interfaceLanguage.value);
    renderLanguage(next);
    void savePreference({ uiLanguage: next });
  });

  if (swapLanguages) {
    swapLanguages.addEventListener("click", () => {
      resetLookup();
      const prev = sourceLanguage.value;
      sourceLanguage.value = language.value;
      language.value = prev;
      currentSourceLanguage = sourceLanguage.value;
      currentTargetLanguage = language.value;
      savePreference({
        sourceLanguage: sourceLanguage.value,
        targetLanguage: language.value,
      });
    });
  }

  translationEngine.addEventListener("change", () => {
    updateEngineSummary();
    savePreference({ translationEngine: translationEngine.value });
  });
  captionEngine.addEventListener("change", () => {
    updateEngineSummary();
    savePreference({ captionEngine: captionEngine.value });
  });

  if (quickLookupForm && quickLookupInput && quickLookupResult) {
    quickLookupInput.addEventListener("input", resetLookup);
    quickLookupForm.addEventListener("submit", async event => {
      event.preventDefault();
      const query = quickLookupInput.value.trim().normalize("NFC");
      if (!query) return;
      const revision = ++lookupRevision;
      const lookupSourceLanguage = sourceLanguage.value;
      const lookupTargetLanguage = language.value;
      quickLookupHelp.hidden = true;
      quickLookupResult.replaceChildren();
      setLookupStatus(ui("Translating…"));
      try {
        const res = await send({
          type: "lookup-word",
          word: query,
          sourceLanguage: lookupSourceLanguage,
          language: lookupTargetLanguage,
          engine: translationEngine.value,
        });
        if (revision !== lookupRevision) return;
        const head = document.createElement("div");
        head.className = "ql-head";
        const strong = document.createElement("strong");
        strong.textContent = res.translation || query;
        if (res.translation) strong.lang = lookupTargetLanguage;
        const badge = document.createElement("span");
        badge.className = "plan-badge";
        badge.textContent = ENGINE_LABELS[res.engine || translationEngine.value] || ui("Engine");
        head.append(strong, badge);
        quickLookupResult.append(head);

        if (res.phonetic) {
          const phon = document.createElement("small");
          phon.className = "ql-phonetic";
          phon.textContent = `/${String(res.phonetic).trim().replace(/^\/+|\/+$/g, "")}/`;
          quickLookupResult.append(phon);
        }
        for (const def of (res.definitions || []).slice(0, 2)) {
          const p = document.createElement("p");
          p.className = "ql-def";
          p.textContent = `${def.partOfSpeech ? def.partOfSpeech + ": " : ""}${def.definition}`;
          quickLookupResult.append(p);
        }
        setLookupStatus(res.translation || query, true);
        const saveBtn = document.createElement("button");
        const deckSelect = document.createElement("select");
        deckSelect.className = "ql-deck-select";
        deckSelect.setAttribute("aria-label", ui("Save to Deck"));
        const defaultDeck = document.createElement("option");
        defaultDeck.value = "My words"; defaultDeck.textContent = "My words"; deckSelect.append(defaultDeck);
        try {
          const deckResult = await send({ type: "list-save-decks" });
          if (revision !== lookupRevision) return;
          if (Array.isArray(deckResult.decks)) {
            deckSelect.replaceChildren(...deckResult.decks.filter((name: unknown): name is string => typeof name === "string").map((name: string) => {
              const option = document.createElement("option"); option.value = name; option.textContent = name; return option;
            }));
            deckSelect.value = deckResult.activeDeck || "My words";
          }
        } catch { /* The default deck remains available. */ }
        if (revision !== lookupRevision) return;
        deckSelect.addEventListener("change", () => {
          void send({ type: "select-save-deck", deck: deckSelect.value }).catch(error => { setLookupStatus(ui(errorMessage(error))); });
        });
        saveBtn.type = "button";
        saveBtn.className = "ql-save-btn";
        saveBtn.textContent = ui("Save");
        saveBtn.addEventListener("click", async () => {
          saveBtn.disabled = true;
          deckSelect.disabled = true;
          let saved = false;
          try {
            const result = await send({
              type: "save-word",
              item: { word: query, context: res.definitions?.find((definition: { example?: string }) => definition.example)?.example || "", deck: deckSelect.value || "My words", sourceLanguage: lookupSourceLanguage, targetLanguage: lookupTargetLanguage,
                translation: res.translation, phonetic: res.phonetic, lemma: res.lemma, partOfSpeech: res.definitions?.[0]?.partOfSpeech },
            });
            saved = result.saved === true;
            if (!saved) throw new Error("Unable to save word. Please try again.");
            if (revision === lookupRevision) {
              const feedback = ui(result.pending ? "✓ Saved locally" : "✓ Saved");
              saveBtn.textContent = feedback;
              setLookupStatus(feedback, true);
            }
            void loadWords();
          } catch (error) {
            if (revision === lookupRevision) setLookupStatus(ui(errorMessage(error)));
          } finally {
            saveBtn.disabled = saved;
            deckSelect.disabled = saved;
          }
        });
        const actions = document.createElement("div");
        actions.className = "quick-lookup-fields";
        actions.append(deckSelect, saveBtn);
        quickLookupResult.append(actions);
      } catch (err) {
        if (revision === lookupRevision) setLookupStatus(ui(errorMessage(err) || "Lookup unavailable."));
      }
    });
  }

  function showAccount(email: unknown) {
    const next = typeof email === "string" ? email : null;
    currentEmail = next;
    signedIn.hidden = !next;
    signedOut.hidden = Boolean(next);
    qs("#account-email").textContent = next || "";
    if (accountSummaryLabel) {
      accountSummaryLabel.textContent = next ? next.split("@")[0]! : ui("Sign in");
    }
  }

  async function loadWords() {
    const revision = ++wordsRevision;
    retryShelf.hidden = true;
    if (!wordsLoaded) shelfStatus.textContent = ui("Loading saved words…");
    try {
      const result = await requestSavedWords();
      if (revision !== wordsRevision) return;
      savedOwnerId = typeof result.ownerId === "string" ? result.ownerId : null;
      wordsLoaded = true;
      render(Array.isArray(result.words) ? result.words : []);
      if (result.authExpired) {
        showAccount(null);
        shelfStatus.textContent = ui("Session expired. Sign in again.");
      } else if (currentEmail && result.online === false) {
        shelfStatus.textContent = ui("Offline. Pending words will sync when the service is available.");
        retryShelf.hidden = false;
      } else if (typeof result.error === "string") {
        shelfStatus.textContent = ui(result.error);
        retryShelf.hidden = false;
      } else {
        shelfStatus.textContent = currentEmail ? "" : ui("Local only");
      }
    } catch {
      if (revision !== wordsRevision) return;
      shelfStatus.textContent = ui("Saved words could not load.");
      retryShelf.hidden = false;
    }
  }

  function render(items: SavedWord[]) {
    savedItems = items;
    const query = wordSearch.value.trim().toLocaleLowerCase();
    const visibleItems = items.filter(entry => matchesSavedWord(entry, query));
    list.replaceChildren();
    count.textContent = String(items.length);
    empty.hidden = !wordsLoaded || items.length > 0;
    shelfStartLookup.hidden = empty.hidden;
    noResults.hidden = items.length === 0 || visibleItems.length > 0;
    for (const entry of visibleItems) {
      const ownerId = savedOwnerId;
      const row = document.createElement("li");
      const details = renderSavedWordDetails(entry, ui("Saved from a video caption"));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.textContent = ui("Remove");
      remove.setAttribute("aria-label", t(uiLanguage, "deleteWord", { word: entry.word }));
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          const result = await send({ type: "stage-word-deletion", id: entry.id, word: entry.word, targetLanguage: entry.targetLanguage, sourceLanguage: entry.sourceLanguage || "en", lemma: entry.lemma || entry.word, partOfSpeech: entry.partOfSpeech || "unknown", revision: entry.revision, savedAt: entry.savedAt, queueMutationId: entry.queueMutationId, expectedOwnerId: ownerId });
          showUndoDeletion(document.body, result.operation, ui, () => { void loadWords(); });
          await loadWords();
          if (document.activeElement === document.body) wordSearch.focus();
        } catch (error) {
          shelfStatus.textContent = ui(errorMessage(error));
          remove.disabled = false;
        }
      });
      row.append(details, remove);
      list.append(row);
    }
  }

  wordSearch.addEventListener("input", () => render(savedItems));

  let authBusy = false;
  async function authenticate(action: "sign-in" | "sign-up") {
    const authForm = document.querySelector<HTMLFormElement>("#auth-form");
    if (authBusy || !authForm?.reportValidity()) return;
    const email = qs("#email").value.trim();
    const password = qs("#password").value;
    if (!email || password.length < 6) {
      status.textContent = ui("Enter an email and a password of at least 6 characters.");
      return;
    }
    status.textContent = ui("Connecting…");
    authBusy = true;
    const buttons = authForm.querySelectorAll<HTMLButtonElement>("button");
    buttons.forEach(button => { button.disabled = true; });
    try {
      const result = await send({ type: action, email, password });
      qs("#password").value = "";
      if (result.confirmationRequired) {
        status.textContent = ui("Check your email to confirm the account, then sign in.");
        return;
      }
      showAccount(result.email);
      showLocalWords(result.localWordCount || 0);
      status.textContent = "";
      await loadWords();
    } catch (error) {
      status.textContent = ui(errorMessage(error));
    } finally {
      authBusy = false;
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  qs("#auth-form").addEventListener("submit", event => {
    event.preventDefault();
    authenticate("sign-in");
  });
  qs("#sign-up").addEventListener("click", () => authenticate("sign-up"));
  qs("#sign-out").addEventListener("click", async () => {
    try {
      await send({ type: "sign-out" });
      showAccount(null);
      showLocalWords(0);
      await loadWords();
    } catch (error) {
      status.textContent = ui(errorMessage(error));
    }
  });
  onStorageChanged((changes, area) => {
    if (area === "sync" && changes.uiLanguage) renderLanguage(resolveUiLanguage(changes.uiLanguage.newValue, typeof navigator === "undefined" ? "en" : navigator.language));
    if (area === "local" && changes.session) {
      const revision = ++accountRevision;
      wordsRevision++;
      wordsLoaded = false;
      savedOwnerId = null;
      render([]);
      void send({ type: "auth-state" })
        .then(result => {
          if (revision !== accountRevision) return;
          showAccount(result.email);
          showLocalWords(result.localWordCount || 0);
          return loadWords();
        })
        .catch(error => { if (revision === accountRevision) popupStatus.textContent = ui(errorMessage(error)); });
    } else if (area === "local" && changes.savedWords) {
      void loadWords();
    }
  });

  send({ type: "auth-state" })
    .then(result => {
      showAccount(result.email);
      showLocalWords(result.localWordCount || 0);
      loadWords();
    })
    .catch(error => {
      status.textContent = ui(errorMessage(error));
      loadWords();
    });
}
