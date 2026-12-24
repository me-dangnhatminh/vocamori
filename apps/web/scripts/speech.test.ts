import { afterEach, expect, test, vi } from 'vitest';
import { playSpeech, stopSpeech } from '@vocamori/learning-ui/speech';

function voice(name: string, lang: string, localService = false) {
  return { name, lang, localService };
}
const google = voice('Google US English', 'en-US');
const natural = voice('Microsoft Aria Online (Natural)', 'en-US');
const local = voice('Microsoft David', 'en-US', true);
const british = voice('System UK', 'en-GB', true);
const vietnamese = voice('Google Tiếng Việt', 'vi_VN');
const base = { text: 'light', language: 'en', audioUrl: '/api/dictionary/audio?url=example' };

function browser(list: ReturnType<typeof voice>[]) {
  const spoken: SpeechSynthesisUtterance[] = [];
  const audio: HTMLAudioElement[] = [];
  const events = new EventTarget();
  const synth = Object.assign(events, {
    getVoices: vi.fn(() => list),
    speak: vi.fn((utterance: SpeechSynthesisUtterance) => spoken.push(utterance)),
    cancel: vi.fn(),
  });
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(public text: string) {}
    },
  );
  const play = vi.fn(() => Promise.resolve());
  const pause = vi.fn();
  vi.stubGlobal(
    'Audio',
    class {
      play = play;
      pause = pause;
      constructor(public src: string) {
        audio.push(this as unknown as HTMLAudioElement);
      }
    },
  );
  return { synth, spoken, audio, play, pause };
}

afterEach(() => {
  stopSpeech();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('auto prefers Google in Chrome and Microsoft Natural in Edge, respecting locale, speed and manual choice', () => {
  const { spoken, audio } = browser([local, natural, google, british, vietnamese]);
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome/160');
  playSpeech({ ...base, speechRate: 0.75 });
  expect(spoken[0]).toMatchObject({ voice: google, lang: 'en-US', rate: 0.75 });
  agent.mockReturnValue('Chrome/160 Edg/160');
  playSpeech(base);
  expect(spoken[1]).toMatchObject({ voice: natural, rate: 1 });
  playSpeech({ ...base, voiceEngine: 'google' });
  expect(spoken[2].voice).toBe(google);
  playSpeech({ ...base, pronunciationAccent: 'UK', voiceEngine: 'microsoft' });
  expect(spoken[3]).toMatchObject({ voice: british, lang: 'en-GB' });
  playSpeech({ language: 'vi', text: 'ánh sáng', voiceEngine: 'microsoft' });
  expect(spoken[4]).toMatchObject({ voice: vietnamese, lang: 'vi-VN', text: 'ánh sáng' });
  expect(audio).toHaveLength(0);
});

test.each(['offline', 'system'])(
  '%s playback requires a matching local voice and never requests dictionary audio',
  (mode) => {
    const { spoken, audio } = browser([google, natural, local, vietnamese]);
    const onError = vi.fn();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(mode !== 'offline');
    const options = { ...base, onError, voiceEngine: mode === 'system' ? ('system' as const) : ('google' as const) };
    playSpeech(options);
    expect(spoken[0].voice).toBe(local);
    spoken[0].onerror?.(new Event('error') as SpeechSynthesisErrorEvent);
    expect(onError).toHaveBeenCalledOnce();
    playSpeech({ ...options, language: 'vi' });
    expect(onError).toHaveBeenCalledTimes(2);
    expect(spoken).toHaveLength(1);
    expect(audio).toHaveLength(0);
  },
);

test('waits for voiceschanged once, times out to browser locale, and releases listeners on stop', () => {
  vi.useFakeTimers();
  const { synth, spoken } = browser([]);
  const changed = () => synth.dispatchEvent(new Event('voiceschanged'));
  playSpeech(base);
  changed();
  expect(spoken).toHaveLength(0);
  synth.getVoices.mockReturnValue([google]);
  changed();
  changed();
  expect(spoken[0].voice).toBe(google);
  synth.getVoices.mockReturnValue([]);
  playSpeech({ ...base, language: 'ja' });
  vi.advanceTimersByTime(500);
  expect(spoken[1]).toMatchObject({ text: 'light', lang: 'ja-JP' });
  playSpeech(base);
  stopSpeech();
  expect(vi.getTimerCount()).toBe(0);
  synth.getVoices.mockReturnValue([local]);
  changed();
  expect(spoken).toHaveLength(2);
});

test('browser speech failure tries dictionary audio then local speech once even when play and error both fail', async () => {
  const { spoken, audio, play } = browser([google, local]);
  const onError = vi.fn(),
    onEnd = vi.fn();
  play.mockRejectedValueOnce(Error('offline'));
  playSpeech({ ...base, speechRate: 1.25, onEnd, onError });
  expect(play).not.toHaveBeenCalled();
  spoken[0].onerror?.(new Event('error') as SpeechSynthesisErrorEvent);
  expect(audio[0]).toMatchObject({ src: base.audioUrl, playbackRate: 1.25 });
  audio[0].onerror?.(new Event('error'));
  await Promise.resolve();
  expect(spoken).toHaveLength(2);
  expect(spoken[1]).toMatchObject({ voice: local, rate: 1.25 });
  audio[0].onended?.(new Event('ended'));
  expect(onEnd).not.toHaveBeenCalled();
  spoken[1].onend?.(new Event('end') as SpeechSynthesisEvent);
  expect(onEnd).toHaveBeenCalledOnce();
  expect(onError).not.toHaveBeenCalled();
});

test('an old cleanup or a late audio failure cannot interrupt the next clip', async () => {
  const { synth, spoken, audio, play, pause } = browser([google, local]);
  const onError = vi.fn(),
    onEnd = vi.fn();
  play.mockRejectedValueOnce(Error('old failure'));
  synth.speak.mockImplementationOnce(() => {
    throw Error('unavailable');
  });
  const stopOld = playSpeech({ ...base, onError, onEnd });
  expect(play).toHaveBeenCalledOnce();
  playSpeech({ ...base, text: 'new word' });
  expect(pause).toHaveBeenCalledOnce();
  synth.cancel.mockClear();
  stopOld();
  audio[0].onended?.(new Event('ended'));
  await Promise.resolve();
  expect(spoken).toHaveLength(1);
  expect(spoken[0].text).toBe('new word');
  expect(synth.cancel).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

test('navigation invalidates delayed discovery and a canceled utterance cannot trigger fallback', () => {
  const { synth, spoken, play } = browser([]);
  let current = true;
  const onError = vi.fn();
  playSpeech({ ...base, isCurrent: () => current, onError });
  current = false;
  synth.getVoices.mockReturnValue([google]);
  synth.dispatchEvent(new Event('voiceschanged'));
  expect(spoken).toHaveLength(0);
  const cancel = playSpeech({ ...base, onError });
  synth.cancel.mockImplementation(() => spoken[0].onerror?.(new Event('error') as SpeechSynthesisErrorEvent));
  cancel();
  expect(play).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

test('without synthesis, a supplied clip can finish normally and a missing clip reports one error', () => {
  const { audio } = browser([]);
  vi.stubGlobal('speechSynthesis', undefined);
  const onError = vi.fn(),
    onEnd = vi.fn();
  playSpeech({ ...base, onError, onEnd });
  audio[0].onended?.(new Event('ended'));
  expect(onEnd).toHaveBeenCalledOnce();
  expect(onError).not.toHaveBeenCalled();
  playSpeech({ ...base, audioUrl: undefined, onError });
  expect(onError).toHaveBeenCalledOnce();
});

test('a busy host page retains its speech queue and a dictionary recording can still play', () => {
  const { synth, spoken, play, pause } = browser([local]);
  Object.assign(synth, { speaking: true });
  const cancel = playSpeech(base);
  expect(spoken).toHaveLength(0);
  expect(play).toHaveBeenCalledOnce();
  cancel();
  expect(pause).toHaveBeenCalledOnce();
  expect(synth.cancel).not.toHaveBeenCalled();
});

test('invalidating a completed request never cancels newly started host speech or retries the old word', () => {
  const { synth, spoken, play } = browser([google]);
  let current = true;
  const onEnd = vi.fn();
  playSpeech({ ...base, isCurrent: () => current, onEnd });
  current = false;
  spoken[0].onend?.(new Event('end') as SpeechSynthesisEvent);
  expect(synth.cancel).not.toHaveBeenCalled();
  expect(play).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();
});

test('canceling an utterance from the browser stops the preview without trying other sources', () => {
  const { spoken, play } = browser([google, local]);
  const onEnd = vi.fn();
  playSpeech({ ...base, onEnd });
  spoken[0].onerror?.({ error: 'interrupted' } as SpeechSynthesisErrorEvent);
  expect(onEnd).toHaveBeenCalledOnce();
  expect(spoken).toHaveLength(1);
  expect(play).not.toHaveBeenCalled();
});
