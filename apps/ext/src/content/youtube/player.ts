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
  const watch = document.querySelector('ytd-watch-flexy');
  const watchVideoId = watch?.getAttribute?.('video-id');
  if (watchVideoId && watchVideoId !== videoId) return null;
  const player = watch?.querySelector<HTMLElement>('#movie_player');
  if (!player || !player.querySelector('video')) return null;
  if (player.classList.contains('ytp-player-minimized') || player.classList.contains('ytp-miniplayer-ui')) return null;
  if (player.closest?.('ytd-miniplayer, #miniplayer, .ytp-player-minimized, .ytp-miniplayer-ui')) return null;
  return player;
}

interface OverlayElements {
  host: HTMLElement;
  box: HTMLElement;
  hud: HTMLElement;
  drawer: HTMLElement;
}

export function layoutPlayerOverlay(player: HTMLElement, { host, box, hud, drawer }: OverlayElements): boolean {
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
    if (visible) controlsClearance = Math.max(8, Math.min(height * 0.35, rect.bottom - controlsRect.top + 8));
  }

  const availableHeight = height - controlsClearance - 16;
  if (availableHeight < 68) {
    return false;
  }

  host.style.setProperty?.('--lingora-bottom-clearance', `${controlsClearance + 8}px`);
  const drawerOpen = !drawer.classList.contains('off');
  const captionRatio = drawerOpen ? 0.2 : 0.38;
  host.style.setProperty?.(
    '--lingora-caption-max-height',
    `${Math.max(28, Math.min(availableHeight * captionRatio, height * (drawerOpen ? 0.2 : 0.32)))}px`,
  );

  const boxHeight = box.classList.contains('off') ? 0 : box.getBoundingClientRect?.().height || box.offsetHeight || 48;
  const hudHeight = hud.classList.contains('off') ? 0 : hud.getBoundingClientRect?.().height || hud.offsetHeight || 30;
  const drawerGap = boxHeight > 0 && hudHeight > 0 ? 6 : 0;
  if (boxHeight + hudHeight + drawerGap + 10 > availableHeight) {
    return false;
  }

  const drawerMaxHeight = Math.max(0, availableHeight - boxHeight - hudHeight - drawerGap - 18);
  host.style.setProperty?.(
    '--lingora-drawer-bottom',
    `${controlsClearance + 8 + hudHeight + boxHeight + drawerGap + 10}px`,
  );
  host.style.setProperty?.('--lingora-drawer-max-height', `${drawerMaxHeight}px`);
  drawer.style.maxHeight = '';
  return true;
}
