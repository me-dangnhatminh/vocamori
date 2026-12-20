import type { HistoryCue } from './drawers';

type Row = { row: HTMLElement; play: HTMLButtonElement };

// Time belongs to the player, focus to the reader. Use a bounded set of rows,
// including a focused row outside the viewport, with measured variable heights.
export function subtitleWindow<T extends Row>(
  list: HTMLElement,
  follow: HTMLButtonElement,
  create: (cue: HistoryCue) => T,
  paint: (item: T, cue: HistoryCue, current: boolean) => void,
  anchor: () => 'top' | 'second' | 'center' = () => 'second',
) {
  let cues: HistoryCue[] = [];
  let positions = new Map<HistoryCue, number>();
  let offsets: number[] = [0];
  const sizes = new WeakMap<HistoryCue, number>();
  const mounted = new Map<number, T>();
  let current = -1;
  let alignment = anchor();
  let following = true;
  let filtering = false;
  let frame: number | undefined;
  let width = 0;
  let disposed = false;
  let active = false;
  let lastScroll = 0;
  let lastHeight = 0;
  const estimate = 80;
  const height = () => list.clientHeight || 320;
  const top = () => list.scrollTop || 0;
  function layout(from = 0) {
    for (let i = from; i < cues.length; i++) offsets[i + 1] = offsets[i]! + (sizes.get(cues[i]!) ?? estimate);
    list.style.setProperty('--timeline-height', offsets[cues.length] + 'px');
  }
  function at(y: number) {
    let low = 0,
      high = cues.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (offsets[mid + 1]! <= y) low = mid + 1;
      else high = mid;
    }
    return Math.min(low, Math.max(0, cues.length - 1));
  }
  function selected() {
    const focus = (list.getRootNode?.() as ShadowRoot)?.activeElement;
    if (focus) for (const [i, item] of mounted) if (item.row.contains(focus)) return i;
    return -1;
  }
  function showFollow() {
    follow.hidden = !active || filtering || following || current < 0;
  }
  function pause() {
    if (!active || !following) return;
    following = false;
    // Cancel an in-progress smooth scroll before handing over the scrollbar.
    list.scrollTop = top();
    showFollow();
  }
  function place(i: number, item: T) {
    item.row.style.top = offsets[i] + 'px';
  }
  function draw(refresh = false) {
    if (!active || disposed || (mounted.size > 0 && list.clientWidth === 0)) return;
    // A hidden watch column reports zero scroll before the drawer redocks.
    // Keep the old row heights as estimates until each row is measured again.
    if (width !== list.clientWidth && !following && !top() && lastScroll) list.scrollTop = lastScroll;
    const start = Math.max(0, at(top()) - 5);
    const end = Math.min(cues.length, at(top() + height()) + 6);
    const focused = selected();
    for (const [i, { row }] of mounted) {
      if ((i < start || i >= end) && i !== focused) {
        observer?.unobserve?.(row);
        row.remove();
        mounted.delete(i);
      }
    }
    for (let i = start; i < end; i++) {
      const cue = cues[i]!;
      if (mounted.has(i)) continue;
      const item = create(cue);
      mounted.set(i, item);
      item.row.setAttribute('role', 'listitem');
      item.row.setAttribute('aria-posinset', String(i + 1));
      item.row.setAttribute('aria-setsize', String(cues.length));
      place(i, item);
      paint(item, cue, i === current);
      let next = Infinity;
      for (const id of mounted.keys()) if (id > i) next = Math.min(id, next);
      const after = mounted.get(next);
      if (after && list.insertBefore) list.insertBefore(item.row, after.row);
      else list.append(item.row);
      observer?.observe(item.row);
    }
    if (refresh) for (const [i, item] of mounted) paint(item, cues[i]!, i === current);
    const anchor = at(top());
    const before = offsets[anchor]!;
    let dirty = cues.length;
    for (const [i, { row }] of mounted) {
      const measured = Math.ceil(row.getBoundingClientRect?.().height || row.offsetHeight);
      if (measured && measured !== sizes.get(cues[i]!)) {
        dirty = Math.min(i, dirty);
        sizes.set(cues[i]!, measured);
      }
    }
    if (dirty < cues.length) {
      layout(dirty);
      for (const [i, item] of mounted) place(i, item);
      const shift = offsets[anchor]! - before;
      if (shift) list.scrollTop = top() + shift;
    }
    lastScroll = top();
    lastHeight = height();
  }
  function go(i: number, instant = false) {
    if (i < 0 || i >= cues.length) return;

    const h = height();
    // Keep one line of context above the active sentence when both fit.
    // A tall translation must never push the current sentence below the fold.
    const destination = () =>
      Math.max(
        0,
        Math.min(
          offsets[cues.length]! - h,
          offsets[i]! -
            Math.min(
              alignment === 'top'
                ? 0
                : alignment === 'center'
                  ? Math.max(0, (h - (offsets[i + 1]! - offsets[i]!)) / 2)
                  : offsets[i]! - (offsets[i - 1] ?? 0),
              Math.max(0, h - (offsets[i + 1]! - offsets[i]!)),
            ),
        ),
      );
    const target = destination();
    if (!instant && Math.abs(target - top()) < 1) return;
    const smooth =
      !instant &&
      Math.abs(target - top()) < h &&
      typeof matchMedia === 'function' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (smooth && list.scrollTo) list.scrollTo({ top: target, behavior: 'smooth' });
    else {
      list.scrollTop = target;
      // A distant jump may land on unmeasured, wrapped rows. Correct once
      // against actual heights so the last line is not clipped.
      draw();
      list.scrollTop = destination();
      draw();
    }
  }
  function schedule() {
    if (!active || disposed || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!active || disposed) return;
      const resized = width !== list.clientWidth;
      if (!list.clientWidth) return;
      const heightChanged = height() !== lastHeight;
      const before = offsets[current + 1];
      draw();
      width = list.clientWidth;
      if (following && !filtering && (resized || heightChanged || before !== offsets[current + 1]))
        go(current, resized);
    });
  }
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
  const events = new AbortController();
  const options = { signal: events.signal, passive: true };
  list.addEventListener(
    'scroll',
    () => {
      if (top() !== lastScroll) schedule();
    },
    options,
  );
  list.addEventListener('wheel', pause, options);
  list.addEventListener('touchmove', pause, options);
  list.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target === list) pause();
    },
    options,
  );
  list.addEventListener(
    'keydown',
    (event) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', 'Tab', ' '].includes(event.key)) pause();
    },
    options,
  );
  list.addEventListener('focusin', pause, options);
  function clear() {
    observer?.disconnect();
    for (const item of mounted.values()) item.row.remove();
    mounted.clear();
    active = false;
    current = -1;
    cues = [];
    lastScroll = 0;
    positions.clear();
    offsets = [0];
    list.classList.remove('timeline');
    follow.hidden = true;
  }
  function focus(i: number) {
    if (i < 0 || i >= cues.length) return;
    pause();
    go(i, true);
    mounted.get(i)?.play.focus?.({ preventScroll: true });
  }
  return {
    active: () => active,
    clear,
    dispose() {
      disposed = true;
      events.abort();
      clear();
      if (frame !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    },
    follow() {
      following = true;
      showFollow();
      go(current, true);
    },
    focus(cue?: HistoryCue) {
      focus(cue ? (positions.get(cue) ?? -1) : 0);
    },
    edge(last: boolean) {
      focus(last ? cues.length - 1 : 0);
    },
    move(cue: HistoryCue, step: number) {
      focus((positions.get(cue) ?? 0) + step);
    },
    update(next: HistoryCue[], live: HistoryCue | undefined, searching: boolean) {
      if (alignment !== anchor()) {
        alignment = anchor();
        if (following && !filtering && current >= 0) go(current, true);
      }
      const changed = next !== cues;
      if (changed) {
        if (active) clear();
        active = true;
        list.classList.add('timeline');
        list.setAttribute('role', 'list');
        cues = next;
        positions = new Map(cues.map((cue, i) => [cue, i]));
        layout();
        width = list.clientWidth;
        observer?.observe(list);
        list.scrollTop = 0;
      }
      if (filtering && !searching) following = true;
      const resume = filtering && !searching;
      filtering = searching;
      const previous = current;
      current = live ? (positions.get(live) ?? -1) : -1;
      showFollow();
      const before = offsets[current + 1];
      draw(true);
      if (following && !filtering && (changed || resume || current !== previous || before !== offsets[current + 1]))
        go(current, changed || resume || Math.abs(previous - current) > 1);
      return current;
    },
  };
}
