import type { LearningSubtitleCue } from '@vocamori/shared';
import { toTranscriptDraft, validateTranscriptDraft } from './captions';

export type TranscriptSourceKind = 'paste' | 'file' | 'extension';
export interface SavedTranscript {
  videoId: string;
  language: string;
  sourceKind: TranscriptSourceKind;
  savedAt: number;
  cues: LearningSubtitleCue[];
  cloudSaved?: true;
}

const PREFIX = 'lingora-youtube-transcripts-v1:';
export const MAX_SAVED_TRANSCRIPTS = 8;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;

export function transcriptStorageKey(userId: string): string {
  return `${PREFIX}${userId}`;
}

function readAll(storage: Pick<Storage, 'getItem'>, userId: string): SavedTranscript[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(transcriptStorageKey(userId)) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .flatMap((item: unknown) => {
        if (!item || typeof item !== 'object') return [];
        const track = item as Partial<SavedTranscript>;
        if (
          !VIDEO_ID.test(track.videoId || '') ||
          !LANGUAGE.test(track.language || '') ||
          !['paste', 'file', 'extension'].includes(track.sourceKind || '') ||
          !Number.isFinite(track.savedAt) ||
          !Array.isArray(track.cues)
        )
          return [];
        try {
          const cues = validateTranscriptDraft(toTranscriptDraft(track.cues));
          return [
            {
              videoId: track.videoId!,
              language: track.language!,
              sourceKind: track.sourceKind!,
              savedAt: track.savedAt!,
              cues,
              ...(track.cloudSaved === true ? { cloudSaved: true as const } : {}),
            },
          ];
        } catch {
          return [];
        }
      })
      .slice(0, MAX_SAVED_TRANSCRIPTS);
  } catch {
    return [];
  }
}

export function loadSavedTranscript(
  storage: Pick<Storage, 'getItem'>,
  userId: string,
  videoId: string,
): SavedTranscript | null {
  return (
    readAll(storage, userId)
      .filter((item) => item.videoId === videoId)
      .sort((a, b) => b.savedAt - a.savedAt)[0] || null
  );
}

export function saveTranscript(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  userId: string,
  track: Omit<SavedTranscript, 'savedAt'>,
  savedAt = Date.now(),
): { evictedCount: number; totalSaved: number } {
  if (!userId || !VIDEO_ID.test(track.videoId) || !LANGUAGE.test(track.language))
    throw new Error('Invalid transcript owner or video.');
  const cues = validateTranscriptDraft(toTranscriptDraft(track.cues));
  const other = readAll(storage, userId).filter(
    (item) =>
      !(item.videoId === track.videoId && item.language === track.language && item.sourceKind === track.sourceKind),
  );
  const records = [{ ...track, cues, savedAt }, ...other]
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_SAVED_TRANSCRIPTS);
  storage.setItem(transcriptStorageKey(userId), JSON.stringify(records));
  return { evictedCount: Math.max(0, other.length + 1 - records.length), totalSaved: records.length };
}

export function countSavedTranscripts(storage: Pick<Storage, 'getItem'>, userId: string): number {
  return readAll(storage, userId).length;
}

export function removeSavedTranscript(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  userId: string,
  videoId: string,
): void {
  const tracks = readAll(storage, userId);
  const remaining = tracks.filter((item) => item.videoId !== videoId);
  if (remaining.length < tracks.length) storage.setItem(transcriptStorageKey(userId), JSON.stringify(remaining));
}

export function removeSyncedTranscriptCache(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  userId: string,
  videoId: string,
): void {
  const tracks = readAll(storage, userId);
  const remaining = tracks.filter((item) => item.videoId !== videoId || !item.cloudSaved);
  if (remaining.length < tracks.length) storage.setItem(transcriptStorageKey(userId), JSON.stringify(remaining));
}

export async function fetchCloudTranscript(
  headers: HeadersInit,
  videoId: string,
  signal?: AbortSignal,
): Promise<SavedTranscript | null> {
  if (!VIDEO_ID.test(videoId)) return null;
  const response = await fetch(`/api/transcripts?videoId=${encodeURIComponent(videoId)}`, { headers, signal });
  if (!response.ok) throw new Error('Unable to check synced captions.');
  const result = (await response.json()) as { transcripts?: SavedTranscript[] };
  if (!Array.isArray(result.transcripts)) throw new Error('Invalid synced captions response.');
  return result.transcripts.sort((a, b) => b.savedAt - a.savedAt)[0] || null;
}

export async function saveCloudTranscript(
  headers: HeadersInit,
  track: Omit<SavedTranscript, 'savedAt'>,
): Promise<{ savedAt: number; totalSaved: number; evictedCount: number }> {
  const response = await fetch('/api/transcripts', {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(track),
    signal: AbortSignal.timeout(10000),
  });
  const result = (await response.json()) as {
    savedAt?: number;
    totalSaved?: number;
    evictedCount?: number;
    error?: string;
  };
  if (!response.ok || typeof result.savedAt !== 'number') throw new Error(result.error || 'Unable to sync transcript.');
  return {
    savedAt: result.savedAt,
    totalSaved: result.totalSaved ?? 1,
    evictedCount: result.evictedCount ?? 0,
  };
}

export async function deleteCloudTranscript(headers: HeadersInit, videoId: string): Promise<void> {
  if (!VIDEO_ID.test(videoId)) throw new Error('Invalid video ID');
  const response = await fetch(`/api/transcripts?videoId=${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Unable to remove synced captions.');
}
