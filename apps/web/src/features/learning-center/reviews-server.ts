import { userClient } from '../../lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRADES = new Set(['again', 'hard', 'good', 'easy']);

export async function handleListReviewsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: 'Sign in required' }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const rawLimit = params.get('limit');
    const deck = params.get('deck');
    if (
      (rawLimit !== null && (!/^\d+$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > 100)) ||
      (deck !== null && (!deck.trim() || deck.length > 60))
    ) {
      return Response.json({ error: 'Invalid review query' }, { status: 400 });
    }
    let query = account.database
      .from('reviews')
      .select('id,vocab_id,grade,reviewed_at,vocabs!inner(word,deck)')
      .eq('user_id', account.userId)
      .order('reviewed_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(rawLimit === null ? 30 : Number(rawLimit));
    if (deck !== null) query = query.eq('vocabs.deck', deck.trim().normalize('NFC'));
    const { data, error } = await query;
    if (error) return Response.json({ error: 'Review unavailable' }, { status: 503 });
    return Response.json(
      {
        reviews: data.map((row) => ({
          id: row.id,
          wordId: row.vocab_id,
          word: row.vocabs.word,
          deck: row.vocabs.deck,
          grade: row.grade,
          reviewedAt: row.reviewed_at,
        })),
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return Response.json({ error: 'Review unavailable' }, { status: 503 });
  }
}

export async function handleReviewRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: 'Sign in required' }, { status: 401 });
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return Response.json({ error: 'Invalid review' }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    if (
      typeof input.wordId !== 'string' ||
      !UUID.test(input.wordId) ||
      typeof input.clientMutationId !== 'string' ||
      !UUID.test(input.clientMutationId) ||
      typeof input.grade !== 'string' ||
      !GRADES.has(input.grade)
    ) {
      return Response.json({ error: 'Invalid review' }, { status: 400 });
    }
    const { data, error } = await account.database.rpc('review_vocab', {
      p_vocab_id: input.wordId,
      p_grade: input.grade,
      p_mutation_id: input.clientMutationId,
    });
    if (error?.code === 'P0002') return Response.json({ error: 'Word not found' }, { status: 404 });
    if (error?.code === '23505') return Response.json({ error: 'Mutation ID already used' }, { status: 409 });
    if (error) return Response.json({ error: 'Review unavailable' }, { status: 503 });
    return Response.json({ review: data }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    return Response.json({ error: 'Review unavailable' }, { status: 503 });
  }
}
