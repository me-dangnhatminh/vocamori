import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { transformSync } from 'esbuild';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const root = resolve(__dirname, '../../..');
const bundled = buildSync({
  entryPoints: [resolve(root, 'packages/shared/src/index.ts')],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const moduleShim = createModuleShim();
runInNewContext(bundled, { module: moduleShim, exports: moduleShim.exports, Set, Math, Array, Number });
const { evaluateDictationAttempt, evaluateShadowingAttempt } = moduleShim.exports;

function loadWebUtility(path) {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/features/learning-center', path)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const shim = createModuleShim();
  runInNewContext(output, { module: shim, exports: shim.exports, URL, Date, Number, String });
  return shim.exports;
}

test('stored session validation and expiry refresh are deterministic', () => {
  const { parseStoredSession } = loadWebUtility('../auth/session.ts');
  const { sessionNeedsRefresh, shouldClearStoredSession } = moduleShim.exports;
  const valid = {
    accessToken: 'access',
    refreshToken: 'refresh',
    userId: 'user',
    email: 'u@example.com',
    expiresAt: 200,
  };
  assert.equal(parseStoredSession(JSON.stringify({ ...valid, refreshToken: null })), null);
  assert.equal(parseStoredSession('{'), null);
  assert.equal(parseStoredSession(JSON.stringify(valid)).userId, 'user');
  assert.equal(sessionNeedsRefresh(valid, 139), false);
  assert.equal(sessionNeedsRefresh(valid, 140), true);
  assert.equal(sessionNeedsRefresh({ ...valid, expiresAt: undefined }, 140), true);
  assert.equal(shouldClearStoredSession(400), true);
  assert.equal(shouldClearStoredSession(401), true);
  assert.equal(shouldClearStoredSession(429), false);
  assert.equal(shouldClearStoredSession(503), false);
});

test('auth refresh distinguishes expired tokens from upstream outages', async () => {
  const source = readFileSync(resolve(root, 'apps/web/src/features/auth/server.ts'), 'utf8');
  const compiled = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
  let error;
  const shim = createModuleShim();
  runInNewContext(compiled, {
    module: shim,
    exports: shim.exports,
    Response,
    require: () => ({
      authClient: () => ({ auth: { refreshSession: async () => ({ data: { session: null }, error }) } }),
    }),
  });
  const request = () => ({ json: async () => ({ action: 'refresh', refreshToken: 'token' }) });
  error = { status: 400 };
  assert.equal((await shim.exports.handleSessionRequest(request())).status, 401);
  error = { status: 503 };
  assert.equal((await shim.exports.handleSessionRequest(request())).status, 503);
  error = { status: 0 };
  assert.equal((await shim.exports.handleSessionRequest(request())).status, 503);
});

test('YouTube lesson launcher accepts only real video IDs on allowed hosts', () => {
  const { youtubeWatchUrl } = loadWebUtility('youtube.ts');
  const canonical = 'https://www.youtube.com/watch?v=abcdefghijk';
  assert.equal(youtubeWatchUrl('abcdefghijk'), canonical);
  assert.equal(youtubeWatchUrl('  https://www.youtube.com/watch?v=abcdefghijk&t=30s  '), canonical);
  assert.equal(youtubeWatchUrl('not-a-url'), null);
  assert.equal(youtubeWatchUrl('https://youtu.be/abcdefghijk?t=42'), canonical);
  assert.equal(youtubeWatchUrl('https://www.youtube.com/shorts/abcdefghijk'), canonical);
  for (const url of [
    'https://youtu.be/abcdefghijk/',
    'https://youtube.com/live/abcdefghijk',
    'https://www.youtube.com/embed/abcdefghijk',
    'https://music.youtube.com/v/abcdefghijk',
  ]) {
    assert.equal(youtubeWatchUrl(url), canonical);
  }
  assert.equal(youtubeWatchUrl('https://youtube.com.evil.test/watch?v=abcdefghijk'), null);
  assert.equal(youtubeWatchUrl('javascript:alert(1)'), null);
});

test('active recall masks only the saved whole word in its real context', () => {
  const { maskWordInContext } = moduleShim.exports;
  assert.equal(maskWordInContext('learn', 'We learn, then relearn.'), 'We _____, then relearn.');
  assert.equal(maskWordInContext('learn', 'We relearn daily.'), null);
});

test('recall Deck queue keeps unique IDs, SRS priority, scope and active recall eligibility', () => {
  const { recallQueue, wordCounts, DEFAULT_RECALL_SETTINGS } = moduleShim.exports;
  const now = 10_000;
  const words = [
    { id: 'new', word: 'learn', context: 'We learn daily.', srs: { stage: 'new', dueAt: now } },
    { id: 'later', word: 'travel', context: 'We travel often.', srs: { stage: 'review', dueAt: now + 1000 } },
    { id: 'learning', word: 'listen', context: 'Please listen.', srs: { stage: 'learning', dueAt: now - 1000 } },
    { id: 'due', word: 'write', context: 'Please write.', srs: { stage: 'review', dueAt: now - 1000 } },
    { id: 'due', word: 'write', context: 'Please write.', srs: { stage: 'review', dueAt: now - 1000 } },
    { id: 'no-context', word: 'speak', context: 'There is no match.', srs: { stage: 'new', dueAt: now } },
  ];
  assert.deepEqual(
    Array.from(recallQueue(words, DEFAULT_RECALL_SETTINGS, now), (word: { id: string }) => word.id),
    ['due', 'learning', 'new', 'no-context'],
  );
  assert.deepEqual(
    Array.from(
      recallQueue(words, { ...DEFAULT_RECALL_SETTINGS, scope: 'dueOnly', mode: 'recall' }, now),
      (word: { id: string }) => word.id,
    ),
    ['due', 'learning'],
  );
  assert.deepEqual(
    Array.from(
      recallQueue(words, { ...DEFAULT_RECALL_SETTINGS, scope: 'all', order: 'sequential', limit: 5 }, now),
      (word: { id: string }) => word.id,
    ),
    ['new', 'later', 'learning', 'due', 'no-context'],
  );
  assert.deepEqual(
    Array.from(
      recallQueue([words[0]], { ...DEFAULT_RECALL_SETTINGS, mode: 'quiz' }, now),
      (word: { id: string }) => word.id,
    ),
    [],
  );
  assert.deepEqual(
    Array.from(
      recallQueue(words, { ...DEFAULT_RECALL_SETTINGS, mode: 'quiz', limit: 5 }, now),
      (word: { id: string }) => word.id,
    ),
    ['due', 'learning', 'new', 'no-context'],
  );
  const counts = wordCounts(words.slice(0, 4), now);
  assert.deepEqual([counts.total, counts.new, counts.learning, counts.due], [4, 1, 1, 1]);
});

test('all-due review snapshots every due word across decks without adding new or future words', () => {
  const { recallQueue, DEFAULT_RECALL_SETTINGS } = moduleShim.exports;
  const now = 10_000;
  const due = Array.from({ length: 14 }, (_, index) => ({
    id: `due-${index}`,
    word: `word-${index}`,
    deck: index % 2 ? 'A' : 'B',
    srs: { stage: index % 2 ? 'learning' : 'review', dueAt: now - 1 },
  }));
  const words = [
    ...due,
    { id: 'new', srs: { stage: 'new', dueAt: now - 1 } },
    { id: 'later', srs: { stage: 'review', dueAt: now + 1 } },
    due[0],
  ];
  const snapshot = recallQueue(
    words,
    { ...DEFAULT_RECALL_SETTINGS, scope: 'dueOnly', mode: 'flashcard', limit: 'all' },
    now,
  );
  assert.equal(snapshot.length, 14);
  assert.equal(new Set(snapshot.map((item) => item.id)).size, 14);
  due[0].srs.dueAt = now + 1000;
  assert.equal(snapshot.length, 14);
});

test('quiz chooses unique meanings from the same deck and prefers cached translations', async () => {
  const { buildQuizQuestion } = loadWebUtility('quiz.ts');
  const word = (id, translation, deck = 'A', targetLanguage = 'vi') => ({
    id,
    word: id,
    translation,
    deck,
    targetLanguage,
  });
  const current = word('one', 'First');
  const words = [
    current,
    word('two', ' FIRST '),
    word('three', 'Second'),
    word('four', 'second'),
    word('other-deck', 'Wrong deck', 'B'),
    word('other-language', 'Wrong language', 'A', 'fr'),
  ];
  const result = await buildQuizQuestion(
    current,
    words,
    (item) => item.translation,
    async () => {
      throw new Error('unexpected request');
    },
    () => 0,
  );
  assert.equal(result.correct, 'First');
  assert.deepEqual([...result.choices].sort(), ['First', 'Second'].sort());
  await assert.rejects(
    buildQuizQuestion(
      current,
      [current, words[1]],
      (item) => item.translation,
      async () => '',
      () => 0,
    ),
    /hai nghĩa/,
  );
});

test('quiz respects the active target language and searches past unavailable meanings', async () => {
  const { buildQuizQuestion } = loadWebUtility('quiz.ts');
  const current = { id: 'current', word: 'current', translation: 'correct', deck: 'A' };
  const candidates = Array.from({ length: 14 }, (_, index) => ({ id: `w${index}`, word: `w${index}`, deck: 'A' }));
  const otherLanguage = { id: 'vi', word: 'vi', translation: 'wrong language', deck: 'A', targetLanguage: 'vi' };
  const result = await buildQuizQuestion(
    current,
    [current, ...candidates, otherLanguage],
    (item) => item.translation,
    async (item) => (item.id === 'w13' ? 'alternative' : ''),
    () => 0.999,
    'ja',
  );
  assert.deepEqual([...result.choices].sort(), ['alternative', 'correct']);
});

test('user-provided SRT/VTT captions are parsed and selected by video time', () => {
  const { parseUserCaptions, cueIndexAtTime } = loadWebUtility('captions.ts');
  const cues = parseUserCaptions(
    'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello there.\n\n00:00:02.500 --> 00:00:04.000\nHow are you?',
  );
  assert.equal(cues.length, 2);
  assert.equal(cueIndexAtTime(cues, 2000), 0);
  assert.equal(cueIndexAtTime(cues, 2700), 1, 'latest overlapping cue wins');
  assert.equal(cueIndexAtTime(cues, 4500), -1);
  assert.equal(parseUserCaptions('1\n00:00:01,000 --> 00:00:02,000\nListen.')[0].startMs, 1000);
  assert.throws(() => parseUserCaptions('1\n00:00:03,000 --> 00:00:02,000\nInvalid'), /Invalid caption/);
  assert.throws(
    () => parseUserCaptions('00:00:03.000 --> 00:00:04.000\nLater\n\n00:00:01.000 --> 00:00:02.000\nEarlier'),
    /timestamps must increase/,
  );
  assert.throws(
    () => parseUserCaptions('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nValid\n\nBroken cue'),
    /Invalid caption/,
  );
});

test('caption timestamps accept short minute fields and fractional seconds', () => {
  const { parseUserCaptions } = loadWebUtility('captions.ts');
  const cues = parseUserCaptions('WEBVTT\n\n0:04.50 --> 0:08.00\nHello');
  assert.equal(cues[0].startMs, 4500);
  assert.equal(cues[0].endMs, 8000);
});

test('caption imports accept at most 500 cues with strictly increasing starts', () => {
  const { parseUserCaptions, parseTimestampedText, validateTranscriptDraft } = loadWebUtility('captions.ts');
  const timestamp = (index) => `00:00:00.${String(index).padStart(3, '0')}`;
  const rows = Array.from({ length: 501 }, (_, index) => ({
    start: timestamp(index),
    end: '00:00:01.000',
    text: 'Cue',
  }));
  const vtt = (count) =>
    `WEBVTT\n\n${rows
      .slice(0, count)
      .map((row) => `${row.start} --> ${row.end}\n${row.text}`)
      .join('\n\n')}`;
  const text = (count) =>
    rows
      .slice(0, count)
      .map((row) => `${row.start} ${row.text}`)
      .join('\n');
  assert.equal(parseUserCaptions(vtt(500)).length, 500);
  assert.equal(parseTimestampedText(text(500)).length, 500);
  assert.equal(validateTranscriptDraft(rows.slice(0, 500)).length, 500);
  assert.throws(() => parseUserCaptions(vtt(501)), /more than 500/);
  assert.throws(() => parseTimestampedText(text(501)), /more than 500/);
  assert.throws(() => validateTranscriptDraft(rows), /more than 500/);
  assert.throws(
    () => parseUserCaptions('00:00:01.000 --> 00:00:02.000\nFirst\n\n00:00:01.000 --> 00:00:03.000\nSecond'),
    /timestamps must increase/,
  );
});

test('study selection keeps a cue before the first caption and between caption gaps', () => {
  const { parseUserCaptions, cueIndexForStudyTime } = loadWebUtility('captions.ts');
  const cues = parseUserCaptions(
    'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nFirst.\n\n00:00:04.000 --> 00:00:05.000\nSecond.',
  );
  assert.equal(cueIndexForStudyTime([], 0), -1);
  assert.equal(cueIndexForStudyTime(cues, 0), 0, 'the lead-in keeps the first cue visible');
  assert.equal(cueIndexForStudyTime(cues, 3000), 0, 'a gap keeps the preceding cue visible');
  assert.equal(cueIndexForStudyTime(cues, 4200), 1);
  assert.equal(cueIndexForStudyTime(cues, 8000), 1);
});

test('curated NASA tracks contain timed, non-empty captions for their matching lessons', () => {
  const { parseUserCaptions } = loadWebUtility('captions.ts');
  for (const file of ['nasa-how-light-carries-information.vtt', 'nasa-creating-a-black-hole.vtt']) {
    const track = readFileSync(resolve(root, 'apps/web/public/lessons', file), 'utf8');
    const cues = parseUserCaptions(track);
    assert.ok(cues.length > 20, `${file} should provide a usable lesson`);
    assert.ok(cues.every((cue) => cue.endMs > cue.startMs && cue.sourceText.length > 0));
  }
});

test('timestamped transcript previews inferred ends and validates edited rows', () => {
  const { parseTranscriptInput, validateTranscriptDraft } = loadWebUtility('captions.ts');
  const rows = parseTranscriptInput('0:04 First sentence\n0:08\nSecond sentence\n0:12 Third sentence');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].end, '00:00:08.000');
  assert.equal(rows[1].text, 'Second sentence');
  assert.ok(rows.every((row) => row.inferredEnd));
  const edited = rows.map((row) => ({ ...row }));
  edited[0].text = 'Edited sentence';
  assert.equal(validateTranscriptDraft(edited)[0].sourceText, 'Edited sentence');
  edited[1].start = edited[0].start;
  assert.throws(() => validateTranscriptDraft(edited), /Times must increase/);
  assert.throws(() => parseTranscriptInput('0:04 First\n0:04 Duplicate'), /Timestamps must increase/);
  assert.throws(() => parseTranscriptInput('0:04\n0:08 Second'), /needs text/);
  assert.equal(parseTranscriptInput('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi').length, 1);
});

test('saved transcripts remain isolated by user and can be removed', () => {
  const { parseUserCaptions } = loadWebUtility('captions.ts');
  const { saveTranscript, loadSavedTranscript, removeSavedTranscript } = loadWebUtility('transcript-storage.ts');
  const data = new Map();
  const storage: Record<string, any> = {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
  const cues = parseUserCaptions('1\n00:00:01,000 --> 00:00:02,000\nStudy this.');
  const track = { videoId: 'l_hKP_WhKi4', language: 'en', sourceKind: 'paste', cues };
  saveTranscript(storage, 'user-a', track, 100);
  assert.equal(loadSavedTranscript(storage, 'user-a', track.videoId).cues[0].sourceText, 'Study this.');
  saveTranscript(storage, 'user-a', { ...track, language: 'vi', sourceKind: 'file' }, 200);
  assert.equal(
    loadSavedTranscript(storage, 'user-a', track.videoId).language,
    'vi',
    'the latest language and source are restored',
  );
  assert.equal(loadSavedTranscript(storage, 'user-b', track.videoId), null);
  assert.equal(loadSavedTranscript(storage, 'user-a', 'pcOxhdu5gh8'), null);
  removeSavedTranscript(storage, 'user-a', track.videoId);
  assert.equal(loadSavedTranscript(storage, 'user-a', track.videoId), null);
});

test('the ninth saved transcript reports the oldest eviction', () => {
  const { parseUserCaptions } = loadWebUtility('captions.ts');
  const { saveTranscript, countSavedTranscripts } = loadWebUtility('transcript-storage.ts');
  const data = new Map();
  const storage: Record<string, any> = {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
  const cues = parseUserCaptions('1\n00:00:01,000 --> 00:00:02,000\nHello.');
  let result;
  for (let index = 0; index < 9; index++)
    result = saveTranscript(
      storage,
      'user',
      {
        videoId: `abcdefghij${index}`,
        language: 'en',
        sourceKind: 'paste',
        cues,
      },
      index + 1,
    );
  assert.equal(result.evictedCount, 1);
  assert.equal(result.totalSaved, 8);
  assert.equal(countSavedTranscripts(storage, 'user'), 8);
});

test('rate limiter separates endpoints and returns retry information', async () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/lib/rate-limit.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const shim = createModuleShim();
  runInNewContext(output, { module: shim, exports: shim.exports, Date, Map, Response, require, process: { env: {} } });
  const { rateLimitResponse } = shim.exports;
  const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '192.0.2.1' } });
  assert.equal(await rateLimitResponse(request, 'auth', 1), null);
  const limited = await rateLimitResponse(request, 'auth', 1);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('Retry-After')) > 0);
  assert.equal(await rateLimitResponse(request, 'translate', 1), null);
});

test('rate limiter evicts old buckets and ignores a forged first forwarded IP', () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/lib/rate-limit.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const shim = createModuleShim();
  runInNewContext(output, { module: shim, exports: shim.exports, Date, Map, Response, require, process: { env: {} } });
  const { checkRateLimit } = shim.exports;
  const request = (address) => new Request('http://localhost', { headers: { 'x-forwarded-for': address } });
  assert.equal(checkRateLimit(request('spoof-a, 192.0.2.1'), 'auth', 1).allowed, true);
  assert.equal(checkRateLimit(request('spoof-b, 192.0.2.1'), 'auth', 1).allowed, false);
  for (let i = 0; i < 5500; i++) assert.equal(checkRateLimit(request(`client-${i}`), 'auth', 1).allowed, true);
  assert.equal(checkRateLimit(request('client-final'), 'auth', 1).allowed, true);
});

test('production rate limiter enforces per-IP fixed windows without external services', async () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/lib/rate-limit.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const shim = createModuleShim();
  let now = 1_000;
  runInNewContext(output, {
    module: shim,
    exports: shim.exports,
    Date: { now: () => now },
    Map,
    Response,
    require,
    console: { warn() {} },
    process: { env: { NODE_ENV: 'production' } },
  });
  const { rateLimitResponse } = shim.exports;
  const request = (address) => new Request('http://localhost', { headers: { 'x-forwarded-for': address } });
  for (let i = 0; i < 30; i++) assert.equal(await rateLimitResponse(request('192.0.2.1'), 'auth', 30), null);
  const limited = await rateLimitResponse(request('192.0.2.1'), 'auth', 30);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '60');
  assert.equal(await rateLimitResponse(request('192.0.2.2'), 'auth', 30), null);
  assert.equal(await rateLimitResponse(request('192.0.2.1'), 'translate', 120), null);
  now += 60_000;
  assert.equal(await rateLimitResponse(request('192.0.2.1'), 'auth', 30), null);
});

test('production limiters keep independent instance counters and can reset them', async () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/lib/rate-limit.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '192.0.2.1' } });
  const loadLimiter = () => {
    const shim = createModuleShim();
    runInNewContext(output, {
      module: shim,
      exports: shim.exports,
      Date,
      Map,
      Response,
      require,
      console: { warn() {} },
      process: { env: { NODE_ENV: 'production' } },
    });
    return shim.exports;
  };
  const one = loadLimiter();
  const two = loadLimiter();
  assert.equal(await one.rateLimitResponse(request, 'auth', 1), null);
  assert.equal((await one.rateLimitResponse(request, 'auth', 1)).status, 429);
  assert.equal(await two.rateLimitResponse(request, 'auth', 1), null);
  one.resetRateLimits();
  assert.equal(await one.rateLimitResponse(request, 'auth', 1), null);
});

test('configured Redis shares production rate limits across instances', async () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/lib/rate-limit.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const counters = new Map();
  const members = new Set();
  const fetchMock: typeof fetch = async (url, options) => {
    assert.equal(String(url), 'https://redis.example/');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const [command, script, numberOfKeys, key, limit, window, member] = JSON.parse(options.body);
    assert.equal(command, 'EVAL');
    assert.match(script, /redis\.call\('TIME'\)/);
    assert.equal(numberOfKeys, '1');
    assert.equal(window, '60000');
    assert.equal(members.has(member), false);
    members.add(member);
    const count = counters.get(key) || 0;
    if (count >= Number(limit)) return Response.json({ result: [0, 30] });
    counters.set(key, count + 1);
    return Response.json({ result: [1, 0] });
  };
  const loadLimiter = () => {
    const shim = createModuleShim();
    runInNewContext(output, {
      module: shim,
      exports: shim.exports,
      Date,
      Map,
      Response,
      URL,
      AbortSignal,
      require,
      fetch: fetchMock,
      console: { warn() {} },
      process: {
        env: {
          NODE_ENV: 'production',
          UPSTASH_REDIS_REST_URL: 'https://redis.example',
          UPSTASH_REDIS_REST_TOKEN: 'test-token',
        },
      },
    });
    return shim.exports.rateLimitResponse;
  };
  const one = loadLimiter();
  const two = loadLimiter();
  const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '192.0.2.1' } });
  for (let i = 0; i < 30; i++) assert.equal(await (i % 2 ? one : two)(request, 'auth', 30), null);
  const limited = await one(request, 'auth', 30);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '30');
});

test('configured Redis outages preserve production rejection and development fallback', async () => {
  const output = buildSync({
    entryPoints: [resolve(root, 'apps/web/src/lib/rate-limit.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
  }).outputFiles[0].text;
  const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '192.0.2.1' } });
  let calls = 0;
  const loadLimiter = (
    env,
    fetchMock: typeof fetch = async () => {
      calls++;
      throw new Error('offline');
    },
  ) => {
    const shim = createModuleShim();
    runInNewContext(output, {
      module: shim,
      exports: shim.exports,
      Date,
      Map,
      Response,
      URL,
      AbortSignal,
      require,
      fetch: fetchMock,
      console: { warn() {} },
      process: { env },
    });
    return shim.exports.rateLimitResponse;
  };
  const settings = { UPSTASH_REDIS_REST_URL: 'https://redis.example', UPSTASH_REDIS_REST_TOKEN: 'test-token' };
  const production = loadLimiter({ ...settings, NODE_ENV: 'production' });
  const unavailable = await production(request, 'auth', 1);
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  const callsBeforeInvalidUrl = calls;
  const invalidUrl = loadLimiter({
    ...settings,
    NODE_ENV: 'production',
    UPSTASH_REDIS_REST_URL: 'http://redis.example',
  });
  assert.equal((await invalidUrl(request, 'auth', 1)).status, 503);
  assert.equal(calls, callsBeforeInvalidUrl);
  const invalidResponse = loadLimiter({ ...settings, NODE_ENV: 'production' }, async () =>
    Response.json({ result: 'invalid' }),
  );
  assert.equal((await invalidResponse(request, 'auth', 1)).status, 503);
  const development = loadLimiter({ ...settings, NODE_ENV: 'development' });
  assert.equal(await development(request, 'auth', 1), null);
  assert.equal((await development(request, 'auth', 1)).status, 429);
  const callsBeforePartialConfig = calls;
  const partial = loadLimiter({ NODE_ENV: 'production', UPSTASH_REDIS_REST_URL: settings.UPSTASH_REDIS_REST_URL });
  assert.equal(await partial(request, 'auth', 1), null);
  const tokenOnly = loadLimiter({
    NODE_ENV: 'production',
    UPSTASH_REDIS_REST_TOKEN: settings.UPSTASH_REDIS_REST_TOKEN,
  });
  assert.equal(await tokenOnly(request, 'auth', 1), null);
  assert.equal(calls, callsBeforePartialConfig);
});

test('dictation prompt masks letters and reveals only the first hint letter', () => {
  const { maskDictationPrompt } = moduleShim.exports;
  assert.equal(maskDictationPrompt('And because of this,'), '••• ••••••• •• ••••,');
  assert.equal(maskDictationPrompt('And because of this,', true), 'A•• ••••••• •• ••••,');
  assert.equal(maskDictationPrompt("Don't go!"), "•••'• ••!");
});

test('subtitle preferences accept only modes, languages and speeds the player supports', () => {
  const source = readFileSync(resolve(root, 'apps/web/src/features/preferences/server.ts'), 'utf8');
  assert.match(source, /sanitizePreferenceSettings\(body\)/);
  const { sanitizePreferenceSettings } = moduleShim.exports;
  assert.equal(sanitizePreferenceSettings({ subtitleSpeed: 0.7 }), null);
  assert.equal(sanitizePreferenceSettings({ subtitleMode: 'not-a-mode' }), null);
  assert.equal(sanitizePreferenceSettings({ subtitleSecondaryLanguage: 'unsupported' }), null);
  assert.equal(
    sanitizePreferenceSettings({ subtitleSpeed: 0.75, subtitleMode: 'multilingual', subtitleSecondaryLanguage: 'ja' })
      .subtitleSpeed,
    0.75,
  );
});

test('caption sentence saving uses the YouTube sender URL and validates the cue', async () => {
  const source = readFileSync(resolve(root, 'apps/ext/src/features/vocabulary/sentences.ts'), 'utf8');
  const compiled = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
  const storage: Record<string, any> = { session: { userId: 'reader' }, pendingSentences: [] };
  const calls = [];
  const shim = createModuleShim();
  runInNewContext(compiled, {
    module: shim,
    exports: shim.exports,
    require: (name) =>
      name === '@lingora/shared'
        ? moduleShim.exports
        : name === '../auth/session'
          ? {
              apiRequest: async (...args) => {
                calls.push(args);
                return { sentence: { id: 'saved' } };
              },
            }
          : {
              STORAGE_KEYS: {
                session: 'session',
                pendingSentences: 'pendingSentences',
                rejectedSyncItems: 'rejectedSyncItems',
              },
              readLocal: async (query) =>
                typeof query === 'string'
                  ? { [query]: storage[query] }
                  : Array.isArray(query)
                    ? Object.fromEntries(query.map((key) => [key, storage[key]]))
                    : Object.fromEntries(
                        Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback]),
                      ),
              writeLocal: async (values) => Object.assign(storage, values),
              withSyncQueueMutation: (operation) => operation(),
            },
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000001' },
    URL,
    Date,
  });
  const message = {
    sourceText: '  A useful sentence. ',
    translatedText: 'Một câu hữu ích.',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    timestampMs: 12000,
  };
  await assert.rejects(
    shim.exports.saveCaptionSentence(message, { tab: { url: 'https://evil.test/' } }),
    /Invalid caption/,
  );
  await shim.exports.saveCaptionSentence(message, { tab: { url: 'https://www.youtube.com/watch?v=abcdefghijk' } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], '/api/sentences');
  assert.equal(calls[0][2], true);
  assert.equal(JSON.parse(calls[0][1].body).sourceUrl, 'https://www.youtube.com/watch?v=abcdefghijk');
});

test('selected sentence saving uses the sending tab URL and requires a real translation', async () => {
  const source = readFileSync(resolve(root, 'apps/ext/src/features/vocabulary/sentences.ts'), 'utf8');
  const compiled = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
  const calls = [];
  const storage: Record<string, any> = { pendingSentences: [] };
  let failUploads = true;
  const shim = createModuleShim();
  runInNewContext(compiled, {
    module: shim,
    exports: shim.exports,
    require: (name) =>
      name === '@lingora/shared'
        ? moduleShim.exports
        : name === '../auth/session'
          ? {
              apiRequest: async (...args) => {
                calls.push(args);
                if (failUploads) throw new Error('Network unavailable');
                return { sentence: { id: 'saved' } };
              },
            }
          : {
              STORAGE_KEYS: {
                session: 'session',
                pendingSentences: 'pendingSentences',
                rejectedSyncItems: 'rejectedSyncItems',
              },
              readLocal: async (query) =>
                typeof query === 'string'
                  ? { [query]: storage[query] }
                  : Array.isArray(query)
                    ? Object.fromEntries(query.map((key) => [key, storage[key]]))
                    : Object.fromEntries(
                        Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback]),
                      ),
              writeLocal: async (values) => Object.assign(storage, values),
              withSyncQueueMutation: (operation) => operation(),
            },
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000002' },
    URL,
    Date,
  });
  const message = {
    sourceText: '  We learn together. ',
    translatedText: ' Chúng ta học cùng nhau. ',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    sourceUrl: 'https://evil.test/forged',
  };
  await assert.rejects(
    shim.exports.saveSelectionSentence(message, { tab: { url: 'javascript:alert(1)' } }),
    /Invalid sentence page/,
  );
  await assert.rejects(
    shim.exports.saveSelectionSentence(
      { ...message, translatedText: ' ' },
      { tab: { url: 'https://example.com/lesson' } },
    ),
    /Invalid sentence/,
  );
  const saved = await shim.exports.saveSelectionSentence(message, { tab: { url: 'https://example.com/lesson' } });
  assert.equal(saved.saved, true);
  assert.equal(saved.pending, true);
  assert.equal(calls.length, 0, 'signed-out saves are kept locally without an API call');
  assert.equal(storage.pendingSentences.length, 1);
  assert.equal(storage.pendingSentences[0].ownerId, null);
  assert.equal(storage.pendingSentences[0].sourceUrl, 'https://example.com/lesson');
  storage.session = { userId: 'reader' };
  storage.pendingSentences.push({
    sourceText: 'Foreign sentence',
    translatedText: 'Câu của người khác',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    sourceUrl: 'https://other.test/',
    timestampMs: null,
    clientMutationId: '00000000-0000-4000-8000-000000000003',
    savedAt: 1,
    ownerId: 'another-user',
  });
  await assert.rejects(shim.exports.syncPendingSentences(), /Network unavailable/);
  assert.equal(storage.pendingSentences.length, 2, 'a failed upload keeps both queues intact');
  failUploads = false;
  assert.equal(await shim.exports.syncPendingSentences(), 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], '/api/sentences');
  assert.equal(calls[0][2], true);
  assert.deepEqual(JSON.parse(calls[0][1].body), {
    sourceText: 'We learn together.',
    translatedText: 'Chúng ta học cùng nhau.',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    sourceUrl: 'https://example.com/lesson',
    timestampMs: null,
    clientMutationId: '00000000-0000-4000-8000-000000000002',
  });
  assert.equal(storage.pendingSentences.length, 1);
  assert.equal(storage.pendingSentences[0].ownerId, 'another-user', "one account cannot sync another account's queue");
  assert.equal(await shim.exports.syncPendingSentences(), 0);
});

test('invalid queued sentences are isolated and later sentences still sync', async () => {
  const source = readFileSync(resolve(root, 'apps/ext/src/features/vocabulary/sentences.ts'), 'utf8');
  const compiled = transformSync(source, { loader: 'ts', format: 'cjs' }).code;
  const storage: Record<string, any> = {
    session: { userId: 'reader' },
    pendingSentences: [
      { ownerId: 'reader', sourceText: 'invalid', clientMutationId: 'bad' },
      { ownerId: 'reader', sourceText: 'valid', clientMutationId: 'good' },
      { ownerId: 'other', sourceText: 'foreign', clientMutationId: 'other' },
    ],
  };
  const saved = [];
  const shim = createModuleShim();
  runInNewContext(compiled, {
    module: shim,
    exports: shim.exports,
    Date,
    require: (name) =>
      name === '@lingora/shared'
        ? moduleShim.exports
        : name === '../auth/session'
          ? {
              apiRequest: async (_path, options, _authenticated, _timeout, expectedUser) => {
                assert.equal(expectedUser, 'reader');
                const item = JSON.parse(options.body);
                if (item.sourceText === 'invalid') throw Object.assign(new Error('Invalid sentence'), { status: 400 });
                saved.push(item.sourceText);
              },
            }
          : name === './rejected-sync'
            ? {
                quarantineRejected: async (kind, ownerId, item, error) => {
                  storage.rejectedSyncItems = [...(storage.rejectedSyncItems || []), { kind, ownerId, item, error }];
                  storage.pendingSentences = storage.pendingSentences.filter(
                    (entry) => entry.clientMutationId !== item.clientMutationId,
                  );
                },
              }
            : {
                STORAGE_KEYS: {
                  session: 'session',
                  pendingSentences: 'pendingSentences',
                  rejectedSyncItems: 'rejectedSyncItems',
                },
                readLocal: async (query) =>
                  typeof query === 'string'
                    ? { [query]: storage[query] }
                    : Array.isArray(query)
                      ? Object.fromEntries(query.map((key) => [key, storage[key]]))
                      : Object.fromEntries(
                          Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback]),
                        ),
                writeLocal: async (values) => Object.assign(storage, values),
                withSyncQueueMutation: (operation) => operation(),
              },
  });
  assert.equal(await shim.exports.syncPendingSentences(), 1);
  assert.deepEqual(saved, ['valid']);
  assert.equal(storage.rejectedSyncItems[0].item.sourceText, 'invalid');
  assert.equal(storage.pendingSentences.length, 1);
  assert.equal(storage.pendingSentences[0].ownerId, 'other');
});

test('dictation rejects extra words and keeps alignment after an insertion', () => {
  const result = evaluateDictationAttempt('We learn together.', 'We really learn together');
  assert.equal(result.isExactMatch, false);
  assert.ok(result.accuracyScore < 100);
  assert.deepEqual(
    Array.from(result.tokens, (token: { status: string }) => token.status),
    ['correct', 'extra', 'correct', 'correct'],
  );
});

test('dictation does not count an empty cue or answer as a perfect match', () => {
  assert.equal(evaluateDictationAttempt('', '').isExactMatch, false);
  assert.equal(evaluateDictationAttempt('Listen carefully', '').accuracyScore, 0);
});

test('shadowing transcript matching penalizes added words', () => {
  const exact = evaluateShadowingAttempt('Speak clearly', 'Speak clearly');
  const extra = evaluateShadowingAttempt('Speak clearly', 'Speak clearly nonsense');
  assert.equal(exact.overallScore, 100);
  assert.ok(extra.overallScore < exact.overallScore);
  assert.ok(extra.tokens.some((token: { status: string }) => token.status === 'extra'));
});

class Element {
  [key: string]: any;
  constructor(tagName = 'div') {
    this.children = [];
    this.listeners = {};
    this.style = {
      setProperty: (name, value) => {
        this.style[name] = value;
      },
    };
    this.classes = new Set();
    this.parentElement = null;
    this.tagName = tagName.toUpperCase();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, force) => {
        const next = force === undefined ? !this.classes.has(name) : Boolean(force);
        if (next) this.classes.add(name);
        else this.classes.delete(name);
        return next;
      },
    };
  }
  set className(value) {
    this.classes = new Set(value.split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this.classes].join(' ');
  }
  prepend(child) {
    child.parentElement = this;
    this.children.unshift(child);
  }
  append(...children) {
    for (const child of children) {
      if (child && typeof child === 'object') child.parentElement = this;
      this.children.push(child);
    }
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }
  attachShadow() {
    this.shadowRoot = new Element();
    return this.shadowRoot;
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }
  setAttribute(name, value) {
    this[name] = value;
  }
  getAttribute(name) {
    return this[name] ?? null;
  }
  contains(node) {
    return node === this || this.children.some((child) => child === node || child?.contains?.(node));
  }
  closest() {
    return null;
  }
  getBoundingClientRect() {
    if (this.rect) return this.rect;
    const height = this.classList.contains('caption') ? 50 : this.classList.contains('hud') ? 30 : 0;
    return { left: 0, top: 0, right: 960, bottom: height, width: 960, height };
  }
  set textContent(value) {
    this._text = value;
    this.children = [];
  }
  get textContent() {
    return this._text ?? this.children.map((child) => child.textContent || '').join('');
  }
}

function startCaptionFixture(caption = 'We learn together', savedSettings = {}, translationResponses = []) {
  const script = buildSync({
    stdin: {
      contents: 'import { startYoutubeContent } from "./src/content/youtube/index.ts"; startYoutubeContent();',
      resolveDir: resolve(root, 'apps/ext'),
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    loader: { '.css': 'text' },
  }).outputFiles[0].text;
  const documentElement = new Element();
  const watch = new Element('ytd-watch-flexy');
  const player = new Element('div');
  player.rect = { left: 0, top: 0, right: 960, bottom: 540, width: 960, height: 540 };
  const video = new Element('video');
  Object.assign(video, { currentTime: 12, playbackRate: 1, play() {}, pause() {} });
  player.append(video);
  watch.querySelector = (selector) => (selector === '#movie_player' ? player : null);
  player.querySelector = (selector) => (selector === 'video' ? video : null);
  player.querySelectorAll = (selector) => (selector === '.ytp-caption-segment' ? [{ textContent: caption }] : []);
  const messages = [];
  const changes = [];
  let storageListener;
  const documentListeners: Record<string, any> = {};
  const document = {
    documentElement,
    createElement: (tagName) => new Element(tagName),
    createTextNode: (text) => ({ textContent: text }),
    querySelector: (selector) => (selector === 'ytd-watch-flexy' ? watch : null),
    addEventListener: (type, listener) => {
      documentListeners[type] = listener;
    },
  };
  const chrome = {
    storage: {
      sync: {
        get: (defaults, callback) => callback({ ...defaults, ...savedSettings }),
        set: (value) => {
          changes.push(value);
          return Promise.resolve();
        },
      },
      onChanged: {
        addListener: (listener) => {
          storageListener = listener;
        },
      },
    },
    runtime: {
      sendMessage: (message, callback) => {
        messages.push(message);
        if (callback)
          callback(
            message.type === 'save-caption-sentence'
              ? { saved: true, pending: true }
              : (translationResponses.shift() ?? {
                  translation: message.language === 'ja' ? '一緒に学びます' : 'Chúng ta học cùng nhau',
                }),
          );
      },
    },
  };
  const window: Record<string, any> = { addEventListener() {} };
  window.top = window;
  const location = { href: 'https://www.youtube.com/watch?v=abcdefghijk' };
  runInNewContext(script, {
    window,
    document,
    chrome,
    location,
    URL,
    AbortController,
    MutationObserver: class {
      observe() {}
    },
    requestAnimationFrame: (callback) => callback(),
    setTimeout: () => 0,
  });
  const host = player.children.find((child) => child.id === 'lingora-extension-root');
  const setCaption = (text, time) => {
    caption = text;
    video.currentTime = time;
    documentListeners['yt-player-updated']();
  };
  return { host, messages, changes, video, storageListener, documentListeners, setCaption, location };
}

test('YouTube CJK captions split into clickable words and preserve punctuation', () => {
  const caption = '私は日本語を勉強しています。';
  const { host } = startCaptionFixture(caption, { sourceLanguage: 'ja' });
  const words = host.shadowRoot.children[1].children[0].children;
  assert.equal(words.map((node) => node.textContent).join(''), caption);
  assert.ok(words.filter((node) => node.className === 'word').length > 1);
});

test('YouTube auto-pause persists from both controls and font size follows storage', () => {
  const { host, changes, documentListeners, storageListener } = startCaptionFixture();
  const box = host.shadowRoot.children[1];
  host.shadowRoot.children[2].children[5].listeners.click();
  assert.equal(changes.at(-1).autoPauseSubtitle, true);
  documentListeners.keydown({ key: 'q', target: null });
  assert.equal(changes.at(-1).autoPauseSubtitle, false);
  storageListener({ subtitleFontSize: { newValue: 'lg' } }, 'sync');
  assert.equal(box.style.fontSize, '24px');
  assert.equal(box.children[1].style.fontSize, '20px');
});

test('YouTube shortcuts ignore editable controls in a composed shadow path', () => {
  const { changes, documentListeners, video } = startCaptionFixture();
  const input = { tagName: 'INPUT', isContentEditable: false };
  const host = { tagName: 'DIV', isContentEditable: false };
  documentListeners.keydown({ key: 'q', target: host, composedPath: () => [input, host] });
  documentListeners.keydown({
    key: 'd',
    target: host,
    composedPath: () => [{ tagName: 'DIV', isContentEditable: true }, host],
  });
  assert.equal(changes.length, 0);
  assert.equal(video.currentTime, 12);
  documentListeners.keydown({ key: 'q', target: host, composedPath: () => [host] });
  assert.equal(changes.at(-1).autoPauseSubtitle, true);
});

test('the caption display cycle offers current modes and preserves a saved multilingual preference', () => {
  const { host, messages, changes, storageListener } = startCaptionFixture();
  const hud = host.shadowRoot.children[2];
  const languageButton = hud.children[4];
  for (const mode of ['original', 'target', 'blur', 'bilingual']) {
    languageButton.listeners.click();
    assert.equal(changes.at(-1).subtitleMode, mode);
  }
  assert.equal(messages.filter((message) => message.language === 'ja').length, 0);
  storageListener({ subtitleMode: { newValue: 'multilingual' } }, 'sync');
  assert.equal(
    messages.filter((message) => message.type === 'translate-caption' && message.language === 'ja').length,
    1,
  );
  assert.match(host.shadowRoot.children[1].children[1].textContent, /一緒に学びます/);
  languageButton.listeners.click();
  assert.equal(changes.at(-1).subtitleMode, 'bilingual');
});

test('restoring playback speed does not write it back to storage', () => {
  const { changes, storageListener, video } = startCaptionFixture();
  storageListener({ subtitleSpeed: { newValue: 0.75 } }, 'sync');
  assert.equal(video.playbackRate, 0.75);
  assert.deepEqual(changes, []);
});

test('dictation hides both subtitle answers until the learner leaves practice', () => {
  const { host } = startCaptionFixture();
  const box = host.shadowRoot.children[1];
  const dictationButton = host.shadowRoot.children[2].children[8];
  dictationButton.listeners.click();
  assert.equal(box.children[0].classList.contains('hidden-line'), true);
  assert.equal(box.children[1].classList.contains('hidden-line'), true);
  dictationButton.listeners.click();
  assert.equal(box.children[0].classList.contains('hidden-line'), false);
  assert.equal(box.children[1].classList.contains('hidden-line'), false);
});

test('YouTube dictation keeps the same draft and replay target across a gap and a new caption', () => {
  const { host, video, setCaption, documentListeners } = startCaptionFixture();
  setCaption('Type this line', 0);
  const [, box, hud, drawer] = host.shadowRoot.children;
  hud.children[8].listeners.click();
  const [prompt, form, score, actions] = drawer.children[1].children;
  const [input] = form.children;
  const [replay, next] = actions.children;
  input.value = 'Type this line';
  input.selectionStart = 4;
  input.selectionEnd = 9;
  host.shadowRoot.activeElement = input;

  setCaption('', 3);
  assert.equal(box.classList.contains('off'), true);
  assert.equal(drawer.classList.contains('off'), false);
  assert.equal(next.disabled, true);
  documentListeners.keydown({ key: 's', target: replay });
  assert.equal(video.currentTime, 0);

  setCaption('There is another caption now', 8);
  assert.equal(drawer.children[1].children[1].children[0], input);
  assert.equal(host.shadowRoot.activeElement, input);
  assert.equal(input.value, 'Type this line');
  assert.equal(input.selectionStart, 4);
  assert.equal(input.selectionEnd, 9);
  assert.match(prompt.textContent, /3 words/);
  assert.equal(next.disabled, false);
  form.listeners.submit({ preventDefault() {} });
  assert.match(score.textContent, /100%/);
  replay.listeners.click();
  assert.equal(video.currentTime, 0);

  next.listeners.click();
  assert.equal(input.value, '');
  assert.equal(score.textContent, '');
  assert.match(prompt.textContent, /5 words/);
  assert.equal(next.disabled, true);
  replay.listeners.click();
  assert.equal(video.currentTime, 8);
});

test('YouTube shadowing retains its target until changed and clears the exercise on navigation', () => {
  const { host, setCaption, location, documentListeners } = startCaptionFixture('Speak clearly');
  const [, , hud, drawer] = host.shadowRoot.children;
  hud.children[7].listeners.click();
  const [prompt, form, score] = drawer.children[1].children;
  form.children[0].value = 'Speak clearly';
  setCaption('A different line', 17);
  assert.match(prompt.textContent, /Speak clearly/);
  form.listeners.submit({ preventDefault() {} });
  assert.match(score.textContent, /100%/);

  documentListeners['yt-navigate-start']();
  location.href = 'https://www.youtube.com/watch?v=zyxwvutsrqp';
  documentListeners['yt-navigate-finish']();
  assert.equal(drawer.classList.contains('off'), true);
  assert.equal(hud.children[7]['aria-expanded'], 'false');
  setCaption('New video cue', 1);
  hud.children[7].listeners.click();
  assert.match(drawer.textContent, /New video cue/);
  assert.equal(drawer.children[1].children[1].children[0].value || '', '');
});

test('saving a visible YouTube caption sends its context and timestamp', () => {
  const { host, messages } = startCaptionFixture();
  const saveButton = host.shadowRoot.children[2].children[10];
  saveButton.listeners.click();
  const save = messages.at(-1);
  assert.equal(save.type, 'save-caption-sentence');
  assert.equal(save.sourceText, 'We learn together');
  assert.equal(save.timestampMs, 12000);
  assert.equal(saveButton.textContent, '✓ Saved locally');
});

test('saving a caption retries a failed translation and saves the captured cue', () => {
  const { host, messages } = startCaptionFixture('We learn together', {}, [
    { error: 'offline' },
    { translation: 'Chúng ta học cùng nhau' },
  ]);
  host.shadowRoot.children[2].children[10].listeners.click();
  assert.equal(messages.filter((message) => message.type === 'translate-caption').length, 2);
  assert.equal(messages.at(-1).translatedText, 'Chúng ta học cùng nhau');
  assert.equal(messages.at(-1).timestampMs, 12000);
});

test('saving a caption reports failure when retry translation is unavailable', () => {
  const { host, messages } = startCaptionFixture('We learn together', {}, [{ error: 'offline' }, { error: 'offline' }]);
  const saveButton = host.shadowRoot.children[2].children[10];
  saveButton.listeners.click();
  assert.equal(
    messages.some((message) => message.type === 'save-caption-sentence'),
    false,
  );
  assert.equal(saveButton.textContent, 'Save failed');
});

test('YouTube History exposes all 30 observed lines, filters without losing search and practices a past cue', () => {
  const { host, video, setCaption, messages } = startCaptionFixture();
  const [, box, hud, drawer] = host.shadowRoot.children;
  for (let i = 1; i <= 31; i++) setCaption('Example ' + i, i * 3);
  hud.children[9].listeners.click();
  const [, search, list] = drawer.children;
  assert.equal(list.children.length, 30);
  assert.match(list.children[0].textContent, /01:33Example 31/);
  assert.match(list.children.at(-1).textContent, /00:06Example 2/);
  search.value = 'example 11';
  search.listeners.input();
  setCaption('', 96);
  assert.equal(box.classList.contains('off'), true);
  assert.equal(drawer.classList.contains('off'), false);
  setCaption('New line', 99);
  assert.equal(drawer.children[1], search);
  const matches = list.children.filter((row) => !row.hidden);
  assert.equal(matches.length, 1);
  const [play, dictate] = matches[0].children;
  play.listeners.click();
  assert.equal(video.currentTime, 33);
  dictate.listeners.click();
  assert.equal(box.classList.contains('masked'), true);
  const [prompt, form, score, actions] = drawer.children[1].children;
  assert.doesNotMatch(prompt.textContent, /Example/);
  actions.children[2].listeners.click();
  assert.match(form.children[2].textContent, /E••/);
  actions.children[3].listeners.click();
  assert.match(score.textContent, /Example 11/);
  assert.doesNotMatch(score.textContent, /%/);
  actions.children[3].listeners.click();
  assert.equal(score.textContent, '');
  const input = form.children[0];
  input.value = 'Example 11';
  input.listeners.input();
  input.listeners.keydown({ key: 'Enter', preventDefault() {} });
  assert.match(score.textContent, /100%/);
  input.value = 'draft';
  input.listeners.input();
  assert.equal(score.textContent, '');
  hud.children[10].listeners.click();
  assert.equal(messages.at(-1).timestampMs, 33000);
  assert.equal(messages.at(-1).sourceText, 'Example 11');
});

test('YouTube dictation replaces dots inline and leaves only the typed draft in the field', () => {
  const { host } = startCaptionFixture('The stars begin to shine.');
  const [, , hud, drawer] = host.shadowRoot.children;
  hud.children[8].listeners.click();
  const [prompt, form, , actions] = drawer.children[1].children;
  const [input, check, mask] = form.children;
  const suffix = mask.children.at(-1);
  assert.equal(mask['aria-hidden'], 'true');
  assert.doesNotMatch(prompt.textContent, /•/);
  assert.equal(input.placeholder, '');
  assert.ok(input['aria-label']);
  assert.equal(suffix.textContent, '••• ••••• ••••• •• •••••.');
  const type = (draft: string) => {
    input.value = draft;
    input.listeners.input();
    assert.equal(input.value, draft);
    assert.equal(mask.children[0].textContent, draft);
    return suffix.textContent;
  };
  assert.equal(type('The stars begin'), ' •• •••••.');
  actions.children[2].listeners.click();
  assert.equal(suffix.textContent, ' t• •••••.');
  actions.children[2].listeners.click();
  assert.equal(type('The sta'), '•• ••••• •• •••••.');
  assert.equal(type('The starts\nbegin '), '•• •••••.');
  assert.equal(type('The stars begin to shine.'), '');
  assert.equal(check.disabled, false);
  assert.equal(type(''), '••• ••••• ••••• •• •••••.');
  assert.equal(check.disabled, true);
  actions.children[3].listeners.click();
  assert.equal(suffix.textContent, '');
  actions.children[3].listeners.click();
  assert.equal(suffix.textContent, '••• ••••• ••••• •• •••••.');
});

test('YouTube keyboard navigation uses measured times, keeps zero and falls back outside History', () => {
  const { host, video, setCaption, documentListeners } = startCaptionFixture();
  const hud = host.shadowRoot.children[2];
  setCaption('Opening', 0);
  hud.children[6].listeners.click();
  assert.equal(hud.children[6]['aria-pressed'], 'true');
  setCaption('Another', 3);
  assert.equal(video.currentTime, 0);
  hud.children[6].listeners.click();
  setCaption('Another', 3);
  setCaption('Final', 27);
  documentListeners.keydown({ key: 'a' });
  assert.equal(video.currentTime, 12);
  setCaption('Another', 3);
  documentListeners.keydown({ key: 'a' });
  assert.equal(video.currentTime, 0);
  setCaption('Opening', 0);
  documentListeners.keydown({ key: 'd' });
  assert.equal(video.currentTime, 3);
  setCaption('Final', 27);
  documentListeners.keydown({ key: 'd' });
  assert.equal(video.currentTime, 31);
});

test('a blurred translation can be read by keyboard and becomes hidden again on cue change', () => {
  const { host, setCaption } = startCaptionFixture('First', { subtitleMode: 'blur' });
  const translation = host.shadowRoot.children[1].children[1];
  assert.equal(translation['aria-expanded'], 'false');
  translation.listeners.keydown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  assert.equal(translation.classList.contains('blurred'), false);
  setCaption('Second', 16);
  assert.equal(translation.classList.contains('blurred'), true);
  translation.listeners.click();
  assert.equal(translation['aria-expanded'], 'true');
});

test('the in-player lesson grades, filters misses and advances through observed lines without Studio', () => {
  const { host, messages, video, setCaption } = startCaptionFixture('Early light');
  const [, , hud, drawer] = host.shadowRoot.children;
  setCaption('Evening light', 22);
  hud.children[9].listeners.click();
  assert.equal(hud['data-view'], 'lesson');
  assert.ok(video.classList.contains('lingora-lesson-video'));
  const search = drawer.children[1];
  search.value = 'light';
  search.listeners.input();
  drawer.children[2].children[1].children[1].listeners.click();
  const [, form, score, actions] = drawer.children[1].children;
  form.children[0].value = 'Early';
  form.listeners.submit({ preventDefault() {} });
  assert.match(score.textContent, /50%/);
  assert.equal(actions.children[1].textContent, 'Next line');
  actions.children[1].listeners.click();
  assert.equal(form.children[0].value, '');
  form.children[0].value = 'Evening light';
  form.listeners.submit({ preventDefault() {} });
  assert.equal(actions.children[1].textContent, 'Continue watching');
  actions.children[1].listeners.click();
  assert.equal(drawer.children[1].value, 'light');
  const [progress, review] = drawer.children[0].children[2].children;
  assert.match(progress.textContent, /2 \/ 2/);
  review.listeners.click();
  const missed = drawer.children[2].children.filter((row) => !row.hidden);
  assert.equal(missed.length, 1);
  assert.match(missed[0].textContent, /Early light/);
  missed[0].children[1].listeners.click();
  const retry = drawer.children[1].children[1];
  retry.children[0].value = 'Early light';
  retry.listeners.submit({ preventDefault() {} });
  hud.children[9].listeners.click();
  assert.equal(drawer.children[0].children[2].children[1].hidden, true);
  drawer.children[0].children[1].listeners.click();
  assert.equal(video.classList.contains('lingora-lesson-video'), false);
  assert.equal(hud['data-view'], 'watch');
  assert.ok(!messages.some((msg) => msg.type === 'open-caption-studio'));
});

test('short rolling captions retain their start, ignore ads and preserve the pinned transcript', () => {
  const { host, video, setCaption, messages } = startCaptionFixture('Today');
  const [, , hud, drawer] = host.shadowRoot.children;
  let pauses = 0;
  video.pause = () => pauses++;
  hud.children[5].listeners.click();
  hud.children[9].listeners.click();
  setCaption('Today we', 12.4);
  setCaption('Today we explore the stars', 13.2);
  assert.equal(pauses, 0);
  const list = drawer.children[2];
  assert.equal(list.children.length, 1);
  assert.match(list.children[0].textContent, /00:12Today we explore the stars/);
  list.children[0].children[1].listeners.click();
  setCaption('Today we explore the stars together', 14);
  hud.children[10].listeners.click();
  assert.equal(messages.at(-1).sourceText, 'Today we explore the stars');
  assert.equal(messages.at(-1).timestampMs, 12000);
  const player = host.parentElement;
  player.classList.add('ad-showing');
  setCaption('Advertisement', 15);
  assert.equal(host.style.display, 'none');
  assert.ok(!video.classList.contains('lingora-lesson-video'));
  player.classList.remove('ad-showing');
  setCaption('New speech', 18);
  hud.children[9].listeners.click();
  assert.doesNotMatch(drawer.textContent, /Advertisement/);
  assert.ok(!messages.some((msg) => msg.source === 'Advertisement'));
});

test('listening without captions loops only the selected passage and stops on seek, CC or close', () => {
  const { host, video, setCaption, messages } = startCaptionFixture('');
  const [, , hud, drawer] = host.shadowRoot.children;
  hud.children[9].listeners.click();
  const [, , five, ten] = drawer.children[6].children;
  five.listeners.click();
  assert.equal(video.currentTime, 7);
  video.currentTime = 12.1;
  video.listeners.timeupdate();
  assert.equal(video.currentTime, 7);
  ten.listeners.click();
  assert.equal(video.currentTime, 2);
  video.currentTime = 39;
  video.listeners.seeking();
  video.listeners.timeupdate();
  assert.equal(video.currentTime, 39);
  five.listeners.click();
  drawer.children[0].children[1].listeners.click();
  video.currentTime = 42;
  video.listeners.timeupdate();
  assert.equal(video.currentTime, 42);
  assert.equal(messages.length, 0);
  hud.children[9].listeners.click();
  drawer.children[6].children[2].listeners.click();
  setCaption('Now speaking', 45);
  video.listeners.timeupdate();
  assert.equal(video.currentTime, 45);
  assert.equal(drawer.children[6].hidden, true);
});

test('a long multilingual talk handles rapid changes, reused lines and an hour boundary', () => {
  const { host, setCaption, video } = startCaptionFixture('第一');
  const [, , hud, drawer] = host.shadowRoot.children;
  hud.children[9].listeners.click();
  setCaption('第一章', 12.3);
  assert.equal(drawer.children[2].children.length, 1);
  for (let i = 0; i < 100; i++) setCaption('Speaker ' + i + ' — Déjà vu? こんにちは 🎶', 3600 + i * 0.35);
  setCaption('A long quotation. '.repeat(60), 3710);
  const rows = drawer.children[2].children;
  assert.equal(rows.length, 30);
  assert.match(rows[0].textContent, /1:01:50A long quotation/);
  rows[1].children[0].listeners.click();
  assert.ok(Math.abs(video.currentTime - 3634.65) < 0.01);
  setCaption('Speaker 99 — Déjà vu? こんにちは 🎶', 3634.65);
  assert.equal(rows.filter((row) => row.textContent.includes('Speaker 99')).length, 1);
});

test('Enter advances a past exercise in timestamp order and ignores held keys and IME', () => {
  const { host, video, setCaption } = startCaptionFixture('Start here');
  const [, , hud, drawer] = host.shadowRoot.children;
  setCaption('Next stop', 42);
  setCaption('Last stop', 105);
  hud.children[9].listeners.click();
  drawer.children[2].children[2].children[1].listeners.click();
  const [, form, result] = drawer.children[1].children;
  const input = form.children[0];
  input.value = 'Start here';
  const enter = { key: 'Enter', preventDefault() {} };
  input.listeners.keydown({ ...enter, isComposing: true });
  video.currentTime = 15;
  input.listeners.keydown({ ...enter, ctrlKey: true });
  assert.equal(video.currentTime, 12);
  assert.equal(input.value, 'Start here');
  assert.equal(result.textContent, '');
  input.listeners.keydown(enter);
  assert.match(result.textContent, /100%/);
  input.listeners.keydown({ ...enter, repeat: true });
  assert.equal(input.value, 'Start here');
  input.listeners.keydown(enter);
  assert.equal(video.currentTime, 42);
  assert.equal(input.value, '');
  assert.match(drawer.children[0].textContent, /00:42/);
});

test('CC is requested from the current YouTube player only after an explicit click', () => {
  const { host, video, documentListeners } = startCaptionFixture('');
  const player = host.parentElement;
  const cc = new Element('button');
  let clicks = 0;
  cc.setAttribute('aria-pressed', 'false');
  Object.assign(cc, {
    click() {
      clicks++;
      cc.setAttribute('aria-pressed', 'true');
    },
  });
  player.querySelector = (selector) =>
    selector === 'video' ? video : selector === '.ytp-subtitles-button' ? cc : null;
  documentListeners['yt-player-updated']();
  const [, , hud, drawer] = host.shadowRoot.children;
  hud.children[9].listeners.click();
  const enable = drawer.children[4];
  assert.equal(clicks, 0);
  assert.equal(enable.hidden, false);
  enable.listeners.click();
  assert.equal(clicks, 1);
  assert.equal(enable.hidden, true);
  cc.setAttribute('aria-pressed', 'false');
  documentListeners['yt-player-updated']();
  assert.equal(enable.hidden, false);
});

function captionRecoveryFixture() {
  const fixture = startCaptionFixture('', { uiLanguage: 'vi' });
  const { host, video, documentListeners } = fixture;
  const player = host.parentElement;
  const cc = new Element('button');
  const settings = new Element('button');
  const toggles: string[] = [];
  cc.setAttribute('aria-pressed', 'true');
  cc.click = () => {
    const pressed = String(cc.getAttribute('aria-pressed') !== 'true');
    toggles.push(pressed);
    cc.setAttribute('aria-pressed', pressed);
  };
  settings.click = () => player.classList.add('ytp-settings-shown');
  player.querySelector = (selector) => {
    if (selector === 'video') return video;
    if (selector === '.ytp-subtitles-button') return cc;
    if (selector === '.ytp-settings-button') return settings;
    return null;
  };
  documentListeners['yt-player-updated']();
  const [, box, hud, drawer] = host.shadowRoot.children;
  const advance = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      video.currentTime++;
      video.listeners.timeupdate();
    }
  };
  return { ...fixture, box, hud, drawer, tip: hud.children[12], advance, cc, player, toggles };
}

test('enabled CC with no lines offers one native retry after playback, then resumes on late DOM text', () => {
  const { host, hud, drawer, tip, video, player, advance, toggles, box, messages } = captionRecoveryFixture();
  assert.equal(tip.disabled, true);
  video.currentTime = 600;
  video.listeners.timeupdate();
  advance(7);
  for (let i = 0; i < 50; i++) video.listeners.timeupdate();
  assert.equal(tip.disabled, true);
  advance(1);
  assert.equal(tip.textContent, 'Thử lại CC');
  assert.deepEqual(toggles, []);
  hud.children[9].listeners.click();
  const [, , , status, retry, settings] = drawer.children;
  assert.match(status.textContent, /ngôn ngữ gốc/);
  settings.listeners.click();
  video.listeners.timeupdate();
  assert.equal(host.style.display, 'none');
  player.classList.remove('ytp-settings-shown');
  video.listeners.timeupdate();
  assert.equal(host.style.display, 'flex');
  retry.listeners.click();
  retry.listeners.click();
  assert.deepEqual(toggles, ['false', 'true']);
  assert.equal(retry.hidden, true);
  assert.equal(player.classList.contains('lingora-captions-active'), false);
  assert.equal(messages.length, 0);
  advance(8);
  assert.equal(retry.hidden, false);
  let text = 'Original speech';
  player.querySelectorAll = (selector) => (selector === '.ytp-caption-segment' ? [{ textContent: text }] : []);
  advance(1);
  assert.equal(box.children[0].textContent, text);
  assert.equal(retry.hidden, true);
  assert.equal(settings.hidden, true);
  assert.equal(player.classList.contains('lingora-captions-active'), true);
  text = 'Next line';
  advance(3);
  assert.equal(box.children[0].textContent, text);
  assert.deepEqual(
    messages.map((m) => m.source),
    ['Original speech', 'Next line'],
  );
});

test('CC actions respect the current player, disabled controls and previously observed lines', () => {
  const { hud, tip, video, player, cc, advance, setCaption, location, toggles, drawer } = captionRecoveryFixture();
  setCaption('Retained', 14);
  cc.setAttribute('aria-pressed', 'false');
  video.listeners.timeupdate();
  setCaption('', 15);
  assert.equal(tip.textContent, 'Bật CC');
  tip.listeners.click();
  assert.deepEqual(toggles, ['true']);
  advance(8);
  hud.children[9].listeners.click();
  const retry = drawer.children[4];
  assert.equal(retry.hidden, false);
  assert.match(drawer.textContent, /Retained/);
  cc.setAttribute('aria-disabled', 'true');
  retry.listeners.click();
  video.listeners.timeupdate();
  assert.equal(retry.hidden, true);
  cc.setAttribute('aria-disabled', 'false');
  advance(9);
  player.classList.add('ad-showing');
  retry.listeners.click();
  player.classList.remove('ad-showing');
  location.href = 'https://www.youtube.com/watch?v=zyxwvutsrqp';
  retry.listeners.click();
  assert.deepEqual(toggles, ['true']);
});
