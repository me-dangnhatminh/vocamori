import {
  normalizeSpeechRate,
  normalizeVoiceEngine,
  resolveSpeechLocale,
  type EnglishAccent,
  type VoiceEngine,
} from '@vocamori/shared';

interface SpeechOptions {
  text: string;
  language: string;
  pronunciationAccent?: EnglishAccent;
  voiceEngine?: VoiceEngine;
  speechRate?: number;
  /** The caller supplies dictionary audio that has already passed the app's URL checks. */
  audioUrl?: string;
  onEnd?: () => void;
  onError?: () => void;
  isCurrent?: () => boolean;
}

function voices(synth?: SpeechSynthesis): SpeechSynthesisVoice[] {
  try {
    return synth?.getVoices?.() ?? [];
  } catch {
    return [];
  }
}

function chooseVoice(list: SpeechSynthesisVoice[], locale: string, engine: VoiceEngine) {
  const lang = locale.toLowerCase();
  const preferred =
    engine === 'auto' ? (/Edg(?:A|iOS)?\//.test(window.navigator?.userAgent) ? 'microsoft' : 'google') : engine;
  let best: SpeechSynthesisVoice | undefined;
  let bestScore = -1;
  for (const voice of list) {
    if (engine === 'system' && !voice.localService) continue;
    const code = voice.lang.toLowerCase().replaceAll('_', '-');
    if (code.split('-')[0] !== lang.split('-')[0]) continue;
    // Preserve the requested accent before considering browser or provider preferences.
    let score = code === lang ? 100 : 0;
    if (preferred !== 'system' && voice.name.toLowerCase().includes(preferred)) score += 20;
    if (/natural/i.test(voice.name)) score += 5;
    if (voice.localService) score += 2;
    if (voice.default) score++;
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return best;
}

let active: (() => void) | undefined;

export function stopSpeech() {
  active?.();
}

/** One player per document. A stale component's cleanup cannot cancel a newer clip. */
export function playSpeech(options: SpeechOptions): () => void {
  const text = options.text.trim();
  if (options.isCurrent?.() === false) return () => {};
  stopSpeech();
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  const locale = resolveSpeechLocale(options.language, options.pronunciationAccent);
  const rate = normalizeSpeechRate(options.speechRate);
  const engine = normalizeVoiceEngine(options.voiceEngine);
  const localOnly = () => engine === 'system' || typeof window === 'undefined' || window.navigator?.onLine === false;
  let release = () => {};
  let attempt = 0;

  function stop() {
    if (active !== stop) return;
    active = undefined;
    release();
  }
  active = stop;

  function current(id: number) {
    if (active !== stop || id !== attempt) return false;
    if (options.isCurrent?.() !== false) return true;
    stop();
    return false;
  }

  function finish(id: number, success: boolean) {
    if (!current(id)) return;
    active = undefined;
    if (success) options.onEnd?.();
    else options.onError?.();
  }

  function speak(voice: SpeechSynthesisVoice | undefined, failed: () => void) {
    const id = ++attempt;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return failed();
    // A content script shares the page's speech queue. Never cancel or queue behind the host's reader.
    if (synth.speaking || synth.pending || synth.paused) return failed();
    let pending = true;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locale;
      utterance.rate = rate;
      if (voice) utterance.voice = voice;
      utterance.onend = () => {
        pending = false;
        finish(id, true);
      };
      utterance.onerror = (event) => {
        pending = false;
        if (!current(id)) return;
        if (event?.error === 'canceled' || event?.error === 'interrupted') finish(id, true);
        else failed();
      };
      release = () => {
        if (pending) synth.cancel?.();
      };
      synth.speak(utterance);
    } catch {
      pending = false;
      if (current(id)) failed();
    }
  }

  function dictionary(previous?: SpeechSynthesisVoice) {
    const id = ++attempt;
    let audio: HTMLAudioElement | undefined;
    const retryLocal = () => {
      if (!current(id)) return;
      ++attempt;
      audio?.pause?.();
      const local = chooseVoice(
        voices(synth).filter((v) => v !== previous),
        locale,
        'system',
      );
      if (local) speak(local, () => finish(attempt, false));
      else finish(attempt, false);
    };
    if (localOnly() || !options.audioUrl || typeof Audio === 'undefined') return retryLocal();
    try {
      audio = new Audio(options.audioUrl);
      release = () => audio?.pause?.();
      audio.playbackRate = rate;
      audio.onended = () => finish(id, true);
      audio.onerror = retryLocal;
      void audio.play().catch(retryLocal);
    } catch {
      retryLocal();
    }
  }

  function start(list: SpeechSynthesisVoice[]) {
    const id = ++attempt;
    const local = localOnly();
    const voice = chooseVoice(list, locale, local ? 'system' : engine);
    if (local && !voice) return finish(id, false);
    // Some browsers expose no voice list but still support speaking by locale.
    speak(voice, () => dictionary(voice));
  }

  if (!text) finish(attempt, false);
  else {
    const available = voices(synth);
    if (!available.length && synth?.getVoices && synth.addEventListener) {
      const id = ++attempt;
      const ready = (timeout: boolean) => {
        if (!current(id)) return;
        const list = voices(synth);
        if (!list.length && !timeout) return;
        release();
        start(list);
      };
      const changed = () => ready(false);
      const timer = window.setTimeout(() => ready(true), 350);
      synth.addEventListener('voiceschanged', changed);
      release = () => {
        window.clearTimeout(timer);
        synth.removeEventListener('voiceschanged', changed);
      };
    } else start(available);
  }
  return stop;
}
