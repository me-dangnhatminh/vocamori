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
  function writeSync(values) {
    return chrome.storage.sync.set(values);
  }
  function readSyncWithCallback(defaults, callback) {
    chrome.storage.sync.get(defaults, (settings) => callback(settings));
  }
  function onStorageChanged(listener) {
    chrome.storage.onChanged.addListener(listener);
  }

  // src/ui/popup.js
  var enabled = document.querySelector("#enabled");
  renderLucideIcons();
  var autoTranslateSelection = document.querySelector("#auto-translate-selection");
  var savedWordHoverTranslation = document.querySelector("#saved-word-hover-translation");
  var sourceLanguage = document.querySelector("#source-language");
  var language = document.querySelector("#language");
  var translationEngine = document.querySelector("#translation-engine");
  var captionEngine = document.querySelector("#caption-engine");
  var list = document.querySelector("#words");
  var empty = document.querySelector("#empty");
  var noResults = document.querySelector("#no-results");
  var wordSearch = document.querySelector("#word-search");
  var count = document.querySelector("#count");
  var status = document.querySelector("#account-status");
  var signedIn = document.querySelector("#signed-in");
  var signedOut = document.querySelector("#signed-out");
  var currentEmail = null;
  var savedItems = [];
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
  async function savePreference(patch) {
    await writeSync(patch);
    try {
      await send({ type: "sync-preferences", patch });
    } catch (error) {
      status.textContent = `Saved locally; sync pending. ${error.message}`;
    }
  }
  readSyncWithCallback({ enabled: true, autoTranslateSelection: true, savedWordHoverTranslation: true, sourceLanguage: "en", targetLanguage: "vi", translationEngine: "google", captionEngine: "google" }, (settings) => {
    enabled.checked = settings.enabled;
    autoTranslateSelection.checked = settings.autoTranslateSelection;
    savedWordHoverTranslation.checked = settings.savedWordHoverTranslation;
    sourceLanguage.value = settings.sourceLanguage;
    language.value = settings.targetLanguage;
    translationEngine.value = settings.translationEngine === "mymemory" ? "mymemory" : "google";
    captionEngine.value = settings.captionEngine === "mymemory" ? "mymemory" : "google";
  });
  enabled.addEventListener("change", () => savePreference({ enabled: enabled.checked }));
  autoTranslateSelection.addEventListener("change", () => savePreference({ autoTranslateSelection: autoTranslateSelection.checked }));
  savedWordHoverTranslation.addEventListener("change", () => savePreference({ savedWordHoverTranslation: savedWordHoverTranslation.checked }));
  sourceLanguage.addEventListener("change", () => savePreference({ sourceLanguage: sourceLanguage.value }));
  language.addEventListener("change", () => savePreference({ targetLanguage: language.value }));
  translationEngine.addEventListener("change", () => savePreference({ translationEngine: translationEngine.value }));
  captionEngine.addEventListener("change", () => savePreference({ captionEngine: captionEngine.value }));
  function showAccount(email) {
    currentEmail = email;
    signedIn.hidden = !email;
    signedOut.hidden = Boolean(email);
    document.querySelector("#account-email").textContent = email || "";
  }
  async function loadWords() {
    try {
      const result = await send({ type: "list-words" });
      render(result.words || []);
      if (result.authExpired) {
        showAccount(null);
        status.textContent = "Session expired. Sign in again.";
      } else if (currentEmail && !result.online) status.textContent = "Offline. Pending words will sync when the service is available.";
      else if (!result.error) status.textContent = "";
    } catch (error) {
      status.textContent = error.message;
    }
  }
  function render(items) {
    savedItems = items;
    const query = wordSearch.value.trim().toLocaleLowerCase();
    const visibleItems = items.filter((entry) => `${entry.word} ${entry.context || ""}`.toLocaleLowerCase().includes(query));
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
    status.textContent = "Connecting\u2026";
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
  document.querySelector("#auth-form").addEventListener("submit", (event) => {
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
  send({ type: "auth-state" }).then((result) => {
    showAccount(result.email);
    loadWords();
  }).catch((error) => {
    status.textContent = error.message;
    loadWords();
  });
})();
