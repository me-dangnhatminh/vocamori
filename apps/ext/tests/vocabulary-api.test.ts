import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
function loadServer(account) {
  const file = resolve(__dirname, '../../web/src/features/vocabulary/server.ts');
  const source = readFileSync(file, 'utf8').replace(
    /import\s+\{\s*userClient\s*\}\s+from\s+['"]\.\.\/\.\.\/lib\/supabase\/server['"];?/,
    'const userClient = async () => globalThis.account;',
  );
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' });
  const module = createModuleShim();
  runInNewContext(code, { module, exports: module.exports, Request, Response, URL, account, require });
  return module.exports;
}

test('terms view reads every page and includes forms of saved lexemes', async () => {
  const rows = Array.from({ length: 1203 }, (_, index) => ({
    word: `word${index}`,
    lexeme_id: index === 0 ? 7 : null,
  }));
  const selections = [];
  const ranges = [];
  const query = {
    select(column) {
      selections.push(column);
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    async range(start, end) {
      ranges.push([start, end]);
      return { data: rows.slice(start, end + 1), error: null };
    },
  };
  const forms = {
    select() {
      return this;
    },
    in() {
      return this;
    },
    order() {
      return this;
    },
    async range() {
      return { data: [{ form: 'worded' }], error: null };
    },
  };
  const { handleListWordsRequest } = loadServer({
    userId: 'reader',
    database: { from: (table) => (table === 'forms' ? forms : query) },
  });
  const response = await handleListWordsRequest(new Request('http://localhost:3000/api/words?view=terms'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const result = await response.json();
  assert.equal(result.words.length, 1204);
  assert.equal(result.words.at(-1), 'word1202');
  assert.ok(result.words.includes('worded'));
  assert.deepEqual(selections, ['word,lexeme_id', 'word,lexeme_id']);
  assert.deepEqual(ranges, [
    [0, 999],
    [1000, 1999],
  ]);
});

test('word list provides stable pages and rejects invalid offsets', async () => {
  const rows = Array.from({ length: 501 }, (_, index) => ({
    id: String(index),
    word: `word${index}`,
    context: '',
    url: '',
    saved_at: '2026-10-26T00:00:00Z',
    mutation_revision: '00000000-0000-4000-8000-000000000002',
    deck: 'My words',
    lexeme_id: index,
    target_language_code: 'vi',
    review_stage: 'new',
    interval_days: 0,
    ease_factor: 2.5,
    reps: 0,
    lapses: 0,
    due_at: '2026-10-26T00:00:00Z',
    last_reviewed_at: null,
  }));
  const ranges = [];
  const wordsQuery = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    async range(start, end) {
      ranges.push([start, end]);
      return { data: rows.slice(start, end + 1), error: null };
    },
  };
  const lexemesQuery = {
    select() {
      return this;
    },
    async in() {
      return { data: [], error: null };
    },
  };
  const database = {
    from(table) {
      return table === 'vocabs' ? wordsQuery : lexemesQuery;
    },
  };
  const { handleListWordsRequest } = loadServer({ userId: 'reader', database });
  const first = await handleListWordsRequest(new Request('http://localhost:3000/api/words'));
  const firstData = await first.json();
  assert.equal(firstData.words.length, 500);
  assert.equal(firstData.words[0].revision, rows[0].mutation_revision);
  assert.equal(firstData.nextOffset, 500);
  const second = await handleListWordsRequest(new Request('http://localhost:3000/api/words?offset=500'));
  const secondData = await second.json();
  assert.equal(secondData.words.length, 1);
  assert.equal(secondData.nextOffset, null);
  assert.deepEqual(ranges, [
    [0, 499],
    [500, 999],
  ]);
  assert.equal((await handleListWordsRequest(new Request('http://localhost:3000/api/words?offset=-1'))).status, 400);
  const limited = await (await handleListWordsRequest(new Request('http://localhost:3000/api/words?limit=25'))).json();
  assert.equal(limited.words.length, 25);
  assert.equal(limited.nextOffset, 25);
  assert.deepEqual(ranges.at(-1), [0, 24]);
  for (const limit of ['0', '501', '1.5', '', '-1', '1e2']) {
    assert.equal(
      (await handleListWordsRequest(new Request(`http://localhost:3000/api/words?limit=${limit}`))).status,
      400,
    );
  }
});

test('filtered word pages validate input and pass filters to the RLS-scoped query', async () => {
  const calls = [];
  const wordQuery = {
    select() {
      return this;
    },
    eq(key, value) {
      calls.push([key, value]);
      return this;
    },
    order() {
      return this;
    },
    async range(start, end) {
      calls.push([start, end]);
      return { data: [], error: null };
    },
  };
  const database = {
    rpc(name, args) {
      calls.push([name, JSON.parse(JSON.stringify(args))]);
      return wordQuery;
    },
  };
  const server = loadServer({ userId: 'reader', database });
  const response = await server.handleListWordsRequest(
    new Request('http://localhost/api/words?deck=Travel&q=Going&status=due'),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { words: [], nextOffset: null, nextCursor: null });
  assert.deepEqual(calls, [
    ['filter_user_vocabs', { p_deck: 'Travel', p_search: 'Going', p_status: 'due' }],
    ['user_id', 'reader'],
    [0, 499],
  ]);
  assert.equal((await server.handleListWordsRequest(new Request('http://localhost/api/words?status=bad'))).status, 400);
  assert.equal((await server.handleListWordsRequest(new Request('http://localhost/api/words?deck=%20'))).status, 400);
});

test('deleting by word scopes the query to the current user', async () => {
  let call;
  const { handleDeleteWordByNameRequest } = loadServer({
    userId: 'reader',
    database: {
      async rpc(name, args) {
        call = { name, args };
        return { error: null };
      },
    },
  });
  const response = await handleDeleteWordByNameRequest(
    new Request('http://localhost:3000/api/words', {
      method: 'DELETE',
      body: JSON.stringify({ word: ' Minutes ' }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(call.name, 'delete_user_vocabs');
  assert.equal(call.args.p_word, 'Minutes');
});

test("form matches return only the signed-in user's IDs in the requested target language", async () => {
  const vocabRows = [
    { id: 'a', user_id: 'reader', lexeme_id: 11, target_language_code: 'vi' },
    { id: 'b', user_id: 'reader', lexeme_id: 12, target_language_code: 'vi' },
    { id: 'c', user_id: 'other', lexeme_id: 11, target_language_code: 'vi' },
    { id: 'd', user_id: 'reader', lexeme_id: 11, target_language_code: 'en' },
  ];
  const forms = [
    { lexeme_id: 11, form_key: 'running' },
    { lexeme_id: 12, form_key: 'running' },
  ];
  const database = {
    from(table) {
      const filters = [];
      return {
        select() {
          return this;
        },
        eq(key, value) {
          filters.push((row) => row[key] === value);
          return this;
        },
        in(key, values) {
          filters.push((row) => values.includes(row[key]));
          return this;
        },
        order() {
          return this;
        },
        async range(start, end) {
          return {
            data: (table === 'vocabs' ? vocabRows : forms)
              .filter((row) => filters.every((f) => f(row)))
              .slice(start, end + 1),
            error: null,
          };
        },
      };
    },
  };
  const server = loadServer({ userId: 'reader', database });
  const response = await server.handleListWordsRequest(
    new Request('http://localhost/api/words?view=matches&term=Running&targetLanguage=vi'),
  );
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await response.json()).ids, ['a', 'b']);
  assert.equal(
    (
      await server.handleListWordsRequest(
        new Request('http://localhost/api/words?view=matches&term=x&targetLanguage=bad'),
      )
    ).status,
    400,
  );
});

test('batch word mutations validate input and scope every operation to the owner', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const calls = [];
  const server = loadServer({
    userId: 'reader',
    database: {
      async rpc(name, args) {
        calls.push([name, args.p_deck, [...args.p_ids]]);
        return { data: [{ id }], error: null };
      },
    },
  });
  const request = (method, body) => new Request('http://localhost/api/words', { method, body: JSON.stringify(body) });
  assert.equal(
    (await server.handleBatchMoveWordsRequest(request('PATCH', { ids: [id, id], deck: ' Travel ' }))).status,
    200,
  );
  assert.deepEqual(calls, [['move_user_vocabs', 'Travel', [id]]]);
  calls.length = 0;
  const deleted = await server.handleDeleteWordByNameRequest(request('DELETE', { ids: [id] }));
  assert.deepEqual((await deleted.json()).ids, [id]);
  assert.deepEqual(calls, [['delete_user_vocabs', undefined, [id]]]);
  calls.length = 0;
  assert.equal(
    (await server.handleBatchMoveWordsRequest(request('PATCH', { ids: ['bad'], deck: 'Travel' }))).status,
    400,
  );
  assert.equal(
    (await server.handleDeleteWordByNameRequest(request('DELETE', { ids: Array(501).fill(id) }))).status,
    400,
  );
  assert.equal(calls.length, 0);
});

test('conditional deletion keeps a newer revision and is owner-scoped', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const original = '00000000-0000-4000-8000-000000000002';
  const newer = '00000000-0000-4000-8000-000000000003';
  let row = { id, user_id: 'reader', mutation_revision: newer };
  const database = {
    async rpc(name, args) {
      assert.equal(name, 'delete_user_vocab');
      if (!row || row.id !== args.p_id || row.user_id !== 'reader') return { data: 'missing', error: null };
      if (args.p_revision && args.p_revision !== row.mutation_revision) return { data: 'changed', error: null };
      row = null;
      return { data: 'deleted', error: null };
    },
  };
  const { handleDeleteWordRequest } = loadServer({ userId: 'reader', database });
  const request = (revision) =>
    new Request(`http://localhost/api/words/${id}?revision=${revision}`, { method: 'DELETE' });
  assert.equal((await handleDeleteWordRequest(request(original), Promise.resolve({ id }))).status, 409);
  assert.equal(row.mutation_revision, newer);
  assert.equal((await handleDeleteWordRequest(request(newer), Promise.resolve({ id }))).status, 200);
  assert.equal(row, null);
  assert.equal((await handleDeleteWordRequest(request(newer), Promise.resolve({ id }))).status, 200);
  row = { id, user_id: 'other', mutation_revision: original };
  assert.equal((await handleDeleteWordRequest(request(original), Promise.resolve({ id }))).status, 200);
  assert.equal(row.user_id, 'other');
  assert.equal((await handleDeleteWordRequest(request('invalid'), Promise.resolve({ id }))).status, 400);
});

test('cursor keeps microseconds and applies the id tie breaker', async () => {
  const filters = [];
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    order() {
      return this;
    },
    or(value) {
      filters.push(value);
      return this;
    },
    async range() {
      return { data: [], error: null };
    },
  };
  const server = loadServer({ userId: 'reader', database: { from: () => query } });
  const cursor = '2026-10-26T12:34:56.123456+00:00|00000000-0000-4000-8000-000000000001';
  assert.equal(
    (
      await server.handleListWordsRequest(
        new Request(`http://localhost/api/words?cursor=${encodeURIComponent(cursor)}`),
      )
    ).status,
    200,
  );
  assert.match(filters[0], /123456\+00:00/);
  assert.match(filters[0], /id\.gt\.00000000-0000-4000-8000-000000000001/);
  assert.equal(
    (await server.handleListWordsRequest(new Request('http://localhost/api/words?cursor=invalid'))).status,
    400,
  );
});

test('partial word edits update only requested fields and preserve SRS', async () => {
  let update;
  const revision = '00000000-0000-4000-8000-000000000002';
  const server = loadServer({
    userId: 'reader',
    database: {
      async rpc(name, args) {
        assert.equal(name, 'edit_user_vocab');
        update = args.p_updates;
        return { data: [{ id: args.p_id, mutation_revision: revision }], error: null };
      },
      from() {
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          async maybeSingle() {
            return { data: null, error: null };
          },
        };
      },
    },
  });
  const id = '00000000-0000-4000-8000-000000000001';
  const result = await server.handleMoveWordRequest(
    new Request(`http://localhost/api/words/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ context: 'A new sentence', translation: 'meaning' }),
    }),
    Promise.resolve({ id }),
  );
  assert.equal(result.status, 200);
  assert.equal((await result.json()).word.revision, revision);
  assert.equal(update.context, 'A new sentence');
  assert.equal(update.translation, 'meaning');
  for (const field of ['review_stage', 'reps', 'ease_factor', 'due_at']) assert.equal(field in update, false);
});

test('word metadata edits retain SRS and report lexical collisions', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  let update,
    collision = false,
    entry;
  const database = {
    from(table) {
      if (table === 'lexemes')
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          async maybeSingle() {
            return { data: { language_code: 'en', lemma: 'run', part_of_speech: 'verb' }, error: null };
          },
        };
      let updating = false;
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        update(value) {
          updating = true;
          update = value;
          return this;
        },
        async maybeSingle() {
          return updating
            ? collision
              ? { data: null, error: { code: '23505' } }
              : {
                  data: { id, word: 'run', lexeme_id: 2, saved_at: '2026-01-01', due_at: '2026-01-01', reps: 4 },
                  error: null,
                }
            : { data: { word: 'run', lexeme_id: 1 }, error: null };
        },
      };
    },
    async rpc(name, args) {
      if (name === 'ensure_lexemes') {
        entry = args.p_entries[0];
        return { data: [{ lexeme_id: 2 }], error: null };
      }
      assert.equal(name, 'edit_user_vocab');
      update = args.p_updates;
      return collision
        ? { data: null, error: { code: '23505' } }
        : {
            data: [{ id, word: 'run', lexeme_id: 2, saved_at: '2026-01-01', due_at: '2026-01-01', reps: 4 }],
            error: null,
          };
    },
  };
  const server = loadServer({ userId: 'reader', database });
  const edit = () =>
    server.handleMoveWordRequest(
      new Request(`http://localhost/api/words/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ word: 'running', phonetic: '/rʌn/', partOfSpeech: 'noun' }),
      }),
      Promise.resolve({ id }),
    );
  const result = await edit();
  assert.equal(result.status, 200);
  assert.equal(update.phonetic, '/rʌn/');
  assert.equal(entry.partOfSpeech, 'noun');
  assert.equal(entry.lemma, 'run', 'Surface form edits retain the existing lemma');
  assert.equal(entry.form, 'running', 'The new surface form is registered on the lexeme');
  assert.equal(update.word, 'running');
  assert.equal(update.lexeme_id, 2);
  assert.equal((await result.json()).word.srs.reps, 4);
  for (const field of ['review_stage', 'reps', 'ease_factor', 'due_at']) assert.equal(field in update, false);
  collision = true;
  assert.equal((await edit()).status, 409);
});

test('surface edits retain the lemma and reject invalid words without touching review data', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  let update, entry;
  const database = {
    from(table) {
      if (table === 'lexemes')
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          async maybeSingle() {
            return { data: { language_code: 'en', lemma: 'run', part_of_speech: 'verb' }, error: null };
          },
        };
      let updating = false;
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        update(value) {
          updating = true;
          update = value;
          return this;
        },
        async maybeSingle() {
          return {
            data: updating
              ? { id, word: update.word, lexeme_id: 1, saved_at: '2026-01-01', due_at: '2026-01-01', reps: 7 }
              : { word: 'run', lexeme_id: 1 },
            error: null,
          };
        },
      };
    },
    async rpc(name, args) {
      if (name === 'ensure_lexemes') {
        entry = args.p_entries[0];
        return { data: [{ lexeme_id: 1 }], error: null };
      }
      assert.equal(name, 'edit_user_vocab');
      update = args.p_updates;
      return {
        data: [{ id, word: update.word, lexeme_id: 1, saved_at: '2026-01-01', due_at: '2026-01-01', reps: 7 }],
        error: null,
      };
    },
  };
  const server = loadServer({ userId: 'reader', database });
  const edit = (body) =>
    server.handleMoveWordRequest(
      new Request(`http://localhost/api/words/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
      Promise.resolve({ id }),
    );
  const result = await edit({ word: ' running ' });
  assert.equal(result.status, 200);
  assert.equal(entry.lemma, 'run');
  assert.equal(entry.form, 'running');
  assert.equal(entry.languageCode, 'en');
  assert.equal(entry.partOfSpeech, 'verb');
  assert.equal((await result.json()).word.srs.reps, 7);
  for (const field of ['review_stage', 'reps', 'ease_factor', 'due_at']) assert.equal(field in update, false);
  assert.equal((await edit({ word: '  ' })).status, 400);
  assert.equal((await edit({ word: 'a'.repeat(101) })).status, 400);
  assert.equal((await edit({ word: 42 })).status, 400);
  assert.equal((await edit({ phonetic: 'x'.repeat(81) })).status, 400);
  assert.equal((await edit({ partOfSpeech: 'x'.repeat(41) })).status, 400);
});

test('batch save retains every form of one lexeme while saving one vocab row', async () => {
  let lexicalEntries;
  let savedRows;
  const preferences = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return { data: null, error: null };
    },
  };
  const vocabs = {
    async upsert(rows) {
      savedRows = rows;
      return { error: null };
    },
  };
  const database = {
    from(table) {
      return table === 'user_preferences' ? preferences : vocabs;
    },
    async rpc(name, args) {
      if (name === 'upsert_user_vocabs') {
        savedRows = args.p_rows;
        return { data: savedRows.length, error: null };
      }
      assert.equal(name, 'ensure_lexemes');
      lexicalEntries = args.p_entries;
      return { data: [{ language_code: 'en', lemma_key: 'walk', part_of_speech: 'verb', lexeme_id: 42 }], error: null };
    },
  };
  const { handleSaveWordsRequest } = loadServer({ userId: 'reader', database });
  const response = await handleSaveWordsRequest(
    new Request('http://localhost:3000/api/words', {
      method: 'POST',
      body: JSON.stringify({
        words: [
          { word: 'walk', lemma: 'walk', partOfSpeech: 'verb' },
          { word: 'walked', lemma: 'walk', partOfSpeech: 'verb' },
        ],
      }),
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { saved: 1 });
  assert.deepEqual(
    [...lexicalEntries].map((entry) => entry.form),
    ['walk', 'walked'],
  );
  assert.equal(savedRows.length, 1);
  assert.equal(savedRows[0].word, 'walked');
  assert.equal(savedRows[0].lexeme_id, 42);
});

test('a 500-word save bounds each lexeme RPC payload before the vocab upsert', async () => {
  const sizes = [];
  let savedRows;
  const preferences = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return { data: null, error: null };
    },
  };
  const database = {
    from(table) {
      return table === 'user_preferences'
        ? preferences
        : {
            async upsert(rows) {
              savedRows = rows;
              return { error: null };
            },
          };
    },
    async rpc(name, args) {
      if (name === 'upsert_user_vocabs') {
        savedRows = args.p_rows;
        return { data: savedRows.length, error: null };
      }
      assert.equal(name, 'ensure_lexemes');
      sizes.push(args.p_entries.length);
      return {
        data: args.p_entries.map((entry, index) => ({
          language_code: entry.languageCode,
          lemma_key: entry.lemma.toLowerCase(),
          part_of_speech: entry.partOfSpeech,
          lexeme_id: sizes.length * 1000 + index,
        })),
        error: null,
      };
    },
  };
  const words = Array.from({ length: 500 }, (_, index) => ({
    word: `word${String.fromCharCode(97 + Math.floor(index / 26), 97 + (index % 26))}`,
  }));
  const { handleSaveWordsRequest } = loadServer({ userId: 'reader', database });
  const response = await handleSaveWordsRequest(
    new Request('http://localhost:3000/api/words', {
      method: 'POST',
      body: JSON.stringify({ words }),
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(sizes, [250, 250]);
  assert.equal(savedRows.length, 500);
  assert.equal((await response.json()).saved, 500);
});

test('a failed later lexeme chunk leaves vocab rows unwritten', async () => {
  let calls = 0;
  let upserted = false;
  const preferences = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return { data: null, error: null };
    },
  };
  const database = {
    from(table) {
      return table === 'user_preferences'
        ? preferences
        : {
            async upsert() {
              upserted = true;
              return { error: null };
            },
          };
    },
    async rpc() {
      calls += 1;
      return calls === 2 ? { data: null, error: { message: 'unavailable' } } : { data: [], error: null };
    },
  };
  const words = Array.from({ length: 251 }, (_, index) => ({
    word: `word${String.fromCharCode(97 + Math.floor(index / 26), 97 + (index % 26))}`,
  }));
  const { handleSaveWordsRequest } = loadServer({ userId: 'reader', database });
  const response = await handleSaveWordsRequest(
    new Request('http://localhost:3000/api/words', {
      method: 'POST',
      body: JSON.stringify({ words }),
    }),
  );
  assert.equal(response.status, 503);
  assert.equal(calls, 2);
  assert.equal(upserted, false);
});

test('a deleted identity requires its own confirmation and a conflicted batch exposes no ambiguous ID', async () => {
  const deletionId = '1f63f28d-bb90-419a-ab90-50825787da6f';
  const { handleSaveWordsRequest } = loadServer({
    userId: 'reader',
    database: {
      from: () => ({
        select() {
          return this;
        },
        eq() {
          return this;
        },
        maybeSingle: async () => ({ data: null, error: null }),
      }),
      async rpc(name, args) {
        if (name === 'ensure_lexemes')
          return {
            data: args.p_entries.map((entry, i) => ({
              language_code: entry.languageCode,
              lemma_key: entry.lemma,
              part_of_speech: entry.partOfSpeech,
              lexeme_id: i + 1,
            })),
          };
        assert.equal(name, 'upsert_user_vocabs');
        return args.p_rows[0].deletion_id === deletionId
          ? { data: 1, error: null }
          : { error: { code: 'PT409', details: deletionId } };
      },
    },
  });
  const save = (payload) =>
    handleSaveWordsRequest(
      new Request('http://localhost:3000/api/words', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    );
  const single = await save({ words: [{ word: 'memory' }] });
  assert.equal(single.status, 409);
  assert.equal((await single.json()).deletionId, deletionId);
  const batch = await save({ words: [{ word: 'memory' }, { word: 'next' }] });
  assert.equal(batch.status, 409);
  assert.equal((await batch.json()).deletionId, undefined);
  assert.equal((await save({ word: 'memory', deletionId: 'bad' })).status, 400);
  assert.equal((await save({ word: 'memory', deletionId })).status, 200);
});

test('caption terms paginate by owner and language without requesting translations', async () => {
  const filters = [];
  const ranges = [];
  const query = {
    select(columns) {
      assert.equal(columns, 'word,lexemes!inner(language_code,forms(form))');
      return this;
    },
    eq(column, value) {
      filters.push([column, value]);
      return this;
    },
    order() {
      return this;
    },
    range(start, end) {
      ranges.push([start, end]);
      return this;
    },
    async overrideTypes() {
      return {
        data: Array.from({ length: ranges.length === 1 ? 1000 : 1 }, () => ({
          word: 'run',
          lexemes: { language_code: 'en', forms: [{ form: 'run' }, { form: 'ran' }] },
        })),
      };
    },
  };
  const server = loadServer({ userId: 'owner', database: { from: () => query } });
  const path = 'https://example.com/api/words?view=caption-terms';
  assert.equal((await server.handleListWordsRequest(new Request(path))).status, 400);
  const result = await server.handleListWordsRequest(new Request(path + '&sourceLanguage=en&targetLanguage=vi'));
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const body = await result.json();
  assert.equal(body.groups.length, 1001);
  assert.deepEqual(body.groups[0], ['run', 'ran']);
  assert.deepEqual(ranges, [
    [0, 999],
    [1000, 1999],
  ]);
  assert.deepEqual(filters.slice(0, 3), [
    ['user_id', 'owner'],
    ['target_language_code', 'vi'],
    ['lexemes.language_code', 'en'],
  ]);
});
