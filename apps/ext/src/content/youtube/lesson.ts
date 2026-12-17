import type { HistoryCue } from './drawers';

// Rolling CC often appends a few words per frame. A pinned attempt always
// keeps its own snapshot, even if the live line is extended afterwards.
export function growsCaption(previous: HistoryCue | null, source: string, time: number) {
  return (
    !!previous &&
    time >= previous.time &&
    time - previous.time < 6 &&
    source.length > previous.source.length &&
    (source.startsWith(previous.source + ' ') ||
      (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(previous.source.at(-1) || '') &&
        source.startsWith(previous.source)))
  );
}

export function followingLine(history: HistoryCue[], selected: HistoryCue, review: boolean) {
  const candidates = history
    .filter((line) => {
      if (line === selected || (line.source === selected.source && Math.abs(line.time - selected.time) < 0.5))
        return false;
      return review ? line.score !== undefined && line.score < 100 : line.score === undefined;
    })
    .sort((a, b) => a.time - b.time);
  return candidates.find((line) => line.time > selected.time) ?? candidates[0];
}

// Only alter the selected video in wide learning mode. YouTube retains its
// inline dimensions so they take effect again as soon as the class is gone.
export function setLessonVideo(video: HTMLVideoElement | null, width = 0, height = 0) {
  if (!video) return;
  if (width) {
    video.style.setProperty?.('--vocamori-width', width + 'px');
    video.style.setProperty?.('--vocamori-height', height + 'px');
    if (!video.classList.contains('vocamori-lesson-video')) video.classList.add('vocamori-lesson-video');
  } else if (video.classList.contains('vocamori-lesson-video')) {
    video.classList.remove('vocamori-lesson-video');
    video.style.removeProperty?.('--vocamori-width');
    video.style.removeProperty?.('--vocamori-height');
  }
}

export const lessonVideoStyle = `
#movie_player:has(video.vocamori-lesson-video) {background-color:#0b0e14!important}
#movie_player video.vocamori-lesson-video {
  width:var(--vocamori-width)!important;
  height:var(--vocamori-height)!important;
  left:0!important;top:0!important;object-fit:contain!important;
  object-position:center!important;
}`;

// A temporary listening exercise for players without usable CC. Nothing is
// recorded or persisted. Seeking out of the range returns control to YouTube.
export function createListeningLoop(video: () => HTMLVideoElement | null, changed: () => void) {
  let range: { start: number; end: number; seconds: number } | null = null;
  function stop() {
    if (!range) return;
    range = null;
    changed();
  }
  function toggle(seconds: number) {
    const player = video();
    if (!player || range?.seconds === seconds) {
      stop();
      return;
    }
    const end = Math.min(player.duration || Infinity, Math.max(range?.end ?? player.currentTime, seconds));
    const start = Math.max(0, end - seconds);
    range = { start, end, seconds };
    player.currentTime = start;
    changed();
    void player.play?.()?.catch(stop);
  }
  function onTime() {
    const player = video();
    if (!range || !player || player.seeking) return;
    if (player.currentTime >= range.end) {
      const ended = player.ended;
      player.currentTime = range.start;
      if (ended) void player.play?.()?.catch(stop);
    }
  }
  function onSeek() {
    const player = video();
    if (range && player && (player.currentTime < range.start - 0.1 || player.currentTime > range.end + 0.1)) stop();
  }
  return { stop, toggle, onTime, onSeek, active: () => range };
}
