import type { LearningSubtitleCue } from "@lingora/shared";

const TIME = /^(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})$/;
const FLEXIBLE_TIME = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[,.](\d{1,3}))?$/;
const START_LINE = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[,.]\d{1,3})?)\]?\s*(.*)$/;

export interface TranscriptDraftRow { start: string; end: string; text: string; inferredEnd?: boolean }

function timestampMs(value: string): number | null {
  const match = TIME.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) return null;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + Number(match[4]);
}

function label(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}

export function formatCueTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 3600).toString().padStart(2, "0")}:${(Math.floor(total / 60) % 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}.${(ms % 1000).toString().padStart(3, "0")}`;
}

function flexibleTimestampMs(value: string): number | null {
  const match = FLEXIBLE_TIME.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) return null;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + Number((match[4] || "0").padEnd(3, "0"));
}

export function toTranscriptDraft(cues: readonly LearningSubtitleCue[]): TranscriptDraftRow[] {
  return cues.map(cue => ({ start: formatCueTime(cue.startMs), end: formatCueTime(cue.endMs), text: cue.sourceText }));
}

export function validateTranscriptDraft(rows: readonly TranscriptDraftRow[]): LearningSubtitleCue[] {
  if (!rows.length) throw new Error("No transcript lines to apply.");
  if (rows.length > 500) throw new Error("Transcript has more than 500 captions.");
  let previousStart = -1;
  return rows.map((row, index) => {
    const startMs = flexibleTimestampMs(row.start);
    const endMs = flexibleTimestampMs(row.end);
    const sourceText = row.text.trim();
    if (startMs === null || endMs === null || endMs <= startMs || startMs <= previousStart ||
        !sourceText || sourceText.length > 1000) {
      throw new Error(`Invalid text or timing on line ${index + 1}. Times must increase and each line needs text.`);
    }
    previousStart = startMs;
    return { id: `${startMs}-${index}`, index, startMs, endMs,
      timestampLabel: label(startMs), sourceText, translations: {} };
  });
}

/** Parse copied YouTube-style start timestamps. End times are inferred for review. */
export function parseTimestampedText(input: string): TranscriptDraftRow[] {
  if (input.length > 200000) throw new Error("Transcript is too large (200,000 characters maximum).");
  const lines = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const starts: Array<{ startMs: number; text: string }> = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const match = START_LINE.exec(line);
    if (match) {
      const startMs = flexibleTimestampMs(match[1]!);
      if (startMs === null) throw new Error(`Invalid timestamp near line ${starts.length + 1}.`);
      if (starts.length && startMs <= starts[starts.length - 1]!.startMs) {
        throw new Error(`Timestamps must increase near line ${starts.length + 1}.`);
      }
      starts.push({ startMs, text: match[2]!.trim() });
      if (starts.length > 500) throw new Error("Transcript has more than 500 captions.");
    } else if (starts.length) {
      starts[starts.length - 1]!.text += `${starts[starts.length - 1]!.text ? " " : ""}${line}`;
    } else throw new Error("Start each line with a timestamp such as 0:04.");
  }
  if (!starts.length) throw new Error("No timestamped lines found.");
  const rows = starts.map((entry, index) => ({
    start: formatCueTime(entry.startMs),
    end: formatCueTime(Math.max(entry.startMs + 1, Math.min(entry.startMs + 4000, starts[index + 1]?.startMs ?? entry.startMs + 4000))),
    text: entry.text, inferredEnd: true,
  }));
  validateTranscriptDraft(rows);
  return rows;
}

export function parseTranscriptInput(input: string): TranscriptDraftRow[] {
  return input.includes("-->") || /^\uFEFF?WEBVTT/m.test(input) ? toTranscriptDraft(parseUserCaptions(input)) : parseTimestampedText(input);
}

/** Parse a user-provided SRT/VTT track; no YouTube caption endpoint is contacted. */
export function parseUserCaptions(input: string): LearningSubtitleCue[] {
  if (input.length > 200000) throw new Error("Transcript is too large (200,000 characters maximum).");
  const normalized = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  const blocks = normalized.split(/\n\s*\n/u);
  const cues: LearningSubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map(line => line.trim()).filter(Boolean);
    if (!lines.length || /^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0]!)) continue;
    const timingIndex = lines.findIndex(line => line.includes("-->"));
    if (timingIndex < 0) throw new Error(`Invalid caption near line ${cues.length + 1}.`);
    const [startRaw, endPart] = lines[timingIndex]!.split("-->");
    const endRaw = endPart?.trim().split(/\s+/)[0];
    const startMs = timestampMs(startRaw || "");
    const endMs = timestampMs(endRaw || "");
    const sourceText = lines.slice(timingIndex + 1).join(" ").replace(/<[^>]*>/g, "").trim();
    if (startMs === null || endMs === null || endMs <= startMs || !sourceText || sourceText.length > 1000) {
      throw new Error(`Invalid caption near line ${cues.length + 1}.`);
    }
    if (cues.length && startMs <= cues[cues.length - 1]!.startMs) {
      throw new Error(`Invalid caption near line ${cues.length + 1}: timestamps must increase.`);
    }
    cues.push({ id: `${startMs}-${cues.length}`, index: cues.length, startMs, endMs,
      timestampLabel: label(startMs), sourceText, translations: {} });
    if (cues.length > 500) throw new Error("Transcript has more than 500 captions.");
  }
  if (!cues.length) throw new Error("No valid SRT or VTT captions found.");
  return cues;
}

/** The latest-starting active cue wins when caption timestamps overlap. */
export function cueIndexAtTime(cues: readonly LearningSubtitleCue[], timeMs: number): number {
  if (!Number.isFinite(timeMs) || timeMs < 0) return -1;
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (cues[mid]!.startMs <= timeMs) low = mid + 1;
    else high = mid;
  }
  for (let index = low - 1; index >= 0; index--) {
    if (timeMs < cues[index]!.endMs) return index;
  }
  return -1;
}

/** Keep a study cue selected during caption gaps, including the lead-in before the first cue. */
export function cueIndexForStudyTime(cues: readonly LearningSubtitleCue[], timeMs: number): number {
  if (!cues.length) return -1;
  const active = cueIndexAtTime(cues, timeMs);
  if (active >= 0) return active;
  if (!Number.isFinite(timeMs)) return 0;
  let low = 0;
  let high = cues.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (cues[mid]!.startMs <= timeMs) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}
