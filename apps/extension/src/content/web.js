import { sendRuntimeMessageWithCallback as sendRuntimeMessage } from "../shared/messaging";
import { onStorageChanged, readSyncWithCallback } from "../shared/storage";
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_HIGHLIGHT_STYLE,
  normalizeHighlightColor,
  normalizeHighlightStyle,
} from "../features/preferences/highlight-style";
import { siteAllowed as domainAllowed } from "../features/preferences/site-rules";
import { CJK_CHAR, escapeRegExp, wordsOnPage as matchingWordsOnPage } from "../features/vocabulary/page-terms";
import { makeDraggableCard } from "./drag-card";

const VALID_ENGINES = new Set(["google", "siliconflow", "mymemory", "libretranslate", "microsoft"]);

function normalizeEngine(value) {
  return typeof value === "string" && VALID_ENGINES.has(value.toLowerCase())
    ? value.toLowerCase()
    : "google";
}

export function startWebContent() {
  if (window.top !== window) return;
  let sourceLanguage = "en",
    targetLanguage = "vi",
    translationEngine = "google",
    pronunciationAccent = "US",
    autoTranslateSelection = true,
    savedWordHoverTranslation = true,
    activeDeck = "My words";
  let newWordsEnabled = false,
    siteMode = "blacklist",
    siteRules = { blacklist: [], whitelist: [] },
    highlightStyle = DEFAULT_HIGHLIGHT_STYLE,
    highlightColor = DEFAULT_HIGHLIGHT_COLOR;
  let knownWords = new Set(),
    pendingSelection = null;
  let terms = [],
    candidateTerms = [],
    requestId = 0,
    hoverRequestId = 0,
    hoveredMark = null,
    hoverTipHovered = false,
    scheduled = false;
  let suppressSelection = false;
  const hoverCache = new Map();
  const lingoraIconUrl = (() => {
    try {
      return chrome.runtime.getURL("lingora-app-icon.png");
    } catch {
      return "";
    }
  })();

  const host = document.createElement("div");
  host.id = "trancy-web-tools-root";
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
  const shadow = host.attachShadow({ mode: "open" });
  const syncTheme = () => { host.setAttribute("data-theme", document.documentElement?.dataset?.theme || "system"); };
  syncTheme();
  if (typeof MutationObserver === "function") new MutationObserver(syncTheme)
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const style = document.createElement("style");
  style.textContent =
    ":host{all:initial;--color-bg-surface:#fbfbfb;--color-text-primary:#202124;--color-text-muted:#8b888f;--color-border-default:#eeeeee;--color-action-primary:#096de8;--font-fallback:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif}.bubble{position:fixed;display:none;pointer-events:auto;width:min(340px,calc(100vw - 24px));max-height:min(420px,65vh);overflow:auto;padding:14px 16px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:var(--radius-control,14px);box-shadow:var(--shadow-menu,0 12px 32px #0002);font:13px/1.45 var(--font-fallback);text-align:left}.bubble.open{display:block}.selection-trigger{position:fixed;display:none;place-items:center;pointer-events:auto;width:34px;height:34px;padding:4px;border:1px solid #e8e8e8;border-radius:10px;background:#fff;box-shadow:0 3px 12px #0002;cursor:pointer;z-index:1}.selection-trigger.open{display:grid}.selection-trigger img{display:block;width:25px;height:25px;object-fit:contain}.bubble.long{width:min(680px,calc(100vw - 24px));max-height:min(560px,80vh);padding:0;background:#fff;border-color:#eee;border-radius:20px;box-shadow:0 12px 34px #0002;font:15px/1.6 var(--font-fallback)}.long-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:12px;padding:10px 14px;background:#f6f8fc;border-bottom:1px solid #f0eef5}.long-brand{display:flex;align-items:center;gap:8px;flex:1;padding:0;border:0;background:transparent;color:#4e4a53;font:600 15px var(--font-fallback);text-align:left;cursor:pointer}.long-mark{display:block;width:24px;height:24px;object-fit:contain;flex:none}.long-tools{display:flex;align-items:center;gap:6px}.long-tool{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:0;border-radius:7px;background:transparent;color:#716e78;font-size:16px;cursor:pointer}.long-tool:hover{background:#eeebf4}.long-tabs{display:flex;gap:6px;padding:8px 20px 0;background:#faf9fd;border-bottom:1px solid #f0eef5}.long-tab{border:0;border-bottom:2px solid transparent;background:transparent;color:#777282;padding:6px 10px;font:600 12px var(--font-fallback);cursor:pointer}.long-tab.active{color:#6336f5;border-bottom-color:#6336f5}.long-content{padding:14px 22px 20px}.long-source{margin:0 0 10px;color:#45434a;font-size:15px;line-height:1.65;overflow-wrap:anywhere}.long-translation{margin:0;color:#161519;font-size:16.5px;font-weight:650;line-height:1.65;overflow-wrap:anywhere}.long-status{margin:0;color:#88848e;font-size:13px}.long-meta-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #f0eef5;font-size:11.5px;color:#7a7585}.engine-pill{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#efeaff;color:#6336f5;font-weight:700;font-size:11px;text-transform:uppercase}.analysis-box{margin-top:12px;padding:12px;border-radius:12px;background:#f8f7fc;border:1px solid #ece8f6}.analysis-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:12px;font-weight:700;color:#453f54}.term-chips{display:flex;flex-wrap:wrap;gap:6px}.term-chip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:8px;border:1px solid #e2dcf5;background:#fff;color:#2c2738;font-size:12px;cursor:pointer}.term-chip:hover{border-color:#6336f5;background:#f4f0ff}.hover-tip{position:fixed;display:none;pointer-events:auto;width:min(388px,calc(100vw - 24px));max-height:min(420px,70vh);overflow:auto;padding:20px 24px;background:#fbfbfb;color:#202124;border:1px solid #eeeeee;border-radius:20px;box-shadow:0 12px 32px #0002;font:14px/1.45 var(--font-fallback);text-align:left}.hover-tip.open{display:block}.hover-header{display:flex;align-items:center;gap:10px}.hover-word{font-size:23px;font-weight:600;letter-spacing:-.03em;flex:1;overflow-wrap:anywhere}.hover-actions,.word-state-actions{display:flex;align-items:center;gap:10px}.known-status,.saved-word-button{position:relative;border:0;background:transparent;color:#68666d;font:22px/1 var(--font-fallback);padding:3px;cursor:pointer;border-radius:6px}.known-status.active{color:#66636b;background:#eeeaf4}.saved-word-button.active{color:#ff3039}.known-status:hover,.saved-word-button:hover{background:#eeeaf4}.query-count{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:14px;background:#e8f2ff;color:var(--color-action-primary);font-size:12px;font-weight:600}.lookup-footer{display:flex;align-items:center;justify-content:space-between;margin-top:13px}.pronunciation{display:flex;align-items:center;gap:8px;color:var(--color-text-muted);font-size:13px;margin:11px 0 20px}.pronunciation button{border:0;background:none;color:#77747b;padding:2px;cursor:pointer;font-size:15px}.accent-chip{border:0;border-radius:5px;background:#e9e9e9;color:#777;padding:3px 6px;font:10px var(--font-fallback);cursor:pointer}.accent-chip.static{cursor:default}.hover-translation{color:var(--color-text-primary);font-size:16px;margin:0 0 13px}.hover-sense{display:grid;grid-template-columns:50px 1fr;gap:9px;margin:8px 0}.hover-pos{display:inline-flex;align-items:center;justify-content:center;align-self:start;padding:3px 7px;border-radius:6px;background:#e8f2ff;color:var(--color-action-primary);font-size:12px;font-weight:700}.hover-definition{font-size:14px}.hover-source{color:var(--color-text-muted);font-size:10px;margin-top:13px}.hover-error{color:var(--color-text-muted);font-size:12px}.head{display:flex;align-items:center;gap:8px}.head strong{font-size:17px;overflow-wrap:anywhere;flex:1}.translate-logo{display:inline-flex;align-items:center;gap:5px;border:0;background:transparent;color:var(--color-text-primary);font:600 13px var(--font-fallback);cursor:pointer;padding:4px;white-space:nowrap}.translate-logo img{width:18px;height:18px;object-fit:contain}.close{border:0;background:transparent;color:#6b625e;font-size:18px;cursor:pointer}.translation{margin:6px 0;color:var(--color-action-primary);font-size:16px}.phonetic,.part,.source,.error{color:var(--color-text-muted);font-size:11px}.definition{margin:7px 0 0}.example{color:var(--color-text-muted);font-size:12px;margin:3px 0 0}.source{display:block;margin-top:8px}.actions{display:flex;justify-content:flex-end;margin-top:11px}.actions button{border:1px solid var(--color-action-primary);background:var(--color-action-primary);color:white;padding:7px 11px;border-radius:6px;cursor:pointer;font:600 12px var(--font-fallback)}.actions button:disabled{opacity:.65}.bubble.word-card{width:min(388px,calc(100vw - 24px));max-height:min(420px,70vh);overflow:auto;padding:20px 24px;background:var(--color-bg-surface);color:var(--color-text-primary);border:1px solid var(--color-border-default);border-radius:20px;box-shadow:0 12px 32px #0002;font:14px/1.45 var(--font-fallback)}.word-card .close{font-size:20px;padding:0 3px;color:var(--color-text-muted)}.word-context{margin:12px 0 0;padding-top:10px;border-top:1px solid #ededed;color:#77747b;font-size:12px;line-height:1.4}.word-retry{border:0;background:transparent;color:var(--color-action-primary);font:600 12px var(--font-fallback);cursor:pointer}";
  style.textContent +=
    ".bubble .long-head,.bubble .head,.bubble .hover-header{cursor:grab;touch-action:none;user-select:none}.bubble .long-head:active,.bubble .head:active,.bubble .hover-header:active{cursor:grabbing}.bubble button{cursor:pointer}.long-brand{cursor:grab}.drag-hint{color:#77747b;font:11px Arial,sans-serif;white-space:nowrap}@media(max-width:480px){.drag-hint{display:none}}";
  style.textContent +=
    ".translate-logo{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #ddd5f2;border-radius:10px;background:#f6f2ff;color:#5635b5;font:650 12px var(--font-fallback);transition:background .16s,border-color .16s,transform .16s}.translate-logo:hover{border-color:#bca8ed;background:#eee7ff}.translate-logo:active{transform:scale(.97)}.translate-logo:focus-visible,.long-tool:focus-visible,.sentence-save:focus-visible{outline:2px solid #6945ce;outline-offset:2px}.translate-logo svg,.long-tool svg{display:block;width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}.long-tool{width:32px;height:32px}.sentence-save-row{display:flex;justify-content:flex-end;margin-top:14px;padding-top:12px;border-top:1px solid #f0eef5}.sentence-save-action{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap}.sentence-save-feedback{color:#77717d;font-size:11px}.sentence-save{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:7px 12px;border:1px solid #6336f5;border-radius:9px;background:#6336f5;color:#fff;font:650 12px var(--font-fallback);cursor:pointer;transition:background .16s,border-color .16s,transform .16s}.sentence-save:hover{border-color:#5429de;background:#5429de}.sentence-save:active{transform:scale(.98)}.sentence-save:disabled{opacity:.72;cursor:default}.sentence-save svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.actions{gap:7px;flex-wrap:wrap}.actions .sentence-save-action{justify-content:flex-end}.actions .sentence-save{min-height:32px;border-color:#6336f5;background:#6336f5;color:#fff}";
  style.textContent +=
    ".selection-trigger{width:36px;height:36px;padding:4px;border-color:#ddd5f2;border-radius:11px;background:#f6f2ff;color:#5635b5;transition:background .16s,border-color .16s,transform .16s,box-shadow .16s}.selection-trigger:hover{border-color:#bca8ed;background:#eee7ff;box-shadow:0 5px 15px #6845ce35;transform:translateY(-1px)}.selection-trigger img{display:block;width:25px;height:25px;object-fit:contain;border-radius:6px}.long-tool.translate-tool{width:36px;height:36px;padding:5px;border:1px solid #e1d8f4;border-radius:10px;background:#f0eafe;color:#5635b5;transition:background .16s,border-color .16s,box-shadow .16s,transform .16s}.long-tool.translate-tool:hover{border-color:#cbb9ee;background:#e8defb;box-shadow:0 3px 9px #6845ce24;transform:translateY(-1px)}.long-tool.translate-tool img{display:block;width:24px;height:24px;object-fit:contain;border-radius:6px}.long-tool.translate-tool:focus-visible{outline:2px solid #6945ce;outline-offset:2px}";
  style.textContent += `.hover-tip.word-card,.bubble.word-card{box-sizing:border-box;width:min(380px,calc(100vw - 24px));max-height:min(440px,78vh);padding:18px 20px 16px;border:1px solid #ece9f0;border-radius:19px;background:#fbfafc;box-shadow:0 12px 34px #30294024;font:14px/1.5 var(--font-fallback)}.word-card .hover-header{min-height:32px;gap:8px}.word-card .hover-word{min-width:0;color:#24212a;font-size:25px;font-weight:650;line-height:1.2;letter-spacing:-.035em}.word-card .hover-actions{flex:none;gap:4px}.word-card .known-status,.word-card .saved-word-button,.word-card .close{display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:9px;background:transparent;color:#75717b;line-height:1;transition:background .18s,color .18s,transform .18s}.word-card .known-status:hover,.word-card .saved-word-button:hover,.word-card .close:hover{background:#efebf5;color:#4c4559}.word-card .known-status:active,.word-card .saved-word-button:active,.word-card .close:active{transform:scale(.94)}.word-card .known-status.active{background:#eee9ff;color:#6945ce}.word-card .saved-word-button.active{background:#fff0f2;color:#e94159}.word-card button:focus-visible,.word-card summary:focus-visible{outline:2px solid #6945ce;outline-offset:2px}.word-card svg{display:block;width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.word-card .saved-word-button.active svg{fill:currentColor}.word-card .pronunciation{gap:7px;margin:6px 0 16px;color:#817d88;font-size:12px}.word-card .pronunciation button{display:grid;place-items:center;width:28px;height:28px;padding:0;border-radius:7px;color:#817d88}.word-card .pronunciation button:hover{background:#efebf5;color:#4c4559}.word-card .pronunciation svg{width:17px;height:17px}.word-card .accent-chip{padding:2px 5px;background:#eeeef0;color:#79757f;font-size:10px;font-weight:650}.word-card .translation-row{display:grid;grid-template-columns:36px minmax(0,1fr);align-items:start;gap:10px;margin:0 0 12px}.word-card .translation-label{display:inline-grid;place-items:center;min-height:24px;padding:0 4px;border-radius:6px;background:#eae3ff;color:#6540d0;font-size:11px;font-weight:700;line-height:1}.word-card .hover-translation{margin:0;color:#25212b;font-size:16px;line-height:1.5;overflow-wrap:anywhere}.word-card .hover-error{margin:12px 0;color:#77717d;font-size:13px}.word-card .word-details{margin-top:5px;border-top:1px solid #eeebf1}.word-card .word-details summary{position:relative;display:block;padding:11px 22px 10px 0;color:#77717e;font-size:12px;font-weight:600;list-style:none;cursor:pointer}.word-card .word-details summary::-webkit-details-marker{display:none}.word-card .word-details summary::after{content:'';position:absolute;right:5px;top:15px;width:7px;height:7px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);transition:transform .18s}.word-card .word-details[open] summary::after{transform:translateY(3px) rotate(225deg)}.word-card .hover-sense{grid-template-columns:42px minmax(0,1fr);gap:9px;margin:4px 0 10px}.word-card .hover-pos{min-height:23px;padding:1px 4px;background:#eae3ff;color:#6540d0;font-size:11px}.word-card .hover-definition{color:#39343d;font-size:13px;line-height:1.45;overflow-wrap:anywhere}.word-card .hover-source{display:block;margin:3px 0 0;color:#94909a;font-size:10px}.word-card .word-context{margin:11px 0 0;padding-top:10px;border-top:1px solid #eeebf1;color:#85808b;font-size:11px;line-height:1.5;overflow-wrap:anywhere}.word-card .lookup-footer{min-height:24px;margin-top:13px;padding-top:11px;border-top:1px solid #eeebf1}.word-card .query-count{min-height:23px;padding:2px 8px;border-radius:12px;background:#eee8fc;color:#6848b5;font-size:11px}.word-card .word-retry{padding:3px 6px;border-radius:6px;color:#6945ce}.word-card .word-retry:hover{background:#eee8fc}@media(max-width:380px){.hover-tip.word-card,.bubble.word-card{padding:16px}.word-card .hover-word{font-size:22px}}`;
  style.textContent +=
    ".word-card .query-count svg{width:13px;height:13px}.word-card .query-count>span{display:inline-flex;align-items:center}";
  style.textContent += `.word-card .word-detail-button{display:inline-flex;align-items:center;gap:4px;padding:4px 5px;border:0;border-radius:7px;background:transparent;color:#6540d0;font:600 12px var(--font-fallback);cursor:pointer}.word-card .word-detail-button:hover{background:#eee8fc}.word-card .word-detail-button svg{width:14px;height:14px}.hover-tip.word-card.word-detail-open,.bubble.word-card.word-detail-open{width:min(500px,calc(100vw - 24px));max-height:min(600px,85vh);padding:20px 24px}.word-card.word-detail-open .hover-header{position:sticky;top:-20px;z-index:1;margin:-20px -24px 0;padding:14px 20px;background:#fbfafc;border-bottom:1px solid #eeebf1}.word-card.word-detail-open .hover-word{font-size:14px;font-weight:650;letter-spacing:0}.word-card .word-back{display:grid;place-items:center;flex:none;width:30px;height:30px;padding:0;border:0;border-radius:8px;background:transparent;color:#716a7a;cursor:pointer}.word-card .word-back:hover{background:#efebf5}.word-card.word-detail-open .word-detail-heading{margin:22px 0 4px;color:#24212a;font-size:26px;font-weight:650;line-height:1.25;letter-spacing:-.035em}.word-card.word-detail-open .pronunciation{margin:6px 0 20px}.word-card.word-detail-open .translation-row{margin-bottom:22px}.word-card .word-detail-section-title{margin:0 0 14px;padding-top:16px;border-top:1px solid #eeebf1;color:#3d3546;font-size:14px;font-weight:650}.word-card.word-detail-open .hover-sense{grid-template-columns:42px minmax(0,1fr);gap:10px;margin:0 0 15px}.word-card.word-detail-open .hover-definition{font-size:14px;line-height:1.6}.word-card .word-detail-example{margin:-10px 0 16px 52px;color:#8a8490;font-size:12px;line-height:1.55}.word-card .word-detail-empty{color:#8a8490;font-size:13px}.word-card.word-detail-open .hover-source{margin:4px 0 0}.word-card.word-detail-open .word-context{margin:18px 0 0;padding-top:15px}.word-card.word-detail-open .lookup-footer{margin-top:18px}.word-morphology{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 4px}.morph-tag{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:#f2effa;color:#5a3ec8;font-size:11px;font-weight:600}@media(max-width:380px){.hover-tip.word-card.word-detail-open,.bubble.word-card.word-detail-open{padding:16px}.word-card.word-detail-open .hover-header{top:-16px;margin:-16px -16px 0;padding:12px}}`;

  const darkSurfaceRules = `:host([data-theme="dark"]){--color-bg-surface:#25262c;--color-text-primary:#f5f3f7;--color-text-muted:#b6b0bd;--color-border-default:#47434e;--color-action-primary:#a3aefc}
    :host([data-theme="dark"]) .bubble.long,:host([data-theme="dark"]) .hover-tip.word-card,:host([data-theme="dark"]) .bubble.word-card{background:#25262c;color:#f5f3f7;border-color:#47434e}
    :host([data-theme="dark"]) .long-head,:host([data-theme="dark"]) .long-tabs{background:#2e3038;border-color:#47434e}
    :host([data-theme="dark"]) .long-source,:host([data-theme="dark"]) .long-translation,:host([data-theme="dark"]) .word-card .hover-word,:host([data-theme="dark"]) .word-card.word-detail-open .word-detail-heading{color:#f5f3f7}
    @media(prefers-color-scheme:dark){:host([data-theme="system"]){--color-bg-surface:#25262c;--color-text-primary:#f5f3f7;--color-text-muted:#b6b0bd;--color-border-default:#47434e;--color-action-primary:#a3aefc}
      :host([data-theme="system"]) .bubble.long,:host([data-theme="system"]) .hover-tip.word-card,:host([data-theme="system"]) .bubble.word-card{background:#25262c;color:#f5f3f7;border-color:#47434e}
      :host([data-theme="system"]) .long-head,:host([data-theme="system"]) .long-tabs{background:#2e3038;border-color:#47434e}
      :host([data-theme="system"]) .long-source,:host([data-theme="system"]) .long-translation,:host([data-theme="system"]) .word-card .hover-word{color:#f5f3f7}}`;
  style.textContent += darkSurfaceRules;

  const bubble = document.createElement("section");
  bubble.className = "bubble";
  bubble.setAttribute("role", "dialog");
  bubble.setAttribute("aria-live", "polite");
  makeDraggableCard(bubble, () => ({ width: innerWidth, height: innerHeight }));

  const hoverTip = document.createElement("aside");
  hoverTip.className = "hover-tip word-card";
  hoverTip.setAttribute("aria-live", "polite");

  const selectionButton = document.createElement("button");
  selectionButton.className = "selection-trigger";
  selectionButton.type = "button";
  selectionButton.title = "Translate selected text";
  selectionButton.setAttribute("aria-label", "Translate selected text");
  selectionButton.append(createLingoraIcon("selection-icon"));
  selectionButton.addEventListener("click", () => {
    if (!pendingSelection) return;
    const selected = pendingSelection;
    pendingSelection = null;
    showBubble(selected.text, selected.context, selected.rect, true);
  });
  shadow.append(style, bubble, hoverTip, selectionButton);

  hoverTip.addEventListener("pointerenter", () => {
    hoverTipHovered = true;
  });
  hoverTip.addEventListener("pointerleave", () => {
    hoverTipHovered = false;
    if (!hoverTip.classList.contains("word-detail-open")) hideHoverTip();
  });
  document.documentElement.append(host);

  function syncQueuedSentences() {
    sendRuntimeMessage({ type: "sync-pending-sentences" });
  }
  window.addEventListener?.("online", syncQueuedSentences);
  syncQueuedSentences();

  readSyncWithCallback(
    {
      sourceLanguage: "en",
      targetLanguage: "vi",
      translationEngine: "google",
      pronunciationAccent: "US",
      autoTranslateSelection: true,
      savedWordHoverTranslation: true,
      knownWords: [],
      activeDeck: "My words",
      newWordsEnabled: false,
      siteMode: "blacklist",
      siteRules: { blacklist: [], whitelist: [] },
      highlightStyle: DEFAULT_HIGHLIGHT_STYLE,
      highlightColor: DEFAULT_HIGHLIGHT_COLOR,
    },
    settings => {
      sourceLanguage = settings.sourceLanguage;
      targetLanguage = settings.targetLanguage;
      translationEngine = normalizeEngine(settings.translationEngine);
      pronunciationAccent = settings.pronunciationAccent === "UK" ? "UK" : "US";
      autoTranslateSelection = settings.autoTranslateSelection;
      savedWordHoverTranslation = settings.savedWordHoverTranslation;
      activeDeck = settings.activeDeck || "My words";
      newWordsEnabled = Boolean(settings.newWordsEnabled);
      siteMode = settings.siteMode === "whitelist" ? "whitelist" : "blacklist";
      siteRules = settings.siteRules || { blacklist: [], whitelist: [] };
      highlightStyle = normalizeHighlightStyle(settings.highlightStyle);
      highlightColor = normalizeHighlightColor(settings.highlightColor);
      knownWords = new Set(
        (settings.knownWords || [])
          .filter(word => typeof word === "string")
          .map(word => word.toLocaleLowerCase()),
      );
      refreshHighlights();
    },
  );

  onStorageChanged((changes, area) => {
    if (area === "sync") {
      if (changes.sourceLanguage) sourceLanguage = changes.sourceLanguage.newValue;
      if (changes.targetLanguage) targetLanguage = changes.targetLanguage.newValue;
      if (changes.translationEngine) {
        translationEngine = normalizeEngine(changes.translationEngine.newValue);
      }
      if (
        changes.pronunciationAccent &&
        ["US", "UK"].includes(changes.pronunciationAccent.newValue)
      ) {
        pronunciationAccent = changes.pronunciationAccent.newValue;
      }
      if (changes.autoTranslateSelection) {
        autoTranslateSelection = changes.autoTranslateSelection.newValue;
      }
      if (changes.savedWordHoverTranslation) {
        savedWordHoverTranslation = changes.savedWordHoverTranslation.newValue;
        if (!savedWordHoverTranslation) hideHoverTip();
      }
      if (changes.activeDeck) activeDeck = changes.activeDeck.newValue || "My words";
      if (changes.newWordsEnabled) newWordsEnabled = Boolean(changes.newWordsEnabled.newValue);
      if (changes.siteMode) {
        siteMode = changes.siteMode.newValue === "whitelist" ? "whitelist" : "blacklist";
      }
      if (changes.siteRules) {
        siteRules = changes.siteRules.newValue || { blacklist: [], whitelist: [] };
      }
      if (changes.highlightStyle) {
        highlightStyle = normalizeHighlightStyle(changes.highlightStyle.newValue);
      }
      if (changes.highlightColor) {
        highlightColor = normalizeHighlightColor(changes.highlightColor.newValue);
      }
      if (changes.knownWords) {
        knownWords = new Set(
          (changes.knownWords.newValue || [])
            .filter(word => typeof word === "string")
            .map(word => word.toLocaleLowerCase()),
        );
        for (const button of [
          ...hoverTip.querySelectorAll(".known-status"),
          ...bubble.querySelectorAll(".known-status"),
        ]) {
          updateKnownButton(button, button.dataset.word || "");
        }
      }
      if (
        [
          "newWordsEnabled",
          "siteMode",
          "siteRules",
          "highlightStyle",
          "highlightColor",
          "knownWords",
        ].some(name => changes[name])
      ) {
        refreshHighlights();
      }
    }
  });

  sendRuntimeMessage({ type: "get-highlight-words" }, response => {
    if (!response?.error) setTerms(response?.words || []);
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "refresh-highlights") setTerms(message.words || []);
    if (message?.type === "open-word-card" && isSingleWord(message.word || "")) {
      hideHoverTip();
      showBubble(message.word, message.context || message.word, message.rect, true);
      sendResponse({ ok: true });
    }
    if (message?.type === "get-page-vocabulary") {
      sendResponse({ words: wordsOnPage() });
    }
  });

  document.addEventListener("mouseup", event => {
    if (event?.composedPath?.().includes(host) === true) return;
    setTimeout(lookupSelection, 0);
  });
  document.addEventListener("click", event => {
    const mark = event.target?.closest?.("mark[data-lingora-new-word],mark[data-trancy-highlight]");
    if (!mark) return;
    suppressSelection = true;
    const word = (mark.textContent || "").trim();
    const context = markContext(mark);
    showBubble(word, context, mark.getBoundingClientRect(), true);
  });
  document.addEventListener("pointerover", showSavedWordTranslation);
  document.addEventListener("pointerout", hideSavedWordTranslation);
  document.addEventListener("keyup", event => {
    if (event.shiftKey || event.key === "ArrowLeft" || event.key === "ArrowRight") {
      setTimeout(lookupSelection, 0);
    }
    if (event.key === "Escape") closeBubble();
  });
  document.addEventListener(
    "scroll",
    event => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
    },
    true,
  );
  document.addEventListener(
    "mousedown",
    event => {
      if (event.composedPath?.().includes(host) !== true) closeBubble();
    },
    true,
  );

  const observer = new MutationObserver(records => {
    if ((!terms.length && !candidateTerms.length) || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      for (const record of records) {
        if (record.type === "characterData") {
          highlightTree(record.target, terms, "saved");
          highlightTree(record.target, candidateTerms, "new");
        } else {
          for (const node of record.addedNodes) {
            highlightTree(node, terms, "saved");
            highlightTree(node, candidateTerms, "new");
          }
        }
      }
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    characterData: true,
    subtree: true,
  });

  function setTerms(values) {
    const next = [
      ...new Set(
        values
          .filter(value => typeof value === "string")
          .map(value => value.trim().normalize("NFC").replace(/\s+/g, " "))
          .filter(value => value && value.length <= 100),
      ),
    ].sort((a, b) => b.length - a.length);
    if (next.join("\n").toLowerCase() === terms.join("\n").toLowerCase()) return;
    terms = next;
    refreshHighlights();
    for (const button of [
      ...hoverTip.querySelectorAll(".saved-word-button"),
      ...bubble.querySelectorAll(".saved-word-button"),
    ]) {
      updateSavedButton(button, button.dataset.word || "");
    }
  }

  function siteAllowed() {
    const domain = globalThis.location?.hostname?.toLowerCase() || "";
    return domainAllowed(domain, siteMode, siteRules);
  }

  function wordsOnPage() {
    const text = document.body?.innerText || document.body?.textContent || "";
    return matchingWordsOnPage(terms, text);
  }

  function discoverCandidates() {
    if (!newWordsEnabled || sourceLanguage !== "en" || !document.body) return [];
    const common = new Set(
      "about after again already also always another because before being between could different during enough every first found from going great having however important inside itself learning little making maybe might never other people really right should simple something through together under until using watch where which while without would your their there these those sentence language translation website browser selected words known saved".split(
        " ",
      ),
    );
    const seen = new Set([...terms, ...knownWords].map(word => word.toLocaleLowerCase()));
    const found = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let scanned = 0;
    while (walker.nextNode() && scanned < 350 && found.size < 40) {
      const node = walker.currentNode;
      if (
        node.parentElement?.closest(
          "script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],mark,[data-trancy-highlight],[data-lingora-new-word]",
        )
      ) {
        continue;
      }
      scanned++;
      for (const token of (node.nodeValue || "").match(/[a-zA-Z]{8,}/g) || []) {
        const word = token.toLowerCase();
        if (!common.has(word) && !seen.has(word)) found.add(word);
        if (found.size >= 40) break;
      }
    }
    return [...found];
  }

  function refreshHighlights() {
    hideHoverTip();
    for (const mark of document.querySelectorAll(
      "mark[data-trancy-highlight],mark[data-lingora-new-word]",
    )) {
      mark.replaceWith(document.createTextNode(mark.textContent || ""));
    }
    candidateTerms = siteAllowed() ? discoverCandidates() : [];
    if (siteAllowed() && terms.length) highlightTree(document.body, terms, "saved");
    if (candidateTerms.length) highlightTree(document.body, candidateTerms, "new");
  }

  function highlightTree(root, vocabulary, kind) {
    if (!root || root === host || !vocabulary.length || !siteAllowed()) return;
    const matchingTerms = matchingWordsOnPage(vocabulary, root.nodeValue || root.textContent || "");
    if (!matchingTerms.length) return;
    const nodes = [];
    if (root.nodeType === Node.TEXT_NODE) nodes.push(root);
    else if (root.nodeType === Node.ELEMENT_NODE || root.nodeType === Node.DOCUMENT_NODE) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) nodes.push(walker.currentNode);
    }
    const alternatives = matchingTerms.sort((a, b) => b.length - a.length).map(term =>
      CJK_CHAR.test(term) ? escapeRegExp(term) : `(?<![\\p{L}\\p{M}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{M}\\p{N}_])`,
    ).join("|");
    const matcher = new RegExp(alternatives, "giu");
    for (const node of nodes) {
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest(
          "script,style,noscript,textarea,input,select,option,button,[contenteditable='true'],[data-trancy-highlight],[data-lingora-new-word]",
        )
      ) {
        continue;
      }
      const value = node.nodeValue || "";
      matcher.lastIndex = 0;
      const matches = [];
      let match;
      while ((match = matcher.exec(value)) !== null) {
        matches.push({ index: match.index, word: match[0] });
      }
      if (!matches.length) continue;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      for (const item of matches) {
        const start = item.index,
          end = start + item.word.length;
        if (start > cursor) fragment.append(document.createTextNode(value.slice(cursor, start)));
        const mark = document.createElement("mark");
        if (kind === "saved") mark.dataset.trancyHighlight = "true";
        else mark.dataset.lingoraNewWord = "true";
        mark.dataset.style = highlightStyle;
        mark.style.setProperty(
          "--lingora-highlight-color",
          normalizeHighlightColor(highlightColor),
        );
        if (kind === "new") mark.title = "Suggested word · click to look up";
        mark.textContent = value.slice(start, end);
        fragment.append(mark);
        cursor = end;
      }
      if (cursor < value.length) fragment.append(document.createTextNode(value.slice(cursor)));
      node.replaceWith(fragment);
    }
  }

  function lookupSelection() {
    if (suppressSelection) {
      suppressSelection = false;
      return;
    }
    const selection = window.getSelection();
    const text =
      selection
        ?.toString()
        .trim()
        .normalize("NFC")
        .replace(/\s+/g, " ") || "";
    if (!text || text.length > 1000 || !selection.rangeCount) {
      if (!text) closeBubble();
      return;
    }
    const range = selection.getRangeAt(0);
    if (
      selection.anchorNode?.parentElement?.closest(
        "input,textarea,select,[contenteditable='true']",
      )
    ) {
      return;
    }
    const contextElement =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
    const contextRoot =
      contextElement?.closest("p,li,blockquote,td,th,h1,h2,h3,h4,article,section") ||
      contextElement;
    const context = (contextRoot?.innerText || contextRoot?.textContent || text)
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 2000);
    hideHoverTip();
    const rect = range.getBoundingClientRect();
    const word = selectedWordToken(text);
    if (autoTranslateSelection && !word) showBubble(text, context, rect);
    else showSelectionTrigger(word || text, context, rect);
  }

  function showSelectionTrigger(text, context, rect) {
    requestId++;
    bubble.classList.remove("open");
    pendingSelection = { text, context, rect };
    const left = Math.max(8, Math.min(innerWidth - 44, rect.right + 6));
    const top = Math.max(8, rect.top - 42);
    selectionButton.style.left = left + "px";
    selectionButton.style.top = top + "px";
    selectionButton.classList.add("open");
  }

  function showSavedWordTranslation(event) {
    if (!savedWordHoverTranslation || hoverTip.classList.contains("word-detail-open")) return;
    const mark = event.target?.closest?.("mark[data-trancy-highlight]");
    if (!mark || mark === hoveredMark) return;
    hoveredMark = mark;
    const request = ++hoverRequestId;
    const word = (mark.textContent || "").trim();
    const context = markContext(mark);
    const rect = mark.getBoundingClientRect();
    const left = Math.max(
      12,
      Math.min(innerWidth - Math.min(380, innerWidth - 24) - 12, rect.left),
    );
    const below = rect.bottom + 7;
    const estimatedHeight = Math.min(250, innerHeight * 0.7);
    const top =
      below + estimatedHeight < innerHeight - 12
        ? below
        : Math.max(12, rect.top - estimatedHeight - 8);
    hoverTip.style.left = left + "px";
    hoverTip.style.top = top + "px";
    hoverTip.classList.add("open");
    renderWordCard(hoverTip, word, context, null, "Translating…", false);

    const key =
      sourceLanguage +
      ":" +
      targetLanguage +
      ":" +
      translationEngine +
      ":" +
      word.toLocaleLowerCase();
    if (hoverCache.has(key)) {
      renderWordCard(hoverTip, word, context, hoverCache.get(key), "", false);
      return;
    }
    sendRuntimeMessage(
      {
        type: "translate-selection",
        text: word,
        sourceLanguage,
        language: targetLanguage,
        engine: translationEngine,
      },
      response => {
        if (request !== hoverRequestId || hoveredMark !== mark || !savedWordHoverTranslation) {
          return;
        }
        if (
          response?.error ||
          (!response?.translation && !response?.definitions?.length && !response?.phonetic)
        ) {
          renderWordCard(hoverTip, word, context, null, "Translation unavailable", false);
          return;
        }
        if (hoverCache.size >= 300) hoverCache.delete(hoverCache.keys().next().value);
        hoverCache.set(key, response);
        renderWordCard(hoverTip, word, context, response, "", false);
      },
    );
  }

  function markContext(mark) {
    const block =
      mark.parentElement?.closest?.("p,li,blockquote,td,th,h1,h2,h3,h4") || mark.parentElement;
    return (block?.innerText || block?.textContent || mark.textContent || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 2000);
  }

  function wordIcon(name) {
    const paths = {
      known: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/>',
      "known-active":
        '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m8 12 2.5 2.5L16 9"/>',
      heart:
        '<path d="M20.2 8.1c0 4.5-8.2 10.2-8.2 10.2S3.8 12.6 3.8 8.1a4.2 4.2 0 0 1 8.2-1.2 4.2 4.2 0 0 1 8.2 1.2Z"/>',
      close: '<path d="M6 6 18 18M18 6 6 18"/>',
      speaker:
        '<path d="M4 9v6h4l5 4V5L8 9H4ZM17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
      history: '<path d="M4 11a8 8 0 1 1 2.4 5.7M4 5v6h6M12 7v5l3 2"/>',
      back: '<path d="m14 5-7 7 7 7M7 12h13"/>',
      arrow: '<path d="m9 5 7 7-7 7"/>',
    };
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name]}</svg>`;
  }

  function renderWordCard(
    container,
    word,
    context,
    result,
    error = "",
    recordLookup = false,
    detail = false,
  ) {
    const header = document.createElement("div");
    header.className = "hover-header";
    if (detail) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "word-back";
      back.innerHTML = wordIcon("back");
      back.title = "Quay lại";
      back.setAttribute("aria-label", "Quay lại card ngắn");
      back.addEventListener("click", () => renderWordCard(container, word, context, result));
      header.append(back);
    }
    const label = document.createElement("strong");
    label.className = "hover-word";
    label.textContent = detail ? "Chi tiết từ" : word;
    const actions = document.createElement("div");
    actions.className = "hover-actions";
    const known = makeKnownButton(word);
    const saved = makeSavedButton(word, context);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.innerHTML = wordIcon("close");
    close.setAttribute("aria-label", "Close lookup");
    close.addEventListener("click", container === hoverTip ? hideHoverTip : closeBubble);
    actions.append(known, saved, close);
    header.append(label, actions);
    container.replaceChildren(header);
    if (detail) {
      const heading = document.createElement("h2");
      heading.className = "word-detail-heading";
      heading.textContent = word;
      container.append(heading);
    }

    if (result?.phonetic || Object.keys(result?.pronunciations || {}).length) {
      renderPronunciation(word, result, container);
    }
    if (result?.translation) {
      const row = document.createElement("div");
      row.className = "translation-row";
      const language = document.createElement("span");
      language.className = "translation-label";
      language.textContent = targetLanguage.toUpperCase();
      const translation = document.createElement("p");
      translation.className = "hover-translation";
      translation.textContent = result.translation;
      row.append(language, translation);
      container.append(row);
    } else if (error) {
      const message = document.createElement("p");
      message.className = "hover-error";
      message.textContent = error;
      container.append(message);
    }
    const definitions = result?.definitions || [];
    const hasContext = Boolean(
      context && context.toLocaleLowerCase() !== word.toLocaleLowerCase(),
    );
    if (detail) {
      if (result?.lemma || (result?.synonyms && result.synonyms.length)) {
        const morphRow = document.createElement("div");
        morphRow.className = "word-morphology";
        if (result.lemma && result.lemma.toLocaleLowerCase() !== word.toLocaleLowerCase()) {
          const lemmaTag = document.createElement("span");
          lemmaTag.className = "morph-tag";
          lemmaTag.textContent = `Gốc từ: ${result.lemma}`;
          morphRow.append(lemmaTag);
        }
        for (const syn of (result.synonyms || []).slice(0, 3)) {
          const synTag = document.createElement("span");
          synTag.className = "morph-tag";
          synTag.textContent = `≈ ${syn}`;
          morphRow.append(synTag);
        }
        if (morphRow.children.length) container.append(morphRow);
      }

      const sectionTitle = document.createElement("h3");
      sectionTitle.className = "word-detail-section-title";
      sectionTitle.textContent = "Định nghĩa tiếng Anh";
      container.append(sectionTitle);
      if (!definitions.length) {
        const empty = document.createElement("p");
        empty.className = "word-detail-empty";
        empty.textContent = "Chưa có định nghĩa từ điển cho từ này.";
        container.append(empty);
      }
      for (const definition of definitions) {
        const sense = document.createElement("div");
        sense.className = "hover-sense";
        const part = document.createElement("span");
        part.className = "hover-pos";
        part.textContent = abbreviatePartOfSpeech(definition.partOfSpeech);
        const meaning = document.createElement("span");
        meaning.textContent = definition.definition;
        meaning.className = "hover-definition";
        sense.append(part, meaning);
        container.append(sense);
        if (definition.example) {
          const example = document.createElement("p");
          example.className = "word-detail-example";
          example.textContent = `“${definition.example}”`;
          container.append(example);
        }
      }
      if (definitions.length) {
        const source = document.createElement("small");
        source.className = "hover-source";
        source.textContent = "Definitions · Free Dictionary API";
        container.append(source);
      }
      if (hasContext) {
        const sentence = document.createElement("p");
        sentence.className = "word-context";
        sentence.textContent = `“${
          context.length > 500 ? context.slice(0, 500).trimEnd() + "…" : context
        }”`;
        container.append(sentence);
      }
    }
    const footer = document.createElement("div");
    footer.className = "lookup-footer";
    const queryCount = document.createElement("span");
    queryCount.className = "query-count";
    const countIcon = document.createElement("span");
    countIcon.innerHTML = wordIcon("history");
    const countValue = document.createElement("span");
    countValue.textContent = "…";
    queryCount.append(countIcon, countValue);
    queryCount.title = "Số lần truy vấn";
    queryCount.setAttribute("aria-label", "Số lần truy vấn");
    footer.append(queryCount);
    if (error && error !== "Translating…") {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "word-retry";
      retry.textContent = "↻ Try again";
      retry.addEventListener("click", () => {
        renderWordCard(container, word, context, null, "Translating…", false);
        if (container === bubble) {
          translateSelection(word, context, null);
          return;
        }
        const request = ++hoverRequestId;
        sendRuntimeMessage(
          {
            type: "translate-selection",
            text: word,
            sourceLanguage,
            language: targetLanguage,
            engine: translationEngine,
          },
          response => {
            if (request !== hoverRequestId || !hoverTip.classList.contains("open")) return;
            renderWordCard(
              hoverTip,
              word,
              context,
              response?.error ? null : response,
              response?.error || "",
              false,
            );
          },
        );
      });
      footer.append(retry);
    }
    if (result && !detail) {
      const openDetail = document.createElement("button");
      openDetail.type = "button";
      openDetail.className = "word-detail-button";
      openDetail.innerHTML = `Chi tiết ${wordIcon("arrow")}`;
      openDetail.setAttribute("aria-label", `Xem chi tiết từ ${word}`);
      openDetail.addEventListener("click", () =>
        renderWordCard(container, word, context, result, "", false, true),
      );
      footer.append(openDetail);
    }
    container.append(footer);
    setWordDetailMode(container, detail);
    if (result) {
      sendRuntimeMessage(
        { type: recordLookup ? "record-word-lookup" : "get-word-lookup-count", word },
        response => {
          if (!response?.error && Number.isInteger(response?.count)) {
            countValue.textContent = String(response.count);
          }
        },
      );
    }
  }

  function setWordDetailMode(container, detail) {
    if (detail) {
      if (!container.classList.contains("word-detail-open")) {
        container.dataset.compactLeft = container.style.left || "";
        container.dataset.compactTop = container.style.top || "";
      }
      container.classList.add("word-detail-open");
      const width = Math.min(500, innerWidth - 24);
      container.style.left =
        Math.max(
          12,
          Math.min(innerWidth - width - 12, Number.parseFloat(container.style.left) || 12),
        ) + "px";
      const height =
        container.getBoundingClientRect?.().height || Math.min(600, innerHeight * 0.85);
      container.style.top =
        Math.max(
          12,
          Math.min(innerHeight - height - 12, Number.parseFloat(container.style.top) || 12),
        ) + "px";
    } else if (container.classList.contains("word-detail-open")) {
      container.classList.remove("word-detail-open");
      container.style.left = container.dataset.compactLeft || "";
      container.style.top = container.dataset.compactTop || "";
      delete container.dataset.compactLeft;
      delete container.dataset.compactTop;
    }
  }

  function abbreviatePartOfSpeech(value) {
    return (
      {
        noun: "n.",
        verb: "v.",
        adjective: "adj.",
        adverb: "adv.",
        pronoun: "pron.",
        preposition: "prep.",
        conjunction: "conj.",
        interjection: "int.",
      }[value] ||
      value ||
      "word"
    );
  }

  function renderPronunciation(word, result, parent) {
    const available = ["US", "UK"].filter(
      accent =>
        result.pronunciations?.[accent] &&
        (result.pronunciations[accent].phonetic || result.pronunciations[accent].audio),
    );
    const row = document.createElement("div");
    row.className = "pronunciation";
    const accent = document.createElement(available.length > 1 ? "button" : "span");
    accent.className = "accent-chip" + (available.length > 1 ? "" : " static");
    accent.type = "button";
    accent.title = available.length > 1 ? "Switch pronunciation accent" : "Pronunciation accent";
    const phonetic = document.createElement("span");
    const speak = document.createElement("button");
    speak.type = "button";
    speak.innerHTML = wordIcon("speaker");
    speak.title = "Play pronunciation";
    speak.setAttribute("aria-label", "Play pronunciation");
    let currentAccent = "";
    let currentPronunciation = null;
    const update = () => {
      currentAccent = available.includes(pronunciationAccent)
        ? pronunciationAccent
        : available[0] || "";
      currentPronunciation = result.pronunciations?.[currentAccent] || null;
      accent.textContent = currentAccent;
      accent.hidden = !currentAccent;
      phonetic.textContent =
        "/" + (currentPronunciation?.phonetic || result.phonetic || "") + "/";
      speak.dataset.accent = currentAccent;
      speak.dataset.audio = currentPronunciation?.audio || "";
    };
    if (available.length > 1) {
      accent.addEventListener("click", () => {
        pronunciationAccent = currentAccent === "US" ? "UK" : "US";
        try {
          const pending = globalThis.chrome?.storage?.sync?.set({ pronunciationAccent });
          pending?.catch?.(() => {});
          sendRuntimeMessage({ type: "sync-preferences", patch: { pronunciationAccent } });
        } catch {}
        update();
      });
    }
    speak.addEventListener("click", () =>
      speakWord(word, speak.dataset.accent, speak.dataset.audio),
    );
    update();
    row.append(accent, phonetic, speak);
    parent.append(row);
  }

  function speakWord(word, accent = pronunciationAccent, audioUrl = "") {
    if (audioUrl && typeof Audio === "function") {
      try {
        const audio = new Audio(audioUrl);
        const playback = audio.play();
        if (playback?.catch) playback.catch(() => speakWithBrowserVoice(word, accent));
        return;
      } catch {}
    }
    speakWithBrowserVoice(word, accent);
  }

  function speakWithBrowserVoice(word, accent) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang =
      sourceLanguage === "en" ? (accent === "UK" ? "en-GB" : "en-US") : sourceLanguage;
    window.speechSynthesis.speak(utterance);
  }

  function makeKnownButton(word) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "known-status";
    button.addEventListener("click", () => toggleKnownWord(word));
    updateKnownButton(button, word);
    return button;
  }

  function updateKnownButton(button, word) {
    const known = knownWords.has(word.toLocaleLowerCase());
    button.dataset.word = word.toLocaleLowerCase();
    button.classList.toggle("active", known);
    button.innerHTML = wordIcon(known ? "known-active" : "known");
    button.title = known ? "Đã biết" : "Đánh dấu là đã biết";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(known));
  }

  function makeSavedButton(word, context) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "saved-word-button";
    button.addEventListener("click", () => toggleSavedWord(word, context, button));
    updateSavedButton(button, word);
    return button;
  }

  function updateSavedButton(button, word) {
    const saved = terms.some(term => term.toLocaleLowerCase() === word.toLocaleLowerCase());
    button.dataset.word = word.toLocaleLowerCase();
    button.classList.toggle("active", saved);
    button.innerHTML = wordIcon("heart");
    button.title = saved ? "Xóa từ" : "Lưu từ";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(saved));
  }

  function toggleKnownWord(word) {
    const key = word.toLocaleLowerCase();
    if (knownWords.has(key)) knownWords.delete(key);
    else knownWords.add(key);
    const next = [...knownWords].slice(-500);
    knownWords = new Set(next);
    try {
      const pending = globalThis.chrome?.storage?.sync?.set({ knownWords: next });
      pending?.catch?.(() => {});
      sendRuntimeMessage({ type: "sync-preferences", patch: { knownWords: next } });
    } catch {}
    for (const button of [
      ...hoverTip.querySelectorAll(".known-status"),
      ...bubble.querySelectorAll(".known-status"),
    ]) {
      if (button.dataset.word === key) updateKnownButton(button, word);
    }
  }

  function toggleSavedWord(word, context, button) {
    const saved = terms.some(term => term.toLocaleLowerCase() === word.toLocaleLowerCase());
    button.disabled = true;
    const message = saved
      ? { type: "delete-word", word }
      : { type: "save-word", item: { word, context, deck: activeDeck, sourceLanguage, targetLanguage } };
    sendRuntimeMessage(message, response => {
      if (response?.error) {
        button.disabled = false;
        button.title = response.error;
        button.setAttribute("aria-label", response.error);
        return;
      }
      const next = saved
        ? terms.filter(term => term.toLocaleLowerCase() !== word.toLocaleLowerCase())
        : [...terms, word];
      setTerms(next);
      updateSavedButton(button, word);
      button.disabled = false;
    });
  }

  function hideSavedWordTranslation(event) {
    if (hoverTip.classList.contains("word-detail-open")) return;
    if (!hoveredMark) return;
    const mark = event.target?.closest?.("mark[data-trancy-highlight]");
    if (mark && mark !== hoveredMark) return;
    if (mark && event.relatedTarget && mark.contains(event.relatedTarget)) return;
    const current = hoveredMark;
    setTimeout(() => {
      if (
        hoveredMark === current &&
        !hoverTipHovered &&
        !hoverTip.classList.contains("word-detail-open")
      ) {
        hideHoverTip();
      }
    }, 80);
  }

  function hideHoverTip() {
    hoverTipHovered = false;
    hoveredMark = null;
    hoverRequestId++;
    hoverTip.classList.remove("open");
    hoverTip.classList.remove("word-detail-open");
  }

  function showBubble(text, context, rect, translateImmediately = false) {
    requestId++;
    pendingSelection = null;
    hideHoverTip();
    selectionButton.classList.remove("open");
    bubble.replaceChildren();
    bubble.classList.remove("word-detail-open");
    const sentenceCard = usesSentenceCard(text);
    const shouldTranslate = autoTranslateSelection || translateImmediately;
    bubble.classList.toggle("word-card", !sentenceCard);
    bubble.classList.toggle("long", sentenceCard);
    bubble.classList.add("open");
    const width = sentenceCard
      ? Math.min(680, innerWidth - 24)
      : Math.min(380, innerWidth - 24);
    bubble.style.left =
      Math.max(12, Math.min(innerWidth - width - 12, rect.left + rect.width / 2 - width / 2)) +
      "px";
    const popupHeight = sentenceCard
      ? Math.min(560, innerHeight * 0.8)
      : Math.min(250, innerHeight * 0.7);
    const below = rect.bottom + 10;
    bubble.style.top =
      (below + popupHeight < innerHeight - 12
        ? below
        : Math.max(12, rect.top - popupHeight - 10)) + "px";
    if (!sentenceCard) {
      renderWordCard(
        bubble,
        text,
        context,
        null,
        shouldTranslate ? "Translating…" : "Click to translate.",
        false,
      );
      if (shouldTranslate) translateSelection(text, context, null);
      return;
    }
    const head = document.createElement("div");
    head.className = "long-head";
    const brand = document.createElement("div");
    brand.className = "long-brand";
    brand.title = "Drag to move this card";
    const mark = document.createElement("img");
    mark.className = "long-mark";
    mark.alt = "";
    if (lingoraIconUrl) mark.src = lingoraIconUrl;
    brand.append(mark, document.createTextNode("Lingora"));
    const dragHint = document.createElement("span");
    dragHint.className = "drag-hint";
    dragHint.textContent = "Drag to move";
    brand.append(dragHint);
    const tools = document.createElement("div");
    tools.className = "long-tools";
    const translate = makeLongTool("Translate selected text", "lingora", () =>
      translateSelection(text, context, status),
    );
    const speak = makeLongTool("Read selected text", "◖", () =>
      speakText(text, sourceLanguage),
    );
    const copy = makeLongTool("Copy translation", "▤", () => {
      const translated = bubble.querySelector(".long-translation")?.textContent;
      if (!translated) return;
      const result = navigator.clipboard?.writeText(translated);
      result
        ?.then?.(() => {
          const copyStatus = bubble.querySelector(".long-status");
          if (copyStatus) copyStatus.textContent = "Translation copied.";
        })
        .catch?.(() => {
          const copyStatus = bubble.querySelector(".long-status");
          if (copyStatus) copyStatus.textContent = "Copy failed. Check clipboard permissions.";
        });
    });
    const close = makeLongTool("Close translation", "×", closeBubble);
    tools.append(translate, speak, copy, close);
    head.append(brand, tools);
    bubble.append(head);
    const content = document.createElement("div");
    content.className = "long-content";
    const source = document.createElement("p");
    source.className = "long-source";
    source.textContent = text;
    const status = document.createElement("p");
    status.className = "long-status";
    status.textContent = shouldTranslate
      ? "Translating…"
      : "Use the translate button above.";
    content.append(source, status);
    bubble.append(content);
    if (shouldTranslate) translateSelection(text, context, status);
  }

  function translateSelection(text, context, status) {
    const currentRequest = ++requestId;
    if (status) status.textContent = "Translating selection…";
    sendRuntimeMessage(
      {
        type: "translate-selection",
        text,
        context,
        sourceLanguage,
        language: targetLanguage,
        engine: translationEngine,
      },
      response => {
        if (currentRequest !== requestId || !bubble.classList.contains("open")) return;
        if (response?.error) {
          if (isSingleWord(text)) {
            renderWordCard(bubble, text, context, null, response.error, false);
          } else if (status) {
            status.textContent =
              response?.error || "Translation unavailable. Check your connection and try again.";
          }
          return;
        }
        if (usesSentenceCard(text)) renderLongTranslation(resultWithDefaults(response, text), context);
        else renderWordCard(bubble, text, context, response || {}, "", true);
      },
    );
  }

  function resultWithDefaults(response, text) {
    return {
      ...(response || {}),
      sourceText: text,
    };
  }

  function usesSentenceCard(text) {
    return !isSingleWord(text);
  }

  function isSingleWord(text) {
    return selectedWordToken(text) !== null;
  }

  function selectedWordToken(text) {
    const matches = [...text.matchAll(/[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*/gu)];
    if (matches.length !== 1) return null;
    const match = matches[0];
    const index = match.index ?? 0;
    const before = text.slice(0, index);
    const after = text.slice(index + match[0].length);
    if (!/^[\s\p{P}]*$/u.test(before) || !/^[\s\p{P}]*$/u.test(after)) return null;
    return match[0];
  }

  function makeLongTool(label, icon, onClick) {
    const button = document.createElement("button");
    button.className = icon === "lingora" ? "long-tool translate-tool" : "long-tool";
    button.type = "button";
    if (icon === "lingora") button.append(createLingoraIcon("translate-icon"));
    else button.textContent = icon;
    button.title = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", onClick);
    return button;
  }

  function createLingoraIcon(className) {
    const icon = document.createElement("img");
    icon.className = className;
    icon.alt = "";
    if (lingoraIconUrl) icon.src = lingoraIconUrl;
    return icon;
  }

  function createSentenceSaveButton(sourceText, translatedText) {
    const action = document.createElement("div");
    action.className = "sentence-save-action";
    const button = document.createElement("button");
    button.className = "sentence-save";
    button.type = "button";
    button.textContent = "Save sentence";
    button.setAttribute("aria-label", "Save sentence to Learning Center");
    const feedback = document.createElement("span");
    feedback.className = "sentence-save-feedback";
    feedback.setAttribute("role", "status");
    button.addEventListener("click", () => {
      button.disabled = true;
      button.textContent = "Saving…";
      feedback.textContent = "";
      sendRuntimeMessage(
        {
          type: "save-selection-sentence",
          sourceText,
          translatedText,
          sourceLanguage,
          targetLanguage,
        },
        response => {
          if (response?.error) {
            button.disabled = false;
            button.textContent = "Try again";
            button.title = response.error;
            feedback.textContent = response.error;
            return;
          }
          if (response?.pending) {
            button.textContent = "Saved locally";
            button.setAttribute("aria-label", "Sentence saved locally and waiting to sync");
            feedback.textContent = "Will sync after sign in or when online.";
          } else {
            button.textContent = "Saved sentence";
            button.setAttribute("aria-label", "Sentence saved to Learning Center");
          }
        },
      );
    });
    action.append(button, feedback);
    return action;
  }

  function canSaveSentence(sourceText, translatedText) {
    return typeof sourceText === "string" && sourceText.trim().length > 0 && sourceText.trim().length <= 2000 &&
      typeof translatedText === "string" && translatedText.trim().length > 0 && translatedText.trim().length <= 2000;
  }

  function renderLongTranslation(result, context = "") {
    const content = bubble.querySelector(".long-content");
    if (!content) return;
    const source = content.querySelector(".long-source");
    const translation = document.createElement("p");
    translation.className = "long-translation";
    translation.textContent =
      result.translation || "Translation unavailable. Check your connection and try again.";
    content.replaceChildren(source, translation);
    if (!result.translation) {
      translation.className = "long-status";
      translation.setAttribute("role", "status");
      return;
    }

    const metaBar = document.createElement("div");
    metaBar.className = "long-meta-bar";
    const engineBadge = document.createElement("span");
    engineBadge.className = "engine-pill";
    engineBadge.textContent = String(result.engine || translationEngine).toUpperCase();
    metaBar.append(engineBadge);

    if (result.analysis && Array.isArray(result.analysis.keyTerms) && result.analysis.keyTerms.length) {
      const levelInfo = document.createElement("span");
      levelInfo.textContent = `${result.analysis.wordCount || 0} words · Level ${result.analysis.estimatedLevel || "B1-B2"}`;
      metaBar.append(levelInfo);
      content.append(metaBar);

      const analysisBox = document.createElement("div");
      analysisBox.className = "analysis-box";
      const analysisHead = document.createElement("div");
      analysisHead.className = "analysis-head";
      analysisHead.textContent = "Key Vocabulary (Click to save)";
      const chipWrap = document.createElement("div");
      chipWrap.className = "term-chips";
      for (const item of result.analysis.keyTerms) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "term-chip";
        chip.textContent = `+ ${item.word} (${item.role || "term"})`;
        chip.addEventListener("click", () => {
          chip.disabled = true;
          sendRuntimeMessage(
            {
              type: "save-word",
              item: {
                word: item.word,
                lemma: item.lemma,
                partOfSpeech: item.role,
                context: context || result.sourceText || "",
                deck: activeDeck,
                sourceLanguage,
                targetLanguage,
              },
            },
            res => {
              if (!res?.error) {
                chip.textContent = `✓ ${item.word}`;
                setTerms([...terms, item.word]);
              } else {
                chip.disabled = false;
              }
            },
          );
        });
        chipWrap.append(chip);
      }
      analysisBox.append(analysisHead, chipWrap);
      content.append(analysisBox);
    } else {
      content.append(metaBar);
    }
    const sourceText = result.sourceText || source?.textContent || "";
    if (canSaveSentence(sourceText, result.translation)) {
      const saveRow = document.createElement("div");
      saveRow.className = "sentence-save-row";
      saveRow.append(createSentenceSaveButton(sourceText, result.translation));
      content.append(saveRow);
    }
  }

  function speakText(text, language) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language === "en" ? "en-US" : language;
    window.speechSynthesis.speak(utterance);
  }

  function closeBubble() {
    requestId++;
    pendingSelection = null;
    bubble.classList.remove("open");
    selectionButton.classList.remove("open");
    hideHoverTip();
  }
}
