import { t, formatPhonetic, isRecord, type DataRecord, type YoutubePreferences } from '@vocamori/shared';
import { wordHeader, wordPeek } from '../web/word-card';
import { wordIcon } from '../web/bubble-helpers';
import { cardButton } from '../web/card-tools';
import { speakPronunciation, type SpeechSettings } from '../../features/dictionary/pronunciation';
import { sendRuntimeMessageWithCallback as send } from '../../platform/messaging';

interface Environment {
  current: () => HTMLVideoElement | null;
  options: () => YoutubePreferences & SpeechSettings;
  pair: () => { sourceLanguage: string; targetLanguage: string; engine: string; vi: boolean };
  open: (word: string, context: string, node: HTMLElement) => void;
}

export function createWordHover(host: HTMLElement, env: Environment) {
  const tip = document.createElement('div');
  tip.className = 'caption-lookup vm-card vm-word';
  tip.hidden = true;
  let listen: HTMLButtonElement | undefined;
  let stopAudio: (() => void) | undefined;
  let pauseTimer: ReturnType<typeof setTimeout> | undefined;
  let lookupTimer: ReturnType<typeof setTimeout> | undefined;
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  let owner: HTMLVideoElement | null = null;
  let version = 0;
  let selected: { word: string; sentence: string; node: HTMLElement } | undefined;
  function cancel(resume = false) {
    version++;
    stopAudio?.();
    stopAudio = undefined;
    if (listen) listen.onclick = null;
    if (pauseTimer !== undefined) clearTimeout(pauseTimer);
    if (lookupTimer !== undefined) clearTimeout(lookupTimer);
    if (leaveTimer !== undefined) clearTimeout(leaveTimer);
    tip.hidden = true;
    if (host.shadowRoot && tip.parentNode && tip.parentNode !== host.shadowRoot) host.shadowRoot.append(tip);
    selected = undefined;
    const video = owner;
    owner = null;
    if (resume && video && video === env.current() && video.paused && !video.seeking && !video.ended)
      video.play()?.catch(() => {});
  }
  function leave() {
    if (pauseTimer !== undefined) clearTimeout(pauseTimer);
    if (lookupTimer !== undefined) clearTimeout(lookupTimer);
    if (leaveTimer !== undefined) clearTimeout(leaveTimer);
    leaveTimer = setTimeout(() => cancel(true), 200);
  }
  function enter(node: HTMLElement, word: string, sentence: string, saved: boolean) {
    const video = env.current();
    if (!video) return;
    const previous = owner;
    cancel();
    if (previous === video) owner = video;
    const ticket = version;
    const valid = () => ticket === version && video === env.current() && node.isConnected !== false && !video.seeking;
    const { youtubePause, youtubeHover } = env.options();
    if (youtubePause)
      pauseTimer = setTimeout(() => {
        if (valid() && !video.paused && !video.ended) {
          owner = video;
          video.pause();
        }
      }, 300);
    if (youtubeHover === 'off' || (!saved && youtubeHover === 'saved')) return;
    lookupTimer = setTimeout(() => {
      if (!valid()) return;
      const { sourceLanguage, targetLanguage, vi, engine } = env.pair();
      selected = { node, word, sentence };
      function display(data: DataRecord) {
        if (!valid()) return;
        const { header, title, actions } = wordHeader(word);
        const row = document.createElement('div');
        row.className = 'pronunciation';
        const ipa = document.createElement('span');
        ipa.className = 'word-ipa';
        ipa.textContent =
          formatPhonetic(data.phonetic) || (sourceLanguage === 'en' ? (vi ? 'Chưa có IPA' : 'IPA unavailable') : '');
        const label = t(vi ? 'vi' : 'en', 'listen');
        const speaker = document.createElement('button');
        speaker.type = 'button';
        listen = speaker;
        const soundState = (playing: boolean, name: string) => {
          speaker.innerHTML = wordIcon(playing ? 'stop' : 'speaker');
          speaker.title = name;
          speaker.setAttribute('aria-label', name);
          speaker.setAttribute('aria-pressed', String(playing));
        };
        soundState(false, label);
        row.append(ipa, speaker);
        title.append(row);
        actions.append(cardButton(vi ? 'Đóng' : 'Close', 'close', () => cancel(true)));
        tip.replaceChildren(
          header,
          wordPeek(data, vi, () => {
            if (selected) env.open(selected.word, selected.sentence, selected.node);
          }),
        );
        speaker.onclick = (event) => {
          event.stopPropagation();
          if (!valid()) return;
          let playing = true;
          const reset = () => {
            playing = false;
            stopAudio = undefined;
            soundState(false, label);
          };
          if (stopAudio) {
            stopAudio();
            reset();
            return;
          }
          soundState(true, vi ? 'Dừng' : 'Stop');
          const cleanup = speakPronunciation(word, data, sourceLanguage, env.options(), {
            isCurrent: valid,
            onEnd: reset,
            onError() {
              reset();
              soundState(false, vi ? 'Thử lại' : 'Retry');
            },
          });
          if (playing) stopAudio = cleanup;
        };
        // The reading deck lives in a separate shadow root below the player.
        // Position its quick card in the same coordinate space as the word.
        const root = node.getRootNode?.() as ShadowRoot | undefined;
        const below = root?.host?.id === 'vocamori-study-deck';
        const owner = below ? root : host.shadowRoot;
        if (owner && tip.parentNode !== owner) owner.append(tip);
        tip.hidden = false;
        const rect = node.getBoundingClientRect(),
          bounds = (below ? root.host : host).getBoundingClientRect();
        const left = rect.left + rect.width / 2 - bounds.left - tip.offsetWidth / 2;
        tip.style.left = Math.max(6, Math.min(left, bounds.width - tip.offsetWidth - 6)) + 'px';
        const top = rect.top - bounds.top - tip.offsetHeight - 6;
        tip.style.top =
          (top >= 4 || (below && rect.top >= tip.offsetHeight + 10)
            ? top
            : Math.max(4, Math.min(rect.bottom - bounds.top + 5, bounds.height - tip.offsetHeight))) + 'px';
      }
      const translate = () =>
        send(
          {
            type: 'translate-selection',
            hover: true,
            text: word,
            context: sentence,
            sourceLanguage,
            language: targetLanguage,
            engine,
          },
          display,
        );
      if (saved) {
        send(
          { type: 'reading-tools', action: 'offline', item: { word, sourceLanguage, targetLanguage } },
          (response) => {
            if (!valid()) return;
            if (isRecord(response.result)) display(response.result);
            else if (!response.error) translate();
          },
        );
      } else translate();
    }, 400);
  }
  tip.addEventListener('pointerenter', () => {
    if (leaveTimer !== undefined) clearTimeout(leaveTimer);
  });
  tip.addEventListener('pointerleave', leave);
  tip.addEventListener('click', (event) => event.stopPropagation());
  return { tip, cancel, enter, leave };
}
