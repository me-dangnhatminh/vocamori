import {
  siteAllowed,
  type YoutubePreferences,
  DEFAULT_PREFERENCES,
  SUBTITLE_SPEED_OPTIONS,
  resolveUiLanguage,
  translateFixedUi,
  type CapturedCaption,
  type SubtitleFontSize,
  type SubtitleLanguageMode,
} from '@vocamori/shared';
import { onStorageChanged } from '../../platform/storage';
import {
  changedPreferences,
  readPreferencesWithCallback,
  saveContentPreferences,
} from '../../features/preferences/client';
import { sendRuntimeMessageWithCallback as sendMessage } from '../../platform/messaging';
import { openHistory, type HistoryCue, type PracticeMode } from './drawers';
import { openPractice } from './practice-view';
import { createPracticePlayback } from './practice-playback';
import { createPlayerControls, playerButtonStyle } from './player-controls';
import { createStudyDeck, lookupIsOpen } from './study-deck';
import { createStudyGuide } from './study-guide';
import focusStyles from './focus.css?inline';
import { createStudyPanel } from './study-panel';
import { chooseCaptionTrack, toggleCaptions, type TrackResult } from './caption-tracks';
import {
  firstAfter,
  adjacentLine,
  lineAt,
  readWatchTranscript,
  type TranscriptLine,
  type TranscriptStatus,
} from './watch-transcript';
import { createTranslationBuffer, withNeighbors } from './translation-buffer';
import { createCaptionView } from './caption-view';
import { createAutomaticCaptions } from './automatic-captions';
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
  let freshLine: HistoryCue | undefined;
  let armedMode: PracticeMode | undefined;
  let externalSeek = false;
  let returnTime: number | undefined;
  let lastPractice: { cue: HistoryCue; position: number } | undefined;
  const historySearch = { query: '', review: false, saved: false };
  let collapsed = false;
  let preferredLanguages = { sourceLanguage, targetLanguage };
  let integrated = false;
  let highCaptions = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let slowReplay = false;
  const captions = createCaptionMonitor();
  const automatic = createAutomaticCaptions();
  const translations = createTranslationBuffer((request, done) => {
    sendMessage({ type: 'translate-caption', ...request }, done);
  });
  let preferences = { ...DEFAULT_PREFERENCES };
  let attemptedBuffer = false;
  let bufferedTrack = false;
  let transcript: (TranscriptLine & HistoryCue)[] = [];
  let transcriptStatus: TranscriptStatus = 'off';
  let transcriptRequest = 0;
  let replayRange = false;
  function forgetTranscript() {
    transcriptRequest++;
    translations.interrupt();
    bufferedTrack = false;
    transcript = [];
    transcriptStatus = 'off';
    replayRange = false;
  }
  let trackRequest: symbol | undefined;
  let trackResult: TrackResult | undefined;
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
    translations.reset();
    attemptedBuffer = false;
    automatic.stop();
    forgetTranscript();
    historySearch.query = '';
    historySearch.review = false;
    historySearch.saved = false;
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
  host.id = 'vocamori-extension-root';
  host.lang = uiLanguage;
  host.style.cssText =
    'all:initial;container-type:size;position:absolute;inset:0;z-index:2147483646;pointer-events:none;display:none;' +
    'flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;' +
    'padding:8px 8px var(--vocamori-bottom-clearance,8px);box-sizing:border-box;overflow:visible';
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
  const view = createCaptionView(
    host,
    box,
    original,
    () => ({
      ...preferences,
      language: sourceLanguage,
      target: targetLanguage,
      ui: uiLanguage,
      engine: preferences.translationEngine,
      current: !practiceCue && !armedMode && !collapsed && !document.hidden && isCurrentPlayer() ? activeVideo : null,
      allowed: siteAllowed('www.youtube.com', preferences.siteMode, preferences.siteRules),
      targetOnly: subtitleMode === 'target',
    }),
    () => {
      if (historyView) {
        historyView();
        scheduleLayout();
      }
    },
  );
  const guide = createStudyGuide(
    view,
    () => preferences,
    () => sourceLanguage,
  );
  function renderWords(text: string, previousLength = 0, keep = false) {
    const line = activeVideo && transcript.length ? lineAt(transcript, activeVideo.currentTime) : undefined;
    view.render(text, line ? { start: line.time, end: line.end } : undefined, previousLength, keep);
  }

  function canPrepare() {
    return (
      preferences.youtubeBuffer &&
      subtitleMode !== 'original' &&
      !practiceCue &&
      !armedMode &&
      !collapsed &&
      !document.hidden &&
      isCurrentPlayer() &&
      !activeVideo?.seeking &&
      !activeVideo?.ended
    );
  }

  // A successful native track usually prevents YouTube's transcript fallback.
  // Try the same bounded, visible panel once while live CC keeps working.
  async function discoverBuffer(video: HTMLVideoElement) {
    const watch = activePlayer?.closest<HTMLElement>('ytd-watch-flexy');
    if (
      !watch ||
      watch.getAttribute('video-id') !== activeVideoId ||
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      automatic.manual() ||
      automatic.busy() ||
      attemptedBuffer ||
      (!liveCue && activeDrawerTab !== 'transcript') ||
      transcriptStatus !== 'off'
    )
      return;
    attemptedBuffer = true;
    const generation = transcriptRequest;
    const valid = () =>
      generation === transcriptRequest &&
      activeVideo === video &&
      (canPrepare() || (activeDrawerTab === 'transcript' && !document.hidden && isCurrentPlayer())) &&
      !automatic.manual() &&
      !automatic.busy() &&
      !trackRequest &&
      transcriptStatus === 'off' &&
      activePlayer?.closest('ytd-watch-flexy') === watch &&
      watch.getAttribute('video-id') === activeVideoId;
    try {
      const result = await readWatchTranscript(watch, video.duration, sourceLanguage, valid, true);
      if (!valid() || result.status !== 'ready') return;
      // Keep native CC if this panel cannot cover the current position.
      const line = lineAt(result.lines, video.currentTime);
      if (!line && activeDrawerTab !== 'transcript') return;
      bufferedTrack = true;
      applyTranscript('ready', result.lines);
      scheduleScan();
    } catch {
      /* Optional transcript unavailable. Live CC remains active. */
    }
  }
  function prepare(video: HTMLVideoElement) {
    if (!canPrepare() || video.paused) {
      translations.stopAhead();
      return;
    }
    if (!transcript.length) {
      void discoverBuffer(video);
      return;
    }
    const index = firstAfter(transcript, video.currentTime) - 1;
    translations.prepare(transcript, index, video.currentTime, video.playbackRate || 1, {
      source: '',
      sourceLanguage,
      language: targetLanguage,
      engine: captionEngine,
    });
  }
  function refreshDisplay() {
    translations.stopAhead();
    if (bufferedTrack && !preferences.youtubeBuffer && activeDrawerTab === 'none') {
      forgetTranscript();
      attemptedBuffer = false;
    }
    if (lastSource) renderWords(lastSource);
    applySubtitleMode();
    scheduleScan();
  }
  let shortcutsEnabled = true;
  let preferenceNotice = '';
  let preferenceVersion = 0;
  function remember(patch: Parameters<typeof saveContentPreferences>[0]) {
    const version = ++preferenceVersion;
    preferenceNotice = '';
    void saveContentPreferences(patch).catch((error) => {
      if (version !== preferenceVersion) return;
      const vi = uiLanguage === 'vi';
      preferenceNotice =
        error instanceof Error && error.message === 'Sign in to sync settings'
          ? vi
            ? 'Đã lưu trên thiết bị'
            : 'Saved on this device'
          : vi
            ? 'Chưa xác nhận lưu cài đặt. Hãy thử lại.'
            : 'Could not confirm settings. Try again.';
      controls.refresh();
    });
  }
  function setYoutube(
    patch: Partial<YoutubePreferences> & {
      subtitleFontSize?: SubtitleFontSize;
      subtitleMode?: SubtitleLanguageMode;
      autoPauseSubtitle?: boolean;
    },
  ) {
    if (
      subtitleMode === 'original' &&
      patch.subtitleMode &&
      patch.subtitleMode !== 'original' &&
      liveCue &&
      !liveCue.translation
    )
      lastSource = '';
    preferences = { ...preferences, ...patch };
    if (patch.subtitleFontSize) applyFontSize(patch.subtitleFontSize);
    subtitleMode = patch.subtitleMode ?? subtitleMode;
    autoPauseSubtitle = patch.autoPauseSubtitle ?? autoPauseSubtitle;
    translationRevealed = false;
    view.refresh();
    exerciseView?.sync();
    refreshDisplay();
    refreshHudState();
    remember(patch);
  }

  function applyFontSize(size: SubtitleFontSize) {
    const sizes = { sm: [15, 13], md: [19, 16], lg: [24, 20] } as const;
    const selected = sizes[size];
    box.setAttribute('data-size', size);
    box.style.fontSize = `${selected[0]}px`;
    translated.style.fontSize = `${selected[1]}px`;
  }

  // The toolbar stays in the player even when the lesson moves beside it.
  const hud = document.createElement('div');
  hud.className = 'hud off';
  const recover = document.createElement('button');
  recover.type = 'button';
  recover.className = 'hud-btn recover-transcript';
  recover.hidden = true;
  recover.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!event.isTrusted || recover.hidden || !canOfferTranscript() || !isCurrentPlayer()) return;
    if (transcriptStatus !== 'off') return showDrawer('transcript');
    void loadTranscript(false);
  });
  recover.addEventListener('dblclick', (event) => event.stopPropagation());
  recover.addEventListener('keydown', (event) => event.stopPropagation());

  const drawer = document.createElement('aside');
  drawer.className = 'drawer off';
  drawer.id = 'vocamori-caption-drawer';
  const panel = createStudyPanel(drawer, shadow, YOUTUBE_OVERLAY_STYLES, updateOverlayLayout, leavePractice);
  function wakeControls() {
    if (idleTimer !== undefined) clearTimeout(idleTimer);
    hud.setAttribute('data-idle', 'false');
    idleTimer = undefined;
    if (!activeVideo || activeVideo.paused || !window.setTimeout) return;
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (!activeVideo?.paused) hud.setAttribute('data-idle', 'true');
    }, 2300);
  }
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
    // Handle lesson shortcuts before isolating the event from the YouTube player.
    if (event.key !== 'Escape') {
      handleShortcut(event);
      event.stopPropagation();
    }
  });

  function getVideoElement() {
    return activePlayer && activeVideo && activePlayer.contains(activeVideo) ? activeVideo : null;
  }

  const listening = createListeningLoop(getVideoElement, () => historyView?.());

  const playback = createPracticePlayback(
    getVideoElement,
    () => !!activePlayer && !navigationPending && !disposed && !activePlayer.classList.contains('ad-showing'),
    (phase) => {
      if (phase !== 'sample') finishSlowReplay();
      if (phase !== 'idle') exerciseView?.onPhase(phase);
      if (armedMode) {
        if (phase !== 'search') {
          armedMode = undefined;
          applySubtitleMode();
        }
        historyView?.();
      }
    },
  );
  function setNativeCaptionsHidden(hidden: boolean) {
    if (!activePlayer) return;
    if (activePlayer.classList.contains('vocamori-captions-active') !== hidden) {
      setClassFlag(activePlayer, 'vocamori-captions-active', hidden);
    }
  }

  function detachActivePlayer() {
    deck.clear();
    stopGuide();
    view.detach();
    translations.reset();
    playerGeneration++;
    controls.detach();
    preferenceVersion++;
    preferenceNotice = '';
    integrated = false;
    ({ sourceLanguage, targetLanguage } = preferredLanguages);
    automatic.stop();
    forgetTranscript();
    trackRequest = undefined;
    trackResult = undefined;
    externalSeek = false;
    returnTime = undefined;
    if (idleTimer !== undefined) clearTimeout(idleTimer);
    idleTimer = undefined;
    collapsed = false;
    host.setAttribute('data-collapsed', 'false');
    panel.restore();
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
    // The next player reuses this shadow root, sometimes before any cues arrive.
    box.classList.add('off');
    original.replaceChildren();
    translated.textContent = '';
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
      view.cancel();
      translations.stopAhead();
      controls.detach();
      integrated = false;
      panel.setVisible(false);
      deck.hide();
      stopGuide();
      if (activePlayer?.classList.contains('ad-showing')) playback.interrupted();
      else playback.hold();
      exerciseView?.suspend();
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
    integrated = controls.mount(activePlayer);
    const hadDeck = deck.active();
    const docked = panel.mount(activePlayer, uiLanguage, hadDeck, preferences.youtubeTheme);
    panelTools.hidden = integrated || !docked;
    hud.hidden = (integrated || docked) && !toolsOpen;
    updateTranscriptOffer();
    if (host.getAttribute('data-docked') !== String(docked)) {
      host.setAttribute('data-docked', String(docked));
      // ID references only resolve inside the same shadow root.
      for (const button of [btnShadow, btnDictate, btnDrawer]) {
        if (docked) button.removeAttribute('aria-controls');
        else button.setAttribute('aria-controls', drawer.id);
      }
    }
    btnPosition.hidden = activeDrawerTab !== 'none' && !docked;
    if (!layoutPlayerOverlay(activePlayer, { host, box, hud, drawer, docked })) {
      setHostVisible(false);
      return false;
    }
    panel.setVisible(true);
    const reading =
      activeDrawerTab === 'transcript' &&
      (preferences.youtubeDisplay === 'full' || preferences.youtubeDisplay === 'karaoke') &&
      !armedMode &&
      (subtitleMode === 'bilingual' || subtitleMode === 'original' || subtitleMode === 'multilingual');
    const writing = exerciseView;
    if (!collapsed && !toolsOpen && (reading || writing)) {
      const cue = writing ? practiceCue : (liveCue ?? cueHistory.at(-1) ?? null);
      deck.update(
        activePlayer,
        activeVideo,
        panel.focused(),
        writing,
        cue,
        subtitleMode === 'original' ? '' : cue === liveCue ? translated.textContent || '' : cue?.translation || '',
      );
    } else deck.clear();
    if (docked && deck.active() !== hadDeck)
      panel.mount(activePlayer, uiLanguage, deck.active(), preferences.youtubeTheme);
    startGuide();
    updateToolbarScroll();
    setNativeCaptionsHidden(
      !collapsed &&
        (activeDrawerTab === 'dictation' ||
          armedMode === 'dictation' ||
          !!exerciseView?.masked() ||
          !box.classList.contains('off')),
    );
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
        playback.tick();
        if (!collapsed && host.style.display !== 'none') {
          view.tick(video.currentTime);
          historyView?.tick(video);
          deck.tick();
          if (!transcript.length || lineAt(transcript, video.currentTime)?.time === liveCue?.time) prepare(video);
        }
        // An unchanged timestamped segment needs no player layout or DOM scan.
        // The observer still catches native CC updates and control replacement.
        if (transcript.length) {
          const line = lineAt(transcript, video.currentTime);
          if (line?.time !== liveCue?.time || line?.source !== liveCue?.source) scheduleScan();
        } else if (!liveCue || renderedCaption(player) !== lastSource) scheduleScan();
      },
      listenerOptions,
    );
    video.addEventListener(
      'seeking',
      () => {
        view.cancel();
        translations.interrupt();
        listening.onSeek();
        historyView?.onSeek(video.currentTime);
        if (playback.onSeeking()) exerciseView?.suspend();
        externalSeek = true;
        // The loop itself seeks to the cue start. A scrub elsewhere takes priority,
        // even if native CC still displays the old line while buffering.
        if (loopSubtitle && Math.abs(video.currentTime - currentCueStart) > 0.1) {
          loopSubtitle = false;
          refreshHudState();
        }
        replayRange = true;
        if (transcript.length) scheduleScan();
      },
      listenerOptions,
    );
    video.addEventListener('loadedmetadata', scheduleScan, listenerOptions);
    video.addEventListener('seeked', scheduleScan, listenerOptions);
    player.addEventListener(
      'click',
      (event) => {
        if (!event.isTrusted || player !== activePlayer) return;
        const control = (event.target as Element)?.closest?.(
          '.ytp-subtitles-button, .ytp-settings-button, .ytp-menuitem[role=menuitemradio]',
        );
        if (!control) return;
        if (control.classList.contains('ytp-settings-button')) {
          if (automatic.busy()) automatic.stop(true);
          return;
        }
        if (
          control.classList.contains('ytp-subtitles-button') ||
          control
            .closest('.ytp-panel')
            ?.querySelector('.ytp-menuitem-label')
            ?.textContent?.normalize('NFC')
            .match(/^(Off|Tắt)$/iu)
        ) {
          preferNative();
        }
      },
      { ...listenerOptions, capture: true },
    );
    video.addEventListener(
      'ended',
      () => {
        historyView?.tick(video);
        playback.ended();
      },
      listenerOptions,
    );
    video.addEventListener(
      'pause',
      () => {
        translations.stopAhead();
        if (video.paused) {
          stopGuide();
          deck.tick();
          finishSlowReplay();
          if (!video.ended) playback.interrupted();
        }
        wakeControls();
      },
      listenerOptions,
    );
    video.addEventListener(
      'play',
      () => {
        view.cancel();
        if (!video.paused && host.style.display !== 'none') {
          playback.onPlay();
          deck.tick();
          startGuide();
        }
        wakeControls();
      },
      listenerOptions,
    );
    player.addEventListener('pointermove', wakeControls, listenerOptions);
    player.addEventListener(
      'pointerdown',
      (event) => {
        if (!event.composedPath().includes(box) && !event.composedPath().includes(view.tip)) view.cancel();
        wakeControls();
      },
      listenerOptions,
    );
    player.addEventListener('focusin', wakeControls, listenerOptions);
    wakeControls();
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
    slowReplay = false;
    subtitleSpeed = rate;
    const video = getVideoElement();
    if (video) {
      try {
        video.playbackRate = rate;
      } catch {}
    }
    if (persist) remember({ subtitleSpeed: rate });
  }

  function finishSlowReplay() {
    if (slowReplay) applyPlaybackSpeed(subtitleSpeed);
  }

  function playLine(cue: HistoryCue, slow = false) {
    exerciseView?.interrupt();
    finishSlowReplay();
    if (!practiceCue) return seek(cue.time, true);
    explicitSeek = liveCue !== cue;
    loopSubtitle = false;
    playback.sample(cue, liveCue);
    if (slow && activeVideo && playback.phase() === 'sample') {
      slowReplay = true;
      activeVideo.playbackRate = Math.max(0.5, subtitleSpeed * 0.75);
    }
  }

  function seek(time: number, play = false) {
    const video = getVideoElement();
    if (!video) return;
    playback.hold();
    explicitSeek = !liveCue || time !== liveCue.time;
    if (explicitSeek) loopSubtitle = false;
    refreshHudState();
    video.currentTime = Math.max(0, time);
    if (play)
      void video.play?.()?.catch(() => {
        if (video === activeVideo && video.paused) {
          finishSlowReplay();
        }
      });
  }

  function seekNeighbor(direction: 1 | -1) {
    const video = getVideoElement();
    if (!video) return;
    if (transcript.length) {
      const target = adjacentLine(transcript, video.currentTime, direction);
      if (target) seek(target.time);
      return;
    }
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
    if (cue) playLine(cue);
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
    setClassFlag(box, 'masked', !!practiceCue || armedMode === 'dictation');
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

  function leaveExercise() {
    stopGuide();
    deck.clear();
    if (transcriptStatus === 'loading') forgetTranscript();
    if (armedMode || practiceCue) playback.hold();
    playback.reset();
    freshLine = undefined;
    armedMode = undefined;
    finishSlowReplay();
    exerciseView?.dispose();
    exerciseView = undefined;
  }

  function resetDrawer() {
    leaveExercise();
    listening.stop();
    const hadOpenDrawer = activeDrawerTab !== 'none';
    toolsOpen = false;
    lastPractice = undefined;
    activeDrawerTab = 'none';
    returnTime = undefined;
    practiceCue = null;
    historyView?.dispose();
    historyView = undefined;
    exerciseView = undefined;
    drawer.classList.add('off');
    drawer.replaceChildren?.();
    if (hadOpenDrawer || hud.getAttribute('data-view') === 'tools') refreshHudState();
  }

  function closeDrawer() {
    if (
      practiceCue &&
      returnTime !== undefined &&
      activeVideo &&
      returnTime > activeVideo.currentTime &&
      isCurrentPlayer() &&
      !activeVideo.ended
    )
      seek(returnTime);
    returnTime = undefined;
    resetDrawer();
    applySubtitleMode();
    if (!lastSource) showCaptionGap();
    updateOverlayLayout();
    if (integrated && !controls.open()) controls.focus();
    else if (!integrated) btnDrawer.focus?.({ preventScroll: true });
  }

  function leavePractice() {
    if (armedMode) drawerOptions.cancelSearch();
    if (practiceCue) backToLesson();
  }

  function exitLessonLayer() {
    if (historyView?.dismissSearch()) return;
    if (practiceCue || armedMode) leavePractice();
    else if (panel.focused()) panel.backToPanel();
    else closeDrawer();
  }

  function selectLayout(focus: boolean) {
    if (!focus) panel.backToPanel();
    else if (!panel.requestFocus()) return;
    if (activeDrawerTab === 'none') showDrawer('transcript');
    else updateOverlayLayout();
  }

  function backToLesson() {
    if (!practiceCue) {
      closeDrawer();
      return;
    }
    const prior = practiceCue;
    showDrawer('transcript');
    lastPractice = { cue: prior, position: drawerOptions.clock() };
    historyView?.focusLine(prior);
  }

  const panelTools = document.createElement('button');
  panelTools.type = 'button';
  panelTools.className = 'hud-btn panel-tools';
  panelTools.setAttribute('data-icon', 'tools');
  panelTools.addEventListener('click', () => {
    btnTools.click();
    if (toolsOpen) btnTools.focus({ preventScroll: true });
  });

  const drawerOptions = {
    layoutButton: panel.toggle,
    panelTools,
    view,
    guide,
    speed: () => subtitleSpeed,
    rate: (rate: number) => applyPlaybackSpeed(rate, true),
    layout: scheduleLayout,
    font: () => preferences.subtitleFontSize,
    resizeText: (subtitleFontSize: SubtitleFontSize) => setYoutube({ subtitleFontSize }),
    clock: () => activeVideo?.currentTime ?? 0,
    showTranslation: () => subtitleMode !== 'original',
    toggleTranslation: () => setYoutube({ subtitleMode: subtitleMode === 'original' ? 'bilingual' : 'original' }),
    beginRange(time: number) {
      loopSubtitle = false;
      seek(time, true);
    },
    preferences: () => preferences,
    setYoutube,
    drawer,
    language: () => uiLanguage,
    current: () => liveCue,
    replay: playLine,
    save: saveLine,
    pause: () => {
      playback.hold();
      getVideoElement()?.pause?.();
    },
    phase: playback.phase,
    more: playback.extend,
    armed: () => armedMode,
    start: startPractice,
    searchNext: (cue: HistoryCue, found: (line: HistoryCue) => void) => {
      exerciseView?.interrupt();
      explicitSeek = false;
      playback.search(cue, found);
    },
    cancelSearch: () => {
      const first = !!armedMode;
      playback.hold();
      if (first) playback.reset();
    },
    back: backToLesson,
    close: closeDrawer,
    listening,
    history: cueHistory,
    timeline: () => transcript,
    playingLine: () => lineAt(transcript, activeVideo?.currentTime ?? 0),
    browse: () => {
      if (isCurrentPlayer() && !trackRequest && !automatic.busy() && activeDrawerTab === 'transcript')
        void loadTranscript(true);
    },
    search: historySearch,
    captionState: captions.state,
    enableSubtitles: requestCaptions,
    toolsOpen: () => toolsOpen,
    transcript: () => ({
      status: automatic.reading() ? ('loading' as const) : transcriptStatus,
      count: transcript.length,
    }),
    useTranscript,
    track: () => ({
      language: sourceLanguage,
      busy: !!trackRequest || (automatic.busy() && !automatic.reading()),
      result: trackResult,
    }),
    settings: () => activePlayer?.querySelector<HTMLButtonElement>('.ytp-settings-button') ?? null,
    openSettings: () => {
      if (!isCurrentPlayer()) return;
      automatic.stop(true);
      const settings = drawerOptions.settings();
      if (settings && settings.getAttribute('aria-expanded') !== 'true') settings.click();
    },
    resume: () => {
      const position =
        practiceCue && returnTime !== undefined && returnTime > (getVideoElement()?.currentTime ?? 0)
          ? returnTime
          : undefined;
      backToLesson();
      if (position !== undefined) seek(position);
      if (getVideoElement()?.ended) return;
      void getVideoElement()
        ?.play?.()
        ?.catch(() => {});
    },
  };

  const deck = createStudyDeck(drawerOptions, shadow, YOUTUBE_OVERLAY_STYLES, {
    move: seekNeighbor,
    replay: replayCurrentCue,
    range: () => historyView?.range,
    back: exitLessonLayer,
  });
  let guideFrame: number | undefined;
  function stopGuide() {
    if (guideFrame !== undefined) window.cancelAnimationFrame?.(guideFrame);
    guideFrame = undefined;
  }
  function hasGuide() {
    return (
      historyView ||
      exerciseView?.speaking ||
      (!collapsed &&
        view.animating() &&
        !box.classList.contains('off') &&
        host.getAttribute('data-study-deck') === null)
    );
  }
  function startGuide() {
    if (
      !activeVideo ||
      activeVideo.paused ||
      !hasGuide() ||
      !transcript.length ||
      guideFrame !== undefined ||
      !window.requestAnimationFrame ||
      document.hidden ||
      host.style.display === 'none'
    )
      return;
    guideFrame = window.requestAnimationFrame(() => {
      guideFrame = undefined;
      if (!activeVideo || !hasGuide() || activePlayer?.classList.contains('ad-showing')) return;
      view.tick(activeVideo.currentTime);
      historyView?.tick(activeVideo);
      exerciseView?.tick();
      deck.tick();
      startGuide();
    });
  }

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

  function preferNative() {
    automatic.stop(true);
    forgetTranscript();
    explicitSeek = true;
    captions.reset();
    historyView?.();
    scheduleScan();
  }

  function applyTranscript(status: TranscriptStatus, lines: TranscriptLine[]) {
    transcript = lines.map((line) => {
      const seen = cueHistory.find((cue) => cue.fromTranscript && cue.time === line.time && cue.source === line.source);
      return Object.assign(seen ?? { translation: '', fromTranscript: true }, line);
    });
    transcriptStatus = status;
    historyView?.();
    if (lines.length) {
      listening.stop();
      explicitSeek = true;
      replayRange = false;
      captions.reset();
    }
  }

  function autoSelect(player: HTMLElement, video: HTMLVideoElement) {
    if (
      automatic.manual() ||
      automatic.busy() ||
      transcript.length ||
      practiceCue ||
      collapsed ||
      document.hidden ||
      !(video.readyState >= 1) ||
      video.ended
    )
      return;
    const delayed = captions.state() === 'delayed';
    if (!automatic.idle() && !delayed) return;
    const watch = player.closest<HTMLElement>('ytd-watch-flexy');
    const id = activeVideoId;
    if (!watch || watch.getAttribute('video-id') !== id || player.classList.contains('ytp-settings-shown')) return;
    const language = sourceLanguage;
    const current = () =>
      !document.hidden &&
      !collapsed &&
      isCurrentPlayer() &&
      activePlayer === player &&
      activeVideo === video &&
      sourceLanguage === language &&
      player.closest('ytd-watch-flexy') === watch &&
      watch.getAttribute('video-id') === id;
    void automatic.start(
      {
        player,
        watch,
        video,
        language,
        current,
        update: () => {
          historyView?.();
          scheduleScan();
        },
        finish: applyTranscript,
      },
      delayed,
    );
  }

  function useTranscript(event: MouseEvent) {
    if (!event.isTrusted || !isCurrentPlayer() || trackRequest || activeDrawerTab !== 'transcript') return;
    if (automatic.reading() || transcriptStatus === 'loading' || transcript.length) return preferNative();
    return loadTranscript(true);
  }
  async function loadTranscript(fromLesson: boolean) {
    automatic.stop(true);
    const player = activePlayer!;
    const watch = player.closest<HTMLElement>('ytd-watch-flexy');
    const id = activeVideoId;
    if (!watch || watch.getAttribute('video-id') !== id) {
      transcriptStatus = 'unavailable';
      historyView?.();
      return;
    }
    const request = ++transcriptRequest;
    const valid = () =>
      request === transcriptRequest &&
      isCurrentPlayer() &&
      activePlayer === player &&
      player.closest('ytd-watch-flexy') === watch &&
      watch.getAttribute('video-id') === id &&
      (!fromLesson || activeDrawerTab === 'transcript');
    transcriptStatus = 'loading';
    const duration = activeVideo!.duration;
    historyView?.();
    try {
      const result = await readWatchTranscript(watch, duration, sourceLanguage, valid);
      if (!valid()) return;
      applyTranscript(result.status, result.lines);
    } catch {
      if (valid()) transcriptStatus = 'unavailable';
    } finally {
      if (request === transcriptRequest) {
        if (transcriptStatus === 'loading') forgetTranscript();
        historyView?.();
        scheduleScan();
      }
    }
  }

  async function requestCaptions() {
    const player = activePlayer;
    if (trackRequest || transcriptStatus === 'loading' || !player || !isCurrentPlayer()) return;
    automatic.stop(true);
    forgetTranscript();
    const cc = subtitleButton(player);
    if (!cc) return;
    const language = sourceLanguage;
    const token = Symbol();
    trackRequest = token;
    historyView?.();
    const valid = () =>
      trackRequest === token &&
      player === activePlayer &&
      sourceLanguage === language &&
      isCurrentPlayer() &&
      subtitleButton(player) === cc;
    const retry = captions.state() === 'delayed' && !renderedCaption(player);
    const gear = drawerOptions.settings();
    try {
      if (gear?.getAttribute('aria-expanded') != null && !gear.disabled) {
        const result = await chooseCaptionTrack(player, gear, language, retry, valid);
        if (!valid() || result === 'cancelled') return;
        trackResult = result;
        if (result !== 'current') {
          if (result !== 'manual') captions.reset();
          return;
        }
      }
      const toggled = toggleCaptions(cc, retry, valid);
      if ((typeof toggled === 'boolean' ? toggled : await toggled) && valid()) captions.reset();
    } finally {
      if (trackRequest === token) {
        trackRequest = undefined;
        historyView?.();
        scheduleScan();
      }
    }
  }

  function requestPractice() {
    if (!activePlayer?.closest?.('ytd-watch-flexy') || panel.requestFocus()) return true;
    const notice = document.createElement('div');
    notice.className = 'practice-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = uiLanguage === 'vi' ? 'Mở rộng cửa sổ để luyện tập.' : 'Enlarge the window to practice.';
    (activeDrawerTab === 'none' ? shadow : drawer.children[0]!).append(notice);
    setTimeout(() => notice.remove(), 3500);
    return false;
  }

  function startPractice(mode: PracticeMode) {
    if (armedMode === mode && playback.phase() === 'search') {
      drawerOptions.cancelSearch();
      return;
    }
    const resume =
      lastPractice &&
      lastPractice.position === drawerOptions.clock() &&
      (cueHistory.includes(lastPractice.cue) || transcript.some((line) => line === lastPractice?.cue))
        ? lastPractice.cue
        : undefined;
    const candidate = practiceCue ?? resume ?? liveCue ?? cueHistory.at(-1);
    if (candidate) return showDrawer(mode, candidate);
    if (!requestPractice()) return;
    listening.stop();
    armedMode = mode;
    updateOverlayLayout();
    applySubtitleMode();
    playback.search(undefined, (line) => showDrawer(mode, line));
  }

  function showDrawer(tab: PracticeMode | 'transcript', cue = liveCue ?? practiceCue) {
    if (tab !== 'transcript' && (!cue || !requestPractice())) return;
    view.cancel();
    translations.stopAhead();
    leaveExercise();
    listening.stop();
    collapsed = false;
    host.setAttribute('data-collapsed', 'false');
    toolsOpen = false;
    activeDrawerTab = tab;
    historyView?.dispose();
    historyView = undefined;
    exerciseView = undefined;
    drawer.classList.remove('off');
    drawer.scrollTop = 0;
    if (tab === 'transcript') {
      practiceCue = null;
      returnTime = undefined;
      historyView = openHistory(drawerOptions, showDrawer);
      scheduleScan();
    } else if (cue) {
      returnTime ??= getVideoElement()?.currentTime;
      getVideoElement()?.pause?.();
      practiceCue = cue;

      exerciseView = openPractice(drawerOptions, tab, cue, (selected) => {
        practiceCue = selected;
        scheduleLayout();
        getVideoElement()?.pause?.();
        playLine(selected);
        refreshHudState();
      });
    }
    applySubtitleMode();
    refreshHudState();
    if (!liveCue) showCaptionGap();
    else updateOverlayLayout();
    exerciseView?.showInput();
    if (cue && tab !== 'transcript') playLine(cue);
  }
  function toggleDrawer(tab: PracticeMode | 'transcript') {
    if (activeDrawerTab === tab) closeDrawer();
    else if (tab === 'transcript') showDrawer(tab);
    else startPractice(tab);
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
    selectSubtitleMode(
      SUBTITLE_MODE_CYCLE[(index + 1) % SUBTITLE_MODE_CYCLE.length] ?? DEFAULT_PREFERENCES.subtitleMode,
    );
  }
  function selectSubtitleMode(mode: SubtitleLanguageMode) {
    translationRevealed = false;
    const wasOriginal = subtitleMode === 'original';
    subtitleMode = mode;
    if (wasOriginal && mode !== 'original' && liveCue && !liveCue.translation) lastSource = '';
    refreshDisplay();
    refreshHudState();
    remember({ subtitleMode });
  }

  function toggleAutoPause() {
    autoPauseSubtitle = !autoPauseSubtitle;
    refreshHudState();
    remember({ autoPauseSubtitle });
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
      historyView?.stopRange();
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
  let saveFeedback: { cue: HistoryCue; error: string; label: string } | null = null;
  const btnSaveSentence = makeHudBtn('Save line', 'Save this caption to Sentences', () =>
    saveLine(practiceCue ?? liveCue),
  );
  function saveLine(selected: HistoryCue | null) {
    if (!selected || selected.saved || selected.saveState === 'pending') return;
    selected.saveState = 'pending';
    historyView?.();
    exerciseView?.sync();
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
      if (!stillSameVideo()) return;
      if (response.error) selected.saveState = 'failed';
      else {
        delete selected.saveState;
        selected.saved = true;
      }
      historyView?.();
      exerciseView?.sync();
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
          if (translation) {
            if (targetLang === targetLanguage && sourceLang === sourceLanguage && !selected.request) {
              selected.translation = translation;
              delete selected.translationError;
            }
            save(translation);
          } else showResult({ error: 'Translation unavailable' });
        },
      );
  }
  const btnStudio = makeHudBtn('Studio', 'Open in VocaMori Studio', () => {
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

  function returnFromTools() {
    if (integrated) controls.focus();
    else if (!panelTools.hidden) panelTools.focus?.({ preventScroll: true });
    else btnTools.focus?.({ preventScroll: true });
  }
  const btnTools = makeHudBtn('', '', () => {
    toolsOpen = !toolsOpen;
    if (!toolsOpen) returnFromTools();
    hud.scrollLeft = 0;
  });
  btnTools.setAttribute('data-control', 'tools');
  function setLabel(button: HTMLButtonElement, label: string) {
    if (button.textContent !== label) button.textContent = label;
  }

  function refreshHudState() {
    const vi = uiLanguage === 'vi';
    controls.refresh();
    btnPosition.textContent = vi ? 'Phụ đề phía trên' : 'Captions on top';
    btnPosition.setAttribute('aria-pressed', String(highCaptions));
    btnCollapse.hidden = activeDrawerTab !== 'none';
    btnCollapse.textContent = vi ? 'Thu gọn' : 'Minimize';
    captionSettings.title = vi ? 'Cài đặt phụ đề' : 'Caption settings';
    captionSettings.setAttribute('aria-label', captionSettings.title);
    captionSettings.hidden = integrated;
    btnRestore.title = vi ? 'Hiện VocaMori' : 'Show VocaMori';
    btnRestore.setAttribute('aria-label', btnRestore.title);
    const view = toolsOpen ? 'tools' : practiceCue ? 'exercise' : activeDrawerTab === 'transcript' ? 'lesson' : 'watch';
    if (hud.getAttribute('data-view') !== view) {
      hud.setAttribute('data-view', view);
      historyView?.();
      hud.scrollLeft = 0;
    }
    hud.setAttribute('data-gap', String(!liveCue));
    hud.setAttribute('data-quiet', String(view === 'watch' && !collapsed));
    const controlsTitle = toolsOpen ? (vi ? 'Quay lại' : 'Back') : vi ? 'Tốc độ và phụ đề' : 'Playback and captions';
    panelTools.title = controlsTitle;
    panelTools.setAttribute('aria-label', controlsTitle);
    panelTools.setAttribute('aria-expanded', String(toolsOpen));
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
    const savingLine = !!selected && selected.saveState === 'pending';
    btnSaveSentence.disabled = savingLine || !!selected?.saved;
    const saveLabel = saveFeedback
      ? ui(saveFeedback.label)
      : selected?.saved
        ? vi
          ? 'Đã lưu'
          : 'Saved'
        : uiLanguage === 'vi'
          ? 'Lưu câu'
          : 'Save line';
    setLabel(btnSaveSentence, savingLine ? ui('Saving…') : saveLabel);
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
      [btnSaveSentence, '', saveFeedback?.error ? 'Save failed' : 'Save this caption to Sentences'],
      [btnStudio, 'Studio', 'Open in VocaMori Studio'],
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

  const btnPosition = makeHudBtn('', '', () => {
    highCaptions = !highCaptions;
    host.setAttribute('data-high', String(highCaptions));
  });
  const btnCollapse = makeHudBtn('', '', () => {
    view.cancel();
    translations.stopAhead();
    collapsed = true;
    if (automatic.busy()) automatic.stop();
    // Let a manual request finish closing the panel it opened. Scanning and
    // translation remain suspended until the learner restores the overlay.
    trackRequest = undefined;
    toolsOpen = false;
    loopSubtitle = false;
    host.setAttribute('data-collapsed', 'true');
    if (integrated && !controls.open()) controls.focus();
    else if (!integrated) btnRestore.focus?.({ preventScroll: true });
  });
  const btnRestore = makeHudBtn('', '', () => {
    collapsed = false;
    host.setAttribute('data-collapsed', 'false');
    wakeControls();
    if (integrated && !controls.open()) controls.focus();
    else if (!integrated) btnDrawer.focus?.({ preventScroll: true });
    scheduleScan();
  });
  btnRestore.className = 'hud-btn restore';
  btnRestore.setAttribute('data-icon', 'history');
  btnPosition.classList.add('extra-tool');
  btnCollapse.classList.add('extra-tool');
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
    btnPosition,
    btnCollapse,
    btnRestore,
  );
  const captionSettings = makeHudBtn('⚙', 'Caption settings', () => controls.toggle());
  captionSettings.classList.add('extra-tool');
  hud.append(captionSettings);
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
  shadow.append(style, box, hud, drawer, recover, view.tip);

  // A manual CC choice suspends automatic recovery. Keep a direct way out
  // when the player never renders speech, even if its bar replaces our HUD.
  function canOfferTranscript() {
    return (
      !collapsed &&
      !toolsOpen &&
      activeDrawerTab === 'none' &&
      !liveCue &&
      !transcript.length &&
      !trackRequest &&
      !automatic.busy() &&
      captions.state() === 'delayed' &&
      !activeVideo?.ended &&
      activePlayer?.closest('ytd-watch-flexy')?.getAttribute('video-id') === activeVideoId
    );
  }

  function updateTranscriptOffer() {
    const show = canOfferTranscript();
    if (recover.hidden === show) {
      recover.hidden = !show;
      if (show) wakeControls();
    }
    if (!show) return;
    const vi = uiLanguage === 'vi';
    recover.disabled = transcriptStatus === 'loading';
    setLabel(
      recover,
      recover.disabled
        ? vi
          ? 'Đang tải bản chép lời…'
          : 'Loading transcript…'
        : transcriptStatus === 'off'
          ? vi
            ? 'CC chưa có lời · Dùng bản chép lời'
            : 'No CC yet · Use transcript'
          : vi
            ? 'Xem tùy chọn phụ đề'
            : 'Show caption options',
    );
  }

  function hasDraft() {
    return cueHistory.some((line) => !!(line.drafts?.dictation || line.drafts?.shadowing));
  }
  function sourceStatus(vi: boolean) {
    if (saveFeedback) return ui(saveFeedback.label);
    if (automatic.busy() || trackRequest || transcriptStatus === 'loading')
      return vi ? 'Đang tìm phụ đề…' : 'Finding captions…';
    if (transcript.length)
      return vi ? `Bản chép lời · ${transcript.length} đoạn` : `Transcript · ${transcript.length} segments`;
    if (liveCue) return 'YouTube CC · ' + sourceLanguage.toUpperCase();
    if (transcriptStatus === 'filtered') return vi ? 'Xóa tìm kiếm trong bản chép lời' : 'Clear the transcript search';
    if (transcriptStatus === 'language') return vi ? 'Phụ đề khác ngôn ngữ đang học' : 'Caption language mismatch';
    if (transcriptStatus === 'unavailable' || captions.state() === 'unavailable')
      return vi ? 'Chưa có phụ đề' : 'Captions unavailable';
    if (captions.state() === 'off') return vi ? 'CC đang tắt' : 'CC is off';
    if (captions.state() === 'delayed')
      return vi
        ? 'CC chưa có lời. Mở bài học để chọn nguồn khác.'
        : 'No CC yet. Open the lesson to choose another source.';
    return vi ? 'Đang chờ lời thoại' : 'Waiting for speech';
  }

  const controls = createPlayerControls(shadow, {
    available: isCurrentPlayer,
    keys: () => {
      shortcutsEnabled = !shortcutsEnabled;
    },
    recovery: () => showDrawer('transcript'),
    triggerState: () => ({ vi: uiLanguage === 'vi', visible: !collapsed }),
    state: () => {
      const selected = practiceCue ?? liveCue;
      const vi = uiLanguage === 'vi';
      return {
        vi,
        visible: !collapsed,
        lesson: activeDrawerTab !== 'none',
        focused: panel.focused(),
        canFocus: panel.canFocus() && !document.fullscreenElement,
        practicing: !!practiceCue || !!armedMode,
        hasCue: !!selected,
        saved: !!selected?.saved,
        saving: !!selected && selected.saveState === 'pending',
        source: !automatic.manual() ? 'auto' : transcriptStatus === 'off' ? 'cc' : 'transcript',
        sourceStatus: sourceStatus(vi),
        notice: !!saveFeedback || automatic.busy() || !!trackRequest,
        language: sourceLanguage,
        target: targetLanguage,
        youtube: preferences,
        mode: subtitleMode,
        rate: subtitleSpeed,
        pause: autoPauseSubtitle,
        hasDraft: hasDraft(),
        shortcutsEnabled,
        preferenceNotice,
      };
    },
    toggle: () => {
      if (collapsed) btnRestore.click();
      else {
        if (activeDrawerTab !== 'none') closeDrawer();
        trackRequest = undefined;
        btnCollapse.click();
      }
    },
    lesson: selectLayout,
    replay: replayCurrentCue,
    neighbor: seekNeighbor,
    save: () => btnSaveSentence.click(),
    mode: selectSubtitleMode,
    youtube: setYoutube,
    rate: (value) => {
      applyPlaybackSpeed(value, true);
      refreshHudState();
    },
    pause: toggleAutoPause,
    more: () => {
      toolsOpen = true;
      refreshHudState();
      updateOverlayLayout();
      btnTools.focus({ preventScroll: true });
    },
    language: (value) => {
      if (practiceCue || armedMode || hasDraft() || value === sourceLanguage) return;
      captions.reset();
      saveFeedback = null;
      sourceLanguage = value;
      targetLanguage = value === 'en' ? 'vi' : 'en';
      trackRequest = undefined;
      trackResult = undefined;
      resetCaptureIfNeeded();
      scheduleScan();
    },
    source: (choice) => {
      if (practiceCue || armedMode) return;
      // Pin the transcript already selected by Auto without reopening YouTube's panel.
      if (choice === 'transcript' && transcript.length) {
        bufferedTrack = false;
        automatic.stop(true);
        historyView?.();
        return;
      }
      trackRequest = undefined;
      trackResult = undefined;
      forgetTranscript();
      captions.reset();
      explicitSeek = true;
      if (choice === 'auto') {
        attemptedBuffer = false;
        automatic.stop();
      } else if (choice === 'transcript') void loadTranscript(false);
      else void requestCaptions();
      historyView?.();
      scheduleScan();
    },
  });

  const nativeStyle = document.createElement('style');
  nativeStyle.textContent =
    playerButtonStyle +
    lessonVideoStyle +
    focusStyles +
    '.vocamori-captions-active .ytp-caption-window-container{opacity:0!important;visibility:hidden!important}';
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
    preferences = settings;
    preferredLanguages = { sourceLanguage, targetLanguage };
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
      attributeFilter: ['class', 'video-id', 'theater', 'dark', 'aria-pressed', 'disabled', 'aria-disabled', 'hidden'],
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
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        view.cancel();
        translations.stopAhead();
        if (automatic.busy()) automatic.stop();
        playback.hold();
        exerciseView?.suspend();
      }
      scheduleScan();
    },
    eventOptions,
  );
  window.addEventListener('blur', () => view.cancel(), eventOptions);
  window.addEventListener(
    'pagehide',
    () => {
      playback.hold();
      exerciseView?.suspend();
    },
    eventOptions,
  );
  document.addEventListener('fullscreenchange', scheduleScan, eventOptions);
  document.addEventListener('enterpictureinpicture', scheduleScan, { ...eventOptions, capture: true });
  document.addEventListener('leavepictureinpicture', scheduleScan, { ...eventOptions, capture: true });
  window.addEventListener?.('resize', scheduleLayout, { ...eventOptions, passive: true });
  window.addEventListener?.('scroll', scheduleLayout, { ...eventOptions, passive: true, capture: true });
  window.addEventListener?.('orientationchange', scheduleLayout, { ...eventOptions, passive: true });
  window.addEventListener?.('hashchange', scheduleScan, eventOptions);

  document.addEventListener('keydown', handleShortcut, eventOptions);
  function handleShortcut(event: KeyboardEvent) {
    if (event.key === 'Escape' && (lookupIsOpen() || event.defaultPrevented || event.isComposing)) return;
    if (event.key === 'Escape') view.cancel(true);
    else if ([' ', 'k', 'K', 'ArrowLeft', 'ArrowRight'].includes(event.key)) view.cancel();
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented ||
      controls.open() ||
      !enabled ||
      collapsed ||
      !activePlayer ||
      host.style.display === 'none'
    )
      return;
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
      returnFromTools();
      return;
    }
    if (
      event.key === 'Escape' &&
      activeDrawerTab !== 'none' &&
      (panel.focused() || targets.includes(drawer) || targets.includes(hud))
    ) {
      event.preventDefault();
      event.stopPropagation();
      exitLessonLayer();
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
    if (
      event.key === 'Enter' &&
      (event.ctrlKey || event.metaKey) &&
      !event.repeat &&
      historyView &&
      targets.includes(drawer)
    ) {
      event.preventDefault();
      event.stopPropagation();
      replayCurrentCue();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat) return;
    if (!shortcutsEnabled && /^[a-z]$/i.test(event.key)) return;
    if (exerciseView?.shortcut(event)) return;
    if (event.isTrusted && historyView && targets.includes(drawer) && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      seekNeighbor(event.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    const key = String(event.key || '').toLowerCase();
    if (key === 'c' && event.isTrusted && !event.shiftKey) {
      preferNative();
      return;
    }
    if (box.classList.contains('off') && !(key === 's' && (practiceCue || cueHistory.length))) return;
    if (!['a', 's', 'd', 'q', 'r', 'b'].includes(key) || (practiceCue && key !== 's')) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    if (key === 'a') seekNeighbor(-1);
    else if (key === 's') replayCurrentCue();
    else if (key === 'd') seekNeighbor(1);
    else if (key === 'q') toggleAutoPause();
    else if (key === 'r') {
      historyView?.stopRange();
      explicitSeek = false;
      loopSubtitle = !loopSubtitle;
      refreshHudState();
    } else if (key === 'b') cycleSubtitleMode();
  }

  const unsubscribeStorage = onStorageChanged((changes, area) => {
    if (area !== 'sync') return;
    const settings = changedPreferences(changes);
    preferences = { ...preferences, ...settings };
    const viewChanged = Object.keys(settings).some(
      (key) => key.startsWith('youtube') || key === 'siteMode' || key === 'siteRules',
    );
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
    // A different surface can change the defaults during an exercise.
    const applyPair = !practiceCue && !armedMode && !hasDraft();
    const mustTranslate = Boolean(
      (applyPair && (changes.sourceLanguage || changes.targetLanguage)) ||
      changes.subtitleSecondaryLanguage ||
      changes.captionEngine ||
      changes.siliconflowModel,
    );
    const mustRescan = Boolean(changes.enabled || mustTranslate);
    enabled = settings.enabled ?? enabled;
    if (settings.sourceLanguage || settings.targetLanguage) {
      preferredLanguages = {
        sourceLanguage: settings.sourceLanguage ?? preferredLanguages.sourceLanguage,
        targetLanguage: settings.targetLanguage ?? preferredLanguages.targetLanguage,
      };
      if (applyPair) {
        sourceLanguage = preferredLanguages.sourceLanguage;
        targetLanguage = preferredLanguages.targetLanguage;
        trackRequest = undefined;
        trackResult = undefined;
      }
    }

    if (settings.subtitleSecondaryLanguage) {
      secondaryLanguage = settings.subtitleSecondaryLanguage;
      lastSecondaryTranslation = '';
    }
    captionEngine = settings.captionEngine ?? captionEngine;
    if (settings.subtitleMode) {
      translationRevealed = false;
      if (subtitleMode === 'original' && settings.subtitleMode !== 'original' && liveCue && !liveCue.translation)
        lastSource = '';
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
      for (const line of transcript) {
        line.translation = '';
        delete line.translationError;
        delete line.request;
      }
      translations.reset();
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
    if (viewChanged) exerciseView?.sync();
    if (viewChanged || mustTranslate || settings.subtitleMode) {
      view.refresh();
      refreshDisplay();
    }
    if (mustRescan) scanCaptions();
    else scheduleLayout();
  });

  onDispose?.(() => {
    disposed = true;
    view.detach();
    translations.reset();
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
    const actionable = !automatic.busy() && !transcript.length && (state === 'off' || state === 'delayed');

    captionTip.hidden = !!transcript.length || activeDrawerTab !== 'none' || (!!cueHistory.length && !actionable);
    if (!captionTip.hidden) {
      const vi = uiLanguage === 'vi';
      captionTip.disabled = !actionable;
      captionTip.className = actionable ? 'caption-tip hud-btn' : 'caption-tip';
      setLabel(
        captionTip,
        automatic.busy()
          ? vi
            ? 'Đang tìm phụ đề gốc…'
            : 'Finding original captions…'
          : transcriptStatus === 'language'
            ? vi
              ? 'Chưa có phụ đề đúng ngôn ngữ'
              : 'No matching captions'
            : state === 'off'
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

  function hideVocaMori() {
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
      hideVocaMori();
      return;
    }

    attachToPlayer(player, video, videoId);
    resetCaptureIfNeeded();
    if (player.classList.contains('ad-showing')) {
      if (automatic.busy()) automatic.stop();
      if (transcriptStatus === 'loading') forgetTranscript();
      finishSlowReplay();
      listening.stop();
      captions.reset();
      playback.interrupted();
      setHostVisible(false);
      return;
    }
    if (collapsed) {
      updateOverlayLayout();
      return;
    }
    if (!slowReplay && video.playbackRate !== subtitleSpeed) applyPlaybackSpeed(subtitleSpeed);

    const cc = subtitleButton(player);
    autoSelect(player, video);
    const native = automatic.native(cc?.getAttribute('aria-pressed') === 'false' ? '' : renderedCaption(player));
    view.connect();
    if (
      activeDrawerTab === 'transcript' &&
      video.readyState >= 1 &&
      !document.hidden &&
      !attemptedBuffer &&
      !trackRequest &&
      transcriptStatus === 'off'
    ) {
      void discoverBuffer(video);
    }
    if (native && !bufferedTrack && transcriptStatus !== 'off' && !automatic.manual() && !practiceCue) {
      forgetTranscript();
      explicitSeek = true;
      historyView?.();
    }
    // Replay only intervals previously observed in this player. Never infer a line from a CC toggle.
    if (native || cc?.getAttribute('aria-pressed') !== 'true') replayRange = false;
    const timed = transcript.length
      ? lineAt(transcript, video.currentTime)
      : replayRange
        ? cueHistory.findLast(
            (line) =>
              !line.fromTranscript &&
              line.end !== undefined &&
              line.time <= video.currentTime &&
              video.currentTime < line.end &&
              line.end - line.time <= 30,
          )
        : undefined;
    // A gap in an automatically discovered transcript can still have live CC.
    // Keep the browsable track and never attach live text to the previous segment.
    const fromTranscript = !!timed && !!transcript.length;
    const source = timed?.source ?? (transcript.length && !bufferedTrack ? '' : native);
    const changed = captions.observe(cc, source, video);
    const moved = externalSeek || video.seeking;
    const extending = !timed && !explicitSeek && !moved && growsCaption(liveCue, source, video.currentTime);
    const same =
      source === lastSource &&
      (!source || !!liveCue?.fromTranscript === fromTranscript) &&
      (!timed || timed.time === liveCue?.time);
    const watchBoundary =
      !historyView?.looping() && !practiceCue && !armedMode && lastSource && !explicitSeek && !moved && !extending;
    if (!video.seeking) externalSeek = false;
    if (!same) {
      if (
        liveCue &&
        !moved &&
        !explicitSeek &&
        !extending &&
        liveCue.end === undefined &&
        video.currentTime > liveCue.time &&
        captions.state() !== 'off'
      ) {
        liveCue.end = video.currentTime;
      }
      playback.observe(source, extending);
    }
    playback.tick();

    if (!source) {
      view.cancel();
      translations.interrupt();
      if (captions.state() === 'off') {
        loopSubtitle = false;
      } else if (watchBoundary) {
        if (loopSubtitle) video.currentTime = currentCueStart;
        else if (!collapsed && autoPauseSubtitle) video.pause?.();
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
    if (same) {
      updateOverlayLayout();
      return;
    }

    listening.stop();
    if (watchBoundary) {
      if (loopSubtitle) {
        video.currentTime = currentCueStart;
        return;
      }
      if (!collapsed && autoPauseSubtitle && typeof video.pause === 'function') video.pause();
    }
    if (!extending && typeof video.currentTime === 'number') currentCueStart = timed?.time ?? video.currentTime;

    explicitSeek = false;
    translationRevealed = false;
    const previousLength = extending ? lastSource.length : 0;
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
    renderWords(source, previousLength);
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
      !liveCue.saved &&
      !liveCue.drafts?.dictation &&
      !liveCue.drafts?.shadowing
    )
      cueHistory.pop();
    // Only automatically discovered lines can grow, and only up to the learner's first action.
    if (
      extending &&
      liveCue &&
      liveCue === freshLine &&
      liveCue === practiceCue &&
      playback.phase() === 'sample' &&
      !liveCue.saved &&
      exerciseView?.canGrow()
    ) {
      liveCue.source = source;
      liveCue.translation = '…';
      exerciseView.refreshPrompt();
    }
    const retained = cueHistory.find(
      (line) =>
        !!line.fromTranscript === fromTranscript &&
        line.source === source &&
        Math.abs(line.time - currentCueStart) < 0.5,
    );
    if (retained) cueHistory.splice(cueHistory.indexOf(retained), 1);
    const repeated = fromTranscript ? timed : retained;
    const historyEntry: HistoryCue = repeated ?? {
      source,
      translation: '…',
      time: currentCueStart,
      fromTranscript,
    };
    if (repeated) currentCueStart = repeated.time;
    if (timed?.end !== undefined) historyEntry.end = timed.end;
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
    if (playback.phase() === 'search' && !extending && playback.found(historyEntry)) freshLine = historyEntry;
    historyView?.();
    exerciseView?.sync();
    if (activeDrawerTab !== 'none') updateOverlayLayout();
    if (repeated && !repeated.translationError && repeated.translation && repeated.translation !== '…') {
      lastTranslation = repeated.translation;
      updateTranslatedDisplay();
      updateOverlayLayout();
      if (subtitleMode === 'multilingual') requestSecondaryTranslation(currentRequest, source);
      return;
    }

    if (subtitleMode === 'original' && !practiceCue && !armedMode) {
      historyEntry.translation = '';
      translated.textContent = '';
      return;
    }
    historyEntry.request = currentRequest;
    const request = { source, sourceLanguage, language: targetLanguage, engine: captionEngine };
    const index = fromTranscript ? firstAfter(transcript, video.currentTime) - 1 : -1;
    translations.present(
      preferences.youtubeBuffer ? withNeighbors(request, transcript, index) : request,
      (response) => {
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
        const failure = 'Translation unavailable';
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
      extending,
    );

    if (subtitleMode === 'multilingual') requestSecondaryTranslation(currentRequest, source);
  }
}
