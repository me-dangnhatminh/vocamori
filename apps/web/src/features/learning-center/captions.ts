import type { LearningSubtitleCue } from "@lingora/shared";

const TIME = /^(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})$/;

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

/** Parse a user-provided SRT/VTT track; no YouTube caption endpoint is contacted. */
export function parseUserCaptions(input: string): LearningSubtitleCue[] {
  if (input.length > 200000) throw new Error("Transcript is too large (200 KB maximum).");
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
    cues.push({ id: `${startMs}-${cues.length}`, index: cues.length, startMs, endMs,
      timestampLabel: label(startMs), sourceText, translations: {} });
    if (cues.length > 500) throw new Error("Transcript has more than 500 captions.");
  }
  if (!cues.length) throw new Error("No valid SRT or VTT captions found.");
  cues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return cues.map((cue, index) => ({ ...cue, index }));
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
