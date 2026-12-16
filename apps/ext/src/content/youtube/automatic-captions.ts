import { chooseCaptionTrack } from './caption-tracks';
import { renderedCaption, subtitleButton } from './captions';
import { readWatchTranscript, type TranscriptLine, type TranscriptStatus } from './watch-transcript';

interface Context {
  player: HTMLElement;
  watch: HTMLElement;
  video: HTMLVideoElement;
  language: string;
  current: () => boolean;
  update: () => void;
  finish: (status: TranscriptStatus, lines: TranscriptLine[]) => void;
}

// A single bounded attempt per player and source language. DOM mutations only
// report new evidence. They never start more concurrent menu/panel operations.
export function createAutomaticCaptions() {
  let phase: 'idle' | 'selecting' | 'waiting' | 'reading' | 'native' | 'fallback' | 'manual' = 'idle';
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wake: (() => void) | undefined;
  let excluded = false;
  let staleText = '';
  let canRetry = false;

  function resume() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    const done = wake;
    wake = undefined;
    done?.();
  }

  function stop(manual = false) {
    generation++;
    phase = manual ? 'manual' : 'idle';
    resume();
    excluded = false;
    staleText = '';
    canRetry = false;
  }

  function wait(ms: number) {
    return new Promise<void>((resolve) => {
      wake = resolve;
      timer = setTimeout(resume, ms);
    });
  }

  function native(text: string) {
    if (text !== staleText) staleText = '';
    if (excluded || staleText || phase === 'selecting') return '';
    if (text && (phase === 'waiting' || phase === 'reading')) {
      phase = 'native';
      resume();
    }
    return text;
  }

  async function start(context: Context, delayed: boolean) {
    const { player, watch, video, language, current, update, finish } = context;
    const retry = phase === 'native' && delayed && canRetry;
    if (phase !== 'idle' && !retry) return;
    const attempt = ++generation;
    const valid = () => attempt === generation && current();
    const choices = { hasGenerated: false };
    const usable = () => phase === 'native';
    const text = () =>
      subtitleButton(player)?.getAttribute('aria-pressed') === 'false' ? '' : renderedCaption(player);
    const select = async (generated: boolean) => {
      phase = 'selecting';
      const before = text();
      const gear = player.querySelector<HTMLButtonElement>('.ytp-settings-button');
      const cc = subtitleButton(player);
      if (!cc || gear?.getAttribute('aria-expanded') == null || gear.disabled) return;
      const result = await chooseCaptionTrack(
        player,
        gear,
        language,
        generated,
        () => valid() && subtitleButton(player) === cc,
        choices,
      );
      if (!valid()) return;
      if (result === 'cancelled') {
        stop(true);
        update();
        return;
      }
      excluded = result === 'unmatched';
      if (result === 'selected' || result === 'generated') staleText = before;
    };
    try {
      if (!retry) {
        phase = 'selecting';
        // Let YouTube finish mounting the player after navigation or an ad.
        await wait(550);
        if (!valid()) return;
        await select(false);
        if (!valid()) return;
        canRetry = true;
        phase = 'waiting';
        if (native(text())) return;
        update();
        if (!excluded && subtitleButton(player)?.getAttribute('aria-pressed') === 'true') await wait(2400);
        if (!valid() || usable() || native(text())) return;
        if (choices.hasGenerated) {
          await select(true);
          if (!valid()) return;
          phase = 'waiting';
          update();
          if (usable() || native(text())) return;
          await wait(2000);
          if (!valid() || usable() || native(text())) return;
        }
      }
      canRetry = false;
      phase = 'reading';
      update();
      const result = await readWatchTranscript(watch, video.duration, language, valid, true);
      if (!valid() || usable() || native(text())) return;
      phase = 'fallback';
      finish(result.status, result.lines);
    } catch {
      if (valid() && !usable()) {
        phase = 'fallback';
        finish('unavailable', []);
      }
    } finally {
      if (attempt === generation) {
        if (!current()) stop();
        update();
      }
    }
  }

  return {
    start,
    stop,
    native,
    busy: () => phase === 'selecting' || phase === 'waiting' || phase === 'reading',
    reading: () => phase === 'reading',
    idle: () => phase === 'idle',
    manual: () => phase === 'manual',
  };
}
