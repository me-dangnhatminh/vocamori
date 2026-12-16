import {
  evaluateDictationAttempt,
  evaluateShadowingAttempt,
  segmentCaptionTokens,
  DEFAULT_PREFERENCES,
  SUBTITLE_SPEED_OPTIONS,
  resolveUiLanguage,
  t,
  translateFixedUi,
  type CapturedCaption,
  type SubtitleFontSize,
  type SubtitleLanguageMode,
} from '@lingora/shared';
import { onStorageChanged } from '../../platform/storage';
import {
  changedPreferences,
  readPreferencesWithCallback,
  saveContentPreferences,
} from '../../features/preferences/client';
import { sendRuntimeMessageWithCallback as sendMessage } from '../../platform/messaging';
import { layoutPlayerOverlay, mainWatchPlayer, watchVideoId } from './player';
import { YOUTUBE_OVERLAY_STYLES } from './overlay-styles';

const SPEEDS: readonly number[] = SUBTITLE_SPEED_OPTIONS;
const SUBTITLE_MODE_CYCLE: readonly SubtitleLanguageMode[] = ['bilingual', 'original', 'target', 'blur'];

interface HistoryCue {
  source: string;
  translation: string;
  time: number;
  translationError?: boolean;
}

function setClassFlag(el: any, className: any, active: any) {
  if (!el || !el.classList) return;
  if (active) el.classList.add(className);
  else el.classList.remove(className);
}

export function startYoutubeContent(onDispose?: (cleanup: () => void) => void) {
  if (window.top !== window) return;

  let disposed = false;
  const documentEvents = new AbortController();
  const eventOptions = { signal: documentEvents.signal };
  let observer: MutationObserver | null = null;

  let {
    enabled,
    sourceLanguage,
    targetLanguage,
    subtitleSecondaryLanguage: secondaryLanguage,
    captionEngine,
    subtitleMode,
    subtitleSpeed,
    autoPauseSubtitle,
  } = DEFAULT_PREFERENCES;
  let uiLanguage = resolveUiLanguage(undefined, typeof navigator === 'undefined' ? 'en' : navigator.language);
  const ui = (text: string) => translateFixedUi(text, uiLanguage);
  let loopSubtitle = false;
  let activeDrawerTab: 'none' | 'shadowing' | 'dictation' | 'transcript' = 'none';
  let practiceCue: Pick<HistoryCue, 'source' | 'time'> | null = null;
  let useCurrentCaptionButton: HTMLButtonElement | null = null;
  let lastSource = '';
  let lastTranslation = '';
  let lastTranslationError = false;
  let lastSecondaryTranslation = '';
  let requestId = 0;
  let scanScheduled = false;
  let currentCueStart = 0;
  const cueHistory: HistoryCue[] = [];
  const capturedCues: CapturedCaption[] = [];
  let captureKey = '';
  let captureTruncated = false;
  let capturedCharacters = 0;
  let activePlayer: HTMLElement | null = null;
  let activeVideo: HTMLVideoElement | null = null;
  let activeVideoId = '';
  let playerGeneration = 0;
  let layoutObserver: ResizeObserver | null = null;
  let playerEventController: AbortController | null = null;
  let pipListenerVideo: HTMLVideoElement | null = null;
  let navigationPending = false;
  let layoutScheduled = false;

  const currentVideoId = () => watchVideoId(location.href);

  function resetCaptureIfNeeded() {
    const key = `${currentVideoId()}:${sourceLanguage}`;
    if (captureKey === key) return;
    captureKey = key;
    capturedCues.length = 0;
    cueHistory.length = 0;
    capturedCharacters = 0;
    captureTruncated = false;
    lastSource = '';
    lastTranslation = '';
    lastTranslationError = false;
    lastSecondaryTranslation = '';
    resetDrawer();
    applySubtitleMode();
    requestId++;
  }

  const host = document.createElement('div');
  host.id = 'lingora-extension-root';
  host.lang = uiLanguage;
  host.style.cssText =
    'all:initial;position:absolute;inset:0;z-index:2147483646;pointer-events:none;display:none;' +
    'flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;' +
    'padding:8px 8px var(--lingora-bottom-clearance,8px);box-sizing:border-box;overflow:visible';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = YOUTUBE_OVERLAY_STYLES;

  // IMPORTANT: box MUST remain shadow.children[1] with exactly 2 children (original, translated)
  const box = document.createElement('div');
  box.className = 'caption off';
  const original = document.createElement('div');
  original.className = 'original';
  const translated = document.createElement('div');
  translated.className = 'translation';
  box.append(original, translated);

  function applyFontSize(size: SubtitleFontSize) {
    const sizes = { sm: [15, 13], md: [19, 16], lg: [24, 20] } as const;
    const selected = sizes[size];
    box.style.fontSize = `${selected[0]}px`;
    translated.style.fontSize = `${selected[1]}px`;
  }

  // Deep Learning HUD & Practice/Transcript Drawer (appended after box on shadow root)
  const hud = document.createElement('div');
  hud.className = 'hud off';

  const drawer = document.createElement('aside');
  drawer.className = 'drawer off';
  drawer.id = 'lingora-caption-drawer';
  drawer.classList.add('off');
  const historyButtons = new WeakMap<Element, HistoryCue>();

  function getVideoElement() {
    return activePlayer && activeVideo && activePlayer.contains(activeVideo) ? activeVideo : null;
  }

  function setNativeCaptionsHidden(hidden: boolean) {
    if (!activePlayer) return;
    if (activePlayer.classList.contains('lingora-captions-active') !== hidden) {
      setClassFlag(activePlayer, 'lingora-captions-active', hidden);
    }
  }

  function detachActivePlayer() {
    playerGeneration++;
    requestId++;
    lastSource = '';
    lastTranslation = '';
    lastTranslationError = false;
    lastSecondaryTranslation = '';
    saveSentenceError = '';
    btnSaveSentence.textContent = ui('☆ Save line');
    btnSaveSentence.title = ui('Save this caption to Sentences');
    resetDrawer();
    setNativeCaptionsHidden(false);
    layoutObserver?.disconnect();
    layoutObserver = null;
    playerEventController?.abort();
    playerEventController = null;
    host.remove?.();
    activePlayer = null;
    activeVideo = null;
    activeVideoId = '';
  }

  function setHostVisible(visible: boolean) {
    host.style.display = visible ? 'flex' : 'none';
    if (!visible) setNativeCaptionsHidden(false);
  }

  function updateOverlayLayout(): boolean {
    if (!activePlayer || !activeVideo || host.parentElement !== activePlayer) {
      setNativeCaptionsHidden(false);
      return false;
    }
    host.style.display = 'flex';
    if (!layoutPlayerOverlay(activePlayer, { host, box, hud, drawer })) {
      setHostVisible(false);
      return false;
    }
    setNativeCaptionsHidden(!box.classList.contains('off'));
    return true;
  }

  function scheduleLayout() {
    if (disposed || layoutScheduled) return;
    layoutScheduled = true;
    requestAnimationFrame(() => {
      layoutScheduled = false;
      if (!disposed) updateOverlayLayout();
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
    lastSource = '';
    host.style.display = 'flex';
    player.append(host);
    playerEventController = new AbortController();
    const listenerOptions = { passive: true, signal: playerEventController.signal };
    player.addEventListener('mousemove', scheduleLayout, listenerOptions);
    player.addEventListener('pointermove', scheduleLayout, listenerOptions);
    player.addEventListener('mouseenter', scheduleLayout, listenerOptions);
    if (pipListenerVideo !== video) {
      pipListenerVideo?.removeEventListener?.('enterpictureinpicture', scheduleScan);
      pipListenerVideo?.removeEventListener?.('leavepictureinpicture', scheduleScan);
      pipListenerVideo = video;
      video.addEventListener('enterpictureinpicture', scheduleScan);
      video.addEventListener('leavepictureinpicture', scheduleScan);
    }
    if (typeof ResizeObserver !== 'undefined') {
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
    if (persist) void saveContentPreferences({ subtitleSpeed: rate }).catch(() => {});
  }

  function seekRelative(deltaSeconds: any) {
    const video = getVideoElement();
    if (video && typeof video.currentTime === 'number') {
      video.currentTime = Math.max(0, video.currentTime + deltaSeconds);
    }
  }

  function replayCurrentCue() {
    const video = getVideoElement();
    if (video && typeof video.currentTime === 'number') {
      video.currentTime = Math.max(0, practiceCue?.time ?? (lastSource ? currentCueStart : video.currentTime - 2.5));
      video.play?.();
    }
  }

  function applySubtitleMode() {
    setClassFlag(original, 'hidden-line', subtitleMode === 'target' || activeDrawerTab === 'dictation');
    setClassFlag(translated, 'blurred', subtitleMode === 'blur');
    setClassFlag(translated, 'hidden-line', subtitleMode === 'original' || activeDrawerTab === 'dictation');
    updateTranslatedDisplay();
    if (subtitleMode === 'multilingual' && lastSource) requestSecondaryTranslation(requestId, lastSource);
  }

  function updateTranslatedDisplay() {
    if (!lastTranslation) return;
    const display = lastTranslationError ? ui(lastTranslation) : lastTranslation;
    if (subtitleMode === 'multilingual' && lastSecondaryTranslation) {
      translated.textContent = `${display}\n[${secondaryLanguage.toUpperCase()}] ${lastSecondaryTranslation}`;
    } else {
      translated.textContent = display;
    }
  }

  function resetDrawer() {
    const hadOpenDrawer = activeDrawerTab !== 'none';
    activeDrawerTab = 'none';
    practiceCue = null;
    useCurrentCaptionButton = null;
    drawer.classList.add('off');
    drawer.replaceChildren?.();
    if (hadOpenDrawer) refreshHudState();
  }

  function closeDrawer() {
    const opener =
      activeDrawerTab === 'shadowing' ? btnShadow : activeDrawerTab === 'dictation' ? btnDictate : btnDrawer;
    resetDrawer();
    applySubtitleMode();
    if (!lastSource) showStudioOnly();
    scheduleLayout();
    (opener.hidden ? btnStudio : opener).focus?.();
  }

  function toggleDrawer(tab: Exclude<typeof activeDrawerTab, 'none'>) {
    if (activeDrawerTab === tab) {
      closeDrawer();
      return;
    }
    if (!lastSource && tab !== 'transcript') return;
    activeDrawerTab = tab;
    practiceCue = tab === 'transcript' ? null : { source: lastSource, time: currentCueStart };
    useCurrentCaptionButton = null;
    applySubtitleMode();
    renderDrawer();
  }

  function updateCurrentCaptionButton() {
    if (!useCurrentCaptionButton) return;
    useCurrentCaptionButton.disabled = !lastSource || lastSource === practiceCue?.source;
  }

  function practicePrompt(source: string) {
    return activeDrawerTab === 'shadowing'
      ? t(uiLanguage, 'cueText', { text: source })
      : t(uiLanguage, 'listenAndTypeCount', { count: source.split(/\s+/).filter(Boolean).length });
  }

  function renderDrawer() {
    if (!drawer.replaceChildren) return;
    if (activeDrawerTab === 'none') {
      setClassFlag(drawer, 'off', true);
      return;
    }
    setClassFlag(drawer, 'off', false);

    const head = document.createElement('div');
    head.className = 'drawer-head';
    const title = document.createElement('span');
    title.textContent =
      activeDrawerTab === 'shadowing'
        ? ui('🎙 Shadowing transcript check')
        : activeDrawerTab === 'dictation'
          ? ui('⌨ Dictation Mode (Listen & Type)')
          : t(uiLanguage, 'subtitleHistory', { count: cueHistory.length });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hud-btn';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', ui('Close'));
    closeBtn.addEventListener('click', closeDrawer);
    head.append(title, closeBtn);

    if (activeDrawerTab === 'transcript') {
      const previouslyFocused = shadow.activeElement;
      const focusedCue = previouslyFocused && historyButtons.get(previouslyFocused);
      const wasCloseFocused = Boolean(previouslyFocused?.closest('.drawer-head') && drawer.contains(previouslyFocused));
      let nextFocus: HTMLButtonElement | undefined;
      const rows = cueHistory
        .slice(-12)
        .reverse()
        .map((item) => {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'cue-row';
          historyButtons.set(row, item);
          if (item === focusedCue) nextFocus = row;
          const o = document.createElement('span');
          o.className = 'cue-orig';
          o.textContent = item.source;
          const t = document.createElement('span');
          t.className = 'cue-trans';
          t.textContent = item.translationError ? ui(item.translation) : item.translation || '…';
          row.append(o, t);
          row.addEventListener('click', () => {
            const video = getVideoElement();
            if (video && typeof item.time === 'number') {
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
    const body = document.createElement('div');
    const promptLine = document.createElement('div');
    promptLine.className = 'cue-orig';
    promptLine.textContent = practicePrompt(exercise.source);

    const inputRow = document.createElement('form');
    inputRow.className = 'practice-input-row';
    const input = document.createElement('input');
    input.className = 'practice-input';
    input.placeholder =
      activeDrawerTab === 'shadowing'
        ? ui('Type the words you said, or use a speech transcript…')
        : ui('Type the sentence you hear…');
    input.setAttribute('aria-label', input.placeholder);
    const actionBtn = document.createElement('button');
    actionBtn.type = 'submit';
    actionBtn.className = 'hud-btn active';
    actionBtn.textContent = ui(activeDrawerTab === 'shadowing' ? 'Evaluate' : 'Check');

    const resultBox = document.createElement('div');
    resultBox.setAttribute('aria-live', 'polite');
    inputRow.addEventListener('submit', (event) => {
      event.preventDefault();
      const val = input.value.trim();
      const cue = practiceCue;
      if (!val || !cue) return;
      if (activeDrawerTab === 'shadowing') {
        const res = evaluateShadowingAttempt(cue.source, val);
        resultBox.replaceChildren();
        const scoreLine = document.createElement('div');
        scoreLine.className = 'cue-trans';
        const feedback = res.feedback.startsWith('Check these words: ')
          ? t(uiLanguage, 'checkWords', { words: res.feedback.slice('Check these words: '.length).replace(/\.$/, '') })
          : ui(res.feedback);
        scoreLine.textContent = t(uiLanguage, 'textMatch', { score: res.accuracyScore, feedback });
        const diffWrap = document.createElement('div');
        diffWrap.className = 'diff-wrap';
        for (const tok of res.tokens) {
          const chip = document.createElement('span');
          chip.className = `diff-chip diff-${tok.status}`;
          chip.textContent = `${tok.expected || tok.actual} (${Math.round(tok.similarity * 100)}%)`;
          diffWrap.append(chip);
        }
        resultBox.append(scoreLine, diffWrap);
      } else {
        const res = evaluateDictationAttempt(cue.source, val);
        resultBox.replaceChildren();
        const scoreLine = document.createElement('div');
        scoreLine.className = 'cue-trans';
        scoreLine.textContent = t(uiLanguage, 'dictationScore', {
          score: res.accuracyScore,
          correct: res.correctCount,
          total: res.totalCount,
        });
        const diffWrap = document.createElement('div');
        diffWrap.className = 'diff-wrap';
        for (const tok of res.tokens) {
          const chip = document.createElement('span');
          chip.className = `diff-chip diff-${tok.status}`;
          chip.textContent =
            tok.status === 'correct'
              ? tok.expected
              : tok.status === 'extra'
                ? `+ ${tok.actual}`
                : `${tok.actual || '___'} → ${tok.expected}`;
          diffWrap.append(chip);
        }
        resultBox.append(scoreLine, diffWrap);
      }
    });

    const actions = document.createElement('div');
    actions.className = 'practice-actions';
    const replay = makeHudBtn(ui('Replay practice caption'), ui('Replay practice caption'), replayCurrentCue);
    replay.classList.add('practice-replay');
    const next = makeHudBtn(ui('Practice current caption'), ui('Practice current caption'), () => {
      if (!lastSource || lastSource === practiceCue?.source) return;
      practiceCue = { source: lastSource, time: currentCueStart };
      input.value = '';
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
    if (activeDrawerTab === 'none') return;
    const title = drawer.querySelector?.('.drawer-head span');
    drawer.querySelector?.('.drawer-head button')?.setAttribute('aria-label', ui('Close'));
    if (title)
      title.textContent =
        activeDrawerTab === 'shadowing'
          ? ui('🎙 Shadowing transcript check')
          : activeDrawerTab === 'dictation'
            ? ui('⌨ Dictation Mode (Listen & Type)')
            : t(uiLanguage, 'subtitleHistory', { count: cueHistory.length });
    if (!practiceCue) return;
    const prompt = drawer.querySelector?.('.cue-orig');
    if (prompt) prompt.textContent = practicePrompt(practiceCue.source);
    const input = drawer.querySelector?.('.practice-input') as HTMLInputElement | null;
    if (input) {
      input.placeholder =
        activeDrawerTab === 'shadowing'
          ? ui('Type the words you said, or use a speech transcript…')
          : ui('Type the sentence you hear…');
      input.setAttribute('aria-label', input.placeholder);
    }
    const replay = drawer.querySelector?.('.practice-replay') as HTMLButtonElement | null;
    const replayLabel = ui('Replay practice caption');
    if (replay) {
      replay.textContent = replayLabel;
      replay.title = replayLabel;
    }
    const nextLabel = ui('Practice current caption');
    if (useCurrentCaptionButton) {
      useCurrentCaptionButton.textContent = nextLabel;
      useCurrentCaptionButton.title = nextLabel;
    }
    const action = drawer.querySelector?.('.practice-input-row button');
    if (action) action.textContent = ui(activeDrawerTab === 'shadowing' ? 'Evaluate' : 'Check');
    const score = drawer.querySelector?.('.practice-input-row + div .cue-trans');
    if (score && input?.value.trim()) {
      if (activeDrawerTab === 'shadowing') {
        const result = evaluateShadowingAttempt(practiceCue.source, input.value.trim());
        const feedback = result.feedback.startsWith('Check these words: ')
          ? t(uiLanguage, 'checkWords', { words: result.wordsToPractice.slice(0, 3).join(', ') })
          : ui(result.feedback);
        score.textContent = t(uiLanguage, 'textMatch', { score: result.accuracyScore, feedback });
      } else {
        const result = evaluateDictationAttempt(practiceCue.source, input.value.trim());
        score.textContent = t(uiLanguage, 'dictationScore', {
          score: result.accuracyScore,
          correct: result.correctCount,
          total: result.totalCount,
        });
      }
    }
  }

  function makeHudBtn(label: any, titleText: any, onClick: any, isActive = () => false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-btn' + (isActive() ? ' active' : '');
    btn.textContent = label;
    btn.title = titleText;
    btn.addEventListener('click', () => {
      onClick();
      refreshHudState();
      updateOverlayLayout();
    });
    return btn;
  }

  const btnPrev = makeHudBtn('⏮ A', 'Previous sentence (A)', () => seekRelative(-4));
  const btnReplay = makeHudBtn('↻ S', 'Replay sentence (S)', () => replayCurrentCue());
  const btnNext = makeHudBtn('⏭ D', 'Next sentence (D)', () => seekRelative(4));
  const btnSpeed = makeHudBtn(
    '1x',
    'Cycle subtitle & video playback speed (0.5x – 1.5x)',
    () => {
      const idx = SPEEDS.indexOf(subtitleSpeed);
      const next = SPEEDS[(idx + 1) % SPEEDS.length] ?? DEFAULT_PREFERENCES.subtitleSpeed;
      applyPlaybackSpeed(next, true);
    },
    () => subtitleSpeed !== DEFAULT_PREFERENCES.subtitleSpeed,
  );
  function cycleSubtitleMode() {
    const index = SUBTITLE_MODE_CYCLE.indexOf(subtitleMode);
    subtitleMode = SUBTITLE_MODE_CYCLE[(index + 1) % SUBTITLE_MODE_CYCLE.length] ?? DEFAULT_PREFERENCES.subtitleMode;
    applySubtitleMode();
    refreshHudState();
    void saveContentPreferences({ subtitleMode }).catch(() => {});
  }

  function toggleAutoPause() {
    autoPauseSubtitle = !autoPauseSubtitle;
    refreshHudState();
    void saveContentPreferences({ autoPauseSubtitle }).catch(() => {});
  }

  const btnLangMode = makeHudBtn(
    '2-Lang',
    'Cycle subtitle display mode (B)',
    cycleSubtitleMode,
    () => subtitleMode !== DEFAULT_PREFERENCES.subtitleMode,
  );
  const btnAutoPause = makeHudBtn('⏸ Q', 'Auto-pause after each caption (Q)', toggleAutoPause, () => autoPauseSubtitle);
  const btnLoop = makeHudBtn(
    '🔁 R',
    'Loop current caption (R)',
    () => {
      loopSubtitle = !loopSubtitle;
    },
    () => loopSubtitle,
  );
  const btnShadow = makeHudBtn(
    '🎙 Shadow',
    'Check a shadowing transcript against this cue',
    () => toggleDrawer('shadowing'),
    () => activeDrawerTab === 'shadowing',
  );
  const btnDictate = makeHudBtn(
    '⌨ Dictate',
    'Toggle Dictation listening & typing mode',
    () => toggleDrawer('dictation'),
    () => activeDrawerTab === 'dictation',
  );
  const btnDrawer = makeHudBtn(
    '☰ History',
    'Toggle bilingual subtitle history',
    () => toggleDrawer('transcript'),
    () => activeDrawerTab === 'transcript',
  );
  let saveSentenceError = '';
  const btnSaveSentence = makeHudBtn('☆ Save line', 'Save this caption to Sentences', () => {
    if (!lastSource) return;
    const source = lastSource;
    const sourceLang = sourceLanguage;
    const targetLang = targetLanguage;
    const timestampMs = Math.round(currentCueStart * 1000);
    const videoId = activeVideoId;
    const player = activePlayer;
    const generation = playerGeneration;
    const stillSameVideo = () =>
      generation === playerGeneration &&
      videoId === currentVideoId() &&
      videoId === activeVideoId &&
      player === activePlayer;
    const showResult = (response: { error?: unknown; pending?: unknown }) => {
      if (!stillSameVideo()) return;
      saveSentenceError = typeof response.error === 'string' ? response.error : '';
      btnSaveSentence.title = ui(saveSentenceError || 'Save this caption to Sentences');
      btnSaveSentence.textContent = saveSentenceError
        ? ui('Save failed')
        : response?.pending
          ? ui('✓ Saved locally')
          : ui('✓ Saved');
      setTimeout(() => {
        if (stillSameVideo()) {
          saveSentenceError = '';
          btnSaveSentence.textContent = ui('☆ Save line');
          btnSaveSentence.title = ui('Save this caption to Sentences');
        }
      }, 2500);
    };
    const save = (translation: string) => {
      if (!stillSameVideo()) return;
      sendMessage(
        {
          type: 'save-caption-sentence',
          sourceText: source,
          translatedText: translation,
          sourceLanguage: sourceLang,
          targetLanguage: targetLang,
          timestampMs,
        },
        showResult,
      );
    };
    const available = !lastTranslationError && lastTranslation.trim();
    if (available) save(available);
    else if (sourceLang === targetLang) save(source);
    else
      sendMessage(
        { type: 'translate-caption', source, sourceLanguage: sourceLang, language: targetLang, engine: captionEngine },
        (response: any) => {
          if (!stillSameVideo()) return;
          const translation = typeof response.translation === 'string' ? response.translation.trim() : '';
          if (translation) save(translation);
          else showResult({ error: 'Translation unavailable' });
        },
      );
  });
  const btnStudio = makeHudBtn('↗ Studio', 'Open in Lingora Studio', () => {
    resetCaptureIfNeeded();
    const videoId = activeVideoId;
    const player = activePlayer;
    const generation = playerGeneration;
    if (!videoId || !player || videoId !== currentVideoId()) return;
    const positionMs = Math.max(0, Math.round((getVideoElement()?.currentTime || 0) * 1000));
    const cues = [...capturedCues]
      .sort((a, b) => a.startMs - b.startMs)
      .map((cue, index, all) => ({
        ...cue,
        endMs: Math.max(
          cue.startMs + 1,
          Math.min(864000000, cue.startMs + 4000, all[index + 1]?.startMs ?? cue.startMs + 4000),
        ),
      }));
    sendMessage(
      {
        type: 'open-caption-studio',
        transfer: { videoId, language: sourceLanguage, positionMs, cues, truncated: captureTruncated },
      },
      (response: any) => {
        if (generation !== playerGeneration || player !== activePlayer || videoId !== currentVideoId()) return;
        if (response.error) {
          btnStudio.textContent = ui('Unable to open Studio');
          setTimeout(() => {
            if (generation === playerGeneration && player === activePlayer && videoId === currentVideoId())
              btnStudio.textContent = ui('↗ Studio');
          }, 2500);
        }
      },
    );
  });

  function refreshHudState() {
    const modeLabels: Record<string, string> = {
      bilingual: '2-Lang',
      multilingual: 'Multi-Lang',
      original: '1-Lang (Orig)',
      target: '1-Lang (Trans)',
      blur: 'Blur',
    };
    btnSpeed.textContent = `${subtitleSpeed}x`;
    btnSpeed.className = 'hud-btn' + (subtitleSpeed !== 1.0 ? ' active' : '');
    btnLangMode.textContent = ui(modeLabels[subtitleMode] || '2-Lang');
    btnLangMode.className = 'hud-btn' + (subtitleMode !== 'bilingual' ? ' active' : '');
    btnAutoPause.className = 'hud-btn' + (autoPauseSubtitle ? ' active' : '');
    btnLoop.className = 'hud-btn' + (loopSubtitle ? ' active' : '');
    btnShadow.className = 'hud-btn' + (activeDrawerTab === 'shadowing' ? ' active' : '');
    btnDictate.className = 'hud-btn' + (activeDrawerTab === 'dictation' ? ' active' : '');
    btnDrawer.className = 'hud-btn' + (activeDrawerTab === 'transcript' ? ' active' : '');
    for (const [button, panel] of [
      [btnShadow, 'shadowing'],
      [btnDictate, 'dictation'],
      [btnDrawer, 'transcript'],
    ] as const) {
      button.setAttribute('aria-controls', drawer.id);
      button.setAttribute('aria-expanded', String(activeDrawerTab === panel));
    }
    for (const [button, label, title] of [
      [btnPrev, '⏮ A', 'Previous sentence (A)'],
      [btnReplay, '↻ S', 'Replay sentence (S)'],
      [btnNext, '⏭ D', 'Next sentence (D)'],
      [btnSpeed, '', 'Cycle subtitle & video playback speed (0.5x – 1.5x)'],
      [btnLangMode, '', 'Cycle subtitle display mode (B)'],
      [btnAutoPause, '⏸ Q', 'Auto-pause after each caption (Q)'],
      [btnLoop, '🔁 R', 'Loop current caption (R)'],
      [btnShadow, '🎙 Shadow', 'Check a shadowing transcript against this cue'],
      [btnDictate, '⌨ Dictate', 'Toggle Dictation listening & typing mode'],
      [btnDrawer, '☰ History', 'Toggle bilingual subtitle history'],
      [btnSaveSentence, '', saveSentenceError || 'Save this caption to Sentences'],
      [btnStudio, '↗ Studio', 'Open in Lingora Studio'],
    ] as const) {
      if (label) button.textContent = ui(label);
      button.title = ui(title);
    }
    btnSaveSentence.textContent = ui(btnSaveSentence.textContent || '☆ Save line');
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
  const captionControls = [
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
  ];
  shadow.append(style, box, hud, drawer);

  const nativeStyle = document.createElement('style');
  nativeStyle.textContent =
    '.lingora-captions-active .ytp-caption-window-container{opacity:0!important;visibility:hidden!important}';
  document.documentElement.append(nativeStyle);

  readPreferencesWithCallback((settings) => {
    if (disposed) return;
    ({
      enabled,
      sourceLanguage,
      targetLanguage,
      uiLanguage,
      subtitleSecondaryLanguage: secondaryLanguage,
      captionEngine,
      subtitleMode,
      autoPauseSubtitle,
    } = settings);
    host.lang = uiLanguage;
    applyPlaybackSpeed(settings.subtitleSpeed);
    applyFontSize(settings.subtitleFontSize);
    applySubtitleMode();
    refreshHudState();
    scanCaptions();
    observer = new MutationObserver(scheduleScan);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'video-id'],
    });
  });

  document.addEventListener(
    'yt-navigate-start',
    () => {
      navigationPending = true;
      detachActivePlayer();
    },
    eventOptions,
  );
  document.addEventListener(
    'yt-navigate-finish',
    () => {
      navigationPending = false;
      scheduleScan();
    },
    eventOptions,
  );
  document.addEventListener('yt-page-data-updated', scheduleScan, eventOptions);
  document.addEventListener('yt-player-updated', scheduleScan, eventOptions);
  window.addEventListener(
    'popstate',
    () => {
      navigationPending = false;
      detachActivePlayer();
      scheduleScan();
    },
    eventOptions,
  );
  document.addEventListener('pageshow', scheduleScan, eventOptions);
  document.addEventListener('visibilitychange', scheduleScan, eventOptions);
  document.addEventListener('fullscreenchange', scheduleScan, eventOptions);
  document.addEventListener('enterpictureinpicture', scheduleScan, { ...eventOptions, capture: true });
  document.addEventListener('leavepictureinpicture', scheduleScan, { ...eventOptions, capture: true });
  window.addEventListener?.('resize', scheduleLayout, { ...eventOptions, passive: true });
  window.addEventListener?.('scroll', scheduleLayout, { ...eventOptions, passive: true, capture: true });
  window.addEventListener?.('orientationchange', scheduleLayout, { ...eventOptions, passive: true });
  window.addEventListener?.('hashchange', scheduleScan, eventOptions);

  document.addEventListener(
    'keydown',
    (event) => {
      if (!enabled || !activePlayer || host.style.display === 'none') return;
      const targets = [
        ...(typeof event.composedPath === 'function' ? event.composedPath() : [event.target]),
        document.activeElement,
      ];
      if (event.key === 'Escape' && activeDrawerTab !== 'none' && targets.includes(drawer)) {
        event.preventDefault();
        event.stopPropagation();
        closeDrawer();
        return;
      }
      if (
        targets.some((target) => {
          if (!target || typeof target !== 'object') return false;
          const element = target as HTMLElement;
          return (
            element.isContentEditable ||
            ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) ||
            Boolean(
              typeof element.closest === 'function' &&
              element.closest("input,textarea,select,[contenteditable]:not([contenteditable='false'])"),
            )
          );
        })
      )
        return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = String(event.key || '').toLowerCase();
      if (box.classList.contains('off') && !(key === 's' && practiceCue)) return;
      if (key === 'a') seekRelative(-4);
      else if (key === 's') replayCurrentCue();
      else if (key === 'd') seekRelative(4);
      else if (key === 'q') toggleAutoPause();
      else if (key === 'r') {
        loopSubtitle = !loopSubtitle;
        refreshHudState();
      } else if (key === 'b') cycleSubtitleMode();
    },
    eventOptions,
  );

  const unsubscribeStorage = onStorageChanged((changes, area) => {
    if (area !== 'sync') return;
    const settings = changedPreferences(changes);
    if (settings.uiLanguage) {
      uiLanguage = settings.uiLanguage;
      host.lang = uiLanguage;
      refreshHudState();
      if (lastSource) renderWords(lastSource);
      updateTranslatedDisplay();
      if (activeDrawerTab === 'transcript') renderDrawer();
      else refreshDrawerLanguage();
    }
    const mustTranslate = Boolean(
      changes.sourceLanguage ||
      changes.targetLanguage ||
      changes.subtitleSecondaryLanguage ||
      changes.captionEngine ||
      changes.siliconflowModel,
    );
    const mustRescan = Boolean(changes.enabled || mustTranslate);
    enabled = settings.enabled ?? enabled;
    sourceLanguage = settings.sourceLanguage ?? sourceLanguage;
    targetLanguage = settings.targetLanguage ?? targetLanguage;
    if (settings.subtitleSecondaryLanguage) {
      secondaryLanguage = settings.subtitleSecondaryLanguage;
      lastSecondaryTranslation = '';
    }
    captionEngine = settings.captionEngine ?? captionEngine;
    if (settings.subtitleMode) {
      subtitleMode = settings.subtitleMode;
      applySubtitleMode();
      refreshHudState();
    }
    if (settings.subtitleSpeed !== undefined) {
      applyPlaybackSpeed(settings.subtitleSpeed);
      refreshHudState();
    }
    if (settings.subtitleFontSize) applyFontSize(settings.subtitleFontSize);
    if (settings.autoPauseSubtitle !== undefined) {
      autoPauseSubtitle = settings.autoPauseSubtitle;
      refreshHudState();
    }
    if (mustTranslate) {
      requestId++;
      lastSource = '';
      lastSecondaryTranslation = '';
    }
    if (mustRescan) scanCaptions();
    else scheduleLayout();
  });

  onDispose?.(() => {
    disposed = true;
    documentEvents.abort();
    observer?.disconnect();
    unsubscribeStorage();
    pipListenerVideo?.removeEventListener('enterpictureinpicture', scheduleScan);
    pipListenerVideo?.removeEventListener('leavepictureinpicture', scheduleScan);
    detachActivePlayer();
    nativeStyle.remove();
  });

  function requestSecondaryTranslation(currentRequest: number, source: string) {
    if (
      !activePlayer ||
      !activeVideo ||
      !secondaryLanguage ||
      secondaryLanguage === targetLanguage ||
      secondaryLanguage === sourceLanguage ||
      lastSecondaryTranslation
    )
      return;
    const language = secondaryLanguage;
    const videoId = activeVideoId;
    sendMessage(
      {
        type: 'translate-caption',
        source,
        sourceLanguage,
        language,
        engine: captionEngine,
      },
      (response: any) => {
        if (
          currentRequest !== requestId ||
          source !== lastSource ||
          language !== secondaryLanguage ||
          videoId !== currentVideoId() ||
          videoId !== activeVideoId
        )
          return;
        if (typeof response.translation === 'string' && response.translation) {
          lastSecondaryTranslation = response.translation;
          updateTranslatedDisplay();
        }
      },
    );
  }

  function scheduleScan() {
    if (disposed || scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      if (!disposed) scanCaptions();
    });
  }

  function showStudioOnly() {
    box.classList.add('off');
    resetDrawer();
    applySubtitleMode();
    captionControls.forEach((button) => {
      button.hidden = true;
    });
    btnStudio.hidden = false;
    hud.classList.remove('off');
    host.style.display = 'flex';
    updateOverlayLayout();
  }

  function hideLingora() {
    box.classList.add('off');
    hud.classList.add('off');
    drawer.classList.add('off');
    setHostVisible(false);
  }

  function scanCaptions() {
    const videoId = currentVideoId();
    const player = enabled ? mainWatchPlayer(navigationPending ? '' : currentVideoId()) : null;
    const video = player?.querySelector('video') as HTMLVideoElement | null;
    if (!enabled || !videoId || !player || !video || navigationPending) {
      if (activePlayer) detachActivePlayer();
      else {
        requestId++;
        lastSource = '';
      }
      hideLingora();
      return;
    }

    attachToPlayer(player, video, videoId);
    resetCaptureIfNeeded();
    if (video.playbackRate !== subtitleSpeed) applyPlaybackSpeed(subtitleSpeed);

    const source = [...player.querySelectorAll('.ytp-caption-segment')]
      .map((node) => node.textContent?.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!source) {
      if (lastSource) requestId++;
      lastSource = '';
      lastTranslation = '';
      lastTranslationError = false;
      lastSecondaryTranslation = '';
      if (practiceCue) {
        box.classList.add('off');
        captionControls.forEach((button) => {
          button.hidden = true;
        });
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
      if (autoPauseSubtitle && typeof video.pause === 'function') video.pause();
    }
    if (typeof video.currentTime === 'number') currentCueStart = video.currentTime;

    lastSource = source;
    captionControls.forEach((button) => {
      button.hidden = false;
    });
    btnStudio.hidden = false;
    lastTranslation = '';
    lastTranslationError = false;
    lastSecondaryTranslation = '';
    const currentRequest = ++requestId;
    const requestVideoId = activeVideoId;
    const requestPlayer = activePlayer;
    renderWords(source);
    translated.textContent = '…';
    box.classList.remove('off');
    hud.classList.remove('off');
    drawer.classList.toggle('off', activeDrawerTab === 'none');
    updateOverlayLayout();

    const historyEntry: HistoryCue = { source, translation: '…', time: currentCueStart };
    cueHistory.push(historyEntry);
    if (cueHistory.length > 30) cueHistory.shift();
    const startMs = Math.max(0, Math.round(currentCueStart * 1000));
    const prior = capturedCues.find(
      (cue) =>
        cue.startMs === startMs ||
        (Math.abs(cue.startMs - startMs) < 1000 &&
          (cue.sourceText === source || source.startsWith(`${cue.sourceText} `))),
    );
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
    if (activeDrawerTab === 'transcript') renderDrawer();
    else updateCurrentCaptionButton();

    sendMessage(
      {
        type: 'translate-caption',
        source,
        sourceLanguage,
        language: targetLanguage,
        engine: captionEngine,
      },
      (response, transportError) => {
        if (
          currentRequest !== requestId ||
          requestVideoId !== currentVideoId() ||
          requestVideoId !== activeVideoId ||
          requestPlayer !== activePlayer
        )
          return;
        const translation = typeof response.translation === 'string' ? response.translation : '';
        const failure =
          !transportError && typeof response.error === 'string' ? response.error : 'Translation unavailable';
        const text = translation || failure;
        lastTranslationError = !translation;
        lastTranslation = text;
        historyEntry.translation = text;
        historyEntry.translationError = lastTranslationError;
        updateTranslatedDisplay();
        if (activeDrawerTab === 'transcript') renderDrawer();
        updateOverlayLayout();
      },
    );

    if (subtitleMode === 'multilingual') requestSecondaryTranslation(currentRequest, source);
  }

  function renderWords(sentence: any) {
    const nodes = segmentCaptionTokens(sentence, sourceLanguage).map(({ text: piece, isWord }) => {
      if (!isWord) return document.createTextNode(piece);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'word';
      button.textContent = piece;
      button.title = t(uiLanguage, 'lookup', { word: piece });
      button.setAttribute('aria-label', t(uiLanguage, 'lookup', { word: piece }));
      button.addEventListener('click', () => lookupWord(piece, sentence, button.getBoundingClientRect?.()));
      return button;
    });
    original.replaceChildren(...nodes);
  }

  function lookupWord(word: any, context: any, rect: any) {
    getVideoElement()?.pause?.();
    sendMessage({
      type: 'open-caption-word',
      word,
      context,
      rect: rect
        ? { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width }
        : { left: 0, top: 0, bottom: 0, width: 0 },
    });
  }
}
