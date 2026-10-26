import type { LearningSubtitleCue } from "@lingora/shared";
import { toTranscriptDraft, validateTranscriptDraft } from "./captions";

export type TranscriptSourceKind = "paste" | "file";
export interface SavedTranscript {
  videoId: string;
  language: string;
  sourceKind: TranscriptSourceKind;
  savedAt: number;
  cues: LearningSubtitleCue[];
}

const PREFIX = "lingora-youtube-transcripts-v1:";
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;

export function transcriptStorageKey(userId: string): string { return `${PREFIX}${userId}`; }

function readAll(storage: Pick<Storage, "getItem">, userId: string): SavedTranscript[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(transcriptStorageKey(userId)) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];
      const track = item as Partial<SavedTranscript>;
      if (!VIDEO_ID.test(track.videoId || "") || !LANGUAGE.test(track.language || "") ||
          !["paste", "file"].includes(track.sourceKind || "") || !Number.isFinite(track.savedAt) ||
          !Array.isArray(track.cues)) return [];
      try {
        const cues = validateTranscriptDraft(toTranscriptDraft(track.cues));
        return [{ videoId: track.videoId!, language: track.language!, sourceKind: track.sourceKind!, savedAt: track.savedAt!, cues }];
      } catch { return []; }
    }).slice(0, 8);
  } catch { return []; }
}

export function loadSavedTranscript(storage: Pick<Storage, "getItem">, userId: string, videoId: string): SavedTranscript | null {
  return readAll(storage, userId).filter(item => item.videoId === videoId)
    .sort((a, b) => b.savedAt - a.savedAt)[0] || null;
}

export function saveTranscript(storage: Pick<Storage, "getItem" | "setItem">, userId: string,
  track: Omit<SavedTranscript, "savedAt">, savedAt = Date.now()): void {
  if (!userId || !VIDEO_ID.test(track.videoId) || !LANGUAGE.test(track.language)) throw new Error("Invalid transcript owner or video.");
  const cues = validateTranscriptDraft(toTranscriptDraft(track.cues));
  const other = readAll(storage, userId).filter(item =>
    !(item.videoId === track.videoId && item.language === track.language && item.sourceKind === track.sourceKind));
  const records = [{ ...track, cues, savedAt }, ...other].sort((a, b) => b.savedAt - a.savedAt).slice(0, 8);
  storage.setItem(transcriptStorageKey(userId), JSON.stringify(records));
}

export function removeSavedTranscript(storage: Pick<Storage, "getItem" | "setItem">, userId: string, videoId: string): void {
  storage.setItem(transcriptStorageKey(userId), JSON.stringify(readAll(storage, userId).filter(item => item.videoId !== videoId)));
}
