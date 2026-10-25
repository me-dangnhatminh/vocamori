import { onStorageChanged, readSyncWithCallback } from "../shared/storage";

const VALID_ENGINES = new Set(["google", "siliconflow", "mymemory", "libretranslate", "microsoft"]);

function normalizeEngine(value) {
  return typeof value === "string" && VALID_ENGINES.has(value.toLowerCase())
    ? value.toLowerCase()
    : "google";
}

function setClassFlag(el, className, active) {
  if (!el || !el.classList) return;
  if (active) el.classList.add(className);
  else el.classList.remove(className);
}

export function startYoutubeContent() {
  if (window.top !== window) return;

  let enabled = true;
  let sourceLanguage = "en";
  let targetLanguage = "vi";
  let captionEngine = "google";
  let subtitleMode = "bilingual"; // "bilingual" | "blur" | "original"
  let autoPauseSubtitle = false;
  let loopSubtitle = false;
  let lastSource = "";
  let requestId = 0;
  let scanScheduled = false;
  let currentCueStart = 0;
  const cueHistory = [];

  const host = document.createElement("div");
  host.id = "trancy-extension-root";
  host.style.cssText =
    "all:initial;position:fixed;z-index:2147483646;left:50%;bottom:15%;transform:translateX(-50%);pointer-events:none";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `:host{all:initial;--color-text-primary:#fff;--color-bg-surface:#101014d8;--radius-control:12px;--font-fallback:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Arial,sans-serif}.caption{font:600 19px/1.4 var(--font-fallback);text-align:center;color:var(--color-text-primary);text-shadow:0 1px 3px #000,0 2px 7px #000;max-width:min(86vw,980px);padding:8px 16px;background:var(--color-bg-surface);border:1px solid #ffffff1f;border-radius:var(--radius-control);backdrop-filter:blur(10px);box-shadow:0 10px 28px #0006}.original{pointer-events:auto}.word{display:inline;border:0;padding:1px 2px;border-radius:4px;background:none;color:inherit;font:inherit;text-shadow:inherit;cursor:pointer;transition:background .15s,color .15s}.word:hover,.word:focus-visible{background:#ffffff24;color:#ffd580;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;outline:none}.translation{font-size:16px;font-weight:500;color:#ffeac2;margin-top:4px;transition:filter .2s,opacity .2s;pointer-events:auto}.translation.blurred{filter:blur(5px);opacity:.78;cursor:pointer}.translation.blurred:hover{filter:none;opacity:1}.translation.hidden-line{display:none}.off{display:none}.hud{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:6px;pointer-events:auto;opacity:.85;transition:opacity .18s}.hud:hover{opacity:1}.hud.off{display:none}.hud-btn{border:1px solid #ffffff26;border-radius:999px;background:#16161de6;color:#eceaf6;padding:3px 9px;font:600 11px/1.2 var(--font-fallback);cursor:pointer;transition:background .15s,border-color .15s,color .15s}.hud-btn:hover{background:#2a2738;border-color:#ffffff45}.hud-btn.active{background:#6336f5;border-color:#7c56ff;color:#fff}.drawer{position:fixed;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:10px;width:min(520px,88vw);max-height:240px;overflow-y:auto;padding:10px 12px;background:#14131cf2;border:1px solid #ffffff26;border-radius:14px;box-shadow:0 12px 32px #0008;pointer-events:auto;text-align:left;font:13px/1.45 var(--font-fallback);color:#f3f1fb}.drawer.off{display:none}.drawer-head{display:flex;align-items:center;justify-content:space-between;padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid #ffffff1a;font-weight:700;font-size:12px;color:#b8b2cc}.cue-row{padding:6px 8px;border-radius:8px;cursor:pointer;transition:background .15s}.cue-row:hover{background:#ffffff12}.cue-orig{font-weight:600;color:#fff}.cue-trans{font-size:12px;color:#ffdca8;margin-top:2px}@media(max-width:700px){.caption{font-size:15px;padding:6px 12px}.translation{font-size:13px}.hud-btn{padding:2px 7px;font-size:10px}}`;

  // IMPORTANT: box MUST remain shadow.children[1] with exactly 2 children (original, translated)
  const box = document.createElement("div");
  box.className = "caption off";
  const original = document.createElement("div");
  original.className = "original";
  const translated = document.createElement("div");
  translated.className = "translation";
  box.append(original, translated);

  // Deep Learning HUD & Transcript History Drawer (appended after box on shadow root)
  const hud = document.createElement("div");
  hud.className = "hud off";

  const drawer = document.createElement("aside");
  drawer.className = "drawer off";
  drawer.classList.add("off");

  function getVideoElement() {
    return typeof document.querySelector === "function" ? document.querySelector("video") : null;
  }

  function seekRelative(deltaSeconds) {
    const video = getVideoElement();
    if (video && typeof video.currentTime === "number") {
      video.currentTime = Math.max(0, video.currentTime + deltaSeconds);
    }
  }

  function replayCurrentCue() {
    const video = getVideoElement();
    if (video && typeof video.currentTime === "number") {
      video.currentTime = Math.max(0, currentCueStart || video.currentTime - 2.5);
      video.play?.();
    }
  }

  function applySubtitleMode() {
    setClassFlag(translated, "blurred", subtitleMode === "blur");
    setClassFlag(translated, "hidden-line", subtitleMode === "original");
  }

  function renderDrawer() {
    if (!drawer.replaceChildren) return;
    const head = document.createElement("div");
    head.className = "drawer-head";
    const title = document.createElement("span");
    title.textContent = `Subtitle History (${cueHistory.length})`;
    head.append(title);
    const rows = cueHistory
      .slice(-12)
      .reverse()
      .map(item => {
        const row = document.createElement("div");
        row.className = "cue-row";
        const o = document.createElement("div");
        o.className = "cue-orig";
        o.textContent = item.source;
        const t = document.createElement("div");
        t.className = "cue-trans";
        t.textContent = item.translation || "…";
        row.append(o, t);
        row.addEventListener("click", () => {
          const video = getVideoElement();
          if (video && typeof item.time === "number") {
            video.currentTime = Math.max(0, item.time);
            video.play?.();
          }
        });
        return row;
      });
    drawer.replaceChildren(head, ...rows);
  }

  function makeHudBtn(label, titleText, onClick, isActive = () => false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hud-btn" + (isActive() ? " active" : "");
    btn.textContent = label;
    btn.title = titleText;
    btn.addEventListener("click", () => {
      onClick();
      refreshHudState();
    });
    return btn;
  }

  const btnPrev = makeHudBtn("⏮ A", "Previous sentence (A)", () => seekRelative(-4));
  const btnReplay = makeHudBtn("↻ S", "Replay sentence (S)", () => replayCurrentCue());
  const btnNext = makeHudBtn("⏭ D", "Next sentence (D)", () => seekRelative(4));
  const btnAutoPause = makeHudBtn(
    "⏸ Auto-Pause",
    "Pause after each caption (Q)",
    () => {
      autoPauseSubtitle = !autoPauseSubtitle;
    },
    () => autoPauseSubtitle,
  );
  const btnLoop = makeHudBtn(
    "🔁 Loop",
    "Loop current caption (R)",
    () => {
      loopSubtitle = !loopSubtitle;
    },
    () => loopSubtitle,
  );
  const btnBlur = makeHudBtn(
    "👁 Blur",
    "Blur translation for listening practice (B)",
    () => {
      subtitleMode = subtitleMode === "blur" ? "bilingual" : "blur";
      applySubtitleMode();
    },
    () => subtitleMode === "blur",
  );
  const btnDrawer = makeHudBtn(
    "☰ Transcript",
    "Toggle bilingual subtitle history",
    () => {
      setClassFlag(drawer, "off", !drawer.classList.contains("off"));
      if (!drawer.classList.contains("off")) renderDrawer();
    },
    () => !drawer.classList.contains("off"),
  );

  function refreshHudState() {
    btnAutoPause.className = "hud-btn" + (autoPauseSubtitle ? " active" : "");
    btnLoop.className = "hud-btn" + (loopSubtitle ? " active" : "");
    btnBlur.className = "hud-btn" + (subtitleMode === "blur" ? " active" : "");
    btnDrawer.className = "hud-btn" + (!drawer.classList.contains("off") ? " active" : "");
  }

  hud.append(btnPrev, btnReplay, btnNext, btnAutoPause, btnLoop, btnBlur, btnDrawer);
  shadow.append(style, box, hud, drawer);

  const nativeStyle = document.createElement("style");
  nativeStyle.textContent =
    "html.trancy-captions-active .ytp-caption-window-container{opacity:0!important}";
  document.documentElement.append(nativeStyle);

  readSyncWithCallback(
    {
      enabled: true,
      sourceLanguage: "en",
      targetLanguage: "vi",
      captionEngine: "google",
      subtitleMode: "bilingual",
      autoPauseSubtitle: false,
    },
    settings => {
      enabled = settings.enabled;
      sourceLanguage = settings.sourceLanguage;
      targetLanguage = settings.targetLanguage;
      captionEngine = normalizeEngine(settings.captionEngine);
      if (typeof settings.subtitleMode === "string") subtitleMode = settings.subtitleMode;
      if (typeof settings.autoPauseSubtitle === "boolean") {
        autoPauseSubtitle = settings.autoPauseSubtitle;
      }
      applySubtitleMode();
      refreshHudState();
      mountHost();
      scanCaptions();
      new MutationObserver(scheduleScan).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    },
  );

  document.addEventListener("fullscreenchange", mountHost);
  document.addEventListener("keydown", event => {
    if (!enabled || box.classList.contains("off")) return;
    const target = event.target;
    if (
      target &&
      target.closest &&
      target.closest("input,textarea,select,[contenteditable='true']")
    ) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = String(event.key || "").toLowerCase();
    if (key === "a") seekRelative(-4);
    else if (key === "s") replayCurrentCue();
    else if (key === "d") seekRelative(4);
    else if (key === "q") {
      autoPauseSubtitle = !autoPauseSubtitle;
      refreshHudState();
    } else if (key === "r") {
      loopSubtitle = !loopSubtitle;
      refreshHudState();
    } else if (key === "b") {
      subtitleMode = subtitleMode === "blur" ? "bilingual" : "blur";
      applySubtitleMode();
      refreshHudState();
    }
  });

  function mountHost() {
    (document.fullscreenElement || document.documentElement).append(host);
  }

  onStorageChanged((changes, area) => {
    if (area !== "sync") return;
    if (changes.enabled) enabled = changes.enabled.newValue;
    if (changes.sourceLanguage) sourceLanguage = changes.sourceLanguage.newValue;
    if (changes.targetLanguage) targetLanguage = changes.targetLanguage.newValue;
    if (changes.captionEngine) captionEngine = normalizeEngine(changes.captionEngine.newValue);
    if (changes.subtitleMode && typeof changes.subtitleMode.newValue === "string") {
      subtitleMode = changes.subtitleMode.newValue;
      applySubtitleMode();
      refreshHudState();
    }
    if (
      changes.autoPauseSubtitle &&
      typeof changes.autoPauseSubtitle.newValue === "boolean"
    ) {
      autoPauseSubtitle = changes.autoPauseSubtitle.newValue;
      refreshHudState();
    }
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
    const source = [...document.querySelectorAll(".ytp-caption-segment")]
      .map(node => node.textContent?.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (!enabled || !source) {
      requestId++;
      lastSource = "";
      box.classList.add("off");
      hud.classList.add("off");
      drawer.classList.add("off");
      document.documentElement.classList.remove("trancy-captions-active");
      return;
    }
    if (source === lastSource) return;

    const video = getVideoElement();
    if (lastSource && video) {
      if (loopSubtitle && currentCueStart > 0) {
        video.currentTime = currentCueStart;
        return;
      }
      if (autoPauseSubtitle && typeof video.pause === "function") {
        video.pause();
      }
    }
    if (video && typeof video.currentTime === "number") {
      currentCueStart = video.currentTime;
    }

    lastSource = source;
    const currentRequest = ++requestId;
    renderWords(source);
    translated.textContent = "…";
    box.classList.remove("off");
    hud.classList.remove("off");
    document.documentElement.classList.add("trancy-captions-active");

    const historyEntry = { source, translation: "…", time: currentCueStart };
    cueHistory.push(historyEntry);
    if (cueHistory.length > 30) cueHistory.shift();
    if (!drawer.classList.contains("off")) renderDrawer();

    chrome.runtime.sendMessage(
      {
        type: "translate-caption",
        source,
        sourceLanguage,
        language: targetLanguage,
        engine: captionEngine,
      },
      response => {
        if (currentRequest !== requestId) return;
        const text = chrome.runtime.lastError
          ? "Translation unavailable"
          : response?.translation || response?.error || "Translation unavailable";
        translated.textContent = text;
        historyEntry.translation = text;
        if (!drawer.classList.contains("off")) renderDrawer();
      },
    );
  }

  function renderWords(sentence) {
    const pieces = sentence.split(/(\p{L}[\p{L}\p{M}'’\-]*)/gu);
    const nodes = pieces.map(piece => {
      if (!/^\p{L}/u.test(piece)) return document.createTextNode(piece);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "word";
      button.textContent = piece;
      button.title = `Look up “${piece}”`;
      button.setAttribute("aria-label", `Look up ${piece}`);
      button.addEventListener("click", () =>
        lookupWord(piece, sentence, button.getBoundingClientRect?.()),
      );
      return button;
    });
    original.replaceChildren(...nodes);
  }

  function lookupWord(word, context, rect) {
    chrome.runtime.sendMessage({
      type: "open-caption-word",
      word,
      context,
      rect: rect
        ? { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width }
        : { left: 0, top: 0, bottom: 0, width: 0 },
    });
  }
}
