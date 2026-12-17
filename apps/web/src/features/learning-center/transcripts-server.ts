import type { LearningSubtitleCue } from '@vocamori/shared';
import { userClient } from '../../lib/supabase/server';
import { toTranscriptDraft, validateTranscriptDraft } from './captions';
import { MAX_SAVED_TRANSCRIPTS, type SavedTranscript, type TranscriptSourceKind } from './transcript-storage';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;
const MAX_CUES_BYTES = 204800;

function parseTranscriptBody(value: unknown): {
  videoId: string;
  language: string;
  sourceKind: TranscriptSourceKind;
  cues: LearningSubtitleCue[];
} | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const videoId = typeof input.videoId === 'string' ? input.videoId.trim() : '';
  const language = typeof input.language === 'string' ? input.language.trim() : '';
  const sourceKind = input.sourceKind;
  if (
    !VIDEO_ID.test(videoId) ||
    !LANGUAGE.test(language) ||
    !['paste', 'file', 'extension'].includes(String(sourceKind)) ||
    !Array.isArray(input.cues)
  ) {
    return null;
  }
  try {
    const cues = validateTranscriptDraft(toTranscriptDraft(input.cues as LearningSubtitleCue[]));
    if (new TextEncoder().encode(JSON.stringify(cues)).length > MAX_CUES_BYTES) return null;
    return { videoId, language, sourceKind: sourceKind as TranscriptSourceKind, cues };
  } catch {
    return null;
  }
}

export async function handleListTranscriptsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: 'Sign in required' }, { status: 401 });
    const videoId = new URL(request.url).searchParams.get('videoId')?.trim() || '';
    if (videoId && !VIDEO_ID.test(videoId)) return Response.json({ error: 'Invalid video ID' }, { status: 400 });
    let query = account.database
      .from('user_transcripts')
      .select('video_id,language,source_kind,cues,saved_at')
      .eq('user_id', account.userId)
      .order('saved_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(MAX_SAVED_TRANSCRIPTS);
    if (videoId) query = query.eq('video_id', videoId);
    const { data, error } = await query;
    if (error) throw error;
    const transcripts: SavedTranscript[] = (data || []).flatMap((row) => {
      try {
        const cues = validateTranscriptDraft(toTranscriptDraft(row.cues as unknown as LearningSubtitleCue[]));
        return [
          {
            videoId: row.video_id,
            language: row.language,
            sourceKind: row.source_kind as TranscriptSourceKind,
            savedAt: new Date(row.saved_at).getTime(),
            cues,
          },
        ];
      } catch {
        return [];
      }
    });
    return Response.json(
      { transcripts, maxTracks: MAX_SAVED_TRANSCRIPTS },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'Transcripts unavailable' }, { status: 503 });
  }
}

export async function handleSaveTranscriptRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: 'Sign in required' }, { status: 401 });
    const parsed = parseTranscriptBody(await request.json());
    if (!parsed) return Response.json({ error: 'Invalid transcript' }, { status: 400 });
    const { data, error } = await account.database.rpc('save_user_transcript', {
      p_video_id: parsed.videoId,
      p_language: parsed.language,
      p_source_kind: parsed.sourceKind,
      p_cues: parsed.cues.map((cue) => ({ ...cue })),
    });
    if (error) {
      if (error.code === '22023') return Response.json({ error: 'Invalid transcript' }, { status: 400 });
      throw error;
    }
    const result = data as { savedAt: string; totalSaved: number; evictedCount: number };
    return Response.json(
      {
        savedAt: new Date(result.savedAt).getTime(),
        totalSaved: result.totalSaved,
        evictedCount: result.evictedCount,
        maxTracks: MAX_SAVED_TRANSCRIPTS,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    return Response.json({ error: 'Transcripts unavailable' }, { status: 503 });
  }
}

export async function handleDeleteTranscriptRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: 'Sign in required' }, { status: 401 });
    const videoId = new URL(request.url).searchParams.get('videoId')?.trim() || '';
    if (!VIDEO_ID.test(videoId)) return Response.json({ error: 'Invalid video ID' }, { status: 400 });
    const { error } = await account.database
      .from('user_transcripts')
      .delete()
      .eq('user_id', account.userId)
      .eq('video_id', videoId);
    if (error) throw error;
    return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Transcripts unavailable' }, { status: 503 });
  }
}
