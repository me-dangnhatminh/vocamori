import { requestRuntimeMessage } from "../shared/messaging";
import { onStorageChanged, readSyncWithCallback, writeSync } from "../shared/storage";

const ENGINE_LABELS = {
  google: "Google",
  siliconflow: "SiliconFlow",
  mymemory: "MyMemory",
  libretranslate: "Libre",
  microsoft: "MS Edge",
};

function normalizeEngine(value) {
  return typeof value === "string" && ENGINE_LABELS[value] ? value : "google";
}

export function mountPopup() {
  const enabled = document.querySelector("#enabled");
  renderLucideIcons();
  const autoTranslateSelection = document.querySelector("#auto-translate-selection");
  const savedWordHoverTranslation = document.querySelector("#saved-word-hover-translation");
  const sourceLanguage = document.querySelector("#source-language");
  const language = document.querySelector("#language");
  const swapLanguages = document.querySelector("#swap-languages");
  const translationEngine = document.querySelector("#translation-engine");
  const captionEngine = document.querySelector("#caption-engine");
  const engineSummaryLabel = document.querySelector("#engine-summary-label");
  const accountSummaryLabel = document.querySelector("#account-summary-label");
  const popupSyncPill = document.querySelector("#popup-sync-pill");
  const list = document.querySelector("#words");
  const empty = document.querySelector("#empty");
  const noResults = document.querySelector("#no-results");
  const wordSearch = document.querySelector("#word-search");
  const count = document.querySelector("#count");
  const status = document.querySelector("#account-status");
  const signedIn = document.querySelector("#signed-in");
  const signedOut = document.querySelector("#signed-out");
  const quickLookupForm = document.querySelector("#quick-lookup-form");
  const quickLookupInput = document.querySelector("#quick-lookup-input");
  const quickLookupResult = document.querySelector("#quick-lookup-result");
  let currentEmail = null;
  let savedItems = [];

  // Purposeful Popup Tab Switcher
  document.querySelectorAll("[data-popup-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.popupTab;
      document.querySelectorAll("[data-popup-tab]").forEach(tab => {
        const active = tab.dataset.popupTab === target;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll("[data-popup-view]").forEach(view => {
        view.hidden = view.dataset.popupView !== target;
      });
    });
  });

  document.querySelector("#open-vocabulary").addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("Open a web page to view its vocabulary.");
      await chrome.sidePanel.open({ tabId: tab.id });
      window.close();
    } catch (error) {
      status.textContent = error.message;
    }
  });

  function send(message) {
    return requestRuntimeMessage(message);
  }

  function updateEngineSummary() {
    if (!engineSummaryLabel) return;
    const textEngine = ENGINE_LABELS[translationEngine.value] || "Google";
    const capEngine = ENGINE_LABELS[captionEngine.value] || "Google";
    engineSummaryLabel.textContent =
      textEngine === capEngine ? textEngine : `${textEngine} · ${capEngine}`;
  }

  async function savePreference(patch) {
    await writeSync(patch);
    try {
      await send({ type: "sync-preferences", patch });
    } catch (error) {
      status.textContent = `Saved locally; sync pending. ${error.message}`;
    }
  }

  readSyncWithCallback(
    {
      enabled: true,
      autoTranslateSelection: true,
      savedWordHoverTranslation: true,
      sourceLanguage: "en",
      targetLanguage: "vi",
      translationEngine: "google",
      captionEngine: "google",
    },
    settings => {
      enabled.checked = settings.enabled;
      autoTranslateSelection.checked = settings.autoTranslateSelection;
      savedWordHoverTranslation.checked = settings.savedWordHoverTranslation;
      sourceLanguage.value = settings.sourceLanguage;
      language.value = settings.targetLanguage;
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
  sourceLanguage.addEventListener("change", () =>
    savePreference({ sourceLanguage: sourceLanguage.value }),
  );
  language.addEventListener("change", () =>
    savePreference({ targetLanguage: language.value }),
  );

  if (swapLanguages) {
    swapLanguages.addEventListener("click", () => {
      const prev = sourceLanguage.value;
      sourceLanguage.value = language.value;
      language.value = prev;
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
    quickLookupForm.addEventListener("submit", async event => {
      event.preventDefault();
      const query = quickLookupInput.value.trim();
      if (!query) return;
      quickLookupResult.textContent = "Translating…";
      try {
        const res = await send({
          type: "lookup-word",
          word: query,
          sourceLanguage: sourceLanguage.value,
          language: language.value,
          engine: translationEngine.value,
        });
        quickLookupResult.replaceChildren();
        const head = document.createElement("div");
        head.className = "ql-head";
        const strong = document.createElement("strong");
        strong.textContent = res.translation || query;
        const badge = document.createElement("span");
        badge.className = "plan-badge";
        badge.textContent = ENGINE_LABELS[res.engine || translationEngine.value] || "Engine";
        head.append(strong, badge);
        quickLookupResult.append(head);

        if (res.phonetic) {
          const phon = document.createElement("small");
          phon.className = "ql-phonetic";
          phon.textContent = `/${res.phonetic}/`;
          quickLookupResult.append(phon);
        }
        for (const def of (res.definitions || []).slice(0, 2)) {
          const p = document.createElement("p");
          p.className = "ql-def";
          p.textContent = `${def.partOfSpeech ? def.partOfSpeech + ": " : ""}${def.definition}`;
          quickLookupResult.append(p);
        }
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "ql-save-btn";
        saveBtn.textContent = "＋ Save to word shelf";
        saveBtn.addEventListener("click", async () => {
          saveBtn.disabled = true;
          try {
            await send({
              type: "save-word",
              item: { word: query, context: query, deck: "My words", sourceLanguage: sourceLanguage.value, targetLanguage: language.value },
            });
            saveBtn.textContent = "✓ Saved";
            await loadWords();
          } catch {
            saveBtn.disabled = false;
          }
        });
        quickLookupResult.append(saveBtn);
      } catch (err) {
        quickLookupResult.textContent = err.message || "Lookup unavailable.";
      }
    });
  }

  function showAccount(email) {
    currentEmail = email;
    signedIn.hidden = !email;
    signedOut.hidden = Boolean(email);
    document.querySelector("#account-email").textContent = email || "";
    if (accountSummaryLabel) {
      accountSummaryLabel.textContent = email ? email.split("@")[0] : "Sign in";
    }
    if (popupSyncPill) {
      popupSyncPill.textContent = email ? "Synced" : "Free";
    }
  }

  async function loadWords() {
    try {
      const result = await send({ type: "list-words" });
      render(result.words || []);
      if (result.authExpired) {
        showAccount(null);
        status.textContent = "Session expired. Sign in again.";
      } else if (currentEmail && !result.online) {
        status.textContent = "Offline. Pending words will sync when the service is available.";
      } else if (!result.error) {
        status.textContent = "";
      }
    } catch (error) {
      status.textContent = error.message;
    }
  }

  function render(items) {
    savedItems = items;
    const query = wordSearch.value.trim().toLocaleLowerCase();
    const visibleItems = items.filter(entry =>
      `${entry.word} ${entry.context || ""}`.toLocaleLowerCase().includes(query),
    );
    list.replaceChildren();
    count.textContent = String(items.length);
    empty.hidden = items.length > 0;
    noResults.hidden = items.length === 0 || visibleItems.length > 0;
    for (const entry of visibleItems) {
      const row = document.createElement("li");
      const details = document.createElement("div");
      const word = document.createElement("b");
      const context = document.createElement("small");
      const remove = document.createElement("button");
      word.textContent = entry.word;
      context.textContent = entry.context || "Saved from a video caption";
      remove.type = "button";
      remove.className = "remove";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${entry.word}`);
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          await send({ type: "delete-word", id: entry.id, word: entry.word });
          await loadWords();
        } catch (error) {
          status.textContent = error.message;
          remove.disabled = false;
        }
      });
      details.append(word, context);
      row.append(details, remove);
      list.append(row);
    }
  }

  wordSearch.addEventListener("input", () => render(savedItems));

  async function authenticate(action) {
    const email = document.querySelector("#email").value.trim();
    const password = document.querySelector("#password").value;
    if (!email || password.length < 6) {
      status.textContent = "Enter an email and a password of at least 6 characters.";
      return;
    }
    status.textContent = "Connecting…";
    try {
      const result = await send({ type: action, email, password });
      document.querySelector("#password").value = "";
      if (result.confirmationRequired) {
        status.textContent = "Check your email to confirm the account, then sign in.";
        return;
      }
      showAccount(result.email);
      await loadWords();
    } catch (error) {
      status.textContent = error.message;
    }
  }

  document.querySelector("#auth-form").addEventListener("submit", event => {
    event.preventDefault();
    authenticate("sign-in");
  });
  document.querySelector("#sign-up").addEventListener("click", () => authenticate("sign-up"));
  document.querySelector("#sign-out").addEventListener("click", async () => {
    try {
      await send({ type: "sign-out" });
      showAccount(null);
      await loadWords();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  onStorageChanged((changes, area) => {
    if (area === "local" && changes.savedWords) loadWords();
  });

  send({ type: "auth-state" })
    .then(result => {
      showAccount(result.email);
      loadWords();
    })
    .catch(error => {
      status.textContent = error.message;
      loadWords();
    });
}
