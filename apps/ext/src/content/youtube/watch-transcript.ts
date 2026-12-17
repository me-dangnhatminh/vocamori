// YouTube owns the UI and loads the panel itself. Only read displayed segments.
export interface TranscriptLine {
  time: number;
  source: string;
  end: number;
}
export type TranscriptStatus = 'off' | 'loading' | 'ready' | 'unavailable' | 'language' | 'filtered';

const segmentSelector = 'transcript-segment-view-model, ytd-transcript-segment-renderer';

function visible(element: HTMLElement) {
  return (
    !element.hidden &&
    element.getAttribute('aria-hidden') !== 'true' &&
    (!element.getClientRects || element.getClientRects().length > 0)
  );
}

export function transcriptTime(text: string) {
  const match = /^(?:(\d{1,3}):)?(\d{1,3}):([0-5]\d)$/.exec(text.trim());
  if (!match || (match[1] && Number(match[2]) >= 60)) return;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export function parseSegments(rows: Iterable<HTMLElement>, duration: number) {
  const lines: TranscriptLine[] = [];
  let chars = 0;
  for (const row of rows) {
    if (!visible(row)) continue;
    const time = transcriptTime(
      row.querySelector('.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp')?.textContent ?? '',
    );
    const source = row.querySelector('span[role="text"], .segment-text')?.textContent?.replace(/\s+/gu, ' ').trim();
    if (time === undefined || !source || source.length > 1000 || (duration > 0 && time >= duration)) continue;
    const last = lines.at(-1);
    if (last && last.time > time) return [];
    if (last && last.time === time) {
      if (last.source !== source && last.source.length + source.length < 1000) {
        chars += source.length + 1;
        if (chars > 1000000) return [];
        last.source += ' ' + source;
      }
      continue;
    }
    chars += source.length;
    if (lines.length >= 10000 || chars > 1000000) return [];
    if (last) last.end = Math.min(last.time + 30, time);
    lines.push({
      source,
      time,
      end: Math.min(duration > 0 ? duration : Infinity, time + Math.min(20, Math.max(5, source.length / 12))),
    });
  }
  return lines;
}

export function firstAfter(lines: readonly { time: number }[], time: number) {
  let low = 0,
    high = lines.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (lines[mid]!.time <= time) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function adjacentLine(lines: TranscriptLine[], time: number, direction: 1 | -1) {
  const next = firstAfter(lines, time);
  if (direction === 1) return lines[next];
  const previous = lines[next - 1];
  return previous && time < previous.end ? lines[next - 2] : previous;
}

export function lineAt<T extends TranscriptLine>(lines: T[], time: number) {
  const line = lines[firstAfter(lines, time) - 1];
  return line && time < line.end ? line : undefined;
}

function activePanel(watch: HTMLElement) {
  const panels = watch.querySelectorAll<HTMLElement>(
    'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]',
  );
  for (const panel of panels) {
    if (panel.getAttribute('visibility') !== 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED' || !visible(panel)) continue;
    const rows = panel.querySelectorAll<HTMLElement>(segmentSelector);
    if (rows.length && visible(rows[0]!)) return { panel, rows };
  }
}

// The panel can follow the YouTube interface language independently of the
// selected CC track. Only reject a strong mismatch, never a short name or credit.
async function wrongLanguage(lines: TranscriptLine[], language: string) {
  const sample = lines
    .slice(0, 32)
    .map((line) => line.source)
    .join(' ')
    .slice(0, 2400)
    .normalize('NFC');
  if (sample.length < 80) return false;
  try {
    const result = await chrome.i18n?.detectLanguage(sample);
    if (result?.isReliable) {
      const dominant = result.languages.find((item) => item.percentage >= 80 && item.language !== 'und');
      if (dominant) return dominant.language.split('-')[0] !== language;
    }
  } catch {
    // Some Chromium runtimes do not expose the on-device detector.
  }
  return (
    language === 'en' &&
    (sample.match(/[ăđơưạ-ỹ]/giu)?.length ?? 0) >= 10 &&
    (sample.toLowerCase().match(/(?:^|\s)(?:tôi|của|là|và|thì|có|những|một|được|bạn)(?=\s|[,.!?])/gu)?.length ?? 0) >= 3
  );
}

export async function readWatchTranscript(
  watch: HTMLElement,
  duration: number,
  language: string,
  valid: () => boolean,
  automatic = false,
): Promise<{ status: TranscriptStatus; lines: TranscriptLine[] }> {
  const failed = (status: TranscriptStatus) => ({ status, lines: [] });
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 120));
  if (!valid()) return failed('off');
  let view = activePanel(watch);
  const alreadyOpen = !!view;
  if (automatic && !view) {
    // Never replace the learner's chat, chapter list or another open panel.
    const expandedPanel = watch.querySelector<HTMLElement>(
      'ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]',
    );
    if (expandedPanel && visible(expandedPanel)) return failed('unavailable');
  }
  const expand = watch.querySelector<HTMLElement>('#description #expand');
  const expanded = !view && expand && visible(expand);
  if (!view) {
    if (expanded) expand.click();
    let requested = false;
    for (let attempt = 0; attempt < 20 && valid(); attempt++) {
      const button = [
        ...watch.querySelectorAll<HTMLButtonElement>(
          'ytd-video-description-transcript-section-renderer #primary-button button',
        ),
      ].find(visible);
      if (button && !button.disabled) {
        requested = true;
        button.click();
        break;
      }
      await wait();
    }
    // Without the action there is no pending panel load to wait for.
    if (!requested && valid()) view = activePanel(watch);
    let previous = 0;
    for (let attempt = 0; requested && attempt < 70 && valid(); attempt++) {
      view = activePanel(watch);
      if (view && view.rows.length === previous) break;
      previous = view?.rows.length ?? 0;
      await wait();
    }
  }
  if (!valid()) return failed('off');
  if (expanded) watch.querySelector<HTMLElement>('#description #collapse')?.click();
  if (!view) return failed('unavailable');
  const { panel, rows } = view;
  if (
    panel.querySelector<HTMLInputElement>('input, textarea')?.value.trim() ||
    panel.querySelector<HTMLElement>('[contenteditable="true"]')?.textContent?.trim()
  )
    return failed('filtered');
  const lines = parseSegments(rows, duration);
  if (!lines.length) return failed('unavailable');
  if (!alreadyOpen) {
    const close = [...panel.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find(
      (btn) =>
        visible(btn) &&
        /^(close|close transcript|đóng|đóng bản chép lời)$/iu.test(
          btn.getAttribute('aria-label')?.normalize('NFC') ?? '',
        ),
    );
    close?.click();
  }
  if (await wrongLanguage(lines, language)) return failed('language');
  return { status: 'ready', lines };
}
