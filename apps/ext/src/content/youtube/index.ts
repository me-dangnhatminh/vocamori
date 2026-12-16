import {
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
import { openHistory, openPractice, type HistoryCue, type PracticeMode } from './drawers';
import { createCaptionMonitor, renderedCaption, subtitleButton } from './captions';
import { layoutPlayerOverlay, mainVideo, mainWatchPlayer, watchVideoId } from './player';
import { createListeningLoop, growsCaption, lessonVideoStyle, setLessonVideo } from './lesson';
import { YOUTUBE_OVERLAY_STYLES } from './overlay-styles';

const SPEEDS: readonly number[] = SUBTITLE_SPEED_OPTIONS;
const SUBTITLE_MODE_CYCLE: readonly SubtitleLanguageMode[] = ['bilingual', 'original', 'target', 'blur'];

function setClassFlag(el: HTMLElement, className: string, active: boolean) {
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
  let toolsOpen = false;
  let practiceReplay = false;
  const historySearch = { query: '', review: false };
  const captions = createCaptionMonitor();
  let practiceCue: HistoryCue | null = null;
  let liveCue: HistoryCue | null = null;
  let historyView: ReturnType<typeof openHistory> | undefined;
  let exerciseView: ReturnType<typeof openPractice> | undefined;
  let translationRevealed = false;
  let explicitSeek = false;
  let translationGeneration = 0;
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
    historySearch.query = '';
    historySearch.review = false;
    toolsOpen = false;
    liveCue = null;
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
    'all:initial;container-type:size;position:absolute;inset:0;z-index:2147483646;pointer-events:none;display:none;' +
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
    box.setAttribute('data-size', size);
    box.style.fontSize = `${selected[0]}px`;
    translated.style.fontSize = `${selected[1]}px`;
  }

  // The lesson and the watch toolbar share the player-bound host.
  const hud = document.createElement('div');
  hud.className = 'hud off';

  const drawer = document.createElement('aside');
  drawer.className = 'drawer off';
  drawer.id = 'lingora-caption-drawer';
  drawer.classList.add('off');
  drawer.setAttribute('role', 'region');
  hud.setAttribute('role', 'group');
  for (const surface of [drawer, hud, box]) {
    surface.addEventListener('click', (event) => event.stopPropagation());
    surface.addEventListener('dblclick', (event) => event.stopPropagation());
  }
  hud.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.deltaX || hud.scrollWidth <= hud.clientWidth) return;
      const before = hud.scrollLeft;
      hud.scrollLeft += event.deltaY;
      if (hud.scrollLeft !== before) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { passive: false },
  );
  drawer.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') event.stopPropagation();
  });

  function getVideoElement() {
    return activePlayer && activeVideo && activePlayer.contains(activeVideo) ? activeVideo : null;
  }

  const listening = createListeningLoop(getVideoElement, () => historyView?.());

  function setNativeCaptionsHidden(hidden: boolean) {
    if (!activePlayer) return;
    if (activePlayer.classList.contains('lingora-captions-active') !== hidden) {
      setClassFlag(activePlayer, 'lingora-captions-active', hidden);
    }
  }

  function detachActivePlayer() {
    playerGeneration++;
    captions.reset();
    captureKey = '';
    cueHistory.length = 0;
    capturedCues.length = 0;
    liveCue = null;
    loopSubtitle = false;
    explicitSeek = false;
    translationRevealed = false;
    requestId++;
    lastSource = '';
    lastTranslation = '';
    lastTranslationError = false;
    lastSecondaryTranslation = '';
    saveFeedback = null;
    btnSaveSentence.textContent = ui('Save line');
    btnSaveSentence.title = ui('Save this caption to Sentences');
    resetDrawer();
    setNativeCaptionsHidden(false);
    layoutObserver?.disconnect();
    layoutObserver = null;
    playerEventController?.abort();
    playerEventController = null;
    host.remove?.();
    activePlayer = null;
    setLessonVideo(activeVideo);
    activeVideo = null;
    activeVideoId = '';
  }

  function setHostVisible(visible: boolean) {
    host.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      setLessonVideo(activeVideo);
      setNativeCaptionsHidden(false);
    }
  }

  function updateOverlayLayout(): boolean {
    if (!activePlayer || !activeVideo || host.parentElement !== activePlayer) {
      setNativeCaptionsHidden(false);
      return false;
    }
    if (activePlayer.classList.contains('ad-showing') || activePlayer.classList.contains('ytp-settings-shown')) {
      setHostVisible(false);
      return false;
    }
    host.style.display = 'flex';
    if (!layoutPlayerOverlay(activePlayer, { host, box, hud, drawer })) {
      setHostVisible(false);
      return false;
    }
    updateToolbarScroll();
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
    video.addEventListener(
      'timeupdate',
      () => {
        listening.onTime();
        // Reconcile missed DOM updates and track delays even on a quiet page.
        if (video !== activeVideo || player.classList.contains('ad-showing')) return;
        if (!liveCue || renderedCaption(player) !== lastSource) scheduleScan();
      },
      listenerOptions,
    );
    video.addEventListener('seeking', listening.onSeek, listenerOptions);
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
      layoutObserver.observe(hud);
    }
  }

  function applyPlaybackSpeed(rate: number, persist = false) {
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

  function seek(time: number, play = false) {
    const video = getVideoElement();
    if (!video) return;
    practiceReplay = !!practiceCue && play && practiceCue.time === time;
    explicitSeek = !liveCue || time !== liveCue.time;
    if (explicitSeek) loopSubtitle = false;
    refreshHudState();
    video.currentTime = Math.max(0, time);
    if (play) void video.play?.()?.catch(() => {});
  }

  function seekNeighbor(direction: 1 | -1) {
    const video = getVideoElement();
    if (!video) return;
    const anchor = liveCue?.time ?? video.currentTime;
    let nearest: number | undefined;
    for (const { time } of cueHistory) {
      if ((time - anchor) * direction > 0 && (nearest === undefined || (time - nearest) * direction < 0))
        nearest = time;
    }
    seek(nearest ?? video.currentTime + direction * 4);
  }

  function replayCurrentCue() {
    const cue = practiceCue ?? liveCue ?? cueHistory.at(-1);
    if (cue) seek(cue.time, true);
  }

  function updateBlur() {
    const blur = subtitleMode === 'blur';
    setClassFlag(translated, 'blurred', blur && !translationRevealed);
    translated.tabIndex = blur ? 0 : -1;
    if (blur) {
      translated.setAttribute('role', 'button');
      translated.setAttribute('aria-expanded', String(translationRevealed));
      translated.setAttribute(
        'aria-label',
        translationRevealed
          ? translated.textContent || ''
          : uiLanguage === 'vi'
            ? 'Hiện bản dịch'
            : 'Reveal translation',
      );
    } else {
      for (const name of ['role', 'aria-label', 'aria-expanded']) translated.removeAttribute?.(name);
    }
  }
  function toggleTranslation() {
    if (subtitleMode !== 'blur') return;
    translationRevealed = !translationRevealed;
    updateBlur();
  }
  translated.addEventListener('click', toggleTranslation);
  translated.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      toggleTranslation();
    }
  });

  function applySubtitleMode() {
    setClassFlag(original, 'hidden-line', subtitleMode === 'target' || activeDrawerTab === 'dictation');
    updateBlur();
    setClassFlag(box, 'masked', activeDrawerTab === 'dictation');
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
    updateBlur();
  }

  function resetDrawer() {
    listening.stop();
    const hadOpenDrawer = activeDrawerTab !== 'none';
    toolsOpen = false;
    practiceReplay = false;
    activeDrawerTab = 'none';
    practiceCue = null;
    historyView = undefined;
    exerciseView = undefined;
    drawer.classList.add('off');
    drawer.replaceChildren?.();
    if (hadOpenDrawer || hud.getAttribute('data-view') === 'tools') refreshHudState();
  }

  function closeDrawer() {
    resetDrawer();
    applySubtitleMode();
    if (!lastSource) showCaptionGap();
    updateOverlayLayout();
    btnDrawer.focus?.({ preventScroll: true });
  }

  function backToLesson() {
    if (!practiceCue) {
      closeDrawer();
      return;
    }
    const opener = activeDrawerTab === 'shadowing' ? btnShadow : btnDictate;
    showDrawer('transcript');
    if (!opener.hidden) opener.focus?.({ preventScroll: true });
  }

  const drawerOptions = {
    drawer,
    language: () => uiLanguage,
    current: () => liveCue,
    replay: (cue: HistoryCue) => seek(cue.time, true),
    close: closeDrawer,
    listening,
    history: cueHistory,
    search: historySearch,
    captionState: captions.state,
    enableSubtitles: requestCaptions,
    settings: () => activePlayer?.querySelector<HTMLButtonElement>('.ytp-settings-button') ?? null,
    openSettings: () => {
      if (!isCurrentPlayer()) return;
      const settings = drawerOptions.settings();
      if (settings && settings.getAttribute('aria-expanded') !== 'true') settings.click();
    },
    resume: () => {
      backToLesson();
      void getVideoElement()
        ?.play?.()
        ?.catch(() => {});
    },
  };

  function isCurrentPlayer() {
    return (
      !!activePlayer &&
      !navigationPending &&
      !disposed &&
      enabled &&
      activeVideoId === currentVideoId() &&
      mainWatchPlayer(activeVideoId) === activePlayer &&
      mainVideo(activePlayer) === activeVideo &&
      !activePlayer.classList.contains('ad-showing')
    );
  }

  function requestCaptions() {
    if (!activePlayer || !isCurrentPlayer()) return;
    const cc = subtitleButton(activePlayer);
    if (!cc) return;
    // A retry asks YouTube to reload its selected track, once, on a user click.
    // Never send a blind second toggle if the switch didn't actually turn off.
    if (captions.state() === 'delayed' && cc.getAttribute('aria-pressed') === 'true' && !renderedCaption(activePlayer))
      cc.click();
    if (isCurrentPlayer() && subtitleButton(activePlayer) === cc && cc.getAttribute('aria-pressed') === 'false') {
      captions.reset();
      cc.click();
    }
    scheduleScan();
  }

  function showDrawer(tab: PracticeMode | 'transcript', cue = liveCue ?? practiceCue) {
    if (tab !== 'transcript' && !cue) return;
    const fromHistory = activeDrawerTab === 'transcript';
    toolsOpen = false;
    practiceReplay = false;
    activeDrawerTab = tab;
    historyView = undefined;
    exerciseView = undefined;
    drawer.classList.remove('off');
    drawer.scrollTop = 0;
    if (tab === 'transcript') {
      practiceCue = null;
      historyView = openHistory(drawerOptions, showDrawer);
    } else if (cue) {
      getVideoElement()?.pause?.();
      practiceCue = cue;
      if (fromHistory && cue !== liveCue) seek(cue.time);
      exerciseView = openPractice(drawerOptions, tab, cue, (selected) => {
        practiceCue = selected;
        getVideoElement()?.pause?.();
        if (selected !== liveCue) seek(selected.time);
        refreshHudState();
      });
    }
    applySubtitleMode();
    refreshHudState();
    if (!liveCue) showCaptionGap();
    else updateOverlayLayout();
    exerciseView?.showInput();
  }
  function toggleDrawer(tab: PracticeMode | 'transcript') {
    if (activeDrawerTab === tab) closeDrawer();
    else showDrawer(tab);
  }

  function makeHudBtn(label: string, titleText: string, onClick: () => void, isActive = () => false) {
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

  const btnPrev = makeHudBtn('A', 'Previous sentence (A)', () => seekNeighbor(-1));
  const btnReplay = makeHudBtn('S', 'Replay sentence (S)', () => replayCurrentCue());
  const btnNext = makeHudBtn('D', 'Next sentence (D)', () => seekNeighbor(1));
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
    translationRevealed = false;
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
  const btnAutoPause = makeHudBtn('Q', 'Auto-pause after each caption (Q)', toggleAutoPause, () => autoPauseSubtitle);
  const btnLoop = makeHudBtn(
    'R',
    'Loop current caption (R)',
    () => {
      explicitSeek = false;
      loopSubtitle = !loopSubtitle;
    },
    () => loopSubtitle,
  );
  const btnShadow = makeHudBtn(
    'Shadowing',
    'Check a shadowing transcript against this cue',
    () => toggleDrawer('shadowing'),
    () => activeDrawerTab === 'shadowing',
  );
  const btnDictate = makeHudBtn(
    'Dictation',
    'Toggle Dictation listening & typing mode',
    () => toggleDrawer('dictation'),
    () => activeDrawerTab === 'dictation',
  );
  const btnDrawer = makeHudBtn(
    'History',
    'Toggle bilingual subtitle history',
    () => (practiceCue ? backToLesson() : toggleDrawer('transcript')),
    () => activeDrawerTab === 'transcript',
  );
  const saving = new WeakSet<HistoryCue>();
  let saveFeedback: { cue: HistoryCue; error: string; label: string } | null = null;
  const btnSaveSentence = makeHudBtn('Save line', 'Save this caption to Sentences', () => {
    const selected = practiceCue ?? liveCue;
    if (!selected || saving.has(selected)) return;
    saving.add(selected);
    refreshHudState();
    const source = selected.source;
    const sourceLang = sourceLanguage;
    const targetLang = targetLanguage;
    const timestampMs = Math.round(selected.time * 1000);
    const videoId = activeVideoId;
    const player = activePlayer;
    const generation = playerGeneration;
    const stillSameVideo = () =>
      generation === playerGeneration &&
      videoId === currentVideoId() &&
      videoId === activeVideoId &&
      player === activePlayer;
    const showResult = (response: { error?: unknown; pending?: unknown }) => {
      saving.delete(selected);
      if (!stillSameVideo()) return;
      if (!response.error) {
        selected.saved = true;
        historyView?.();
      }
      if (selected !== (practiceCue ?? liveCue)) return;
      const error = typeof response.error === 'string' ? response.error : '';
      const feedback = {
        cue: selected,
        error,
        label: error ? 'Save failed' : response.pending ? '✓ Saved locally' : '✓ Saved',
      };
      saveFeedback = feedback;
      refreshHudState();
      setTimeout(() => {
        if (stillSameVideo() && saveFeedback === feedback) {
          saveFeedback = null;
          refreshHudState();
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
    const available = !selected.translationError && selected.translation !== '…' && selected.translation.trim();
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
  const btnStudio = makeHudBtn('Studio', 'Open in Lingora Studio', () => {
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
              btnStudio.textContent = ui('Studio');
          }, 2500);
        }
      },
    );
  });

  const btnTools = makeHudBtn('', '', () => {
    toolsOpen = !toolsOpen;
    hud.scrollLeft = 0;
  });
  btnTools.setAttribute('data-control', 'tools');
  function setLabel(button: HTMLButtonElement, label: string) {
    if (button.textContent !== label) button.textContent = label;
  }

  function refreshHudState() {
    const vi = uiLanguage === 'vi';
    const view = toolsOpen ? 'tools' : practiceCue ? 'exercise' : activeDrawerTab === 'transcript' ? 'lesson' : 'watch';
    if (hud.getAttribute('data-view') !== view) {
      hud.setAttribute('data-view', view);
      hud.scrollLeft = 0;
    }
    hud.setAttribute('data-gap', String(!liveCue));
    const controlsTitle = toolsOpen ? (vi ? 'Quay lại' : 'Back') : vi ? 'Tốc độ và phụ đề' : 'Playback and captions';
    btnTools.title = controlsTitle;
    btnTools.setAttribute('aria-label', controlsTitle);
    btnTools.setAttribute('aria-expanded', String(toolsOpen));
    setLabel(btnTools, toolsOpen ? (vi ? 'Xong' : 'Done') : '');
    const modeLabels: Record<string, string> = {
      bilingual: 'Bilingual',
      multilingual: 'Multi-Lang',
      original: '1-Lang (Orig)',
      target: '1-Lang (Trans)',
      blur: 'Blur',
    };
    const selected = practiceCue ?? liveCue;
    if (saveFeedback?.cue !== selected) saveFeedback = null;
    btnSaveSentence.disabled = !!selected && saving.has(selected);
    const saveLabel = saveFeedback ? ui(saveFeedback.label) : uiLanguage === 'vi' ? 'Lưu câu' : 'Save line';
    setLabel(btnSaveSentence, btnSaveSentence.disabled ? ui('Saving…') : saveLabel);
    btnSaveSentence.setAttribute('aria-live', 'polite');
    hud.setAttribute('aria-label', uiLanguage === 'vi' ? 'Học cùng phụ đề' : 'Caption practice');
    btnAutoPause.setAttribute('aria-pressed', String(autoPauseSubtitle));
    btnLoop.setAttribute('aria-pressed', String(loopSubtitle));
    setLabel(btnSpeed, `${subtitleSpeed}x`);
    btnSpeed.className = 'hud-btn' + (subtitleSpeed !== 1.0 ? ' active' : '');
    setLabel(btnLangMode, ui(modeLabels[subtitleMode] || '2-Lang'));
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
      [btnPrev, 'A', 'Previous sentence (A)'],
      [btnReplay, vi ? 'Nghe lại' : 'Replay', 'Replay sentence (S)'],
      [btnNext, 'D', 'Next sentence (D)'],
      [btnSpeed, '', 'Cycle subtitle & video playback speed (0.5x – 1.5x)'],
      [btnLangMode, '', 'Cycle subtitle display mode (B)'],
      [btnAutoPause, vi ? 'Tự dừng' : 'Auto-pause', 'Auto-pause after each caption (Q)'],
      [btnLoop, vi ? 'Lặp câu' : 'Loop', 'Loop current caption (R)'],
      [btnShadow, 'Shadowing', 'Check a shadowing transcript against this cue'],
      [btnDictate, 'Dictation', 'Toggle Dictation listening & typing mode'],
      [
        btnDrawer,
        practiceCue
          ? vi
            ? 'Danh sách'
            : 'Lines'
          : activeDrawerTab === 'transcript'
            ? vi
              ? 'Đóng'
              : 'Close'
            : vi
              ? 'Học ngay'
              : 'Learn',
        vi ? 'Học trực tiếp trên YouTube' : 'Learn on YouTube',
      ],
      [btnSaveSentence, '', saveFeedback?.error || 'Save this caption to Sentences'],
      [btnStudio, 'Studio', 'Open in Lingora Studio'],
    ] as const) {
      if (label) setLabel(button, ui(label));
      button.title = ui(title);
    }
    for (const button of [btnPrev, btnReplay, btnNext, btnLoop, btnAutoPause]) {
      button.setAttribute('aria-label', button.title);
    }
  }

  const moreControls = document.createElement('button');
  moreControls.type = 'button';
  moreControls.className = 'hud-btn more-controls';
  moreControls.hidden = true;
  function updateToolbarScroll() {
    const overflow = hud.scrollWidth - hud.clientWidth;
    const needed = overflow > (moreControls.hidden ? 0 : moreControls.offsetWidth + 2);
    if (moreControls.hidden !== !needed) moreControls.hidden = !needed;
    if (!needed) return;
    const atEnd = hud.scrollLeft + hud.clientWidth >= hud.scrollWidth - 1;
    const label =
      uiLanguage === 'vi'
        ? atEnd
          ? 'Về đầu thanh công cụ'
          : 'Xem thêm công cụ'
        : atEnd
          ? 'First controls'
          : 'More controls';
    setLabel(moreControls, atEnd ? '‹' : '›');
    if (moreControls.title !== label) {
      moreControls.title = label;
      moreControls.setAttribute('aria-label', label);
    }
  }
  moreControls.addEventListener('click', () => {
    const atEnd = hud.scrollLeft + hud.clientWidth >= hud.scrollWidth - 1;
    hud.scrollLeft = atEnd ? 0 : hud.scrollLeft + hud.clientWidth - moreControls.offsetWidth - 84;
    updateToolbarScroll();
  });
  hud.addEventListener('scroll', updateToolbarScroll, { passive: true });

  const captionTip = document.createElement('button');
  captionTip.type = 'button';
  captionTip.addEventListener('click', requestCaptions);
  captionTip.className = 'caption-tip';
  captionTip.hidden = true;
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
    captionTip,
    btnTools,
    moreControls,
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
  const controlNames = [
    'prev',
    'replay',
    'next',
    'speed',
    'mode',
    'pause',
    'loop',
    'shadow',
    'dictate',
    'history',
    'save',
    'studio',
  ];
  [...captionControls, btnStudio].forEach((control, i) => control.setAttribute('data-control', controlNames[i]!));
  for (const [button, shortcut] of [
    [btnPrev, 'a'],
    [btnReplay, 's'],
    [btnNext, 'd'],
    [btnAutoPause, 'q'],
    [btnLoop, 'r'],
    [btnLangMode, 'b'],
  ] as const)
    button.setAttribute('aria-keyshortcuts', shortcut);
  shadow.append(style, box, hud, drawer);

  const nativeStyle = document.createElement('style');
  nativeStyle.textContent =
    lessonVideoStyle +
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
      attributeFilter: ['class', 'video-id', 'aria-pressed', 'disabled', 'aria-disabled', 'hidden'],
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
      if (event.key === 'Escape' && toolsOpen && (targets.includes(hud) || targets.includes(drawer))) {
        event.preventDefault();
        event.stopPropagation();
        toolsOpen = false;
        refreshHudState();
        updateOverlayLayout();
        btnTools.focus?.({ preventScroll: true });
        return;
      }
      if (event.key === 'Escape' && activeDrawerTab !== 'none' && (targets.includes(drawer) || targets.includes(hud))) {
        event.preventDefault();
        event.stopPropagation();
        backToLesson();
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
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.defaultPrevented || event.repeat)
        return;
      const key = String(event.key || '').toLowerCase();
      if (box.classList.contains('off') && !(key === 's' && (practiceCue || cueHistory.length))) return;
      if (key === 'a') seekNeighbor(-1);
      else if (key === 's') replayCurrentCue();
      else if (key === 'd') seekNeighbor(1);
      else if (key === 'q') toggleAutoPause();
      else if (key === 'r') {
        explicitSeek = false;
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
      historyView?.();
      exerciseView?.update();
      if (activePlayer && !liveCue) showCaptionGap();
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
      translationRevealed = false;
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
      translationGeneration++;
      lastSource = '';
      lastTranslation = '';
      cueHistory.length = 0;
      liveCue = null;
      if (practiceCue) {
        practiceCue.translation = '';
        exerciseView?.update();
      }
      historyView?.();
      applySubtitleMode();
      requestId++;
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

  function showCaptionGap() {
    box.classList.add('off');
    const state = captions.state();
    const actionable = state === 'off' || state === 'delayed';
    captionTip.hidden = activeDrawerTab !== 'none' || (!!cueHistory.length && !actionable);
    if (!captionTip.hidden) {
      const vi = uiLanguage === 'vi';
      captionTip.disabled = !actionable;
      captionTip.className = actionable ? 'caption-tip hud-btn' : 'caption-tip';
      setLabel(
        captionTip,
        state === 'off'
          ? vi
            ? 'Bật CC'
            : 'Turn on CC'
          : state === 'delayed'
            ? vi
              ? 'Thử lại CC'
              : 'Retry CC'
            : state === 'unavailable'
              ? vi
                ? 'Chưa có CC'
                : 'CC unavailable'
              : vi
                ? 'Đang chờ lời thoại'
                : 'Waiting for speech',
      );
    }
    captionControls.forEach((button) => {
      button.hidden = !(
        button === btnDrawer ||
        (button === btnReplay && cueHistory.length) ||
        button === btnSpeed ||
        button === btnLangMode ||
        button === btnAutoPause ||
        (practiceCue &&
          (button === btnReplay ||
            button === btnSaveSentence ||
            button === btnSpeed ||
            button === btnDictate ||
            button === btnShadow))
      );
    });
    btnStudio.hidden = false;
    if (hud.getAttribute('data-gap') !== 'true') refreshHudState();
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
    const video = player ? mainVideo(player) : null;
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
    if (player.classList.contains('ad-showing')) {
      listening.stop();
      captions.reset();
      practiceReplay = false;
      setHostVisible(false);
      return;
    }
    if (video.playbackRate !== subtitleSpeed) applyPlaybackSpeed(subtitleSpeed);

    const cc = subtitleButton(player);
    const source = cc?.getAttribute('aria-pressed') === 'false' ? '' : renderedCaption(player);
    const changed = captions.observe(cc, source, video);

    if (!source) {
      if (captions.state() === 'off') {
        practiceReplay = false;
        loopSubtitle = false;
      } else if (lastSource && practiceReplay && !explicitSeek) {
        video.pause?.();
        practiceReplay = false;
      } else if (lastSource && !explicitSeek) {
        if (loopSubtitle) video.currentTime = currentCueStart;
        else if (autoPauseSubtitle) video.pause?.();
      }
      if (lastSource) requestId++;
      lastSource = '';
      lastTranslation = '';
      lastTranslationError = false;
      lastSecondaryTranslation = '';
      if (liveCue) {
        liveCue = null;
        historyView?.();
        exerciseView?.sync();
        refreshHudState();
      } else if (changed) historyView?.();
      showCaptionGap();
      return;
    }
    if (source === lastSource) {
      updateOverlayLayout();
      return;
    }

    listening.stop();
    const extending = !explicitSeek && growsCaption(liveCue, source, video.currentTime);
    if (lastSource && !explicitSeek && !extending && practiceReplay) {
      video.pause?.();
      practiceReplay = false;
    } else if (lastSource && !explicitSeek && !extending) {
      if (loopSubtitle) {
        video.currentTime = currentCueStart;
        return;
      }
      if (autoPauseSubtitle && typeof video.pause === 'function') video.pause();
    }
    if (!extending && typeof video.currentTime === 'number') currentCueStart = video.currentTime;

    explicitSeek = false;
    translationRevealed = false;
    lastSource = source;
    captionTip.hidden = true;
    box.scrollTop = 0;
    captionControls.forEach((button) => {
      button.hidden = false;
    });
    btnStudio.hidden = false;
    lastTranslation = '';
    lastTranslationError = false;
    lastSecondaryTranslation = '';
    const currentRequest = ++requestId;
    const translationVersion = translationGeneration;
    const requestVideoId = activeVideoId;
    const requestPlayer = activePlayer;
    renderWords(source);
    translated.textContent = '…';
    updateBlur();
    box.classList.remove('off');
    hud.classList.remove('off');
    drawer.classList.toggle('off', activeDrawerTab === 'none');
    updateOverlayLayout();

    if (
      extending &&
      liveCue &&
      cueHistory.at(-1) === liveCue &&
      practiceCue !== liveCue &&
      liveCue.score === undefined &&
      !liveCue.saved
    )
      cueHistory.pop();
    const repeated = cueHistory.find((line) => line.source === source && Math.abs(line.time - currentCueStart) < 0.5);
    if (repeated) cueHistory.splice(cueHistory.indexOf(repeated), 1);
    const historyEntry: HistoryCue = repeated ?? { source, translation: '…', time: currentCueStart };
    if (repeated) currentCueStart = repeated.time;
    liveCue = historyEntry;
    refreshHudState();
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
    historyView?.();
    exerciseView?.sync();
    if (repeated && !repeated.translationError && repeated.translation && repeated.translation !== '…') {
      lastTranslation = repeated.translation;
      updateTranslatedDisplay();
      updateOverlayLayout();
      if (subtitleMode === 'multilingual') requestSecondaryTranslation(currentRequest, source);
      return;
    }

    historyEntry.request = currentRequest;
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
          historyEntry.request !== currentRequest ||
          translationVersion !== translationGeneration ||
          requestVideoId !== currentVideoId() ||
          requestVideoId !== activeVideoId ||
          requestPlayer !== activePlayer ||
          (!cueHistory.includes(historyEntry) && practiceCue !== historyEntry)
        )
          return;
        const translation = typeof response.translation === 'string' ? response.translation : '';
        const failure =
          !transportError && typeof response.error === 'string' ? response.error : 'Translation unavailable';
        historyEntry.translation = translation || failure;
        historyEntry.translationError = !translation;
        historyView?.();
        if (practiceCue === historyEntry) exerciseView?.update();
        if (currentRequest !== requestId || liveCue !== historyEntry) return;
        lastTranslationError = !translation;
        lastTranslation = historyEntry.translation;
        updateTranslatedDisplay();
        updateOverlayLayout();
      },
    );

    if (subtitleMode === 'multilingual') requestSecondaryTranslation(currentRequest, source);
  }

  function renderWords(sentence: string) {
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
