import { evaluateDictationAttempt, evaluateShadowingAttempt, segmentCaptionTokens, SUBTITLE_SPEED_OPTIONS, SUPPORTED_TRANSLATION_ENGINES, resolveUiLanguage, t, translateFixedUi, type CapturedCaption } from "@lingora/shared";
import { onStorageChanged, readSyncWithCallback, writeSync } from "../shared/storage";

const SPEEDS = SUBTITLE_SPEED_OPTIONS;

interface HistoryCue {
  source: string;
  translation: string;
  time: number;
  translationError?: boolean;
}

function normalizeEngine(value: any) {
  return typeof value === "string" && SUPPORTED_TRANSLATION_ENGINES.has(value.toLowerCase())
    ? value.toLowerCase()
    : "google";
}

function setClassFlag(el: any, className: any, active: any) {
  if (!el || !el.classList) return;
  if (active) el.classList.add(className);
  else el.classList.remove(className);
}

export function startYoutubeContent() {
  if (window.top !== window) return;

  let enabled = true;
  let uiLanguage = resolveUiLanguage(undefined, typeof navigator === "undefined" ? "en" : navigator.language);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  let sourceLanguage = "en";
  let targetLanguage = "vi";
  let secondaryLanguage = "ja";
  let captionEngine = "google";
  let subtitleMode = "bilingual"; // "bilingual" | "multilingual" | "original" | "target" | "blur"
  let subtitleSpeed = 1.0;
  let autoPauseSubtitle = false;
  let loopSubtitle = false;
  let activeDrawerTab: "none" | "shadowing" | "dictation" | "transcript" = "none";
  let practiceCue: Pick<HistoryCue, "source" | "time"> | null = null;
  let useCurrentCaptionButton: HTMLButtonElement | null = null;
  let lastSource = "";
  let lastTranslation = "";
  let lastTranslationError = false;
  let lastSecondaryTranslation = "";
  let requestId = 0;
  let scanScheduled = false;
  let currentCueStart = 0;
  const cueHistory: HistoryCue[] = [];
  const capturedCues: CapturedCaption[] = [];
  let captureKey = "";
  let captureTruncated = false;
  let capturedCharacters = 0;
  let activePlayer: HTMLElement | null = null;
  let activeVideo: HTMLVideoElement | null = null;
  let activeVideoId = "";
  let playerGeneration = 0;
  let layoutObserver: ResizeObserver | null = null;
  let playerEventController: AbortController | null = null;
  let pipListenerVideo: HTMLVideoElement | null = null;
  let navigationPending = false;
  let layoutScheduled = false;

  function currentVideoId(): string {
    try {
      const url = new URL(location.href);
      const id = url.pathname === "/watch" ? url.searchParams.get("v") || "" : "";
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
    } catch {
      return "";
    }
  }

  function getMainPlayer(): HTMLElement | null {
    const videoId = currentVideoId();
    if (!videoId || navigationPending || document.pictureInPictureElement) return null;
    const watch = document.querySelector("ytd-watch-flexy") as HTMLElement | null;
    const watchVideoId = watch?.getAttribute?.("video-id");
    if (watchVideoId && watchVideoId !== videoId) return null;
    const player = watch?.querySelector("#movie_player") as HTMLElement | null;
    if (!player || !player.querySelector("video")) return null;
    if (player.classList.contains("ytp-player-minimized") || player.classList.contains("ytp-miniplayer-ui")) return null;
    if (player.closest?.("ytd-miniplayer, #miniplayer, .ytp-player-minimized, .ytp-miniplayer-ui")) return null;
    return player;
  }

  function resetCaptureIfNeeded() {
    const key = `${currentVideoId()}:${sourceLanguage}`;
    if (captureKey === key) return;
    captureKey = key;
    capturedCues.length = 0;
    cueHistory.length = 0;
    capturedCharacters = 0;
    captureTruncated = false;
    lastSource = "";
    lastTranslation = "";
    lastTranslationError = false;
    lastSecondaryTranslation = "";
    resetDrawer();
    applySubtitleMode();
    requestId++;
  }

  const host = document.createElement("div");
  host.id = "lingora-extension-root";
  host.lang = uiLanguage;
  host.style.cssText =
    "all:initial;position:absolute;inset:0;z-index:2147483646;pointer-events:none;display:none;" +
    "flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;" +
    "padding:8px 8px var(--lingora-bottom-clearance,8px);box-sizing:border-box;overflow:visible";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `:host{all:initial;--color-text-primary:#fff;--color-bg-surface:#101014e8;--radius-control:12px;--font-fallback:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Arial,sans-serif;position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;padding:8px 8px var(--lingora-bottom-clearance,8px);box-sizing:border-box;pointer-events:none;overflow:visible}.caption{box-sizing:border-box;flex:0 1 auto;width:max-content;max-width:min(100%,980px);max-height:var(--lingora-caption-max-height,30%);overflow-y:auto;overflow-wrap:anywhere;white-space:normal;font:600 19px/1.4 var(--font-fallback);text-align:center;color:var(--color-text-primary);text-shadow:0 1px 3px #000,0 2px 7px #000;padding:8px 16px;background:var(--color-bg-surface);border:1px solid #ffffff1f;border-radius:var(--radius-control);backdrop-filter:blur(10px);box-shadow:0 10px 28px #0006;margin:0 auto}.original{pointer-events:auto;overflow-wrap:anywhere}.original.hidden-line{display:none}.word{display:inline;border:0;padding:1px 2px;border-radius:4px;background:none;color:inherit;font:inherit;text-shadow:inherit;cursor:pointer;transition:background .15s,color .15s}.word:hover,.word:focus-visible{background:#ffffff24;color:#ffd580;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;outline:none}.translation{font-size:16px;font-weight:500;color:#ffeac2;margin-top:4px;transition:filter .2s,opacity .2s;pointer-events:auto;white-space:pre-line;overflow-wrap:anywhere}.translation.blurred{filter:blur(5px);opacity:.78;cursor:pointer}.translation.blurred:hover{filter:none;opacity:1}.translation.hidden-line{display:none}.off{display:none}.hud{box-sizing:border-box;display:flex;flex:0 0 auto;flex-wrap:nowrap;align-items:center;justify-content:flex-start;gap:5px;width:max-content;max-width:100%;overflow-x:auto;overflow-y:hidden;white-space:nowrap;scrollbar-width:none;margin-top:0;pointer-events:auto;opacity:.92;transition:opacity .18s}.hud::-webkit-scrollbar{display:none}.hud:hover{opacity:1}.hud.off{display:none}.hud-btn{flex:0 0 auto;border:1px solid #ffffff26;border-radius:999px;background:#16161de6;color:#eceaf6;padding:3px 9px;font:600 11px/1.2 var(--font-fallback);cursor:pointer;transition:background .15s,border-color .15s,color .15s}.hud-btn:hover{background:#2a2738;border-color:#ffffff45}.hud-btn.active{background:#6336f5;border-color:#7c56ff;color:#fff}.drawer{position:absolute;left:50%;bottom:var(--lingora-drawer-bottom,100%);transform:translateX(-50%);box-sizing:border-box;width:min(540px,calc(100% - 16px));max-height:var(--lingora-drawer-max-height,220px);overflow-y:auto;padding:12px 14px;background:#14131cf5;border:1px solid #ffffff26;border-radius:15px;box-shadow:0 12px 32px #0008;pointer-events:auto;text-align:left;font:13px/1.45 var(--font-fallback);color:#f3f1fb}.drawer.off{display:none}.drawer-head{display:flex;align-items:center;justify-content:space-between;padding-bottom:6px;margin-bottom:8px;border-bottom:1px solid #ffffff1a;font-weight:700;font-size:12px;color:#b8b2cc}.cue-row{padding:6px 8px;border-radius:8px;cursor:pointer;transition:background .15s}.cue-row:hover{background:#ffffff12}.cue-orig{font-weight:600;color:#fff}.cue-trans{font-size:12px;color:#ffdca8;margin-top:2px}.practice-input-row{display:flex;gap:6px;margin:8px 0}.practice-input{flex:1;min-width:0;height:32px;padding:0 10px;border:1px solid #ffffff2e;border-radius:8px;background:#1e1c2a;color:#fff;font:12.5px var(--font-fallback)}.diff-wrap{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}.diff-chip{padding:2px 7px;border-radius:6px;font-size:12px;font-weight:600}.diff-correct{background:#14532d;color:#bbf7d0}.diff-close{background:#78350f;color:#fde68a}.diff-wrong,.diff-missing{background:#7f1d1d;color:#fecaca}@media(max-width:700px){.caption{font-size:15px;padding:6px 12px}.translation{font-size:13px}.hud-btn{padding:2px 7px;font-size:10px}}`;
  style.textContent += ".diff-extra{background:#7f1d1d;color:#fecaca}";

  // IMPORTANT: box MUST remain shadow.children[1] with exactly 2 children (original, translated)
  const box = document.createElement("div");
  box.className = "caption off";
  const original = document.createElement("div");
  original.className = "original";
  const translated = document.createElement("div");
  translated.className = "translation";
  box.append(original, translated);

  function applyFontSize(size: unknown) {
    const sizes = { sm: [15, 13], md: [19, 16], lg: [24, 20] } as const;
    const selected = size === "sm" || size === "lg" ? sizes[size] : sizes.md;
    box.style.fontSize = `${selected[0]}px`;
    translated.style.fontSize = `${selected[1]}px`;
  }

  // Deep Learning HUD & Practice/Transcript Drawer (appended after box on shadow root)
  const hud = document.createElement("div");
  hud.className = "hud off";

  const drawer = document.createElement("aside");
  drawer.className = "drawer off";
  drawer.id = "lingora-caption-drawer";
  drawer.classList.add("off");
  style.textContent += `button.cue-row{display:block;width:100%;border:0;background:transparent;color:inherit;text-align:left;font:inherit}button.cue-row:hover{background:#ffffff12}.cue-row span{display:block}.practice-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.practice-actions button{min-height:30px}.practice-actions button:disabled{cursor:default;opacity:.6}.practice-input:focus-visible,button.cue-row:focus-visible,.hud-btn:focus-visible{outline:2px solid #ffdca8;outline-offset:-2px}`;
  const historyButtons = new WeakMap<Element, HistoryCue>();

  function getVideoElement() {
    return activePlayer && activeVideo && activePlayer.contains(activeVideo) ? activeVideo : null;
  }

  function setNativeCaptionsHidden(hidden: boolean) {
    if (!activePlayer) return;
    if (activePlayer.classList.contains("lingora-captions-active") !== hidden) {
      setClassFlag(activePlayer, "lingora-captions-active", hidden);
    }
  }

  function detachActivePlayer() {
    playerGeneration++;
    requestId++;
    lastSource = "";
    lastTranslation = "";
    lastTranslationError = false;
    lastSecondaryTranslation = "";
    resetDrawer();
    setNativeCaptionsHidden(false);
    layoutObserver?.disconnect();
    layoutObserver = null;
    playerEventController?.abort();
    playerEventController = null;
    host.remove?.();
    activePlayer = null;
    activeVideo = null;
    activeVideoId = "";
  }

  function setHostVisible(visible: boolean) {
    host.style.display = visible ? "flex" : "none";
    if (!visible) setNativeCaptionsHidden(false);
  }

  function updateOverlayLayout(): boolean {
    if (!activePlayer || !activeVideo) return false;
    if (host.parentElement !== activePlayer) {
      setNativeCaptionsHidden(false);
      return false;
    }
    host.style.display = "flex";
    const rect = activePlayer.getBoundingClientRect?.();
    const width = rect?.width || 0;
    const height = rect?.height || 0;
    if (width < 180 || height < 100) {
      setHostVisible(false);
      return false;
    }

    const controls = activePlayer.querySelector(".ytp-chrome-bottom") as HTMLElement | null;
    let controlsClearance = 8;
    if (controls?.getBoundingClientRect) {
      const controlsRect = controls.getBoundingClientRect();
      let visible = controlsRect.height > 0 && controlsRect.top < rect.bottom && controlsRect.bottom > rect.top;
      try {
        const computed = getComputedStyle(controls);
        visible = visible && computed.display !== "none" && computed.visibility !== "hidden" && Number(computed.opacity || 1) > 0.05;
      } catch { /* use measured geometry when computed styles are unavailable */ }
      if (visible) controlsClearance = Math.max(8, Math.min(height * 0.35, rect.bottom - controlsRect.top + 8));
    }

    const availableHeight = height - controlsClearance - 16;
    if (availableHeight < 68) {
      setHostVisible(false);
      return false;
    }

    host.style.setProperty?.("--lingora-bottom-clearance", `${controlsClearance + 8}px`);
    const drawerOpen = !drawer.classList.contains("off");
    const captionRatio = drawerOpen ? 0.2 : 0.38;
    host.style.setProperty?.("--lingora-caption-max-height", `${Math.max(28, Math.min(availableHeight * captionRatio, height * (drawerOpen ? 0.2 : 0.32)))}px`);

    const boxHeight = box.classList.contains("off") ? 0 : (box.getBoundingClientRect?.().height || box.offsetHeight || 48);
    const hudHeight = hud.classList.contains("off") ? 0 : (hud.getBoundingClientRect?.().height || hud.offsetHeight || 30);
    const drawerGap = boxHeight > 0 && hudHeight > 0 ? 6 : 0;
    if (boxHeight + hudHeight + drawerGap + 10 > availableHeight) {
      setHostVisible(false);
      return false;
    }

    const drawerMaxHeight = Math.max(0, availableHeight - boxHeight - hudHeight - drawerGap - 18);
    host.style.setProperty?.("--lingora-drawer-bottom", `${controlsClearance + 8 + hudHeight + boxHeight + drawerGap + 10}px`);
    host.style.setProperty?.("--lingora-drawer-max-height", `${drawerMaxHeight}px`);
    drawer.style.maxHeight = "";

    setHostVisible(true);
    setNativeCaptionsHidden(!box.classList.contains("off"));
    return true;
  }

  function scheduleLayout() {
    if (layoutScheduled) return;
    layoutScheduled = true;
    requestAnimationFrame(() => {
      layoutScheduled = false;
      updateOverlayLayout();
    });
  }

  function attachToPlayer(player: HTMLElement, video: HTMLVideoElement, videoId: string) {
    if (activePlayer === player && activeVideo === video && activeVideoId === videoId) {
      if (host.parentElement !== player) player.append(host);
      return;
    }
    if (activePlayer) detachActivePlayer();
    activePlayer = player;
    activeVideo = video;
    activeVideoId = videoId;
    lastSource = "";
    host.style.display = "flex";
    player.append(host);
    playerEventController = new AbortController();
    const listenerOptions = { passive: true, signal: playerEventController.signal };
    player.addEventListener("mousemove", scheduleLayout, listenerOptions);
    player.addEventListener("pointermove", scheduleLayout, listenerOptions);
    player.addEventListener("mouseenter", scheduleLayout, listenerOptions);
    if (pipListenerVideo !== video) {
      pipListenerVideo?.removeEventListener?.("enterpictureinpicture", scheduleScan);
      pipListenerVideo?.removeEventListener?.("leavepictureinpicture", scheduleScan);
      pipListenerVideo = video;
      video.addEventListener("enterpictureinpicture", scheduleScan);
      video.addEventListener("leavepictureinpicture", scheduleScan);
    }
    if (typeof ResizeObserver !== "undefined") {
      layoutObserver = new ResizeObserver(scheduleLayout);
      layoutObserver.observe(player);
    }
  }

  function applyPlaybackSpeed(rate: any, persist = false) {
    if (!SPEEDS.includes(rate)) return;
    subtitleSpeed = rate;
    const video = getVideoElement();
    if (video) {
      try {
        video.playbackRate = rate;
      } catch {}
    }
    if (persist) void writeSync({ subtitleSpeed: rate }).catch(() => {});
  }

  function seekRelative(deltaSeconds: any) {
    const video = getVideoElement();
    if (video && typeof video.currentTime === "number") {
      video.currentTime = Math.max(0, video.currentTime + deltaSeconds);
    }
  }

  function replayCurrentCue() {
    const video = getVideoElement();
    if (video && typeof video.currentTime === "number") {
      video.currentTime = Math.max(0, practiceCue?.time ?? (lastSource ? currentCueStart : video.currentTime - 2.5));
      video.play?.();
    }
  }

  function applySubtitleMode() {
    setClassFlag(original, "hidden-line", subtitleMode === "target" || activeDrawerTab === "dictation");
    setClassFlag(translated, "blurred", subtitleMode === "blur");
    setClassFlag(translated, "hidden-line", subtitleMode === "original" || activeDrawerTab === "dictation");
    updateTranslatedDisplay();
    if (subtitleMode === "multilingual" && lastSource) requestSecondaryTranslation(requestId, lastSource);
  }

  function updateTranslatedDisplay() {
    if (!lastTranslation) return;
    const display = lastTranslationError ? ui(lastTranslation) : lastTranslation;
    if (subtitleMode === "multilingual" && lastSecondaryTranslation) {
      translated.textContent = `${display}\n[${secondaryLanguage.toUpperCase()}] ${lastSecondaryTranslation}`;
    } else {
      translated.textContent = display;
    }
  }

  function resetDrawer() {
    const hadOpenDrawer = activeDrawerTab !== "none";
    activeDrawerTab = "none";
    practiceCue = null;
    useCurrentCaptionButton = null;
    drawer.classList.add("off");
    drawer.replaceChildren?.();
    if (hadOpenDrawer) refreshHudState();
  }

  function closeDrawer() {
    const opener = activeDrawerTab === "shadowing" ? btnShadow : activeDrawerTab === "dictation" ? btnDictate : btnDrawer;
    resetDrawer();
    applySubtitleMode();
    if (!lastSource) showStudioOnly();
    scheduleLayout();
    (opener.hidden ? btnStudio : opener).focus?.();
  }

  function toggleDrawer(tab: Exclude<typeof activeDrawerTab, "none">) {
    if (activeDrawerTab === tab) {
      closeDrawer();
      return;
    }
    if (!lastSource && tab !== "transcript") return;
    activeDrawerTab = tab;
    practiceCue = tab === "transcript" ? null : { source: lastSource, time: currentCueStart };
    useCurrentCaptionButton = null;
    applySubtitleMode();
    renderDrawer();
  }

  function updateCurrentCaptionButton() {
    if (!useCurrentCaptionButton) return;
    useCurrentCaptionButton.disabled = !lastSource || lastSource === practiceCue?.source;
  }

  function practicePrompt(source: string) {
    return activeDrawerTab === "shadowing"
      ? t(uiLanguage, "cueText", { text: source })
      : t(uiLanguage, "listenAndTypeCount", { count: source.split(/\s+/).filter(Boolean).length });
  }

  function renderDrawer() {
    if (!drawer.replaceChildren) return;
    if (activeDrawerTab === "none") {
      setClassFlag(drawer, "off", true);
      return;
    }
    setClassFlag(drawer, "off", false);

    const head = document.createElement("div");
    head.className = "drawer-head";
    const title = document.createElement("span");
    title.textContent =
      activeDrawerTab === "shadowing"
        ? ui("🎙 Shadowing transcript check")
        : activeDrawerTab === "dictation"
        ? ui("⌨ Dictation Mode (Listen & Type)")
        : t(uiLanguage, "subtitleHistory", { count: cueHistory.length });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "hud-btn";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", ui("Close"));
    closeBtn.addEventListener("click", closeDrawer);
    head.append(title, closeBtn);

    if (activeDrawerTab === "transcript") {
      const previouslyFocused = shadow.activeElement;
      const focusedCue = previouslyFocused && historyButtons.get(previouslyFocused);
      const wasCloseFocused = Boolean(previouslyFocused?.closest(".drawer-head") && drawer.contains(previouslyFocused));
      let nextFocus: HTMLButtonElement | undefined;
      const rows = cueHistory
        .slice(-12)
        .reverse()
        .map(item => {
          const row = document.createElement("button");
          row.type = "button";
          row.className = "cue-row";
          historyButtons.set(row, item);
          if (item === focusedCue) nextFocus = row;
          const o = document.createElement("span");
          o.className = "cue-orig";
          o.textContent = item.source;
          const t = document.createElement("span");
          t.className = "cue-trans";
          t.textContent = item.translationError ? ui(item.translation) : item.translation || "…";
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
      if (focusedCue || wasCloseFocused) (nextFocus || closeBtn).focus?.({ preventScroll: true });
      return;
    }

    const exercise = practiceCue;
    if (!exercise) return;
    const body = document.createElement("div");
    const promptLine = document.createElement("div");
    promptLine.className = "cue-orig";
    promptLine.textContent = practicePrompt(exercise.source);

    const inputRow = document.createElement("form");
    inputRow.className = "practice-input-row";
    const input = document.createElement("input");
    input.className = "practice-input";
    input.placeholder =
      activeDrawerTab === "shadowing"
        ? ui("Type the words you said, or use a speech transcript…")
        : ui("Type the sentence you hear…");
    input.setAttribute("aria-label", input.placeholder);
    const actionBtn = document.createElement("button");
    actionBtn.type = "submit";
    actionBtn.className = "hud-btn active";
    actionBtn.textContent = ui(activeDrawerTab === "shadowing" ? "Evaluate" : "Check");

    const resultBox = document.createElement("div");
    resultBox.setAttribute("aria-live", "polite");
    inputRow.addEventListener("submit", event => {
      event.preventDefault();
      const val = input.value.trim();
      const cue = practiceCue;
      if (!val || !cue) return;
      if (activeDrawerTab === "shadowing") {
        const res = evaluateShadowingAttempt(cue.source, val);
        resultBox.replaceChildren();
        const scoreLine = document.createElement("div");
        scoreLine.className = "cue-trans";
        const feedback = res.feedback.startsWith("Check these words: ")
          ? t(uiLanguage, "checkWords", { words: res.feedback.slice("Check these words: ".length).replace(/\.$/, "") })
          : ui(res.feedback);
        scoreLine.textContent = t(uiLanguage, "textMatch", { score: res.accuracyScore, feedback });
        const diffWrap = document.createElement("div");
        diffWrap.className = "diff-wrap";
        for (const tok of res.tokens) {
          const chip = document.createElement("span");
          chip.className = `diff-chip diff-${tok.status}`;
          chip.textContent = `${tok.expected || tok.actual} (${Math.round(tok.similarity * 100)}%)`;
          diffWrap.append(chip);
        }
        resultBox.append(scoreLine, diffWrap);
      } else {
        const res = evaluateDictationAttempt(cue.source, val);
        resultBox.replaceChildren();
        const scoreLine = document.createElement("div");
        scoreLine.className = "cue-trans";
        scoreLine.textContent = t(uiLanguage, "dictationScore", { score: res.accuracyScore, correct: res.correctCount, total: res.totalCount });
        const diffWrap = document.createElement("div");
        diffWrap.className = "diff-wrap";
        for (const tok of res.tokens) {
          const chip = document.createElement("span");
          chip.className = `diff-chip diff-${tok.status}`;
          chip.textContent = tok.status === "correct" ? tok.expected
            : tok.status === "extra" ? `+ ${tok.actual}` : `${tok.actual || "___"} → ${tok.expected}`;
          diffWrap.append(chip);
        }
        resultBox.append(scoreLine, diffWrap);
      }
    });

    const actions = document.createElement("div");
    actions.className = "practice-actions";
    const replay = makeHudBtn(ui("Replay practice caption"), ui("Replay practice caption"), replayCurrentCue);
    replay.classList.add("practice-replay");
    const next = makeHudBtn(ui("Practice current caption"), ui("Practice current caption"), () => {
      if (!lastSource || lastSource === practiceCue?.source) return;
      practiceCue = { source: lastSource, time: currentCueStart };
      input.value = "";
      resultBox.replaceChildren();
      promptLine.textContent = practicePrompt(practiceCue.source);
      updateCurrentCaptionButton();
      input.focus?.();
    });
    useCurrentCaptionButton = next;
    updateCurrentCaptionButton();
    actions.append(replay, next);
    inputRow.append(input, actionBtn);
    body.append(promptLine, inputRow, resultBox, actions);
    drawer.replaceChildren(head, body);
  }

  function refreshDrawerLanguage() {
    if (activeDrawerTab === "none") return;
    const title = drawer.querySelector?.(".drawer-head span");
    drawer.querySelector?.(".drawer-head button")?.setAttribute("aria-label", ui("Close"));
    if (title) title.textContent = activeDrawerTab === "shadowing" ? ui("🎙 Shadowing transcript check") :
      activeDrawerTab === "dictation" ? ui("⌨ Dictation Mode (Listen & Type)") : t(uiLanguage, "subtitleHistory", { count: cueHistory.length });
    if (!practiceCue) return;
    const prompt = drawer.querySelector?.(".cue-orig");
    if (prompt) prompt.textContent = practicePrompt(practiceCue.source);
    const input = drawer.querySelector?.(".practice-input") as HTMLInputElement | null;
    if (input) {
      input.placeholder = activeDrawerTab === "shadowing" ? ui("Type the words you said, or use a speech transcript…") : ui("Type the sentence you hear…");
      input.setAttribute("aria-label", input.placeholder);
    }
    const replay = drawer.querySelector?.(".practice-replay") as HTMLButtonElement | null;
    const replayLabel = ui("Replay practice caption");
    if (replay) { replay.textContent = replayLabel; replay.title = replayLabel; }
    const nextLabel = ui("Practice current caption");
    if (useCurrentCaptionButton) {
      useCurrentCaptionButton.textContent = nextLabel;
      useCurrentCaptionButton.title = nextLabel;
    }
    const action = drawer.querySelector?.(".practice-input-row button");
    if (action) action.textContent = ui(activeDrawerTab === "shadowing" ? "Evaluate" : "Check");
    const score = drawer.querySelector?.(".practice-input-row + div .cue-trans");
    if (score && input?.value.trim()) {
      if (activeDrawerTab === "shadowing") {
        const result = evaluateShadowingAttempt(practiceCue.source, input.value.trim());
        const feedback = result.feedback.startsWith("Check these words: ") ? t(uiLanguage, "checkWords", { words: result.wordsToPractice.slice(0, 3).join(", ") }) : ui(result.feedback);
        score.textContent = t(uiLanguage, "textMatch", { score: result.accuracyScore, feedback });
      } else {
        const result = evaluateDictationAttempt(practiceCue.source, input.value.trim());
        score.textContent = t(uiLanguage, "dictationScore", { score: result.accuracyScore, correct: result.correctCount, total: result.totalCount });
      }
    }
  }

  function makeHudBtn(label: any, titleText: any, onClick: any, isActive = () => false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hud-btn" + (isActive() ? " active" : "");
    btn.textContent = label;
    btn.title = titleText;
    btn.addEventListener("click", () => {
      onClick();
      refreshHudState();
      updateOverlayLayout();
    });
    return btn;
  }

  const btnPrev = makeHudBtn("⏮ A", "Previous sentence (A)", () => seekRelative(-4));
  const btnReplay = makeHudBtn("↻ S", "Replay sentence (S)", () => replayCurrentCue());
  const btnNext = makeHudBtn("⏭ D", "Next sentence (D)", () => seekRelative(4));
  const btnSpeed = makeHudBtn(
    "1x",
    "Cycle subtitle & video playback speed (0.5x – 1.5x)",
    () => {
      const idx = SPEEDS.indexOf(subtitleSpeed as (typeof SPEEDS)[number]);
      const next = SPEEDS[(idx + 1) % SPEEDS.length] || 1.0;
      applyPlaybackSpeed(next, true);
    },
    () => subtitleSpeed !== 1.0,
  );
  const btnLangMode = makeHudBtn(
    "2-Lang",
    "Cycle 1-Language / Bilingual / Multilingual / Blur mode (B)",
    () => {
      const order = ["bilingual", "multilingual", "original", "target", "blur"];
      const next = order[(order.indexOf(subtitleMode) + 1) % order.length] || "bilingual";
      subtitleMode = next;
      applySubtitleMode();
      void writeSync({ subtitleMode }).catch(() => {});
    },
    () => subtitleMode !== "bilingual",
  );
  const btnAutoPause = makeHudBtn(
    "⏸ Q",
    "Auto-pause after each caption (Q)",
    () => {
      autoPauseSubtitle = !autoPauseSubtitle;
      void writeSync({ autoPauseSubtitle }).catch(() => {});
    },
    () => autoPauseSubtitle,
  );
  const btnLoop = makeHudBtn(
    "🔁 R",
    "Loop current caption (R)",
    () => {
      loopSubtitle = !loopSubtitle;
    },
    () => loopSubtitle,
  );
  const btnShadow = makeHudBtn(
    "🎙 Shadow",
    "Check a shadowing transcript against this cue",
    () => toggleDrawer("shadowing"),
    () => activeDrawerTab === "shadowing",
  );
  const btnDictate = makeHudBtn(
    "⌨ Dictate",
    "Toggle Dictation listening & typing mode",
    () => toggleDrawer("dictation"),
    () => activeDrawerTab === "dictation",
  );
  const btnDrawer = makeHudBtn(
    "☰ History",
    "Toggle bilingual subtitle history",
    () => toggleDrawer("transcript"),
    () => activeDrawerTab === "transcript",
  );
  const btnSaveSentence = makeHudBtn("☆ Save line", "Save this caption to Sentences", () => {
    if (!lastSource) return;
    const source = lastSource;
    const sourceLang = sourceLanguage;
    const targetLang = targetLanguage;
    const timestampMs = Math.round(currentCueStart * 1000);
    const videoId = activeVideoId;
    const player = activePlayer;
    const generation = playerGeneration;
    const stillSameVideo = () => generation === playerGeneration && videoId === currentVideoId() && videoId === activeVideoId && player === activePlayer;
    const showResult = (response: any) => {
      if (!stillSameVideo()) return;
      btnSaveSentence.textContent = chrome.runtime.lastError || response?.error
        ? ui("Save failed")
        : response?.pending
        ? ui("✓ Saved locally")
        : ui("✓ Saved");
      setTimeout(() => { if (stillSameVideo()) btnSaveSentence.textContent = ui("☆ Save line"); }, 2500);
    };
    const save = (translation: string) => {
      if (!stillSameVideo()) return;
      chrome.runtime.sendMessage({
        type: "save-caption-sentence", sourceText: source, translatedText: translation,
        sourceLanguage: sourceLang, targetLanguage: targetLang, timestampMs,
      }, showResult);
    };
    const available = !lastTranslationError && lastTranslation.trim();
    if (available) save(available);
    else if (sourceLang === targetLang) save(source);
    else chrome.runtime.sendMessage({ type: "translate-caption", source, sourceLanguage: sourceLang,
      language: targetLang, engine: captionEngine }, (response: any) => {
      if (!stillSameVideo()) return;
      const translation = !chrome.runtime.lastError && typeof response?.translation === "string" ? response.translation.trim() : "";
      if (translation) save(translation);
      else showResult({ error: "Translation unavailable" });
    });
  });
  const btnStudio = makeHudBtn("↗ Studio", "Open in Lingora Studio", () => {
    resetCaptureIfNeeded();
    const videoId = activeVideoId;
    const player = activePlayer;
    const generation = playerGeneration;
    if (!videoId || !player || videoId !== currentVideoId()) return;
    const positionMs = Math.max(0, Math.round((getVideoElement()?.currentTime || 0) * 1000));
    const cues = [...capturedCues].sort((a, b) => a.startMs - b.startMs).map((cue, index, all) => ({
      ...cue, endMs: Math.max(cue.startMs + 1, Math.min(864000000, cue.startMs + 4000, all[index + 1]?.startMs ?? cue.startMs + 4000)),
    }));
    chrome.runtime.sendMessage({ type: "open-caption-studio", transfer: { videoId, language: sourceLanguage, positionMs, cues, truncated: captureTruncated } }, (response: any) => {
      if (generation !== playerGeneration || player !== activePlayer || videoId !== currentVideoId()) return;
      if (chrome.runtime.lastError || response?.error) {
        btnStudio.textContent = ui("Unable to open Studio");
        setTimeout(() => { if (generation === playerGeneration && player === activePlayer && videoId === currentVideoId()) btnStudio.textContent = ui("↗ Studio"); }, 2500);
      }
    });
  });

  function refreshHudState() {
    const modeLabels: Record<string, string> = {
      bilingual: "2-Lang",
      multilingual: "Multi-Lang",
      original: "1-Lang (Orig)",
      target: "1-Lang (Trans)",
      blur: "Blur",
    };
    btnSpeed.textContent = `${subtitleSpeed}x`;
    btnSpeed.className = "hud-btn" + (subtitleSpeed !== 1.0 ? " active" : "");
    btnLangMode.textContent = ui(modeLabels[subtitleMode] || "2-Lang");
    btnLangMode.className = "hud-btn" + (subtitleMode !== "bilingual" ? " active" : "");
    btnAutoPause.className = "hud-btn" + (autoPauseSubtitle ? " active" : "");
    btnLoop.className = "hud-btn" + (loopSubtitle ? " active" : "");
    btnShadow.className = "hud-btn" + (activeDrawerTab === "shadowing" ? " active" : "");
    btnDictate.className = "hud-btn" + (activeDrawerTab === "dictation" ? " active" : "");
    btnDrawer.className = "hud-btn" + (activeDrawerTab === "transcript" ? " active" : "");
    for (const [button, panel] of [[btnShadow, "shadowing"], [btnDictate, "dictation"], [btnDrawer, "transcript"]] as const) {
      button.setAttribute("aria-controls", drawer.id);
      button.setAttribute("aria-expanded", String(activeDrawerTab === panel));
    }
    for (const [button, label, title] of [
      [btnPrev, "⏮ A", "Previous sentence (A)"], [btnReplay, "↻ S", "Replay sentence (S)"], [btnNext, "⏭ D", "Next sentence (D)"],
      [btnSpeed, "", "Cycle subtitle & video playback speed (0.5x – 1.5x)"], [btnLangMode, "", "Cycle 1-Language / Bilingual / Multilingual / Blur mode (B)"],
      [btnAutoPause, "⏸ Q", "Auto-pause after each caption (Q)"], [btnLoop, "🔁 R", "Loop current caption (R)"],
      [btnShadow, "🎙 Shadow", "Check a shadowing transcript against this cue"], [btnDictate, "⌨ Dictate", "Toggle Dictation listening & typing mode"],
      [btnDrawer, "☰ History", "Toggle bilingual subtitle history"], [btnSaveSentence, "", "Save this caption to Sentences"],
      [btnStudio, "↗ Studio", "Open in Lingora Studio"],
    ] as const) {
      if (label) button.textContent = ui(label);
      button.title = ui(title);
    }
    btnSaveSentence.textContent = ui(btnSaveSentence.textContent || "☆ Save line");
  }

  hud.append(
    btnPrev,
    btnReplay,
    btnNext,
    btnSpeed,
    btnLangMode,
    btnAutoPause,
    btnLoop,
    btnShadow,
    btnDictate,
    btnDrawer,
    btnSaveSentence,
    btnStudio,
  );
  const captionControls = [btnPrev, btnReplay, btnNext, btnSpeed, btnLangMode, btnAutoPause, btnLoop, btnShadow, btnDictate, btnDrawer, btnSaveSentence];
  shadow.append(style, box, hud, drawer);

  const nativeStyle = document.createElement("style");
  nativeStyle.textContent =
    ".lingora-captions-active .ytp-caption-window-container{opacity:0!important;visibility:hidden!important}";
  document.documentElement.append(nativeStyle);

  readSyncWithCallback(
    {
      enabled: true,
      sourceLanguage: "en",
      targetLanguage: "vi",
      uiLanguage,
      subtitleSecondaryLanguage: "ja",
      captionEngine: "google",
      subtitleMode: "bilingual",
      subtitleSpeed: 1.0,
      autoPauseSubtitle: false,
      subtitleFontSize: "md",
    },
    settings => {
      enabled = settings.enabled;
      sourceLanguage = settings.sourceLanguage;
      targetLanguage = settings.targetLanguage;
      uiLanguage = resolveUiLanguage(settings.uiLanguage);
      host.lang = uiLanguage;
      if (typeof settings.subtitleSecondaryLanguage === "string") secondaryLanguage = settings.subtitleSecondaryLanguage;
      captionEngine = normalizeEngine(settings.captionEngine);
      if (typeof settings.subtitleMode === "string") subtitleMode = settings.subtitleMode;
      if (typeof settings.subtitleSpeed === "number") applyPlaybackSpeed(settings.subtitleSpeed);
      if (typeof settings.autoPauseSubtitle === "boolean") autoPauseSubtitle = settings.autoPauseSubtitle;
      applyFontSize(settings.subtitleFontSize);
      applySubtitleMode();
      refreshHudState();
      scanCaptions();
      new MutationObserver(scheduleScan).observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class", "video-id"],
      });
    },
  );

  document.addEventListener("yt-navigate-start", () => {
    navigationPending = true;
    detachActivePlayer();
  });
  document.addEventListener("yt-navigate-finish", () => {
    navigationPending = false;
    scheduleScan();
  });
  document.addEventListener("yt-page-data-updated", scheduleScan);
  document.addEventListener("yt-player-updated", scheduleScan);
  window.addEventListener("popstate", () => {
    navigationPending = false;
    detachActivePlayer();
    scheduleScan();
  });
  document.addEventListener("pageshow", scheduleScan);
  document.addEventListener("visibilitychange", scheduleScan);
  document.addEventListener("fullscreenchange", scheduleScan);
  document.addEventListener("enterpictureinpicture", scheduleScan, true);
  document.addEventListener("leavepictureinpicture", scheduleScan, true);
  window.addEventListener?.("resize", scheduleLayout, { passive: true });
  window.addEventListener?.("scroll", scheduleLayout, { passive: true, capture: true });
  window.addEventListener?.("orientationchange", scheduleLayout, { passive: true });
  window.addEventListener?.("hashchange", scheduleScan);

  document.addEventListener("keydown", event => {
    if (!enabled || !activePlayer || host.style.display === "none") return;
    const targets = [...(typeof event.composedPath === "function" ? event.composedPath() : [event.target]), document.activeElement];
    if (event.key === "Escape" && activeDrawerTab !== "none" && targets.includes(drawer)) {
      event.preventDefault();
      event.stopPropagation();
      closeDrawer();
      return;
    }
    if (targets.some(target => {
      if (!target || typeof target !== "object") return false;
      const element = target as HTMLElement;
      return element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName) ||
        Boolean(typeof element.closest === "function" && element.closest("input,textarea,select,[contenteditable]:not([contenteditable='false'])"));
    })) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = String(event.key || "").toLowerCase();
    if (box.classList.contains("off") && !(key === "s" && practiceCue)) return;
    if (key === "a") seekRelative(-4);
    else if (key === "s") replayCurrentCue();
    else if (key === "d") seekRelative(4);
    else if (key === "q") {
      autoPauseSubtitle = !autoPauseSubtitle;
      refreshHudState();
      void writeSync({ autoPauseSubtitle }).catch(() => {});
    } else if (key === "r") {
      loopSubtitle = !loopSubtitle;
      refreshHudState();
    } else if (key === "b") {
      const order = ["bilingual", "multilingual", "original", "target", "blur"];
      subtitleMode = order[(order.indexOf(subtitleMode) + 1) % order.length] || "bilingual";
      applySubtitleMode();
      refreshHudState();
      void writeSync({ subtitleMode }).catch(() => {});
    }
  });

  onStorageChanged((changes, area) => {
    if (area !== "sync") return;
    if (changes.uiLanguage) {
      uiLanguage = resolveUiLanguage(changes.uiLanguage.newValue, typeof navigator === "undefined" ? "en" : navigator.language);
      host.lang = uiLanguage;
      refreshHudState();
      if (lastSource) renderWords(lastSource);
      updateTranslatedDisplay();
      if (activeDrawerTab === "transcript") renderDrawer();
      else refreshDrawerLanguage();
    }
    const mustTranslate = Boolean(changes.sourceLanguage || changes.targetLanguage ||
      changes.subtitleSecondaryLanguage || changes.captionEngine);
    const mustRescan = Boolean(changes.enabled || mustTranslate);
    if (typeof changes.enabled?.newValue === "boolean") enabled = changes.enabled.newValue;
    if (typeof changes.sourceLanguage?.newValue === "string") sourceLanguage = changes.sourceLanguage.newValue;
    if (typeof changes.targetLanguage?.newValue === "string") targetLanguage = changes.targetLanguage.newValue;
    if (changes.subtitleSecondaryLanguage) {
      secondaryLanguage = typeof changes.subtitleSecondaryLanguage.newValue === "string"
        ? changes.subtitleSecondaryLanguage.newValue : "ja";
      lastSecondaryTranslation = "";
    }
    if (changes.captionEngine) captionEngine = normalizeEngine(changes.captionEngine.newValue);
    if (changes.subtitleMode && typeof changes.subtitleMode.newValue === "string") {
      subtitleMode = changes.subtitleMode.newValue;
      applySubtitleMode();
      refreshHudState();
    }
    if (changes.subtitleSpeed && typeof changes.subtitleSpeed.newValue === "number") {
      applyPlaybackSpeed(changes.subtitleSpeed.newValue);
      refreshHudState();
    }
    if (changes.subtitleFontSize) applyFontSize(changes.subtitleFontSize.newValue);
    if (changes.autoPauseSubtitle && typeof changes.autoPauseSubtitle.newValue === "boolean") {
      autoPauseSubtitle = changes.autoPauseSubtitle.newValue;
      refreshHudState();
    }
    if (mustTranslate) {
      requestId++;
      lastSource = "";
    }
    if (mustRescan) scanCaptions();
    else scheduleLayout();
  });

  function requestSecondaryTranslation(currentRequest: number, source: string) {
    if (!activePlayer || !activeVideo || !secondaryLanguage || secondaryLanguage === targetLanguage ||
        secondaryLanguage === sourceLanguage || lastSecondaryTranslation) return;
    const language = secondaryLanguage;
    const videoId = activeVideoId;
    chrome.runtime.sendMessage({
      type: "translate-caption", source, sourceLanguage, language, engine: captionEngine,
    }, (response: any) => {
      if (currentRequest !== requestId || source !== lastSource || language !== secondaryLanguage ||
          videoId !== currentVideoId() || videoId !== activeVideoId) return;
      if (!chrome.runtime.lastError && response?.translation) {
        lastSecondaryTranslation = response.translation;
        updateTranslatedDisplay();
      }
    });
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      scanCaptions();
    });
  }

  function showStudioOnly() {
    box.classList.add("off");
    resetDrawer();
    applySubtitleMode();
    captionControls.forEach(button => { button.hidden = true; });
    btnStudio.hidden = false;
    hud.classList.remove("off");
    host.style.display = "flex";
    updateOverlayLayout();
  }

  function hideLingora() {
    box.classList.add("off");
    hud.classList.add("off");
    drawer.classList.add("off");
    setHostVisible(false);
  }

  function scanCaptions() {
    const videoId = currentVideoId();
    const player = enabled ? getMainPlayer() : null;
    const video = player?.querySelector("video") as HTMLVideoElement | null;
    if (!enabled || !videoId || !player || !video || navigationPending) {
      if (activePlayer) detachActivePlayer();
      else {
        requestId++;
        lastSource = "";
      }
      hideLingora();
      return;
    }

    attachToPlayer(player, video, videoId);
    resetCaptureIfNeeded();
    if (video.playbackRate !== subtitleSpeed) applyPlaybackSpeed(subtitleSpeed);

    const source = [...player.querySelectorAll(".ytp-caption-segment")]
      .map(node => node.textContent?.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (!source) {
      if (lastSource) requestId++;
      lastSource = "";
      lastTranslation = "";
      lastTranslationError = false;
      lastSecondaryTranslation = "";
      if (practiceCue) {
        box.classList.add("off");
        captionControls.forEach(button => { button.hidden = true; });
        updateCurrentCaptionButton();
        updateOverlayLayout();
      } else {
        showStudioOnly();
      }
      return;
    }
    if (source === lastSource) {
      updateOverlayLayout();
      return;
    }

    if (lastSource && video) {
      if (loopSubtitle && currentCueStart > 0) {
        video.currentTime = currentCueStart;
        return;
      }
      if (autoPauseSubtitle && typeof video.pause === "function") video.pause();
    }
    if (typeof video.currentTime === "number") currentCueStart = video.currentTime;

    lastSource = source;
    captionControls.forEach(button => { button.hidden = false; });
    btnStudio.hidden = false;
    lastTranslation = "";
    lastTranslationError = false;
    lastSecondaryTranslation = "";
    const currentRequest = ++requestId;
    const requestVideoId = activeVideoId;
    const requestPlayer = activePlayer;
    renderWords(source);
    translated.textContent = "…";
    box.classList.remove("off");
    hud.classList.remove("off");
    drawer.classList.toggle("off", activeDrawerTab === "none");
    updateOverlayLayout();

    const historyEntry: HistoryCue = { source, translation: "…", time: currentCueStart };
    cueHistory.push(historyEntry);
    if (cueHistory.length > 30) cueHistory.shift();
    const startMs = Math.max(0, Math.round(currentCueStart * 1000));
    const prior = capturedCues.find(cue => cue.startMs === startMs ||
      (Math.abs(cue.startMs - startMs) < 1000 && (cue.sourceText === source || source.startsWith(`${cue.sourceText} `))));
    if (prior && source.length <= 1000 && source.length > prior.sourceText.length) {
      if (capturedCharacters - prior.sourceText.length + source.length <= 200000) {
        capturedCharacters += source.length - prior.sourceText.length;
        prior.sourceText = source;
      } else captureTruncated = true;
    } else if (!prior && source.length <= 1000 && Number.isSafeInteger(startMs) && startMs <= 863999999) {
      if (capturedCues.length < 500 && capturedCharacters + source.length <= 200000) {
        capturedCues.push({ startMs, endMs: startMs + 1, sourceText: source });
        capturedCharacters += source.length;
      } else captureTruncated = true;
    } else if (source.length > 1000) captureTruncated = true;
    if (activeDrawerTab === "transcript") renderDrawer();
    else updateCurrentCaptionButton();

    chrome.runtime.sendMessage(
      {
        type: "translate-caption",
        source,
        sourceLanguage,
        language: targetLanguage,
        engine: captionEngine,
      },
      (response: any) => {
        if (currentRequest !== requestId || requestVideoId !== currentVideoId() ||
            requestVideoId !== activeVideoId || requestPlayer !== activePlayer) return;
        const text = chrome.runtime.lastError
          ? "Translation unavailable"
          : response?.translation || response?.error || "Translation unavailable";
        lastTranslationError = Boolean(chrome.runtime.lastError || !response?.translation);
        lastTranslation = text;
        historyEntry.translation = text;
        historyEntry.translationError = lastTranslationError;
        updateTranslatedDisplay();
        if (activeDrawerTab === "transcript") renderDrawer();
        updateOverlayLayout();
      },
    );

    if (subtitleMode === "multilingual") requestSecondaryTranslation(currentRequest, source);
  }

  function renderWords(sentence: any) {
    const nodes = segmentCaptionTokens(sentence, sourceLanguage).map(({ text: piece, isWord }) => {
      if (!isWord) return document.createTextNode(piece);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "word";
      button.textContent = piece;
      button.title = t(uiLanguage, "lookup", { word: piece });
      button.setAttribute("aria-label", t(uiLanguage, "lookup", { word: piece }));
      button.addEventListener("click", () =>
        lookupWord(piece, sentence, button.getBoundingClientRect?.()),
      );
      return button;
    });
    original.replaceChildren(...nodes);
  }

  function lookupWord(word: any, context: any, rect: any) {
    getVideoElement()?.pause?.();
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
