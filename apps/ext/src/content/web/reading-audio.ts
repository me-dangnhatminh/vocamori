import type { DictionaryResult } from '@vocamori/shared';
import { speakPronunciation, type SpeechSettings } from '../../features/dictionary/pronunciation';
import { wordIcon } from './bubble-helpers';

/** One active clip for the page's reader. Ignore audio errors arriving after navigation. */
export function createReadingAudio(settings: () => SpeechSettings) {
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
  ) {
    const toggle = current === button;
    stop();
    if (toggle) return;
    const id = revision;
    const label = button.title;
    const card = button.closest?.('.word-card, .bubble.long');
    card?.querySelector('.speech-error')?.remove();
    current = button;
    const restore = () => {
      button.innerHTML = wordIcon('speaker');
      button.title = label;
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', 'false');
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
    const cancel = speakPronunciation(text, result, language, settings(), {
      isCurrent: () => id === revision,
      onEnd: finish,
      onError() {
        finish();
        if (!card) return;
        const error = document.createElement('p');
        error.className = 'speech-error';
        error.setAttribute('role', 'status');
        error.textContent = vi ? 'Không thể phát âm.' : 'Audio unavailable.';
        (card.querySelector('.long-content') ?? card).prepend(error);
      },
    });
    if (id === revision) {
      stopClip = () => {
        cancel();
        restore();
      };
    }
  }
  return { play, stop };
}
