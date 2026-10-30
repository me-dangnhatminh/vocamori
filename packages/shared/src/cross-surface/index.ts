import { isRecord } from "../utils/index.ts";

export interface CapturedCaption {
  startMs: number;
  endMs: number;
  sourceText: string;
}

export interface StudioCaptionTransfer {
  videoId: string;
  language: string;
  positionMs: number;
  cues: CapturedCaption[];
  truncated: boolean;
}

export interface PendingUndoDeletion {
  id: string;
  ownerId: string | null;
  word: string;
  wordId?: string;
  targetLanguage?: string;
  wordIdentity?: string;
  savedAt?: number;
  queueMutationId?: string;
  queuedSavedAt?: number;
  revision?: string;
  deadline: number;
}

export function vocabularyIdentity(item: { word: string; sourceLanguage?: string; targetLanguage?: string; lemma?: string; partOfSpeech?: string }): string {
  return [item.sourceLanguage || "en", item.lemma || item.word, item.partOfSpeech || "unknown", item.targetLanguage || "vi"]
    .map(value => value.normalize("NFC").trim().toLocaleLowerCase()).join("\u0000");
}

export interface RejectedSyncItem {
  id: string;
  kind: "word" | "edit" | "sentence";
  ownerId: string;
  item: Record<string, unknown>;
  error: string;
}

/** Validate the same bounds used by the Studio transcript importer. */
export function parseStudioCaptionTransfer(value: unknown): StudioCaptionTransfer | null {
  if (!isRecord(value) || typeof value.videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(value.videoId) ||
      typeof value.language !== "string" || !/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(value.language) ||
      typeof value.positionMs !== "number" || !Number.isSafeInteger(value.positionMs) || value.positionMs < 0 || value.positionMs > 864000000 ||
      !Array.isArray(value.cues) || value.cues.length > 500 || typeof value.truncated !== "boolean") return null;
  let total = 0;
  let previous = -1;
  const cues: CapturedCaption[] = [];
  for (const item of value.cues) {
    if (!isRecord(item) || typeof item.startMs !== "number" || !Number.isSafeInteger(item.startMs) ||
        item.startMs <= previous || item.startMs > 864000000 || typeof item.endMs !== "number" ||
        !Number.isSafeInteger(item.endMs) || item.endMs <= item.startMs || item.endMs > 864000000 ||
        typeof item.sourceText !== "string" || !item.sourceText.trim() || item.sourceText.length > 1000) return null;
    total += item.sourceText.length;
    if (total > 200000) return null;
    previous = item.startMs;
    cues.push({ startMs: item.startMs, endMs: item.endMs, sourceText: item.sourceText.trim().normalize("NFC") });
  }
  return { videoId: value.videoId, language: value.language, positionMs: value.positionMs, cues, truncated: value.truncated };
}
