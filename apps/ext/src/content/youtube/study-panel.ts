// The overlay always belongs to #movie_player. Only the lesson moves into
// the watch page's layout, leaving YouTube's own elements intact.
export function createStudyPanel(drawer: HTMLElement, overlay: ShadowRoot, css: string, close: () => void) {
  let focused: HTMLElement | undefined;
  let exit: HTMLButtonElement | undefined;
  function release() {
    if (!focused) return;
    focused.removeAttribute('data-vocamori-player');
    document.documentElement.removeAttribute('data-vocamori-study');
    exit?.remove();
    exit = focused = undefined;
  }
  function focusLesson(player: HTMLElement, lang: string, mode: 'side' | 'deck' | 'stack') {
    if (focused !== player) {
      release();
      focused = player;
      player.setAttribute('data-vocamori-player', '');
      exit = document.createElement('button');
      exit.id = 'vocamori-exit-study';
      exit.type = 'button';
      exit.textContent = '‹';
      exit.addEventListener('click', close);
      document.body.append(exit);
    }
    const label = lang === 'vi' ? 'Quay lại YouTube' : 'Return to YouTube';
    if (exit && exit.title !== label) {
      exit.title = label;
      exit.setAttribute('aria-label', label);
    }
    if (document.documentElement.getAttribute('data-vocamori-study') !== mode)
      document.documentElement.setAttribute('data-vocamori-study', mode);
  }
  let companion: HTMLElement | undefined;
  let root: ShadowRoot | undefined;
  let lastFocus: HTMLElement | undefined;
  drawer.addEventListener('focusin', (event) => {
    lastFocus = event.target as HTMLElement;
  });

  // Hiding a responsive YouTube column can blur its input before our next frame.
  function focusToRestore(previous: ShadowRoot) {
    const focus = previous.activeElement ?? (document.activeElement === document.body ? lastFocus : null);
    return focus && drawer.contains(focus) ? (focus as HTMLElement) : null;
  }

  function move(target: ShadowRoot) {
    const previous = drawer.getRootNode?.() as ShadowRoot | undefined;
    if (!previous || previous === target) return;
    const focus = focusToRestore(previous);
    const scroll = drawer.scrollTop;
    target.append(drawer);
    drawer.scrollTop = scroll;
    focus?.focus({ preventScroll: true });
  }

  function restore() {
    release();
    if (!companion) return;
    move(overlay);
    companion.remove();
    companion = root = undefined;
  }

  function mount(player: HTMLElement, lang: string, withDeck = false, theme = 'auto') {
    const watch = player.closest?.('ytd-watch-flexy');
    if (drawer.classList.contains('off')) lastFocus = undefined;
    if (!watch || document.fullscreenElement || drawer.classList.contains('off')) {
      restore();
      return false;
    }
    const below = watch.querySelector<HTMLElement>('#below');
    const focus =
      below &&
      !player.contains(below) &&
      below.getClientRects().length > 0 &&
      window.innerWidth >= 320 &&
      window.innerHeight >= 440;
    if (!focus) release();
    const frame = player.getBoundingClientRect();
    const column = watch.querySelector<HTMLElement>('#secondary');
    const rect = column?.getBoundingClientRect();
    const side = focus
      ? window.innerWidth >= 880 && window.innerHeight >= 540
      : rect &&
        rect.width >= 310 &&
        rect.left >= frame.right - 1 &&
        rect.top < frame.bottom &&
        !watch.hasAttribute('theater');
    const slot = side && rect?.width && !watch.hasAttribute('theater') ? column : below;
    const belowFold = !side && frame.width >= 800 && window.innerHeight - frame.height < 240;
    if (!slot || (!focus && (belowFold || slot.getBoundingClientRect().width < 260)) || player.contains(slot)) {
      restore();
      return false;
    }

    if (focus) focusLesson(player, lang, side ? (withDeck ? 'deck' : 'side') : 'stack');
    if (!companion || !root) {
      companion = document.createElement('div');
      companion.id = 'vocamori-study-panel';
      companion.style.cssText = 'all:initial;display:block;container-type:inline-size;width:100%;margin:0 0 16px';
      root = companion.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = css;
      root.append(style);
    }
    if (companion.lang !== lang) companion.lang = lang;
    companion.setAttribute(
      'data-theme',
      theme !== 'auto' ? theme : document.documentElement.hasAttribute('dark') ? 'dark' : 'light',
    );
    companion.setAttribute('data-dock', side ? 'side' : 'below');
    if (!focus) {
      const height = side
        ? Math.min(
            frame.height + (withDeck ? Math.min(300, Math.max(218, window.innerHeight * 0.26)) + 12 : 0),
            window.innerHeight - 88,
          )
        : Math.min(470, window.innerHeight - frame.height - 100);
      companion.style.height = Math.max(295, Math.round(height)) + 'px';
    }
    if (companion.parentElement !== slot) {
      const focus = focusToRestore(root);
      slot.prepend(companion);
      focus?.focus({ preventScroll: true });
    }
    move(root);
    return true;
  }
  // Do not repeatedly detach and remount on a tiny player. Both changes
  // would retrigger the page MutationObserver before the next resize.
  function setVisible(visible: boolean) {
    if (!visible) release();
    if (companion) companion.style.display = visible ? 'block' : 'none';
  }
  return { mount, restore, setVisible, focused: () => !!focused };
}
