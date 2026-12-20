// Layout belongs to the open lesson. The player and the lesson controllers
// stay alive while the same drawer moves between hosts.
export function createStudyPanel(
  drawer: HTMLElement,
  overlay: ShadowRoot,
  css: string,
  layout: () => void,
  leavePractice: () => void,
) {
  // Fullscreen and ads can suspend the requested layout without closing the lesson.
  let focusRequested = false;
  let focused: HTMLElement | undefined;
  let exit: HTMLButtonElement | undefined;
  let scrollY = 0;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'hud-btn lesson-layout';
  // A pointer switch should leave the caret in a draft or search field.
  toggle.addEventListener('mousedown', (event) => event.preventDefault());
  toggle.addEventListener('click', () => {
    if (focusRequested) return backToPanel();
    requestFocus();
    layout();
  });

  function canFocus() {
    return window.innerWidth >= 320 && window.innerHeight >= 440;
  }

  function requestFocus() {
    if (!canFocus() && !focusRequested) return false;
    focusRequested = true;
    return true;
  }

  function backToPanel() {
    focusRequested = false;
    leavePractice();
    layout();
    if (document.activeElement === document.body) toggle.focus({ preventScroll: true });
  }

  function release() {
    if (!focused) return;
    const player = focused;
    player.removeAttribute('data-vocamori-player');
    document.documentElement.removeAttribute('data-vocamori-study');
    exit?.remove();
    exit = focused = undefined;
    // YouTube may have measured the focused frame during a window resize.
    // Let it recalculate its own inline video dimensions in the native layout.
    if (player.isConnected) window.dispatchEvent(new Event('resize'));
    if (window.scrollY !== scrollY) window.scrollTo({ top: scrollY, behavior: 'instant' });
  }

  function focusLesson(player: HTMLElement, label: string, mode: 'side' | 'deck' | 'stack') {
    if (focused !== player) {
      release();
      scrollY = window.scrollY;
      focused = player;
      player.setAttribute('data-vocamori-player', '');
      exit = document.createElement('button');
      exit.id = 'vocamori-exit-study';
      exit.type = 'button';
      exit.textContent = '‹';
      exit.addEventListener('mousedown', (event) => event.preventDefault());
      exit.addEventListener('click', backToPanel);
      document.body.append(exit);
    }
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

  // Moving a host can reset nested scroll containers even if their DOM
  // nodes survive. Restore before the virtual transcript measures new rows.
  function relocate(previous: ShadowRoot, insert: () => void) {
    const focus = focusToRestore(previous);
    const scroll = drawer.scrollTop;
    const list = drawer.querySelector?.<HTMLElement>(':is(.timeline, .lesson-vocabulary):not([hidden])');
    const position = list?.scrollTop;
    insert();
    drawer.scrollTop = scroll;
    if (list && position) list.scrollTop = position;
    focus?.focus({ preventScroll: true });
  }

  function move(target: ShadowRoot) {
    const previous = drawer.getRootNode?.() as ShadowRoot | undefined;
    if (previous && previous !== target) relocate(previous, () => target.append(drawer));
  }

  function undock() {
    release();
    if (!companion) return;
    move(overlay);
    companion.remove();
    companion = root = undefined;
  }

  function restore() {
    focusRequested = false;
    undock();
  }

  function mount(player: HTMLElement, lang: string, withDeck = false, theme = 'auto') {
    const watch = player.closest?.('ytd-watch-flexy');
    if (drawer.classList.contains('off')) lastFocus = undefined;
    if (!watch || drawer.classList.contains('off')) {
      restore();
      return false;
    }
    if (document.fullscreenElement) {
      undock();
      return false;
    }

    const focus = focusRequested;
    if (!focus) release(); // Measure the native frame after clearing fixed positioning.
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
    const slot = focus ? document.body : side ? column : watch.querySelector<HTMLElement>('#below');
    if (!slot || (!focus && slot.getBoundingClientRect().width < 260) || player.contains(slot)) {
      restore();
      return false;
    }

    const vi = lang === 'vi';
    const back = vi ? 'Về bảng bên' : 'Back to panel';
    const label = focus ? back : vi ? 'Tập trung' : 'Focus mode';
    toggle.hidden = !focus && !canFocus();
    if (toggle.getAttribute('aria-label') !== label) {
      toggle.setAttribute('aria-label', label);
      toggle.setAttribute('data-icon', focus ? 'panel' : 'focus');
      toggle.title = label;
    }
    if (focus) focusLesson(player, back, side ? (withDeck ? 'deck' : 'side') : 'stack');
    if (!companion || !root) {
      companion = document.createElement('div');
      companion.id = 'vocamori-study-panel';
      companion.style.cssText =
        'all:initial;display:block;flex:none;container-type:inline-size;width:min(100%,calc(100vw - 32px));margin:0 auto 16px';
      root = companion.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = css;
      root.append(style);
    }
    const reading = String(focus && side && withDeck);
    if (companion.getAttribute('data-reading') !== reading) companion.setAttribute('data-reading', reading);
    if (companion.lang !== lang) companion.lang = lang;
    companion.setAttribute(
      'data-theme',
      theme !== 'auto' ? theme : document.documentElement.hasAttribute('dark') ? 'dark' : 'light',
    );
    companion.setAttribute('data-dock', side ? 'side' : 'below');
    if (!focus) {
      const height = side
        ? Math.min(frame.height, window.innerHeight - 88)
        : Math.min(470, window.innerHeight - frame.height - 100);
      companion.style.height = Math.max(295, Math.round(height)) + 'px';
    }
    if (companion.parentElement !== slot) {
      const panel = companion;
      relocate(root, () => slot.prepend(panel));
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
  return { mount, restore, setVisible, toggle, backToPanel, canFocus, requestFocus, focused: () => !!focused };
}
