// YouTube owns the track and the CC switch. An enabled switch alone doesn't
// mean the player has rendered a single caption.
export type CaptionState = 'unavailable' | 'off' | 'waiting' | 'delayed' | 'live';

export function subtitleButton(player: HTMLElement) {
  const cc = player.querySelector<HTMLButtonElement>('.ytp-subtitles-button');
  if (!cc || cc.disabled || cc.hidden || cc.style.display === 'none' || cc.getAttribute('aria-disabled') === 'true')
    return null;
  return cc;
}

export function renderedCaption(player: HTMLElement) {
  return [...player.querySelectorAll('.ytp-caption-segment')]
    .map((node) => node.textContent?.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createCaptionMonitor() {
  let state: CaptionState = 'unavailable';
  let previousTime = 0;
  let elapsed = 0;
  let received = false;

  function reset() {
    state = 'unavailable';
    elapsed = 0;
    received = false;
  }

  function observe(cc: HTMLButtonElement | null, source: string, video: HTMLVideoElement) {
    const pressed = cc?.getAttribute('aria-pressed');
    const previous = state;
    if (source) {
      received = true;
      state = 'live';
    } else if (pressed !== 'true') {
      received = false;
      state = pressed === 'false' ? 'off' : 'unavailable';
    } else {
      // Count actual media progress. Pauses, buffering and seeking over an
      // introduction must not be interpreted as a failed caption request.
      const delta = video.currentTime - previousTime;
      if (video.seeking || delta < 0 || delta > 2) elapsed = 0;
      else if (previous === 'waiting' || previous === 'delayed') elapsed += delta;
      state = elapsed >= (received ? 20 : 8) ? 'delayed' : 'waiting';
    }
    previousTime = video.currentTime;
    if (state !== 'waiting' && state !== 'delayed') elapsed = 0;
    return previous !== state;
  }

  return { reset, observe, state: () => state };
}
