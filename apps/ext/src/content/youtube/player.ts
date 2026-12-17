import { setLessonVideo } from './lesson';

export function watchVideoId(url: string): string {
  try {
    const page = new URL(url);
    const id = page.pathname === '/watch' ? page.searchParams.get('v') || '' : '';
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
  } catch {
    return '';
  }
}

export function mainWatchPlayer(videoId: string): HTMLElement | null {
  if (!videoId || document.pictureInPictureElement) return null;
  // YouTube can keep the previous watch tree mounted during SPA navigation.
  const watch =
    document.querySelector(`ytd-watch-flexy[video-id="${videoId}"]:not([hidden])`) ??
    document.querySelector('ytd-watch-flexy');
  if (watch?.hasAttribute?.('hidden')) return null;
  const watchVideoId = watch?.getAttribute?.('video-id');
  if (watchVideoId && watchVideoId !== videoId) return null;
  const player = watch?.querySelector<HTMLElement>('#movie_player');
  if (!player || !mainVideo(player)) return null;
  if (player.classList.contains('ytp-player-minimized') || player.classList.contains('ytp-miniplayer-ui')) return null;
  if (player.closest?.('ytd-miniplayer, #miniplayer, .ytp-player-minimized, .ytp-miniplayer-ui')) return null;
  return player;
}

export function mainVideo(player: HTMLElement) {
  return player.querySelector<HTMLVideoElement>('video.html5-main-video') ?? player.querySelector('video');
}

interface OverlayElements {
  host: HTMLElement;
  box: HTMLElement;
  hud: HTMLElement;
  drawer: HTMLElement;
  docked: boolean;
}

export function layoutPlayerOverlay(player: HTMLElement, { host, box, hud, drawer, docked }: OverlayElements): boolean {
  const rect = player.getBoundingClientRect?.();
  const width = rect?.width || 0;
  const height = rect?.height || 0;
  if (width < 180 || height < 100) {
    return false;
  }

  const controls = player.querySelector('.ytp-chrome-bottom') as HTMLElement | null;
  let controlsClearance = 8;
  if (controls?.getBoundingClientRect) {
    const controlsRect = controls.getBoundingClientRect();
    let visible = controlsRect.height > 0 && controlsRect.top < rect.bottom && controlsRect.bottom > rect.top;
    // The button stays in YouTube's layout when the bar fades. Keep its hit area
    // clear even on the first pointer movement that wakes the controls.
    if (!hud.hidden) {
      try {
        const computed = getComputedStyle(controls);
        visible =
          visible &&
          computed.display !== 'none' &&
          computed.visibility !== 'hidden' &&
          Number(computed.opacity || 1) > 0.05;
      } catch {
        /* use measured geometry when computed styles are unavailable */
      }
    }
    if (visible) controlsClearance = Math.max(8, Math.min(height * 0.35, rect.bottom - controlsRect.top + 8));
  }

  const availableHeight = height - controlsClearance - 16;
  if (availableHeight < 68) {
    return false;
  }

  host.style.setProperty?.('--vocamori-bottom-clearance', `${controlsClearance + 8}px`);
  const drawerOpen = !docked && !drawer.classList.contains('off');
  const split = drawerOpen && width >= 800 && availableHeight >= 330;
  const rail = split ? Math.min(420, Math.max(328, Math.round(width * 0.37))) : 0;
  host.style.setProperty?.('--vocamori-rail', rail + 'px');
  host.setAttribute('data-split', String(split));
  const hudHeight =
    hud.hidden || hud.classList.contains('off') ? 0 : hud.getBoundingClientRect?.().height || hud.offsetHeight || 30;
  const captionLimit =
    drawerOpen && !split ? availableHeight * (height <= 320 ? 0.26 : 0.2) : height * (height <= 320 ? 0.48 : 0.32);
  // Leave room for the toolbar, the 6px gap and an 8px inset even with visible player controls.
  host.style.setProperty?.(
    '--vocamori-caption-max-height',
    `${Math.max(24, Math.min(captionLimit, availableHeight - hudHeight - 14))}px`,
  );

  const masked = box.classList.contains('masked');
  const boxHeight =
    host.getAttribute('data-collapsed') === 'true' || box.classList.contains('off') || masked
      ? 0
      : box.getBoundingClientRect?.().height || box.offsetHeight || 48;
  const drawerGap = boxHeight > 0 && hudHeight > 0 ? 6 : 0;
  if (boxHeight + hudHeight + drawerGap + 8 > availableHeight) {
    return false;
  }

  // Reserve a stable two-line strip below the picture across cue changes.
  setLessonVideo(
    mainVideo(player),
    split ? width - rail : 0,
    height - Math.min(height * 0.42, Math.max(145, controlsClearance + hudHeight + 84)),
  );
  // Keep settings above the reading area. A long translation must not move
  // controls or force horizontal caption movement as the menu opens.
  host.style.setProperty?.(
    '--vocamori-menu-inset',
    controlsClearance + hudHeight + Math.max(boxHeight, Math.min(captionLimit, 96)) + drawerGap + 20 + 'px',
  );
  const drawerMaxHeight = Math.max(0, availableHeight - boxHeight - hudHeight - drawerGap - 8);
  host.style.setProperty?.(
    '--vocamori-drawer-bottom',
    `${controlsClearance + 8 + hudHeight + boxHeight + drawerGap + 8}px`,
  );
  host.style.setProperty?.('--vocamori-drawer-max-height', `${drawerMaxHeight}px`);
  drawer.style.maxHeight = '';
  return true;
}
