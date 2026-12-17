import { userClient } from '../../lib/supabase/server';
import { SUPPORTED_LANGUAGES, formatPaginationCursor, parsePaginationCursor, type SavedWord } from '@vocamori/shared';
import type { Database } from '../../types/database';

type WordInput = Pick<
  SavedWord,
  | 'word'
  | 'context'
  | 'url'
  | 'savedAt'
  | 'deck'
  | 'lemma'
  | 'sourceLanguage'
  | 'targetLanguage'
  | 'partOfSpeech'
  | 'translation'
  | 'phonetic'
> & { deletionId?: string };
const LANGUAGE_CODES = new Set<string>(SUPPORTED_LANGUAGES.map((language) => language.code));
const LEXEME_CHUNK_SIZE = 250;
const MAX_SCAN_PAGES = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function batchIds(value: unknown): string[] | null {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > 500 ||
    value.some((id) => typeof id !== 'string' || !UUID.test(id))
  )
    return null;
  return [...new Set(value as string[])];
}

function parseWord(value: unknown, defaults: { sourceLanguage: string; targetLanguage: string }): WordInput | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const word = typeof item.word === 'string' ? item.word.trim().normalize('NFC') : '';
  const lemma = typeof item.lemma === 'string' ? item.lemma.trim().normalize('NFC') : word;
  const context = typeof item.context === 'string' ? item.context.trim() : '';
  const translation = typeof item.translation === 'string' ? item.translation.trim() : '';
  const phonetic = typeof item.phonetic === 'string' ? item.phonetic.trim() : '';
  const url = typeof item.url === 'string' ? item.url.trim() : '';
  const savedAt = typeof item.savedAt === 'number' && Number.isFinite(item.savedAt) ? item.savedAt : Date.now();
  const sourceLanguage =
    typeof item.sourceLanguage === 'string' ? item.sourceLanguage.trim().toLowerCase() : defaults.sourceLanguage;
  const targetLanguage =
    typeof item.targetLanguage === 'string' ? item.targetLanguage.trim().toLowerCase() : defaults.targetLanguage;
  const partOfSpeech = typeof item.partOfSpeech === 'string' ? item.partOfSpeech.trim().normalize('NFC') : 'unknown';
  const legacyDeck = typeof item.book === 'string' ? item.book : typeof item.desk === 'string' ? item.desk : undefined;
  const deck =
    typeof item.deck === 'string'
      ? item.deck.trim().normalize('NFC')
      : legacyDeck?.trim().normalize('NFC') || 'My words';
  if (
    (item.deletionId !== undefined && (typeof item.deletionId !== 'string' || !UUID.test(item.deletionId))) ||
    !word ||
    word.length > 100 ||
    !lemma ||
    lemma.length > 100 ||
    !deck ||
    deck.length > 60 ||
    context.length > 2000 ||
    url.length > 2048 ||
    translation.length > 500 ||
    phonetic.length > 120 ||
    !LANGUAGE_CODES.has(sourceLanguage) ||
    !LANGUAGE_CODES.has(targetLanguage) ||
    !partOfSpeech ||
    partOfSpeech.length > 80 ||
    savedAt < 0 ||
    savedAt > Date.now() + 86400000
  )
    return null;
  if (url) {
    try {
      const parsedUrl = new URL(url);
      if (!new Set(['http:', 'https:']).has(parsedUrl.protocol)) return null;
    } catch {
      return null;
    }
  }
  return {
    ...(typeof item.deletionId === 'string' ? { deletionId: item.deletionId.toLowerCase() } : {}),
    word,
    context,
    url,
    savedAt,
    deck,
    lemma,
    sourceLanguage,
    targetLanguage,
    partOfSpeech,
    translation,
    phonetic,
  };
}

function unavailable() {
  return Response.json({ error: 'Vocabulary service unavailable' }, { status: 503 });
}
function unauthorized() {
  return Response.json({ error: 'Sign in required' }, { status: 401 });
}

export async function handleListWordsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    if (new URL(request.url).searchParams.get('view') === 'matches') {
      const params = new URL(request.url).searchParams;
      const term = (params.get('term') || '').trim().normalize('NFC').toLowerCase();
      const target = params.get('targetLanguage');
      if (!term || term.length > 100 || (target !== null && !LANGUAGE_CODES.has(target))) {
        return Response.json({ error: 'Invalid term or target language' }, { status: 400 });
      }
      const pageSize = 1000;
      const matching = new Set<number>();
      for (let scan = 0, offset = 0; scan < MAX_SCAN_PAGES; scan++, offset += pageSize) {
        const { data, error } = await account.database
          .from('forms')
          .select('lexeme_id')
          .eq('form_key', term)
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) return unavailable();
        for (const form of data) matching.add(form.lexeme_id);
        if (data.length < pageSize) break;
      }
      const lexemeIds = [...matching];
      const ids: string[] = [];
      for (let offset = 0; offset < lexemeIds.length; offset += LEXEME_CHUNK_SIZE) {
        const chunk = lexemeIds.slice(offset, offset + LEXEME_CHUNK_SIZE);
        for (let scan = 0, page = 0; scan < MAX_SCAN_PAGES; scan++, page += pageSize) {
          let query = account.database
            .from('vocabs')
            .select('id')
            .eq('user_id', account.userId)
            .in('lexeme_id', chunk)
            .order('id', { ascending: true });
          if (target !== null) query = query.eq('target_language_code', target);
          const { data, error } = await query.range(page, page + pageSize - 1);
          if (error) return unavailable();
          for (const row of data) ids.push(row.id);
          if (data.length < pageSize) break;
        }
      }
      return Response.json({ ids }, { headers: { 'cache-control': 'no-store' } });
    }
    const view = new URL(request.url).searchParams;
    if (view.get('view') === 'caption-terms') {
      const source = view.get('sourceLanguage') ?? '';
      const target = view.get('targetLanguage') ?? '';
      if (!LANGUAGE_CODES.has(source) || !LANGUAGE_CODES.has(target)) {
        return Response.json({ error: 'Invalid caption languages' }, { status: 400 });
      }
      // Embed the public spellings via the lexeme foreign keys. No definitions,
      // translations or contexts should cross the content-script boundary.
      const groups: string[][] = [];
      for (let page = 0; page < MAX_SCAN_PAGES; page++) {
        const { data, error } = await account.database
          .from('vocabs')
          .select('word,lexemes!inner(language_code,forms(form))')
          .eq('user_id', account.userId)
          .eq('target_language_code', target)
          .eq('lexemes.language_code', source)
          .order('id', { ascending: true })
          .range(page * 1000, page * 1000 + 999)
          .overrideTypes<
            { word: string; lexemes: { language_code: string; forms: { form: string }[] } }[],
            { merge: false }
          >();
        if (error) return unavailable();
        for (const row of data) {
          if (row.lexemes.language_code === source)
            groups.push([...new Set([row.word, ...row.lexemes.forms.map((f) => f.form)])]);
        }
        if (data.length < 1000) break;
      }
      return Response.json({ groups }, { headers: { 'cache-control': 'no-store' } });
    }
    if (view.get('view') === 'terms') {
      const words: string[] = [];
      const pageSize = 1000;
      for (let scan = 0, offset = 0; scan < MAX_SCAN_PAGES; scan++, offset += pageSize) {
        const { data, error } = await account.database
          .from('vocabs')
          .select('word,lexeme_id')
          .eq('user_id', account.userId)
          .order('id', { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (error) return unavailable();
        words.push(...data.map((row) => row.word));
        const lexemeIds = [
          ...new Set(data.map((row) => row.lexeme_id).filter((id): id is number => typeof id === 'number')),
        ];
        if (lexemeIds.length) {
          for (let formScan = 0, formOffset = 0; formScan < MAX_SCAN_PAGES; formScan++, formOffset += pageSize) {
            const { data: forms, error: formError } = await account.database
              .from('forms')
              .select('form')
              .in('lexeme_id', lexemeIds)
              .order('id', { ascending: true })
              .range(formOffset, formOffset + pageSize - 1);
            if (formError) return unavailable();
            words.push(...forms.map((row) => row.form));
            if (forms.length < pageSize) break;
          }
        }
        if (data.length < pageSize) break;
      }
      return Response.json({ words: [...new Set(words)] }, { headers: { 'cache-control': 'no-store' } });
    }
    const params = new URL(request.url).searchParams;
    const rawOffset = params.get('offset') || '0';
    const offset = Number(rawOffset);
    if (!Number.isSafeInteger(offset) || offset < 0) return Response.json({ error: 'Invalid offset' }, { status: 400 });
    const rawLimit = params.get('limit');
    const pageSize = rawLimit === null ? 500 : Number(rawLimit);
    if (
      rawLimit !== null &&
      (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 500)
    ) {
      return Response.json({ error: 'Invalid limit' }, { status: 400 });
    }
    const rawCursor = params.get('cursor');
    const cursor = rawCursor ? parsePaginationCursor(rawCursor) : null;
    if (rawCursor && !cursor) return Response.json({ error: 'Invalid cursor' }, { status: 400 });
    const deck = params.get('deck')?.trim().normalize('NFC');
    const search = params.get('q')?.trim().normalize('NFC');
    const status = params.get('status');
    if (
      (params.has('deck') && (!deck || deck.length > 60)) ||
      (search && search.length > 200) ||
      (status && !['all', 'new', 'learning', 'due', 'review', 'mastered'].includes(status))
    ) {
      return Response.json({ error: 'Invalid vocabulary filter' }, { status: 400 });
    }
    const fields =
      'id,word,context,translation,phonetic,url,saved_at,deck,lexeme_id,target_language_code,review_stage,interval_days,ease_factor,reps,lapses,due_at,last_reviewed_at,mutation_revision';
    const needsFilteredSearch = search || (status && status !== 'all');
    const source = needsFilteredSearch
      ? account.database.rpc('filter_user_vocabs', {
          ...(deck ? { p_deck: deck } : {}),
          ...(search ? { p_search: search } : {}),
          ...(status ? { p_status: status } : {}),
        })
      : account.database.from('vocabs');
    let query = source
      .select(fields)
      .eq('user_id', account.userId)
      .order('saved_at', { ascending: false })
      .order('id', { ascending: true });
    if (deck && !needsFilteredSearch) query = query.eq('deck', deck);
    if (cursor)
      query = query.or(`saved_at.lt.${cursor.savedAtIso},and(saved_at.eq.${cursor.savedAtIso},id.gt.${cursor.id})`);
    const start = cursor ? 0 : offset;
    const { data, error } = await query.range(start, start + pageSize - 1);
    if (error) return unavailable();
    const lexemeIds = [...new Set(data.map((row) => row.lexeme_id))];
    const { data: lexemes, error: lexemeError } = lexemeIds.length
      ? await account.database.from('lexemes').select('id,language_code,lemma,part_of_speech').in('id', lexemeIds)
      : { data: [], error: null };
    if (lexemeError) return unavailable();
    const lexemesById = new Map((lexemes || []).map((lexeme) => [lexeme.id, lexeme]));
    return Response.json(
      {
        words: data.map((row) => ({
          id: row.id,
          revision: row.mutation_revision,
          word: row.word,
          context: row.context,
          translation: row.translation,
          phonetic: row.phonetic,
          url: row.url,
          savedAt: new Date(row.saved_at).getTime(),
          deck: row.deck,
          sourceLanguage: lexemesById.get(row.lexeme_id)?.language_code || 'en',
          targetLanguage: row.target_language_code,
          lemma: lexemesById.get(row.lexeme_id)?.lemma,
          partOfSpeech: lexemesById.get(row.lexeme_id)?.part_of_speech || 'unknown',
          srs: {
            stage: row.review_stage,
            intervalDays: row.interval_days,
            easeFactor: row.ease_factor,
            reps: row.reps,
            lapses: row.lapses,
            dueAt: new Date(row.due_at).getTime(),
            lastReviewedAt: row.last_reviewed_at ? new Date(row.last_reviewed_at).getTime() : undefined,
          },
        })),
        nextOffset: data.length === pageSize && !cursor ? offset + pageSize : null,
        nextCursor:
          data.length === pageSize
            ? formatPaginationCursor(data[data.length - 1]!.saved_at, data[data.length - 1]!.id)
            : null,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return unavailable();
  }
}

export async function handleDeleteWordByNameRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const body: unknown = await request.json();
    if (body && typeof body === 'object' && 'ids' in body) {
      const ids = batchIds(body.ids);
      if (!ids) return Response.json({ error: 'Invalid word IDs' }, { status: 400 });
      const { data, error } = await account.database.rpc('delete_user_vocabs', { p_ids: ids });
      if (error) return unavailable();
      return Response.json({ ok: true, ids: data.map((row) => row.id) });
    }
    const word =
      body && typeof body === 'object' && 'word' in body && typeof body.word === 'string'
        ? body.word.trim().normalize('NFC')
        : '';
    if (!word || word.length > 100) return Response.json({ error: 'Invalid word' }, { status: 400 });
    const targetLanguage =
      body && typeof body === 'object' && 'targetLanguage' in body ? body.targetLanguage : undefined;
    if (targetLanguage !== undefined && (typeof targetLanguage !== 'string' || !LANGUAGE_CODES.has(targetLanguage)))
      return Response.json({ error: 'Invalid target language' }, { status: 400 });
    const { error } = await account.database.rpc('delete_user_vocabs', {
      p_word: word,
      ...(typeof targetLanguage === 'string' ? { p_target_language: targetLanguage } : {}),
    });
    if (error) return unavailable();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    return unavailable();
  }
}

export async function handleBatchMoveWordsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const body: unknown = await request.json();
    const input = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const ids = batchIds(input.ids);
    const deck = typeof input.deck === 'string' ? input.deck.trim().normalize('NFC') : '';
    if (!ids || !deck || deck.length > 60) return Response.json({ error: 'Invalid word IDs or deck' }, { status: 400 });
    const { data, error } = await account.database.rpc('move_user_vocabs', { p_ids: ids, p_deck: deck });
    if (error) return unavailable();
    return Response.json({ ok: true, ids: data.map((row) => row.id) });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    return unavailable();
  }
}

export async function handleSaveWordsRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const body: unknown = await request.json();
    const batch = body && typeof body === 'object' && 'words' in body ? (body as { words: unknown }).words : undefined;
    const input: unknown[] = Array.isArray(batch) ? batch : [body];
    if (!input.length || input.length > 500) return Response.json({ error: 'Invalid words' }, { status: 400 });
    const { data: preferences, error: preferencesError } = await account.database
      .from('user_preferences')
      .select('settings')
      .eq('user_id', account.userId)
      .maybeSingle();
    if (preferencesError) return unavailable();
    const settings =
      preferences?.settings && typeof preferences.settings === 'object' && !Array.isArray(preferences.settings)
        ? (preferences.settings as Record<string, unknown>)
        : {};
    const storedSourceLanguage =
      typeof settings.sourceLanguage === 'string' ? settings.sourceLanguage.toLowerCase() : '';
    const storedTargetLanguage =
      typeof settings.targetLanguage === 'string' ? settings.targetLanguage.toLowerCase() : '';
    const defaults = {
      sourceLanguage: LANGUAGE_CODES.has(storedSourceLanguage) ? storedSourceLanguage : 'en',
      targetLanguage: LANGUAGE_CODES.has(storedTargetLanguage) ? storedTargetLanguage : 'vi',
    };
    const parsed = input.map((item) => parseWord(item, defaults));
    if (parsed.some((item) => !item)) return Response.json({ error: 'Invalid word' }, { status: 400 });
    const parsedWords = parsed as WordInput[];
    const unique = new Map<string, WordInput>();
    for (const item of parsedWords) {
      unique.set(
        JSON.stringify([
          item.sourceLanguage,
          item.lemma?.toLowerCase() || item.word.toLowerCase(),
          item.partOfSpeech?.toLowerCase() || 'unknown',
          item.targetLanguage,
        ]),
        item,
      );
    }
    const words = [...unique.values()];
    const lexicalEntries = [
      ...new Map(
        parsedWords.map((item) => {
          const languageCode = item.sourceLanguage || defaults.sourceLanguage;
          const lemma = (item.lemma || item.word).normalize('NFC');
          const partOfSpeech = item.partOfSpeech?.toLowerCase() || 'unknown';
          return [
            JSON.stringify([languageCode, lemma.toLowerCase(), partOfSpeech, item.word.toLowerCase()]),
            {
              languageCode,
              lemma,
              form: item.word,
              partOfSpeech,
            },
          ];
        }),
      ).values(),
    ];
    const ensuredLexemes = [];
    for (let offset = 0; offset < lexicalEntries.length; offset += LEXEME_CHUNK_SIZE) {
      const { data, error } = await account.database.rpc('ensure_lexemes', {
        p_entries: lexicalEntries.slice(offset, offset + LEXEME_CHUNK_SIZE),
      });
      if (error || !Array.isArray(data)) return unavailable();
      ensuredLexemes.push(...data);
    }
    const lexemeIds = new Map(
      ensuredLexemes.map((entry) => [
        JSON.stringify([entry.language_code, entry.lemma_key, entry.part_of_speech]),
        entry.lexeme_id,
      ]),
    );
    const rows = words.map((item) => {
      const sourceLanguage = item.sourceLanguage || defaults.sourceLanguage;
      const lemmaKey = (item.lemma || item.word).normalize('NFC').toLowerCase();
      const partOfSpeech = item.partOfSpeech?.toLowerCase() || 'unknown';
      return {
        user_id: account.userId,
        ...(item.deletionId ? { deletion_id: item.deletionId } : {}),
        lexeme_id: lexemeIds.get(JSON.stringify([sourceLanguage, lemmaKey, partOfSpeech])),
        target_language_code: item.targetLanguage || defaults.targetLanguage,
        word: item.word,
        context: item.context,
        translation: item.translation || '',
        phonetic: item.phonetic || '',
        url: item.url,
        saved_at: new Date(item.savedAt).toISOString(),
        deck: item.deck,
      };
    });
    if (rows.some((row) => !row.lexeme_id)) return unavailable();
    const { error } = await account.database.rpc('upsert_user_vocabs', { p_rows: rows });
    if (error?.code === 'PT409' && UUID.test(error.details)) {
      // A multi-item conflict must first be isolated by the caller. Never
      // attach one identity's confirmation to a different queued capture.
      return Response.json(
        rows.length === 1
          ? { error: 'Word was deleted. Save again to start a new review schedule.', deletionId: error.details }
          : { error: 'Batch contains deleted vocabulary. Retry entries individually.' },
        { status: 409 },
      );
    }
    if (error) return unavailable();
    return Response.json({ saved: rows.length });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    return unavailable();
  }
}

export async function handleMoveWordRequest(request: Request, params: Promise<{ id: string }>): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const { id } = await params;
    if (!UUID.test(id)) return Response.json({ error: 'Invalid word ID' }, { status: 400 });
    const body: unknown = await request.json();
    const input = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const updates: Database['public']['Tables']['vocabs']['Update'] = {};
    const fields = { deck: 60, context: 2000, translation: 500, phonetic: 80, word: 100 } as const;
    if (input.deck === undefined && typeof input.book === 'string') input.deck = input.book;
    if (input.deck === undefined && typeof input.desk === 'string') input.deck = input.desk;
    for (const field of Object.keys(fields) as (keyof typeof fields)[]) {
      if (input[field] === undefined) continue;
      if (typeof input[field] !== 'string') return Response.json({ error: 'Invalid word update' }, { status: 400 });
      const value = input[field].trim().normalize('NFC');
      if (value.length > fields[field] || ((field === 'deck' || field === 'word') && !value))
        return Response.json({ error: 'Invalid word update' }, { status: 400 });
      updates[field] = value;
    }
    if (input.targetLanguage !== undefined) {
      if (typeof input.targetLanguage !== 'string' || !LANGUAGE_CODES.has(input.targetLanguage))
        return Response.json({ error: 'Invalid word update' }, { status: 400 });
      updates.target_language_code = input.targetLanguage;
    }
    if (
      input.word !== undefined ||
      input.sourceLanguage !== undefined ||
      input.lemma !== undefined ||
      input.partOfSpeech !== undefined
    ) {
      const { data: existing, error: readError } = await account.database
        .from('vocabs')
        .select('word,lexeme_id')
        .eq('id', id)
        .eq('user_id', account.userId)
        .maybeSingle();
      if (readError) throw readError;
      if (!existing) return Response.json({ error: 'Word not found' }, { status: 404 });
      const { data: lexeme, error: lexemeError } = await account.database
        .from('lexemes')
        .select('language_code,lemma,part_of_speech')
        .eq('id', existing.lexeme_id)
        .maybeSingle();
      if (lexemeError || !lexeme) throw lexemeError || new Error('Missing lexeme');
      const languageCode = input.sourceLanguage ?? lexeme.language_code;
      const lemma = input.lemma ?? lexeme.lemma;
      const partOfSpeech = input.partOfSpeech ?? lexeme.part_of_speech;
      if (
        typeof languageCode !== 'string' ||
        !LANGUAGE_CODES.has(languageCode) ||
        typeof lemma !== 'string' ||
        !lemma.trim() ||
        lemma.trim().length > 100 ||
        typeof partOfSpeech !== 'string' ||
        !partOfSpeech.trim() ||
        (input.partOfSpeech !== undefined && partOfSpeech.trim().length > 40)
      ) {
        return Response.json({ error: 'Invalid word update' }, { status: 400 });
      }
      const { data: entries, error: ensureError } = await account.database.rpc('ensure_lexemes', {
        p_entries: [
          {
            languageCode,
            lemma: lemma.trim().normalize('NFC'),
            form: updates.word ?? existing.word,
            partOfSpeech: partOfSpeech.trim().toLowerCase(),
          },
        ],
      });
      if (ensureError || !entries?.[0]) throw ensureError || new Error('Missing lexeme');
      updates.lexeme_id = entries[0].lexeme_id;
    }
    if (!Object.keys(updates).length) return Response.json({ error: 'Invalid word update' }, { status: 400 });
    const { data: rows, error } = await account.database.rpc('edit_user_vocab', { p_id: id, p_updates: updates });
    const data = rows?.[0];
    if (error?.code === '23505') return Response.json({ error: 'Word already exists' }, { status: 409 });
    if (error) throw error;
    if (!data) return Response.json({ error: 'Word not found' }, { status: 404 });
    const { data: lexeme, error: lexicalError } = await account.database
      .from('lexemes')
      .select('language_code,lemma,part_of_speech')
      .eq('id', data.lexeme_id)
      .maybeSingle();
    if (lexicalError) throw lexicalError;
    return Response.json({
      ok: true,
      word: {
        id: data.id,
        revision: data.mutation_revision,
        word: data.word,
        context: data.context,
        translation: data.translation,
        phonetic: data.phonetic,
        url: data.url,
        savedAt: new Date(data.saved_at).getTime(),
        deck: data.deck,
        sourceLanguage: lexeme?.language_code || 'en',
        targetLanguage: data.target_language_code,
        lemma: lexeme?.lemma,
        partOfSpeech: lexeme?.part_of_speech || 'unknown',
        srs: {
          stage: data.review_stage,
          intervalDays: data.interval_days,
          easeFactor: data.ease_factor,
          reps: data.reps,
          lapses: data.lapses,
          dueAt: new Date(data.due_at).getTime(),
          lastReviewedAt: data.last_reviewed_at ? new Date(data.last_reviewed_at).getTime() : undefined,
        },
      },
    });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    return Response.json({ error: 'Vocabulary service unavailable' }, { status: 503 });
  }
}

export async function handleDeleteWordRequest(request: Request, params: Promise<{ id: string }>): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return unauthorized();
    const { id } = await params;
    if (!UUID.test(id)) return Response.json({ error: 'Invalid word ID' }, { status: 400 });
    const revision = new URL(request.url).searchParams.get('revision');
    if (revision !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(revision)) {
      return Response.json({ error: 'Invalid revision' }, { status: 400 });
    }
    const { data, error } = await account.database.rpc('delete_user_vocab', {
      p_id: id,
      ...(revision ? { p_revision: revision } : {}),
    });
    if (error) throw error;
    if (data === 'changed')
      return Response.json({ error: 'Word changed since deletion was requested' }, { status: 409 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Vocabulary service unavailable' }, { status: 503 });
  }
}
