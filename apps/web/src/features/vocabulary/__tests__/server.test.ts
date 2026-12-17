import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userClient: vi.fn(),
}));

vi.mock('../../../lib/supabase/server', () => ({
  userClient: mocks.userClient,
}));

import {
  handleBatchMoveWordsRequest,
  handleDeleteWordByNameRequest,
  handleDeleteWordRequest,
  handleListWordsRequest,
  handleMoveWordRequest,
  handleSaveWordsRequest,
} from '../server';

const USER_ID = '33333333-3333-4333-8333-333333333333';
const WORD_ID = '11111111-1111-4111-8111-111111111111';
const REVISION = '22222222-2222-4222-8222-222222222222';

function request(url: string, method = 'GET', body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      authorization: 'Bearer test-token',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function queryBuilder(result: unknown) {
  const query: Record<string, any> = {};
  for (const method of ['select', 'eq', 'order', 'or', 'in', 'delete']) {
    query[method] = vi.fn(() => query);
  }
  query.maybeSingle = vi.fn(async () => result);
  query.range = vi.fn(async () => result);
  query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return query;
}

function createDatabase(settings: Record<string, unknown> = {}) {
  const preferencesQuery = queryBuilder({
    data: { settings },
    error: null,
  });
  const database: {
    from: ReturnType<typeof vi.fn>;
    rpc: ReturnType<typeof vi.fn>;
  } = {
    from: vi.fn((table: string) => {
      if (table === 'user_preferences') return preferencesQuery;
      return queryBuilder({ data: [], error: null });
    }),
    rpc: vi.fn(async (name: string, args: Record<string, any>) => {
      if (name === 'ensure_lexemes') {
        return {
          data: args.p_entries.map((entry: Record<string, string>) => ({
            language_code: entry.languageCode,
            lemma_key: entry.lemma.normalize('NFC').toLowerCase(),
            part_of_speech: entry.partOfSpeech.toLowerCase(),
            lexeme_id: 17,
          })),
          error: null,
        };
      }
      if (name === 'upsert_user_vocabs') return { data: 1, error: null };
      return { data: [], error: null };
    }),
  };
  return { database, preferencesQuery };
}

describe('vocabulary server API handlers', () => {
  let database: ReturnType<typeof createDatabase>['database'];

  beforeEach(() => {
    vi.clearAllMocks();
    const setup = createDatabase();
    database = setup.database;
    mocks.userClient.mockResolvedValue({ userId: USER_ID, database });
  });

  describe('handleSaveWordsRequest', () => {
    it('requires authentication before reading or writing vocabulary', async () => {
      mocks.userClient.mockResolvedValueOnce(null);

      const response = await handleSaveWordsRequest(
        request('https://vocamori.test/api/words', 'POST', { word: 'hello' }),
      );

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'Sign in required' });
      expect(database.from).not.toHaveBeenCalled();
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it('normalizes a valid word and applies validated preference defaults', async () => {
      const setup = createDatabase({ sourceLanguage: 'EN', targetLanguage: 'VI' });
      database = setup.database;
      mocks.userClient.mockResolvedValue({ userId: USER_ID, database });

      const response = await handleSaveWordsRequest(
        request('https://vocamori.test/api/words', 'POST', {
          words: [
            {
              word: ' running ',
              lemma: ' run ',
              context: '  I am running.  ',
              translation: '  chạy  ',
              phonetic: '  rʌn  ',
              url: ' https://example.test/article ',
              savedAt: 1_000,
              deck: ' Travel ',
              sourceLanguage: 'EN',
              targetLanguage: 'VI',
              partOfSpeech: ' Verb ',
            },
          ],
        }),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ saved: 1 });
      expect(database.rpc).toHaveBeenNthCalledWith(1, 'ensure_lexemes', {
        p_entries: [
          {
            languageCode: 'en',
            lemma: 'run',
            form: 'running',
            partOfSpeech: 'verb',
          },
        ],
      });
      const upsertCall = database.rpc.mock.calls[1]!;
      expect(upsertCall[0]).toBe('upsert_user_vocabs');
      expect(upsertCall[1].p_rows).toEqual([
        {
          user_id: USER_ID,
          lexeme_id: 17,
          target_language_code: 'vi',
          word: 'running',
          context: 'I am running.',
          translation: 'chạy',
          phonetic: 'rʌn',
          url: 'https://example.test/article',
          saved_at: new Date(1_000).toISOString(),
          deck: 'Travel',
        },
      ]);
    });

    it.each([
      { word: '   ' },
      { word: 'hello', url: 'javascript:alert(1)' },
      { word: 'hello', sourceLanguage: 'xx' },
      { word: 'hello', targetLanguage: 'xx' },
      { word: 'x'.repeat(101) },
      { word: 'hello', deck: 'x'.repeat(61) },
    ])('rejects invalid word input %#', async (word) => {
      const response = await handleSaveWordsRequest(request('https://vocamori.test/api/words', 'POST', word));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'Invalid word' });
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it('preserves distinct lexical tuples containing colons in a word batch', async () => {
      database.rpc.mockImplementation(async (name: string) => {
        if (name === 'ensure_lexemes') {
          return {
            data: [
              { language_code: 'en', lemma_key: 'a:b', part_of_speech: 'c', lexeme_id: 17 },
              { language_code: 'en', lemma_key: 'a', part_of_speech: 'b:c', lexeme_id: 18 },
            ],
            error: null,
          };
        }
        return { data: 2, error: null };
      });

      const response = await handleSaveWordsRequest(
        request('https://vocamori.test/api/words', 'POST', {
          words: [
            { word: 'form', lemma: 'a:b', partOfSpeech: 'c', translation: 'first' },
            { word: 'form', lemma: 'a', partOfSpeech: 'b:c', translation: 'second' },
          ],
        }),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ saved: 2 });
      expect(database.rpc).toHaveBeenNthCalledWith(1, 'ensure_lexemes', {
        p_entries: [
          { languageCode: 'en', lemma: 'a:b', form: 'form', partOfSpeech: 'c' },
          { languageCode: 'en', lemma: 'a', form: 'form', partOfSpeech: 'b:c' },
        ],
      });
      expect(database.rpc).toHaveBeenNthCalledWith(2, 'upsert_user_vocabs', {
        p_rows: [
          expect.objectContaining({ lexeme_id: 17, translation: 'first' }),
          expect.objectContaining({ lexeme_id: 18, translation: 'second' }),
        ],
      });
    });

    it('rejects an empty batch and a batch larger than 500', async () => {
      for (const words of [[], Array.from({ length: 501 }, () => ({ word: 'hello' }))]) {
        const response = await handleSaveWordsRequest(request('https://vocamori.test/api/words', 'POST', { words }));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: 'Invalid words' });
      }
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it('returns 400 for malformed JSON', async () => {
      const response = await handleSaveWordsRequest(
        new Request('https://vocamori.test/api/words', {
          method: 'POST',
          headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
          body: '{',
        }),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'Invalid JSON' });
    });

    it('returns 503 when preferences or lexeme persistence fails', async () => {
      const preferencesFailure = queryBuilder({
        data: null,
        error: new Error('preferences unavailable'),
      });
      database.from.mockReturnValue(preferencesFailure);
      let response = await handleSaveWordsRequest(
        request('https://vocamori.test/api/words', 'POST', { word: 'hello' }),
      );
      expect(response.status).toBe(503);

      const setup = createDatabase();
      database = setup.database;
      database.rpc.mockResolvedValueOnce({ data: null, error: new Error('lexeme RPC failed') });
      mocks.userClient.mockResolvedValue({ userId: USER_ID, database });
      response = await handleSaveWordsRequest(request('https://vocamori.test/api/words', 'POST', { word: 'hello' }));
      expect(response.status).toBe(503);
      expect(database.rpc).toHaveBeenCalledTimes(1);
    });
  });

  describe('handleListWordsRequest', () => {
    it('rejects invalid pagination and filters before querying the database', async () => {
      for (const query of [
        'limit=0',
        'limit=501',
        'limit=1.5',
        'offset=-1',
        'cursor=bad',
        `cursor=${encodeURIComponent(`2026-02-30T12:00:00.123456Z|${WORD_ID}`)}`,
        'status=unknown',
        'deck=%20',
      ]) {
        const response = await handleListWordsRequest(request(`https://vocamori.test/api/words?${query}`));
        expect(response.status).toBe(400);
      }
      expect(database.from).not.toHaveBeenCalled();
    });

    it('paginates the owned Deck directly when there is no search or status filter', async () => {
      const vocabQuery = queryBuilder({ data: [], error: null });
      database.from.mockReturnValue(vocabQuery);
      const cursor = encodeURIComponent(`2026-11-20T10:00:00.123456Z|${WORD_ID}`);

      const response = await handleListWordsRequest(
        request(`https://vocamori.test/api/words?deck=Travel&status=all&limit=10&cursor=${cursor}`),
      );

      expect(response.status).toBe(200);
      expect(database.rpc).not.toHaveBeenCalled();
      expect(database.from).toHaveBeenCalledWith('vocabs');
      expect(vocabQuery.eq).toHaveBeenCalledWith('user_id', USER_ID);
      expect(vocabQuery.eq).toHaveBeenCalledWith('deck', 'Travel');
      expect(vocabQuery.order).toHaveBeenNthCalledWith(1, 'saved_at', { ascending: false });
      expect(vocabQuery.order).toHaveBeenNthCalledWith(2, 'id', { ascending: true });
      expect(vocabQuery.or).toHaveBeenCalledWith(
        `saved_at.lt.2026-11-20T10:00:00.123456Z,and(saved_at.eq.2026-11-20T10:00:00.123456Z,id.gt.${WORD_ID})`,
      );
      expect(vocabQuery.range).toHaveBeenCalledWith(0, 9);
    });

    it('maps stored vocabulary and lexeme metadata into the public response', async () => {
      const savedAt = '2026-11-20T10:00:00.000Z';
      const dueAt = '2026-11-21T10:00:00.000Z';
      const vocabQuery = queryBuilder({
        data: [
          {
            id: WORD_ID,
            mutation_revision: REVISION,
            word: 'hello',
            context: 'hello there',
            translation: 'xin chào',
            phonetic: 'həˈləʊ',
            url: 'https://example.test',
            saved_at: savedAt,
            deck: 'Travel',
            lexeme_id: 9,
            target_language_code: 'vi',
            review_stage: 'new',
            interval_days: 0,
            ease_factor: 2.5,
            reps: 0,
            lapses: 0,
            due_at: dueAt,
            last_reviewed_at: null,
          },
        ],
        error: null,
      });
      const lexemeQuery = queryBuilder({
        data: [
          {
            id: 9,
            language_code: 'en',
            lemma: 'hello',
            part_of_speech: 'interjection',
          },
        ],
        error: null,
      });
      database.from.mockImplementation((table: string) => (table === 'vocabs' ? vocabQuery : lexemeQuery));

      const response = await handleListWordsRequest(request('https://vocamori.test/api/words?limit=10'));

      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({
        words: [
          {
            id: WORD_ID,
            revision: REVISION,
            word: 'hello',
            context: 'hello there',
            translation: 'xin chào',
            phonetic: 'həˈləʊ',
            url: 'https://example.test',
            savedAt: new Date(savedAt).getTime(),
            deck: 'Travel',
            sourceLanguage: 'en',
            targetLanguage: 'vi',
            lemma: 'hello',
            partOfSpeech: 'interjection',
            srs: {
              stage: 'new',
              intervalDays: 0,
              easeFactor: 2.5,
              reps: 0,
              lapses: 0,
              dueAt: new Date(dueAt).getTime(),
              lastReviewedAt: undefined,
            },
          },
        ],
        nextOffset: null,
        nextCursor: null,
      });
    });
  });

  describe('batch and single-word mutations', () => {
    it('moves a validated batch and normalizes the destination Deck', async () => {
      database.rpc.mockResolvedValueOnce({ data: [{ id: WORD_ID }], error: null });

      const response = await handleBatchMoveWordsRequest(
        request('https://vocamori.test/api/words', 'PATCH', {
          ids: [WORD_ID, WORD_ID],
          deck: '  Café  ',
        }),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, ids: [WORD_ID] });
      expect(database.rpc).toHaveBeenCalledWith('move_user_vocabs', {
        p_ids: [WORD_ID],
        p_deck: 'Café',
      });
    });

    it.each([
      { ids: [], deck: 'Travel' },
      { ids: ['not-a-uuid'], deck: 'Travel' },
      { ids: [WORD_ID], deck: ' ' },
      { ids: [WORD_ID], deck: 'x'.repeat(61) },
    ])('rejects invalid batch moves', async (body) => {
      const response = await handleBatchMoveWordsRequest(request('https://vocamori.test/api/words', 'PATCH', body));

      expect(response.status).toBe(400);
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it('deletes a batch by IDs through the ownership-aware RPC', async () => {
      database.rpc.mockResolvedValueOnce({ data: [{ id: WORD_ID }], error: null });

      const response = await handleDeleteWordByNameRequest(
        request('https://vocamori.test/api/words', 'DELETE', { ids: [WORD_ID] }),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, ids: [WORD_ID] });
      expect(database.rpc).toHaveBeenCalledWith('delete_user_vocabs', { p_ids: [WORD_ID] });
    });

    it('deletes by normalized word and optional target language', async () => {
      database.rpc.mockResolvedValueOnce({ data: [], error: null });

      const response = await handleDeleteWordByNameRequest(
        request('https://vocamori.test/api/words', 'DELETE', {
          word: '  Café  ',
          targetLanguage: 'vi',
        }),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
      expect(database.rpc).toHaveBeenCalledWith('delete_user_vocabs', {
        p_word: 'Café',
        p_target_language: 'vi',
      });
    });

    it('rejects an unsupported target language when deleting by word', async () => {
      const response = await handleDeleteWordByNameRequest(
        request('https://vocamori.test/api/words', 'DELETE', {
          word: 'hello',
          targetLanguage: 'xx',
        }),
      );

      expect(response.status).toBe(400);
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it('moves a single word and returns the refreshed lexical metadata', async () => {
      const savedAt = '2026-11-20T10:00:00.000Z';
      const dueAt = '2026-11-21T10:00:00.000Z';
      const updatedRow = {
        id: WORD_ID,
        mutation_revision: REVISION,
        word: 'hello',
        context: 'hello there',
        translation: 'xin chào',
        phonetic: 'həˈləʊ',
        url: 'https://example.test',
        saved_at: savedAt,
        deck: 'Travel',
        lexeme_id: 9,
        target_language_code: 'vi',
        review_stage: 'new',
        interval_days: 0,
        ease_factor: 2.5,
        reps: 0,
        lapses: 0,
        due_at: dueAt,
        last_reviewed_at: null,
      };
      const lexemeQuery = queryBuilder({
        data: { language_code: 'en', lemma: 'hello', part_of_speech: 'interjection' },
        error: null,
      });
      database.from.mockReturnValue(lexemeQuery);
      database.rpc.mockResolvedValueOnce({ data: [updatedRow], error: null });

      const response = await handleMoveWordRequest(
        request(`https://vocamori.test/api/words/${WORD_ID}`, 'PATCH', { deck: '  Travel  ' }),
        Promise.resolve({ id: WORD_ID }),
      );

      expect(response.status).toBe(200);
      expect(database.rpc).toHaveBeenCalledWith('edit_user_vocab', {
        p_id: WORD_ID,
        p_updates: { deck: 'Travel' },
      });
      expect(await response.json()).toMatchObject({
        ok: true,
        word: {
          id: WORD_ID,
          revision: REVISION,
          word: 'hello',
          deck: 'Travel',
          sourceLanguage: 'en',
          targetLanguage: 'vi',
          lemma: 'hello',
          partOfSpeech: 'interjection',
          srs: { stage: 'new', dueAt: new Date(dueAt).getTime() },
        },
      });
    });

    it('returns 409 when a word changed after the deletion request was prepared', async () => {
      database.rpc.mockResolvedValueOnce({ data: 'changed', error: null });

      const response = await handleDeleteWordRequest(
        request(`https://vocamori.test/api/words/${WORD_ID}?revision=${REVISION}`, 'DELETE'),
        Promise.resolve({ id: WORD_ID }),
      );

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: 'Word changed since deletion was requested',
      });
      expect(database.rpc).toHaveBeenCalledWith('delete_user_vocab', {
        p_id: WORD_ID,
        p_revision: REVISION,
      });
    });

    it('rejects malformed UUIDs for single-word move and delete before database access', async () => {
      const malformedUuid = 'a'.repeat(36);

      const moveResponse = await handleMoveWordRequest(
        request(`https://vocamori.test/api/words/${malformedUuid}`, 'PATCH', { deck: 'Travel' }),
        Promise.resolve({ id: malformedUuid }),
      );
      const deleteResponse = await handleDeleteWordRequest(
        request(`https://vocamori.test/api/words/${malformedUuid}`, 'DELETE'),
        Promise.resolve({ id: malformedUuid }),
      );

      expect(moveResponse.status).toBe(400);
      expect(deleteResponse.status).toBe(400);
      expect(database.from).not.toHaveBeenCalled();
      expect(database.rpc).not.toHaveBeenCalled();
    });
  });
});
