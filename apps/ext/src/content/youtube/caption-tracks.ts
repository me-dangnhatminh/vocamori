// Follow the same visible Settings → Subtitles menu the learner can use.
// Labels identify controls only. Caption text still comes from the watch player.
export type TrackResult = 'selected' | 'generated' | 'current' | 'manual' | 'unmatched' | 'cancelled';

function clean(text: string) {
  return text
    .normalize('NFC')
    .replace(/[\u200e\u200f\u200b]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

function label(row: HTMLElement) {
  return clean(row.querySelector('.ytp-menuitem-label')?.textContent ?? '');
}

function trackKind(row: HTMLElement, language: string) {
  const text = label(row);
  // Neither a translated pair ("English >> Vietnamese") nor Auto-translate
  // is an original language track. Never use a substring language match.
  const match = /^([^()<>→»]+?)(?:\s*\(([^()]*)\))?$/u.exec(text);
  if (!match) return;
  const names = language === 'en' ? ['english', 'tiếng anh'] : language === 'vi' ? ['vietnamese', 'tiếng việt'] : [];
  if (!names.includes(match[1]!.trim())) return;
  const qualifier = match[2];
  if (!qualifier) return 'direct';
  if (/^(auto-generated|được tạo tự động|tạo tự động)$/u.test(qualifier)) return 'generated';
  if (/^(united states|united kingdom|us|uk|hoa kỳ|vương quốc anh|canada|australia|việt nam|vietnam)$/u.test(qualifier))
    return 'region';
}

async function waitFor<T>(read: () => T | undefined, valid: () => boolean) {
  // Menu nodes are mounted asynchronously and sometimes replaced during animation.
  for (let i = 0; i < 35 && valid(); i++) {
    const result = read();
    if (result !== undefined) return result;
    await new Promise<void>((resolve) => setTimeout(resolve, 32));
  }
}

export async function chooseCaptionTrack(
  player: HTMLElement,
  gear: HTMLButtonElement,
  language: string,
  retry: boolean,
  current: () => boolean,
  automatic?: { hasGenerated: boolean },
): Promise<TrackResult> {
  const open = () => gear.getAttribute('aria-expanded') === 'true' || player.classList.contains('ytp-settings-shown');
  if (!current() || open() || gear.disabled) return 'cancelled';
  const events = new AbortController();
  const cancel = () => events.abort();
  const valid = () => !events.signal.aborted && current() && player.querySelector('.ytp-settings-button') === gear;
  const visibleRows = () => {
    const panel = player.querySelector<HTMLElement>('.ytp-settings-menu');
    if (!panel || !open()) return [];
    return [...panel.querySelectorAll<HTMLElement>('.ytp-menuitem')].filter(
      (row) =>
        !row.hidden &&
        row.getAttribute('aria-disabled') !== 'true' &&
        row.getAttribute('aria-hidden') !== 'true' &&
        row.style.display !== 'none' &&
        (!row.getClientRects || row.getClientRects().length > 0),
    );
  };
  function interrupt(e: Event) {
    if (e.isTrusted) cancel();
  }
  for (const type of ['keydown', 'pointerdown'])
    document.addEventListener(type, interrupt, { capture: true, signal: events.signal });
  try {
    gear.click();
    const item = await waitFor(
      () =>
        visibleRows().find(
          (row) =>
            row.getAttribute('role') === 'menuitem' &&
            /^(subtitles(?:\/cc)?|captions|phụ đề)(?:\s*\(\d+\))?$/u.test(label(row)),
        ),
      valid,
    );
    if (!valid() || !open()) return 'cancelled';
    if (!item || !visibleRows().includes(item)) return 'manual';
    item.click();
    const rows = await waitFor(
      () => {
        const choices = visibleRows().filter((row) => row.getAttribute('role') === 'menuitemradio');
        return choices.some((row) => label(row) === 'off' || label(row) === 'tắt') && choices.length > 1
          ? choices
          : undefined;
      },
      () => valid() && open(),
    );
    if (!valid() || !open()) return 'cancelled';
    if (!rows) return 'manual';
    const choices = rows.map((row) => ({ row, kind: trackKind(row, language) })).filter((item) => !!item.kind);
    const preferred =
      choices.find((c) => c.kind === 'direct') ?? choices.find((c) => c.kind === 'region') ?? choices[0];
    if (!preferred) return automatic ? 'unmatched' : 'manual';
    if (automatic) automatic.hasGenerated = choices.some((c) => c.kind === 'generated' && c !== preferred);
    const active = preferred.row.getAttribute('aria-checked') === 'true';
    const choice =
      (active || !!automatic) && retry
        ? (choices.find((c) => c.kind === 'generated' && c.row !== preferred.row) ?? preferred)
        : preferred;
    if (!visibleRows().includes(choice.row)) return 'cancelled';
    const same = choice.row.getAttribute('aria-checked') === 'true';
    if (!same) choice.row.click();
    if (!automatic && valid() && open()) gear.click();
    return same ? 'current' : choice.kind === 'generated' ? 'generated' : 'selected';
  } finally {
    // Only dismiss the menu we opened. A trusted interaction transfers ownership.
    if (automatic && valid() && open()) gear.click();
    events.abort();
  }
}

// Most players update aria-pressed synchronously. A delayed transition must
// finish before the second click. Never toggle a replacement player.
export function toggleCaptions(cc: HTMLButtonElement, retry: boolean, current: () => boolean) {
  if (retry && current() && cc.getAttribute('aria-pressed') === 'true') {
    cc.click();
    if (cc.getAttribute('aria-pressed') !== 'false') {
      return waitFor(() => (cc.getAttribute('aria-pressed') === 'false' ? true : undefined), current).then(
        (off) => !!off && turnOn(),
      );
    }
  }
  return turnOn();
  function turnOn() {
    if (!current() || cc.getAttribute('aria-pressed') !== 'false') return false;
    cc.click();
    return true;
  }
}
