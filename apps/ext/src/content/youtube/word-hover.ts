import { t, senseGroups, formatPhonetic, isRecord, type DataRecord, type YoutubePreferences } from '@vocamori/shared';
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
  tip.className = 'caption-lookup';
  tip.hidden = true;
  const header = document.createElement('div');
  header.className = 'caption-lookup-heading';
  const heading = document.createElement('strong');
  const listen = document.createElement('button');
  listen.type = 'button';
  header.append(heading, listen);
  let stopAudio: (() => void) | undefined;
  const details = document.createElement('span');
  const more = document.createElement('button');
  more.type = 'button';
  tip.append(header, details, more);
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
    listen.onclick = null;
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
        heading.textContent = [word, formatPhonetic(data.phonetic), data.partOfSpeech]
          .filter((x) => typeof x === 'string' && x && x !== 'unknown')
          .join(' · ');
        details.textContent =
          typeof data.translation === 'string' ? data.translation : vi ? 'Chưa có nghĩa' : 'No translation';
        if (Array.isArray(data.senses) && data.senses.length)
          details.textContent = senseGroups(data.senses)
            .map(([label, items]) => label + ' ' + items.map((item) => item.text).join('; '))
            .join(' · ');
        more.textContent = vi ? 'Mở thẻ từ' : 'Open word card';
        const label = t(vi ? 'vi' : 'en', 'listen');
        listen.textContent = label;
        listen.onclick = (event) => {
          event.stopPropagation();
          if (!valid()) return;
          let playing = true;
          const reset = () => {
            playing = false;
            stopAudio = undefined;
            listen.textContent = label;
          };
          if (stopAudio) {
            stopAudio();
            reset();
            return;
          }
          listen.textContent = vi ? 'Dừng' : 'Stop';
          const cleanup = speakPronunciation(word, data, sourceLanguage, env.options(), {
            isCurrent: valid,
            onEnd: reset,
            onError() {
              reset();
              listen.textContent = vi ? 'Thử lại' : 'Retry';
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
  more.addEventListener('click', (event) => {
    event.stopPropagation();
    if (selected) env.open(selected.word, selected.sentence, selected.node);
  });
  return { tip, cancel, enter, leave };
}
