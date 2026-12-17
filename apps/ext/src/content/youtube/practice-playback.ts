import type { HistoryCue } from './drawers';

export type PracticePhase = 'idle' | 'sample' | 'turn' | 'limit' | 'search' | 'missing' | 'end' | 'paused';

// Use the media clock so buffering, speed changes and manual pauses never use up a turn.
export function createPracticePlayback(
  video: () => HTMLVideoElement | null,
  available: () => boolean,
  change: (phase: PracticePhase) => void,
) {
  let phase: PracticePhase = 'idle';
  let selected: HistoryCue | undefined;
  let startTime = 0;
  let deadline = 0;
  let measured = false;
  let frame: number | undefined;
  let generation = 0;
  let matched = false;
  let lastStop = 0;
  let acceptNext: ((cue: HistoryCue) => void) | undefined;

  const running = () => phase === 'sample' || phase === 'search';
  function setPhase(next: PracticePhase) {
    generation++;
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frame = undefined;
    phase = next;
    if (next !== 'search') acceptNext = undefined;
    change(next);
  }

  function stop(next: PracticePhase) {
    const player = video();
    lastStop = player?.currentTime ?? 0;
    player?.pause();
    setPhase(next);
  }

  function tick() {
    const player = video();
    if (!running() || !player || !available() || player.seeking) return;
    if (player.ended) return stop('end');
    if (player.currentTime < deadline) return;
    stop(phase === 'search' ? 'missing' : measured ? 'turn' : 'limit');
  }

  function follow() {
    if (!window.requestAnimationFrame || !running()) return;
    frame = window.requestAnimationFrame(() => {
      frame = undefined;
      tick();
      if (running()) follow();
    });
  }

  function play(next: 'sample' | 'search', start: number, end: number) {
    const player = video();
    if (!player || !available()) return;
    // A watch-page interstitial can leave play() pending indefinitely.
    const blocked = player.closest?.('#player')?.querySelector<HTMLElement>('#error-screen:not([hidden])');
    if (blocked?.getClientRects().length) return stop('paused');
    startTime = start;
    deadline = end;
    setPhase(next);
    const attempt = generation;
    if (player.currentTime !== start) player.currentTime = start;
    void player.play?.()?.catch(() => {
      if (generation === attempt) stop('paused');
    });
    follow();
  }

  function sample(cue: HistoryCue, current: HistoryCue | null) {
    selected = cue;
    matched = current === cue;
    lastStop = cue.time;
    const duration = Math.min(12, Math.max(6, cue.source.trim().split(/\s+/u).length * 0.55 + 1));
    measured = cue.end !== undefined && cue.end > cue.time;
    play('sample', cue.time, measured ? cue.end! : cue.time + duration);
  }

  function extend() {
    if (phase !== 'limit') return;
    measured = false;
    play('sample', lastStop, lastStop + 5);
  }

  // A seek may briefly display the previous caption or an empty player.
  // The first rendered fragment of the target is not its end.
  function observe(source: string, extending: boolean) {
    const player = video();
    if (phase !== 'sample' || !selected || !player || player.seeking) return;
    const elapsed = player.currentTime - selected.time;
    if (elapsed < 0) return;
    if (source && (source === selected.source || extending || selected.source.startsWith(source + ' '))) {
      matched = true;
      return;
    }
    if (elapsed < 0.12 || (!matched && (!source || elapsed < 0.45))) return;
    if (matched && selected.end === undefined) selected.end = player.currentTime;
    stop('turn');
  }

  function search(cue: HistoryCue | undefined, onLine: (line: HistoryCue) => void) {
    const player = video();
    if (!player || !available()) return;
    const start = phase === 'missing' ? lastStop : (cue?.end ?? player.currentTime);
    selected = cue;
    if (Number.isFinite(player.duration) && start >= player.duration - 0.05) return stop('end');
    acceptNext = onLine;
    play('search', start, start + 8);
  }

  function found(line: HistoryCue) {
    if (!acceptNext || (selected && line.time <= selected.time)) return false;
    const done = acceptNext;
    reset();
    done(line);
    return true;
  }

  function reset() {
    selected = undefined;
    setPhase('idle');
  }

  function onPlay() {
    if (phase === 'idle' || running() || !available()) return false;
    if (!selected) {
      reset();
      return false;
    }
    video()?.pause();
    return true;
  }

  function hold() {
    if (running()) stop('paused');
  }

  // Replay and search also seek. Keep their media-time window intact, but
  // never run back to the old deadline after the learner scrubs away.
  function onSeeking() {
    const player = video();
    if (!player || !available() || phase === 'idle') return false;
    if (running() && player.currentTime >= startTime - 0.1 && player.currentTime < deadline) return false;
    hold();
    return true;
  }

  return {
    sample,
    extend,
    search,
    found,
    tick,
    observe,
    reset,
    hold,
    onPlay,
    onSeeking,
    phase: () => phase,
    ended: () => {
      if (running()) stop('end');
    },
    interrupted: () => {
      if (running()) setPhase('paused');
    },
  };
}
