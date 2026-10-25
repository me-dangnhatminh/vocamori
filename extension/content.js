"use strict";
(() => {
  // src/shared/storage.ts
  function readSyncWithCallback(defaults, callback) {
    chrome.storage.sync.get(defaults, (settings) => callback(settings));
  }
  function onStorageChanged(listener) {
    chrome.storage.onChanged.addListener(listener);
  }

  // src/content/youtube.js
  (() => {
    if (window.top !== window) return;
    let enabled = true;
    let sourceLanguage = "en";
    let targetLanguage = "vi";
    let captionEngine = "google";
    let lastSource = "";
    let requestId = 0;
    let scanScheduled = false;
    const host = document.createElement("div");
    host.id = "trancy-extension-root";
    host.style.cssText = "all:initial;position:fixed;z-index:2147483646;left:50%;bottom:17%;transform:translateX(-50%);pointer-events:none";
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `:host{all:initial;--color-text-primary:#fff;--color-bg-surface:#101010a8;--radius-control:4px;--font-fallback:Arial,sans-serif}.caption{font:600 19px/1.35 var(--font-fallback);text-align:center;color:var(--color-text-primary);text-shadow:0 1px 3px #000,0 2px 7px #000;max-width:min(86vw,1000px);padding:5px 12px;background:var(--color-bg-surface);border-radius:var(--radius-control)}.original{pointer-events:auto}.word{display:inline;border:0;padding:0;background:none;color:inherit;font:inherit;text-shadow:inherit;cursor:pointer}.word:hover,.word:focus-visible{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;outline:none}.translation{font-size:16px;font-weight:500;color:#fff1d6;margin-top:3px}.off{display:none}@media(max-width:700px){.caption{font-size:15px}.translation{font-size:13px}}`;
    const box = document.createElement("div");
    box.className = "caption off";
    const original = document.createElement("div");
    original.className = "original";
    const translated = document.createElement("div");
    translated.className = "translation";
    box.append(original, translated);
    shadow.append(style, box);
    const nativeStyle = document.createElement("style");
    nativeStyle.textContent = "html.trancy-captions-active .ytp-caption-window-container{opacity:0!important}";
    document.documentElement.append(nativeStyle);
    readSyncWithCallback({ enabled: true, sourceLanguage: "en", targetLanguage: "vi", captionEngine: "google" }, (settings) => {
      enabled = settings.enabled;
      sourceLanguage = settings.sourceLanguage;
      targetLanguage = settings.targetLanguage;
      captionEngine = settings.captionEngine === "mymemory" ? "mymemory" : "google";
      mountHost();
      scanCaptions();
      new MutationObserver(scheduleScan).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true
      });
    });
    document.addEventListener("fullscreenchange", mountHost);
    function mountHost() {
      (document.fullscreenElement || document.documentElement).append(host);
    }
    onStorageChanged((changes, area) => {
      if (area !== "sync") return;
      if (changes.enabled) enabled = changes.enabled.newValue;
      if (changes.sourceLanguage) sourceLanguage = changes.sourceLanguage.newValue;
      if (changes.targetLanguage) targetLanguage = changes.targetLanguage.newValue;
      if (changes.captionEngine) captionEngine = changes.captionEngine.newValue === "mymemory" ? "mymemory" : "google";
      requestId++;
      lastSource = "";
      scanCaptions();
    });
    function scheduleScan() {
      if (scanScheduled) return;
      scanScheduled = true;
      requestAnimationFrame(() => {
        scanScheduled = false;
        scanCaptions();
      });
    }
    function scanCaptions() {
      const source = [...document.querySelectorAll(".ytp-caption-segment")].map((node) => node.textContent?.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      if (!enabled || !source) {
        requestId++;
        lastSource = "";
        box.classList.add("off");
        document.documentElement.classList.remove("trancy-captions-active");
        return;
      }
      if (source === lastSource) return;
      lastSource = source;
      const currentRequest = ++requestId;
      renderWords(source);
      translated.textContent = "\u2026";
      box.classList.remove("off");
      document.documentElement.classList.add("trancy-captions-active");
      chrome.runtime.sendMessage({ type: "translate-caption", source, sourceLanguage, language: targetLanguage, engine: captionEngine }, (response) => {
        if (currentRequest !== requestId) return;
        translated.textContent = chrome.runtime.lastError ? "Translation unavailable" : response?.translation || response?.error || "Translation unavailable";
      });
    }
    function renderWords(sentence) {
      const pieces = sentence.split(new RegExp("(\\p{L}[\\p{L}\\p{M}'\u2019\\-]*)", "gu"));
      const nodes = pieces.map((piece) => {
        if (!new RegExp("^\\p{L}", "u").test(piece)) return document.createTextNode(piece);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "word";
        button.textContent = piece;
        button.title = `Look up \u201C${piece}\u201D`;
        button.setAttribute("aria-label", `Look up ${piece}`);
        button.addEventListener("click", () => lookupWord(piece, sentence, button.getBoundingClientRect?.()));
        return button;
      });
      original.replaceChildren(...nodes);
    }
    function lookupWord(word, context, rect) {
      chrome.runtime.sendMessage({
        type: "open-caption-word",
        word,
        context,
        rect: rect ? { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width } : { left: 0, top: 0, bottom: 0, width: 0 }
      });
    }
  })();
})();
