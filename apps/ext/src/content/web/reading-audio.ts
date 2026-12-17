import { resolveSpeechLocale, selectPronunciation, type DictionaryResult, type EnglishAccent } from '@vocamori/shared';
import { wordIcon } from './bubble-helpers';

/** One active clip for the page's reader. Ignore audio errors arriving after navigation. */
export function createReadingAudio() {
  let current: HTMLButtonElement | undefined;
  let stopClip: (() => void) | undefined;
  let revision = 0;
  function stop() {
    revision++;
    const finish = stopClip;
    stopClip = undefined;
    current = undefined;
    finish?.();
  }
  function play(
    button: HTMLButtonElement,
    text: string,
    language: string,
    vi: boolean,
    result?: Pick<DictionaryResult, 'pronunciations'>,
    accent?: EnglishAccent,
  ) {
    const toggle = current === button;
    stop();
    if (toggle) return;
    const id = revision;
    const label = button.title;
    current = button;
    let audio: HTMLAudioElement | undefined;
    let speech: SpeechSynthesisUtterance | undefined;
    const restore = () => {
      button.innerHTML = wordIcon('speaker');
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', 'false');
    };
    stopClip = () => {
      audio?.pause();
      if (speech) window.speechSynthesis?.cancel();
      restore();
    };
    const finish = () => {
      if (id !== revision) return;
      revision++;
      current = undefined;
      stopClip = undefined;
      restore();
    };
    button.innerHTML = wordIcon('stop');
    button.title = vi ? 'Dừng phát âm' : 'Stop playback';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', 'true');
    function fallback() {
      if (id !== revision) return;
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return finish();
      speech = new SpeechSynthesisUtterance(text);
      speech.lang = resolveSpeechLocale(language, accent);
      speech.onend = speech.onerror = finish;
      window.speechSynthesis.speak(speech);
    }
    const url = language === 'en' && selectPronunciation(result?.pronunciations, accent || 'US')?.audio;
    if (!url) return fallback();
    try {
      audio = new Audio(url);
      audio.onended = finish;
      void audio.play().catch(fallback);
    } catch {
      fallback();
    }
  }
  return { play, stop };
}
