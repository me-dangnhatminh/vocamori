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
      name === '@vocamori/shared'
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
      name === '@vocamori/shared'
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
      name === '@vocamori/shared'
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
  removeAttribute(name) {
    delete this[name];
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

test('Side Panel is the default, Focus Mode is explicit and both keep the same drawer and player', () => {
  const source = readFileSync(resolve(root, 'apps/ext/src/content/youtube/study-panel.ts'), 'utf8');
  const shim = createModuleShim();
  const body = new Element(),
    html = new Element(),
    player = new Element(),
    watch = new Element();
  const below = new Element(),
    secondary = new Element(),
    drawer = new Element(),
    overlay = new Element();
  const window = { innerWidth: 1440, innerHeight: 900 };
  const document = {
    documentElement: html,
    body,
    fullscreenElement: null as Element | null,
    createElement: (tag: string) => new Element(tag),
  };
  for (const node of [player, html, watch]) {
    node.removeAttribute = (key: string) => delete node[key];
    node.hasAttribute = (key: string) => node[key] !== undefined;
  }
  watch.append(player, below, secondary);
  player.closest = () => watch;
  watch.querySelector = (selector: string) => (selector === '#below' ? below : secondary);
  player.rect = { left: 0, top: 0, right: 960, bottom: 540, width: 960, height: 540 };
  secondary.rect = { left: 980, top: 0, width: 380 };
  overlay.append(drawer);
  drawer.getRootNode = () => drawer.parentElement;
  runInNewContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, {
    window,
    document,
    module: shim,
    exports: shim.exports,
  });
  const mount = () => panel.mount(player, 'vi', true);
  let exits = 0;
  const panel = shim.exports.createStudyPanel(drawer, overlay, '', mount, () => exits++);
  assert.equal(mount(), true);
  const companion = secondary.children[0];
  assert.equal(drawer.parentElement, companion.shadowRoot);
  assert.equal(html.hasAttribute('data-vocamori-study'), false);
  assert.equal(player.hasAttribute('data-vocamori-player'), false);
  assert.equal(panel.toggle.getAttribute('aria-label'), 'Tập trung');
  assert.equal(panel.toggle.title, 'Tập trung');
  assert.equal(panel.toggle.getAttribute('data-icon'), 'focus');
  watch.setAttribute('theater', '');
  mount();
  assert.equal(companion.parentElement, below);
  assert.equal(panel.focused(), false);
  watch.removeAttribute('theater');
  panel.toggle.listeners.click();
  assert.equal(html['data-vocamori-study'], 'deck');
  assert.equal(player.parentElement, watch);
  assert.equal(panel.toggle.getAttribute('aria-label'), 'Về bảng bên');
  assert.equal(panel.toggle.title, 'Về bảng bên');
  assert.equal(panel.toggle.getAttribute('data-icon'), 'panel');
  window.innerWidth = 390;
  mount();
  assert.equal(html['data-vocamori-study'], 'stack');
  assert.equal(companion['data-dock'], 'below');
  const arrow = body.children.find((element: Element) => element.id === 'vocamori-exit-study');
  arrow.listeners.click();
  assert.equal(exits, 1);
  assert.equal(html.hasAttribute('data-vocamori-study'), false);
  assert.equal(player.hasAttribute('data-vocamori-player'), false);
  assert.equal(arrow.parentElement, null);
  window.innerHeight = 365;
  assert.equal(panel.requestFocus(), false);
  mount();
  assert.equal(panel.focused(), false);
  window.innerHeight = 900;
  assert.equal(drawer.parentElement, companion.shadowRoot);
  panel.toggle.listeners.click();
  document.fullscreenElement = player;
  assert.equal(mount(), false);
  assert.equal(drawer.parentElement, overlay);
  assert.equal(panel.focused(), false);
  document.fullscreenElement = null;
  assert.equal(mount(), true);
  assert.equal(panel.focused(), true);
  drawer.classList.add('off');
  assert.equal(mount(), false);
  drawer.classList.remove('off');
  assert.equal(mount(), true);
  assert.equal(panel.focused(), false);
  assert.equal(player.parentElement, watch);
});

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
  let timeout = { callback: () => {}, ms: 0 };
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
    setTimeout: (callback, ms) => {
      timeout = { callback, ms };
      return 1;
    },
    clearTimeout: () => {
      timeout = { callback: () => {}, ms: 0 };
    },
  });
  const host = player.children.find((child) => child.id === 'vocamori-extension-root');
  const setCaption = (text, time) => {
    caption = text;
    video.currentTime = time;
    documentListeners['yt-player-updated']();
  };
  return {
    clock: () => timeout,
    host,
    messages,
    changes,
    video,
    storageListener,
    documentListeners,
    setCaption,
    location,
  };
}

test('YouTube CJK captions split into clickable words and preserve punctuation', () => {
  const caption = '私は日本語を勉強しています。';
  const { host } = startCaptionFixture(caption, { sourceLanguage: 'ja' });
  const words = host.shadowRoot.children[1].children[0].children;
  assert.equal(words.map((node) => node.textContent).join(''), caption);
  assert.ok(words.filter((node) => node.className === 'word').length > 1);
});

test('YouTube keeps paired punctuation beside words without changing lookup text or context', () => {
  const caption = 'At noon, she asked, “Ready?!” (Yes.)';
  const { host, messages, setCaption } = startCaptionFixture(caption);
  const original = host.shadowRoot.children[1].children[0];
  const groups = () => original.children.filter((node: Element) => node.className === 'caption-term');
  assert.equal(original.textContent, caption);
  assert.deepEqual(
    groups().map((node: Element) => node.textContent),
    ['noon,', 'asked,', '“Ready?!”', '(Yes.)'],
  );
  const ready = groups()[2].children.find((node: Element) => node.className === 'word');
  ready.listeners.click();
  const lookup = messages.find((message) => message.type === 'open-caption-word');
  assert.equal(lookup.word, 'Ready');
  assert.equal(lookup.context, caption);

  setCaption('「日本語！」', 18);
  assert.equal(original.textContent, '「日本語！」');
  assert.ok(groups().at(-1).textContent.endsWith('！」'));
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
  assert.ok(video.classList.contains('vocamori-lesson-video'));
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
  const [progress, review] = drawer.children[0].children[1].children;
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
  assert.equal(drawer.children[0].children[1].children[1].hidden, true);
  drawer.children[0].children[0].children.find((node) => node.classList.contains('drawer-close')).listeners.click();
  assert.equal(video.classList.contains('vocamori-lesson-video'), false);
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
  assert.ok(!video.classList.contains('vocamori-lesson-video'));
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
  drawer.children[0].children[0].children.find((node) => node.classList.contains('drawer-close')).listeners.click();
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

test('CC remains manual until the watch identity and media are available', () => {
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
  assert.equal(player.classList.contains('vocamori-captions-active'), false);
  assert.equal(messages.length, 0);
  advance(8);
  assert.equal(retry.hidden, false);
  let text = 'Original speech';
  player.querySelectorAll = (selector) => (selector === '.ytp-caption-segment' ? [{ textContent: text }] : []);
  advance(1);
  assert.equal(box.children[0].textContent, text);
  assert.equal(retry.hidden, true);
  assert.equal(settings.hidden, true);
  assert.equal(player.classList.contains('vocamori-captions-active'), true);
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

test('unfinished YouTube drafts stay with the line and mode, and slow replay restores the chosen speed', () => {
  const { host, video, setCaption, changes } = startCaptionFixture('Morning light', { subtitleSpeed: 1.25 });
  const [, , hud, drawer] = host.shadowRoot.children;
  let starts = 0;
  video.play = () => {
    starts++;
  };
  setCaption('Evening light', 21);
  video.currentTime = 23;
  hud.children[9].listeners.click();
  const row = () => drawer.children[2].children[1];
  row().children[1].listeners.click();
  assert.equal(starts, 1);
  assert.equal(video.currentTime, 12);
  const exercise = () => drawer.children[1].children;
  const draft = exercise()[1].children[0];
  draft.value = 'Morning';
  draft.listeners.input();
  exercise()[3].children[4].listeners.click();
  assert.ok(video.playbackRate < 1.25);
  video.paused = true;
  video.listeners.pause();
  assert.equal(video.playbackRate, 1.25);
  assert.equal(changes.length, 0);
  hud.children[9].listeners.click();
  assert.match(row().textContent, /Draft/);
  row().children[2].listeners.click();
  assert.equal(exercise()[1].children[0].value, '');
  hud.children[9].listeners.click();
  row().children[1].listeners.click();
  assert.equal(exercise()[1].children[0].value, 'Morning');
  const form = exercise()[1];
  form.children[0].value = 'Morning lights';
  form.listeners.submit({ preventDefault() {} });
  assert.match(exercise()[2].textContent, /1 of 2 words correct/);
  assert.match(exercise()[2].textContent, /lights → light/);
  assert.equal(exercise()[2].children[1].children.length, 1);
});

test('YouTube saved lines filter and practice exit return to the original viewing position', () => {
  const { host, video, setCaption, messages } = startCaptionFixture('The first line');
  const [, , hud, drawer] = host.shadowRoot.children;
  hud.children[10].listeners.click();
  hud.children[10].listeners.click();
  assert.equal(messages.filter((msg) => msg.type === 'save-caption-sentence').length, 1);
  setCaption('Another line', 30);
  video.currentTime = 32;
  hud.children[9].listeners.click();
  const stats = drawer.children[0].children[1];
  stats.children[3].listeners.click();
  const matches = drawer.children[2].children.filter((row) => !row.hidden);
  assert.equal(matches.length, 1);
  matches[0].children[1].listeners.click();
  assert.equal(video.currentTime, 12);
  const [, form, , actions] = drawer.children[1].children;
  form.children[0].value = 'The first line';
  form.listeners.submit({ preventDefault() {} });
  assert.equal(actions.children[1].textContent, 'Continue watching');
  actions.children[1].listeners.click();
  assert.equal(video.currentTime, 32);
});

function voiceFixture(play?: () => Promise<void>) {
  const script = buildSync({
    stdin: {
      contents: `import {createRecorder} from './src/content/youtube/recorder';globalThis.rec=createRecorder(()=> 'en',()=>{},()=>true)`,
      resolveDir: resolve(root, 'apps/ext'),
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
  }).outputFiles[0].text;
  let grants = 0,
    stops = 0,
    revoked = 0,
    played = 0;
  let expire: () => void;
  let grant: (value: unknown) => void;
  let deny: (error: Error) => void;
  const devices = {
    getUserMedia() {
      grants++;
      return new Promise((resolve, reject) => {
        grant = resolve;
        deny = reject;
      });
    },
  };
  const context: Record<string, any> = {
    document: { createElement: (tag) => new Element(tag) },
    navigator: { mediaDevices: devices },
    URL: { createObjectURL: () => 'blob:local', revokeObjectURL: () => revoked++ },
    Blob,
    Error,
    Audio: class {
      src: string;
      constructor(src: string) {
        this.src = src;
      }
      play() {
        played++;
        return play?.() ?? Promise.resolve();
      }
      pause() {}
    },
    MediaRecorder: class {
      state = 'inactive';
      ondataavailable: (event: { data: Blob }) => void;
      onstop: () => void;
      stream: unknown;
      constructor(stream: unknown) {
        this.stream = stream;
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        queueMicrotask(() => {
          this.ondataavailable({ data: new Blob(['audio']) });
          this.onstop();
        });
      }
    },
    setTimeout: (fn, ms) => {
      assert.equal(ms, 30000);
      expire = fn;
      return 1;
    },
    clearTimeout: () => {},
  };
  runInNewContext(script, context);
  const rec = context.rec;
  rec.panel.isConnected = true;
  const [record, listen, status, compare] = rec.panel.children;
  return {
    rec,
    record,
    listen,
    status,
    compare,
    grant: () => grant({ getTracks: () => [{ stop: () => stops++ }] }),
    deny: (error = new Error('denied')) => deny(error),
    expire: () => expire(),
    counts: () => ({ grants, stops, revoked, played }),
  };
}

test('Shadowing records only on a trusted action, stops at 30s and releases local playback on exit', async () => {
  const voice = voiceFixture();
  await voice.record.listeners.click({ isTrusted: false });
  assert.equal(voice.counts().grants, 0);
  const pending = voice.record.listeners.click({ isTrusted: true });
  voice.grant();
  await pending;
  assert.equal(voice.record['aria-pressed'], 'true');
  voice.expire();
  await Promise.resolve();
  assert.equal(voice.listen.hidden, false);
  voice.listen.listeners.click();
  voice.rec.reset();
  assert.deepEqual(voice.counts(), { grants: 1, stops: 1, revoked: 1, played: 1 });
  assert.equal(voice.listen.hidden, true);
});

test('Shadowing discards late permission grants, cancels pending audio and offers typed comparison after denial', async () => {
  const voice = voiceFixture();
  const pending = voice.record.listeners.click({ isTrusted: true });
  voice.rec.reset();
  voice.grant();
  await pending;
  assert.equal(voice.counts().stops, 1);
  assert.equal(voice.record['aria-pressed'], 'false');
  const denied = voice.record.listeners.click({ isTrusted: true });
  voice.deny();
  await denied;
  assert.match(voice.status.textContent, /microphone access/);
  assert.equal(voice.compare.hidden, false);
  const allowed = voice.record.listeners.click({ isTrusted: true });
  voice.grant();
  await allowed;
  voice.rec.interrupt();
  voice.rec.reset();
  await Promise.resolve();
  assert.equal(voice.counts().stops, 2);
  assert.equal(voice.listen.hidden, true);
});

function practiceFixture(mode: 'dictation' | 'shadowing', source = 'First phrase') {
  const fixture = startCaptionFixture(source, { autoPauseSubtitle: false });
  const { host, video } = fixture;
  const [, , hud, drawer] = host.shadowRoot.children;
  video.play = () => {
    video.paused = false;
  };
  video.pause = () => {
    video.paused = true;
  };
  const open = () => hud.children[mode === 'dictation' ? 8 : 7].listeners.click();
  const at = (time: number) => {
    video.currentTime = time;
    video.listeners.timeupdate();
  };
  const find = (name: string): any => {
    function child(e: any): any {
      return e.classList?.contains(name) ? e : e.children?.map(child).find(Boolean);
    }
    return child(drawer);
  };
  return { ...fixture, hud, drawer, open, find, at };
}
test('a visible YouTube playback error keeps practice paused until the learner can replay', () => {
  const { video, open, find } = practiceFixture('dictation');
  let blocked = true;
  video.closest = () => ({ querySelector: () => ({ getClientRects: () => (blocked ? [{}] : []) }) });
  open();
  assert.equal(video.paused, true);
  assert.equal(find('turn-status')['data-phase'], 'paused');
  blocked = false;
  find('practice-replay').listeners.click();
  assert.equal(video.paused, false);
  assert.equal(find('turn-status')['data-phase'], 'sample');
});

for (const mode of ['dictation', 'shadowing'] as const) {
  test(mode + ' waits on a rolling boundary and blocks unintended resume until replay', () => {
    const { open, video, setCaption, find } = practiceFixture(mode);
    open();
    setCaption('First phrase continues', 12.7);
    assert.equal(video.paused, false);
    setCaption('Second phrase', 14);
    assert.equal(video.paused, true);
    video.play();
    video.listeners.play();
    assert.equal(video.paused, true);
    find(mode === 'dictation' ? 'practice-replay' : 'model-play').listeners.click();
    assert.equal(video.paused, false);
    setCaption('First phrase', 12.1);
    setCaption('', 14);
    assert.equal(video.paused, true);
  });
  test(mode + ' stops at a measured gap even when an old line never renders again', () => {
    const { video, setCaption, hud, at, drawer } = practiceFixture(mode);
    setCaption('', 14.25);
    setCaption('Much later', 22);
    hud.children[9].listeners.click();
    drawer.children[2].children[1].children[mode === 'dictation' ? 1 : 2].listeners.click();
    setCaption('', 12.05);
    at(14.15);
    assert.equal(video.paused, false);
    at(14.27);
    assert.equal(video.paused, true);
    assert.ok(video.currentTime <= 14.27);
  });
  test(mode + ' bounds stale caption playback and allows more audio without leaving the exercise', () => {
    const { video, find, open, at } = practiceFixture(mode);
    open();
    at(18.2);
    assert.equal(video.paused, true);
    assert.equal(find('listen-more').hidden, false);
    find('listen-more').listeners.click();
    assert.equal(video.paused, false);
    at(23.4);
    assert.equal(video.paused, true);
  });
}
test('continuous dictation waits for a new line after a gap without recycling an older one', () => {
  const { video, setCaption, find, open } = practiceFixture('dictation', 'An earlier line');
  setCaption('Current phrase', 16);
  open();
  const input = find('practice-input');
  const enter = { key: 'Enter', preventDefault() {} };
  input.value = 'Current phrase';
  input.listeners.keydown({ ...enter, ctrlKey: true, shiftKey: true });
  assert.equal(video.playbackRate, 0.75);
  setCaption('', 18);
  assert.equal(video.playbackRate, 1);
  input.listeners.keydown(enter);
  input.listeners.keydown(enter);
  assert.equal(video.paused, false);
  assert.ok(video.currentTime >= 18);
  setCaption('Here it is', 19);
  assert.equal(find('practice-input').value, '');
  setCaption('The next', 21);
  assert.equal(video.paused, true);
  assert.match(find('dictation-prompt').textContent, /3 words/);
});
test('a missing next caption stops the search and preserves the attempt on skip', () => {
  const { video, setCaption, find, open, at } = practiceFixture('dictation');
  open();
  const input = find('practice-input');
  input.value = 'First';
  input.listeners.input();
  setCaption('', 13);
  assert.ok(find('practice-skip'));
  find('practice-skip').listeners.click();
  at(21.1);
  assert.equal(video.paused, true);
  assert.equal(input.value, 'First');
  assert.match(find('turn-status').textContent, /no new line/i);
  find('practice-replay').listeners.click();
  assert.equal(video.currentTime, 12);
});
test('shadowing can advance from the keyboard without a microphone or a grade', () => {
  const { video, setCaption, find, open } = practiceFixture('shadowing');
  open();
  setCaption('Your second sentence', 15);
  assert.ok(find('voice-next'));
  assert.equal(find('voice-next').hidden, false);
  find('voice-next').listeners.click();
  assert.equal(video.currentTime, 15);
  assert.equal(video.paused, false);
  assert.equal(find('cue-orig').textContent, 'Your second sentence');
  assert.equal(find('practice-result').textContent, '');
  assert.equal(find('voice-auto')['aria-pressed'], 'false');
});

test('selecting a mode before the first line supports cancellation and builds the rolling prompt until typing starts', () => {
  const { find, hud, video, setCaption } = practiceFixture('dictation', '');
  hud.children[9].listeners.click();
  find('mode-write').listeners.click();
  assert.equal(video.paused, false);
  find('mode-write').listeners.click();
  video.play();
  video.listeners.play();
  assert.equal(video.paused, false);
  find('mode-write').listeners.click();
  setCaption('First', 14);
  setCaption('First phrase', 14.6);
  const input = find('practice-input');
  assert.match(find('dictation-prompt').textContent, /2 words/);
  input.value = 'Fir';
  input.listeners.input();
  setCaption('First phrase again', 15);
  assert.equal(input.value, 'Fir');
  assert.match(find('dictation-prompt').textContent, /2 words/);
  setCaption('', 16);
  assert.equal(video.paused, true);
  find('mode-speak').listeners.click();
  assert.equal(find('cue-orig').textContent, 'First phrase');
  find('mode-watch').listeners.click();
  assert.equal(video.paused, false);
  assert.ok(find('history-list'));
});

test('finishing the final line keeps the ended video stopped instead of restarting it', () => {
  const { find, open, video } = practiceFixture('shadowing');
  open();
  video.currentTime = 16;
  video.ended = true;
  video.listeners.ended();
  assert.match(find('voice-next').textContent, /Finish/);
  find('voice-next').listeners.click();
  assert.equal(video.paused, true);
  assert.equal(video.currentTime, 16);
});

test('hands-free shadowing waits for the learner, advances once and cancels on exit', () => {
  const { find, open, video, setCaption, documentListeners, clock } = practiceFixture('shadowing');
  open();
  find('voice-auto').listeners.click();
  setCaption('Second phrase', 15);
  assert.equal(video.paused, true);
  assert.ok(clock().ms >= 3000);
  clock().callback();
  assert.equal(find('cue-orig').textContent, 'Second phrase');
  assert.equal(video.paused, false);
  setCaption('Third phrase', 17);
  assert.equal(video.paused, true);
  const late = clock().callback;
  documentListeners['yt-navigate-start']();
  assert.equal(clock().ms, 0);
  late();
  assert.equal(video.paused, true);
});

test('a first-line timeout releases normal playback and a subsequent attempt can start again', () => {
  const { hud, find, at, video, setCaption } = practiceFixture('dictation', '');
  hud.children[9].listeners.click();
  find('mode-write').listeners.click();
  at(20.1);
  assert.equal(video.paused, true);
  video.play();
  video.listeners.play();
  assert.equal(video.paused, false);
  setCaption('Finally here', 21);
  assert.ok(find('history-list'));
  find('mode-speak').listeners.click();
  assert.equal(find('cue-orig').textContent, 'Finally here');
});

test('manual scrolling through the video does not teach a stale end to a retained line', () => {
  const { open, video, setCaption, find, at } = practiceFixture('dictation');
  open();
  video.seeking = true;
  video.listeners.seeking();
  setCaption('', 220);
  video.seeking = false;
  video.listeners.seeked();
  assert.equal(video.paused, true);
  find('practice-replay').listeners.click();
  at(18.15);
  assert.equal(video.paused, true);
});

test('hands-free stops immediately when a learner opens text comparison', () => {
  const { open, video, setCaption, find, clock } = practiceFixture('shadowing');
  open();
  find('voice-auto').listeners.click();
  setCaption('Next phrase', 15);
  const late = clock().callback;
  find('voice-text').listeners.click();
  assert.equal(clock().ms, 0);
  late();
  assert.equal(video.paused, true);
  assert.equal(find('voice-auto')['aria-pressed'], 'false');
});

function nativeMenuFixture(labels: string[], selected: string, delayed = true) {
  const base = captionRecoveryFixture();
  const { player, cc, hud, advance } = base;
  const gear = player.querySelector('.ytp-settings-button');
  const query = player.querySelector.bind(player);
  const all = player.querySelectorAll.bind(player);
  const clicks: string[] = [];
  let menu = 'closed';
  const item = (label: string, role = 'menuitemradio') => {
    const row = new Element('div');
    row.setAttribute('role', role);
    row.setAttribute('aria-checked', String(label === selected));
    row.isConnected = true;
    row.querySelector = (s: string) => (s === '.ytp-menuitem-label' ? { textContent: label } : null);
    row.click = () => {
      clicks.push(label);
      menu = role === 'menuitem' ? 'tracks' : 'home';
      cc.setAttribute('aria-pressed', 'true');
    };
    return row;
  };
  const home = [item('Âm thanh', 'menuitem'), item('Phụ đề', 'menuitem')];
  const tracks = labels.map((label) => item(label));
  gear.setAttribute('aria-expanded', 'false');
  gear.click = () => {
    menu = menu === 'closed' ? 'home' : 'closed';
    gear.setAttribute('aria-expanded', String(menu !== 'closed'));
    player.classList.toggle('ytp-settings-shown', menu !== 'closed');
  };
  const panel = new Element();
  panel.querySelectorAll = () => (menu === 'home' ? home : menu === 'tracks' ? tracks : []);
  player.querySelector = (s: string) => (s === '.ytp-settings-menu' ? panel : query(s));
  player.querySelectorAll = (s: string) => (s.includes('.ytp-menuitem') ? panel.querySelectorAll() : all(s));
  if (delayed) advance(9);
  hud.children[9].listeners.click();
  return { ...base, gear, clicks, menu: () => menu, tracks };
}

test('caption recovery selects the learning language on a Vietnamese player instead of translated CC', async () => {
  const { clicks, menu, drawer, toggles, setCaption, box } = nativeMenuFixture(
    ['Tắt', 'Tiếng Anh >> Tiếng Việt', 'Tiếng Anh (được tạo tự động)', 'Tiếng Anh', 'Tiếng Việt', 'Dịch tự động'],
    'Tiếng Việt',
  );
  await drawer.children[4].listeners.click();
  assert.deepEqual(clicks, ['Phụ đề', 'Tiếng Anh']);
  assert.equal(menu(), 'closed');
  assert.deepEqual(toggles, []);
  setCaption('First original', 22);
  assert.equal(box.children[0].textContent, 'First original');
  setCaption('Second original', 24);
  assert.equal(box.children[0].textContent, 'Second original');
});

test('manual retry of an empty English track chooses the available English automatic track', async () => {
  const { clicks, drawer, advance, menu } = nativeMenuFixture(
    ['Off', 'English', 'English (auto-generated)', 'Auto-translate'],
    'English',
  );
  advance(10);
  assert.deepEqual(clicks, []);
  await drawer.children[4].listeners.click();
  assert.deepEqual(clicks, ['Phụ đề', 'English (auto-generated)']);
  assert.equal(menu(), 'closed');
});

test('unavailable source language leaves the native chooser open and never clicks a translation', async () => {
  const { clicks, menu, drawer, toggles } = nativeMenuFixture(
    ['Tắt', 'Tiếng Việt', 'Tiếng Việt >> Tiếng Anh', 'Dịch tự động'],
    'Tiếng Việt',
  );
  await drawer.children[4].listeners.click();
  assert.deepEqual(clicks, ['Phụ đề']);
  assert.equal(menu(), 'tracks');
  assert.deepEqual(toggles, []);
});

test('caption repair cancels a pending track change on navigation and ignores a second click', async () => {
  const { clicks, drawer, location, toggles } = nativeMenuFixture(['Off', 'English', 'Vietnamese'], 'Vietnamese');
  const retry = drawer.children[4];
  const pending = retry.listeners.click();
  retry.listeners.click();
  location.href = 'https://www.youtube.com/watch?v=zyxwvutsrqp';
  await pending;
  assert.ok(!clicks.includes('English'));
  assert.deepEqual(toggles, []);
});

test('delayed native CC off transition completes one retry without toggling a new player', async () => {
  const { advance, cc, clock, tip, toggles } = captionRecoveryFixture();
  advance(9);
  cc.click = () => toggles.push(cc.getAttribute('aria-pressed') === 'true' ? 'disable' : 'enable');
  const pending = tip.listeners.click();
  assert.deepEqual(toggles, ['disable']);
  cc.setAttribute('aria-pressed', 'false');
  clock().callback();
  await pending;
  assert.deepEqual(toggles, ['disable', 'enable']);
});

test('caption replay bridges missing native text only within a measured interval, respecting CC off', () => {
  const { setCaption, video, cc, box, messages, documentListeners } = captionRecoveryFixture();
  setCaption('Observed earlier', 14);
  setCaption('', 17);
  video.listeners.seeking();
  setCaption('', 15);
  assert.equal(box.classList.contains('off'), false);
  assert.equal(box.children[0].textContent, 'Observed earlier');
  assert.equal(messages.filter((m) => m.type === 'translate-caption').length, 1);
  setCaption('', 17);
  assert.equal(box.classList.contains('off'), true);
  cc.setAttribute('aria-pressed', 'false');
  video.listeners.seeking();
  setCaption('', 15);
  assert.equal(box.classList.contains('off'), true);
  documentListeners['yt-navigate-start']();
  documentListeners['yt-navigate-finish']();
  cc.setAttribute('aria-pressed', 'true');
  setCaption('', 15);
  assert.equal(box.classList.contains('off'), true);
});

test('a live caption replaces replay text immediately and keeps its own timestamp', () => {
  const { setCaption, video, box, messages, hud } = captionRecoveryFixture();
  setCaption('Earlier English', 15);
  setCaption('', 19);
  video.listeners.seeking();
  setCaption('', 16);
  assert.equal(box.classList.contains('off'), false);
  setCaption('Corrected line', 16.2);
  assert.equal(box.children[0].textContent, 'Corrected line');
  hud.children[10].listeners.click();
  assert.equal(messages.at(-1).timestampMs, 16200);
});

function panelFixture(lines: string[][], fixture = captionRecoveryFixture()) {
  const { player, hud, drawer } = fixture;
  const watch = new Element('ytd-watch-flexy');
  watch.setAttribute('video-id', 'abcdefghijk');
  player.closest = (selector: string) => (selector === 'ytd-watch-flexy' ? watch : null);
  const panel = new Element('ytd-engagement-panel-section-list-renderer');
  panel.setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
  panel.querySelectorAll = (selector: string) =>
    selector.includes('transcript-segment')
      ? lines.map(([time, source]) => {
          const row = new Element();
          row.querySelector = (selector: string) => ({ textContent: selector.includes('Timestamp') ? time : source });
          return row;
        })
      : [];
  panel.querySelector = () => null;
  watch.querySelectorAll = (selector: string) => (selector.includes('ytd-engagement-panel') ? [panel] : []);
  watch.querySelector = () => null;
  if (!drawer.children.length) hud.children[9].listeners.click();
  const load = () => drawer.children[0].children.find((node) => node.classList.contains('use-transcript'));
  return { ...fixture, watch, panel, load };
}

test('manual CC with no speech offers trusted transcript recovery and yields to late native lines', async () => {
  const { host, hud, cc, advance, player, messages, box, setCaption, toggles } = panelFixture([
    ['0:18', 'Speech recovered'],
    ['0:40', 'Following line'],
  ]);
  hud.children[9].listeners.click();
  cc.className = 'ytp-subtitles-button';
  player.listeners.click({ isTrusted: true, target: { closest: () => cc } });
  const offer = host.shadowRoot.children.find((node) => node.classList.contains('recover-transcript'));
  advance(7);
  assert.equal(offer.hidden, true);
  advance(1);
  assert.equal(offer.hidden, false);
  assert.match(offer.textContent, /Dùng bản chép lời/);
  const activate = (isTrusted: boolean) => offer.listeners.click({ isTrusted, stopPropagation() {} });
  activate(false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(messages.length, 0);
  setCaption('Late native speech', 21);
  assert.equal(offer.hidden, true);
  setCaption('', 22);
  advance(19);
  assert.equal(offer.hidden, true);
  advance(1);
  assert.equal(offer.hidden, false);
  activate(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(offer.hidden, true);
  assert.equal(box.children[0].textContent, 'Following line');
  assert.deepEqual(toggles, []);
});

test('an explicit YouTube transcript follows playback, seeks and repeated lines, never bulk translates', async () => {
  const { box, load, video, messages, hud, documentListeners, location } = panelFixture([
    ['0:00', 'First'],
    ['0:10', 'Same'],
    ['0:16', 'Same'],
    ['0:19', 'Last'],
  ]);
  assert.equal(messages.length, 0);
  assert.ok(load());
  await load().listeners.click({ isTrusted: true });
  assert.equal(box.children[0].textContent, 'Same');
  assert.equal(messages.filter((m) => m.type === 'translate-caption').length, 1);
  video.currentTime = 17;
  video.listeners.timeupdate();
  hud.children[10].listeners.click();
  assert.equal(messages.at(-1).timestampMs, 16000);
  video.currentTime = 3;
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'First');
  assert.equal(box.children[0].getAttribute('data-ink'), 'mint');
  assert.equal(box.children[0].children[0].style['--read'], '30%');
  documentListeners['yt-navigate-start']();
  assert.equal(box.children[0].textContent, '');
  assert.equal(box.children[1].textContent, '');
  location.href = 'https://www.youtube.com/watch?v=zyxwvutsrqp';
  documentListeners['yt-navigate-finish']();
  assert.equal(box.classList.contains('off'), true);
});
test('transcript opt-in refuses scripted clicks, hidden rows, stale watch trees and ad playback', async () => {
  const { load, watch, player, messages } = panelFixture([['0:00', 'Old language']]);
  assert.ok(load());
  await load().listeners.click({ isTrusted: false });
  watch.setAttribute('video-id', 'zyxwvutsrqp');
  await load().listeners.click({ isTrusted: true });
  watch.setAttribute('video-id', 'abcdefghijk');
  player.classList.add('ad-showing');
  await load().listeners.click({ isTrusted: true });
  assert.equal(messages.length, 0);
});

test('transcript recovery rejects a localized translation and a filtered panel without sending text', async () => {
  const { load, drawer, panel, messages } = panelFixture([
    ['0:00', 'Khi còn học đại học, tôi học hành chính quốc gia, có nghĩa là tôi phải viết rất nhiều tiểu luận.'],
  ]);
  await load().listeners.click({ isTrusted: true });
  assert.match(drawer.children[3].textContent, /không phải tiếng Anh/);
  panel.querySelector = () => ({ value: 'example' });
  await load().listeners.click({ isTrusted: true });
  assert.match(drawer.children[3].textContent, /Xóa từ tìm kiếm/);
  assert.equal(messages.length, 0);
});

test('mixed timestamps, gaps and hidden transcript rows cannot leak into the lesson', async () => {
  const { load, video, box, panel, messages } = panelFixture([
    ['00:60', 'Bad time'],
    ['00:10', 'Part A'],
    ['00:10', 'Part B'],
    ['00:11', 'Hidden'],
    ['1:00:00', 'Last'],
  ]);
  const rows = panel.querySelectorAll('transcript-segment');
  rows[3].hidden = true;
  panel.querySelectorAll = () => rows;
  await load().listeners.click({ isTrusted: true });
  assert.equal(box.children[0].textContent, 'Part A Part B');
  video.currentTime = 45;
  video.listeners.timeupdate();
  assert.equal(box.classList.contains('off'), true);
  video.currentTime = 3601;
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'Last');
  assert.equal(messages.filter((m) => m.type === 'translate-caption').length, 2);
});

test('returning to native CC excludes transcript rows from the seek cache', async () => {
  const { load, video, box, setCaption } = panelFixture([
    ['00:10', 'Temporary'],
    ['00:18', 'Future'],
  ]);
  await load().listeners.click({ isTrusted: true });
  assert.equal(box.children[0].textContent, 'Temporary');
  await load().listeners.click({ isTrusted: true });
  video.listeners.seeking();
  setCaption('', 13);
  assert.ok(box.classList.contains('off'));
  setCaption('Native again', 14);
  assert.equal(box.children[0].textContent, 'Native again');
});

test('YouTube seeking exits a caption loop but its own rewind keeps looping', async () => {
  const { load, video, box, hud, documentListeners } = panelFixture([
    ['0:10', 'Current'],
    ['0:18', 'Next'],
    ['1:17', 'Later'],
    ['1:25', 'Last'],
  ]);
  await load().listeners.click({ isTrusted: true });
  documentListeners.keydown({ key: 'r', target: null });
  for (let pass = 0; pass < 2; pass++) {
    video.currentTime = 18;
    video.listeners.timeupdate();
    assert.equal(video.currentTime, 10);
    video.listeners.seeking();
    video.listeners.seeked();
  }
  video.currentTime = 80;
  video.seeking = true;
  video.listeners.seeking();
  assert.equal(video.currentTime, 80);
  assert.equal(box.children[0].textContent, 'Later');
  assert.equal(hud.children[6].getAttribute('aria-pressed'), 'false');
  video.seeking = false;
  video.listeners.seeked();
  video.currentTime = 85;
  video.listeners.timeupdate();
  assert.equal(box.children[0].textContent, 'Last');
});

test('YouTube auto-pause skips seeks to a line or gap and still stops at the next natural boundary', async () => {
  const { load, video, box, documentListeners } = panelFixture([
    ['0:10', 'Current'],
    ['0:18', 'Next'],
    ['1:17', 'Later'],
    ['1:25', 'Last'],
  ]);
  await load().listeners.click({ isTrusted: true });
  documentListeners.keydown({ key: 'q', target: null });
  const pauses: number[] = [];
  video.pause = () => pauses.push(video.currentTime);
  for (const time of [80, 60, 79]) {
    video.currentTime = time;
    video.listeners.seeking();
    video.listeners.seeked();
  }
  assert.equal(box.children[0].textContent, 'Later');
  assert.deepEqual(pauses, []);
  video.currentTime = 85;
  video.listeners.timeupdate();
  assert.deepEqual(pauses, [85]);
});

test('transcript navigation follows adjacent timestamps even after a seek past unseen segments', async () => {
  const { load, video, hud, box } = panelFixture([
    ['0:03', 'Intro'],
    ['0:11', 'Current'],
    ['0:18', 'Unseen'],
    ['1:20', 'Later'],
  ]);
  await load().listeners.click({ isTrusted: true });
  video.currentTime = 81;
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'Later');
  hud.children[0].listeners.click();
  assert.equal(video.currentTime, 18);
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'Unseen');
  video.currentTime = 4;
  video.listeners.seeked();
  hud.children[2].listeners.click();
  assert.equal(video.currentTime, 11);
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'Current');
});

function automaticFixture(
  labels = ['Tắt', 'Tiếng Anh', 'Tiếng Anh (được tạo tự động)', 'Tiếng Việt'],
  current = 'Tiếng Việt',
) {
  const native = nativeMenuFixture(labels, current, false);
  const fixture = panelFixture(
    [
      ['0:00', 'First'],
      ['0:10', 'Recovered'],
      ['0:18', 'Unseen'],
    ],
    native,
  );
  const { video, clock, hud } = fixture;
  hud.children[9].listeners.click();
  function start() {
    video.readyState = 4;
    video.listeners.loadedmetadata();
  }
  async function tick(delay: number) {
    assert.equal(clock().ms, delay);
    clock().callback();
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { ...fixture, ...native, start, tick };
}

test('automatic CC selects the direct source once, ignoring translated text and cancelling fallback on live speech', async () => {
  const { start, tick, clicks, menu, setCaption, box, messages, video, clock } = automaticFixture();
  start();
  setCaption('Wrong translation', 12);
  assert.equal(messages.length, 0);
  await tick(550);
  assert.deepEqual(clicks, ['Phụ đề', 'Tiếng Anh']);
  assert.equal(menu(), 'closed');
  assert.equal(messages.length, 0);
  setCaption('Live speech', 13);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(box.children[0].textContent, 'Live speech');
  for (let i = 0; i < 12; i++) video.listeners.timeupdate();
  assert.equal(clock().ms, 0);
  assert.equal(messages.length, 1);
  assert.equal(clicks.length, 2);
});

test('without opening Learn, empty CC tries generated speech then the current video transcript only once', async () => {
  const { start, tick, clicks, box, video, drawer, messages, clock } = automaticFixture();
  start();
  await tick(550);
  await tick(2400);
  assert.deepEqual(clicks, ['Phụ đề', 'Tiếng Anh', 'Phụ đề', 'Tiếng Anh (được tạo tự động)']);
  await tick(2000);
  assert.equal(drawer.children.length, 0);
  assert.equal(box.children[0].textContent, 'Recovered');
  assert.equal(messages.length, 1);
  video.currentTime = 19;
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'Unseen');
  assert.equal(clock().ms, 0);
  assert.equal(clicks.length, 4);
});

test('automatic selection skips translated-only CC, closes its own menu and never overwrites a manual return to CC', async () => {
  const { start, tick, clicks, menu, box, hud, load, setCaption, clock } = automaticFixture([
    'Tắt',
    'Tiếng Việt',
    'Tiếng Việt >> Tiếng Anh',
    'Dịch tự động',
  ]);
  start();
  await tick(550);
  assert.deepEqual(clicks, ['Phụ đề']);
  assert.equal(menu(), 'closed');
  assert.equal(box.children[0].textContent, 'Recovered');
  hud.children[9].listeners.click();
  await load().listeners.click({ isTrusted: true });
  setCaption('', 12);
  assert.equal(box.classList.contains('off'), true);
  assert.equal(clock().ms, 0);
});

test('automated lookup is cancelled on manual CC, navigation, ads and disabled preferences', async () => {
  for (const cause of ['cc', 'navigate', 'ad', 'disabled']) {
    const { start, tick, clicks, player, cc, documentListeners, storageListener, messages, clock, video } =
      automaticFixture();
    start();
    await tick(550);
    if (cause === 'cc') {
      cc.className = 'ytp-subtitles-button';
      player.listeners.click({ isTrusted: true, target: { closest: () => cc } });
    }
    if (cause === 'navigate') documentListeners['yt-navigate-start']();
    if (cause === 'ad') {
      player.classList.add('ad-showing');
      video.listeners.seeked();
    }
    if (cause === 'disabled') storageListener({ enabled: { newValue: false } }, 'sync');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(clock().ms, 0, cause);
    assert.deepEqual(clicks, ['Phụ đề', 'Tiếng Anh']);
    assert.equal(messages.length, 0);
  }
});

test('automatic recovery checks the language even when the player defaults to translated captions', async () => {
  const { start, tick, box, panel, messages, load, hud, clock, video } = automaticFixture([
    'Tắt',
    'Tiếng Việt',
    'Tiếng Việt >> Tiếng Anh',
  ]);
  const translated = new Element();
  translated.querySelector = (s: string) => ({
    textContent: s.includes('Timestamp')
      ? '0:10'
      : 'Khi còn học đại học, tôi học hành chính quốc gia, có nghĩa là tôi phải viết rất nhiều tiểu luận.',
  });
  panel.querySelectorAll = () => [translated];
  start();
  await tick(550);
  for (let i = 0; i < 8; i++) video.listeners.timeupdate();
  assert.equal(clock().ms, 0);
  assert.equal(box.classList.contains('off'), true);
  assert.equal(messages.length, 0);
  hud.children[9].listeners.click();
  assert.equal(load().getAttribute('aria-pressed'), 'false');
});

test('automatic recovery resumes after an ad and a buffered seek updates before seeked', async () => {
  const { start, tick, player, clock, video, box } = automaticFixture(['Off', 'English'], 'English');
  player.classList.add('ad-showing');
  start();
  assert.equal(clock().ms, 0);
  player.classList.remove('ad-showing');
  video.listeners.timeupdate();
  await tick(550);
  await tick(2400);
  assert.equal(box.children[0].textContent, 'Recovered');
  video.seeking = true;
  video.currentTime = 19;
  video.listeners.seeking();
  assert.equal(box.children[0].textContent, 'Unseen');
});

test('automatic recovery leaves another visible YouTube panel untouched and accepts a late original line', async () => {
  const { start, tick, watch, box, clock, setCaption } = automaticFixture(['Off', 'English'], 'English');
  const openPanel = new Element();
  let expanded = false;
  const expand = new Element();
  expand.click = () => {
    expanded = true;
  };
  watch.querySelectorAll = () => [];
  watch.querySelector = (s: string) => (s.includes('ENGAGEMENT_PANEL_VISIBILITY_EXPANDED') ? openPanel : expand);
  start();
  await tick(550);
  await tick(2400);
  assert.equal(clock().ms, 0);
  assert.equal(expanded, false);
  setCaption('Late original', 14);
  assert.equal(box.children[0].textContent, 'Late original');
});

test('scrubbing outside a practice sample pauses without moving its replay point or draft', () => {
  const { open, video, find, setCaption, at } = practiceFixture('dictation');
  setCaption('Far into a course', 9000);
  open();
  const input = find('practice-input');
  input.value = 'Far';
  input.listeners.input();
  video.currentTime = 10;
  video.listeners.seeking();
  assert.equal(video.paused, true);
  setCaption('', 10);
  find('practice-replay').listeners.click();
  assert.equal(video.currentTime, 9000);
  video.listeners.seeking();
  video.listeners.seeked();
  assert.equal(video.paused, false);
  assert.equal(input.value, 'Far');
  at(9006.1);
  assert.equal(video.paused, true);
});

test('scrubbing cancels the next-line search and an automatic speaking turn', () => {
  const { open, video, find, setCaption, clock } = practiceFixture('shadowing');
  open();
  find('voice-auto').listeners.click();
  setCaption('Another phrase', 15);
  const late = clock().callback;
  video.currentTime = 2;
  video.listeners.seeking();
  assert.equal(clock().ms, 0);
  late();
  assert.equal(find('voice-auto')['aria-pressed'], 'false');
  assert.equal(video.paused, true);
  assert.equal(find('cue-orig').textContent, 'First phrase');
  find('voice-next').listeners.click();
  setCaption('', 18);
  find('voice-next').listeners.click();
  video.listeners.seeking();
  assert.equal(video.paused, false);
  video.currentTime = 1;
  video.listeners.seeking();
  assert.equal(video.paused, true);
  setCaption('Unrelated', 20);
  assert.equal(find('cue-orig').textContent, 'Another phrase');
});

test('Shadowing cancellation discards pending permission and an active recording', async () => {
  const voice = voiceFixture();
  const cancel = voice.rec.panel.children.find((child) => child.classList.contains('voice-cancel'));
  assert.equal(cancel.hidden, true);
  const pending = voice.record.listeners.click({ isTrusted: true });
  assert.equal(cancel.hidden, false);
  await voice.record.listeners.click({ isTrusted: true });
  assert.equal(voice.counts().grants, 1);
  cancel.listeners.click();
  voice.grant();
  await pending;
  assert.equal(voice.counts().stops, 1);
  assert.equal(voice.record.disabled, false);
  const second = voice.record.listeners.click({ isTrusted: true });
  voice.grant();
  await second;
  assert.equal(cancel.hidden, false);
  cancel.listeners.click();
  await Promise.resolve();
  assert.equal(voice.listen.hidden, true);
  assert.equal(cancel.hidden, true);
  assert.deepEqual(voice.counts(), { grants: 2, stops: 2, revoked: 0, played: 0 });
});

test('missing microphone offers text, and a late playback failure cannot replace the next listen', async () => {
  let reject: (reason: Error) => void;
  const voice = voiceFixture(() => new Promise<void>((_, failed) => (reject = failed)));
  const pending = voice.record.listeners.click({ isTrusted: true });
  voice.deny(Object.assign(new Error('no device'), { name: 'NotFoundError' }));
  await pending;
  assert.match(voice.status.textContent, /no microphone/i);
  assert.equal(voice.compare.hidden, false);
  const retry = voice.record.listeners.click({ isTrusted: true });
  voice.grant();
  await retry;
  voice.expire();
  await Promise.resolve();
  voice.listen.listeners.click();
  const stale = reject;
  voice.listen.listeners.click();
  voice.listen.listeners.click();
  stale(new Error('stop'));
  await Promise.resolve();
  assert.equal(voice.listen.textContent, 'Stop');
  reject(new Error('cannot play'));
  await Promise.resolve();
  assert.match(voice.status.textContent, /cannot play/i);
  voice.rec.reset();
  assert.equal(voice.counts().revoked, 1);
});

test('a retained line can be saved once without replaying it or leaving the current line', () => {
  const { hud, drawer, video, messages, setCaption, find } = practiceFixture('dictation');
  setCaption('A different line', 40);
  hud.children[9].listeners.click();
  assert.equal(find('use-transcript').hidden, true);
  const tools = hud.children.find((node) => node['data-control'] === 'tools');
  tools.listeners.click();
  assert.equal(find('use-transcript').hidden, false);
  tools.listeners.click();
  assert.equal(find('use-transcript').hidden, true);
  const list = find('history-list');
  const older = list.children[1];
  const control = older.children.find((element) => element.classList.contains('line-save'));
  control.listeners.click();
  control.listeners.click();
  const saves = messages.filter((message) => message.type === 'save-caption-sentence');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].timestampMs, 12000);
  assert.equal(video.currentTime, 40);
  assert.equal(control['aria-pressed'], 'true');
  assert.equal(drawer.classList.contains('off'), false);
  assert.equal(find('lesson-stats').hidden, true);
  find('find-line').listeners.click();
  assert.equal(find('lesson-stats').hidden, false);
  find('saved-lines').listeners.click();
  assert.deepEqual(
    list.children.filter((row) => !row.hidden),
    [older],
  );
  find('find-line').listeners.click();
  assert.equal(find('history-search').hidden, true);
  assert.equal(list.children.filter((row) => !row.hidden).length, 2);
});

test('leaving forward practice keeps the new position and restores the unfinished draft', () => {
  const { video, find, open, hud, setCaption } = practiceFixture('dictation');
  open();
  setCaption('A second line', 15);
  const input = find('practice-input');
  input.value = 'Still working';
  input.listeners.input();
  find('drawer-close').listeners.click();
  assert.equal(video.currentTime, 15);
  hud.children[9].listeners.click();
  find('history-list').children[1].children[1].listeners.click();
  assert.equal(find('practice-input').value, 'Still working');
});

test('Dictation marks the aligned word in context and ignores IME confirmation', () => {
  const { open, find, documentListeners, drawer } = practiceFixture('dictation');
  open();
  const input = find('practice-input');
  input.value = 'First phase';
  input.listeners.input();
  const enter = { key: 'Enter', preventDefault() {} };
  input.listeners.keydown({ ...enter, keyCode: 229 });
  input.listeners.keydown({ ...enter, altKey: true });
  documentListeners.keydown({ key: 'Escape', isComposing: true, target: drawer });
  assert.equal(find('practice-result').textContent, '');
  input.listeners.keydown(enter);
  const corrected = find('practice-result').children.find((node) => node.classList.contains('cue-orig'));
  assert.equal(corrected.textContent, 'First phrase');
  assert.equal(corrected.children.find((node) => node.tagName === 'MARK').textContent, 'phrase');
  assert.equal(input.value, 'First phase');
});

test('time updates within the same visible transcript segment skip player layout work', async () => {
  const { video, load, host, messages } = panelFixture([
    ['0:00', 'First'],
    ['0:10', 'Second'],
    ['0:16', 'Third'],
  ]);
  await load().listeners.click({ isTrusted: true });
  const player = host.parentElement;
  const measure = player.getBoundingClientRect.bind(player);
  let reads = 0;
  player.getBoundingClientRect = () => {
    reads++;
    return measure();
  };
  for (let i = 0; i < 15; i++) {
    video.currentTime = 12 + i / 4;
    video.listeners.timeupdate();
  }
  assert.equal(reads, 0);
  video.currentTime = 16;
  video.listeners.timeupdate();
  assert.ok(reads > 0);
  assert.equal(messages.at(-1).source, 'Third');
});

test('only playback warms nearby transcript translations without showing future lines or refetching at the boundary', async () => {
  const { box, load, video, messages } = panelFixture([
    ['0:10', 'Present'],
    ['0:15', 'Next'],
    ['0:50', 'Outside window'],
  ]);
  await load().listeners.click({ isTrusted: true });
  const translated = () => messages.filter((m) => m.type === 'translate-caption').map((m) => m.source);
  assert.deepEqual(translated(), ['Present']);
  video.paused = true;
  video.listeners.timeupdate();
  assert.deepEqual(translated(), ['Present']);
  video.paused = false;
  video.listeners.timeupdate();
  assert.deepEqual(translated(), ['Present', 'Next']);
  assert.equal(box.children[0].textContent, 'Present');
  video.currentTime = 16;
  video.listeners.timeupdate();
  assert.equal(box.children[0].textContent, 'Next');
  assert.deepEqual(translated(), ['Present', 'Next']);
});

test('Subtitles windows a long track, lets readers detach, search and follow, without translating the whole track', async () => {
  const lines = Array.from({ length: 10000 }, (_, i) => [
    new Date(i * 1000).toISOString().slice(11, 19),
    'Sentence ' + i,
  ]);
  const { video, load, drawer, messages } = panelFixture(lines);
  video.currentTime = 5000;
  await load().listeners.click({ isTrusted: true });
  const [header, search, list] = drawer.children;
  const bar = header.children[0];
  const footer = drawer.children.find((node: Element) => node.classList.contains('lesson-footer'));
  assert.equal(
    bar.children.find((node: Element) => node.classList.contains('lesson-caption')).children[1].textContent,
    '10000',
  );
  const follow = footer.children.find((node: Element) => node.classList.contains('follow-lines'));
  const active = () => list.children.find((row: Element) => row.children[0].getAttribute('aria-current') === 'true');
  assert.ok(header.textContent.includes('Phụ đề'));
  assert.ok(list.children.length < 30);
  assert.equal(active().getAttribute('aria-posinset'), '5001');
  assert.equal(active().getAttribute('aria-setsize'), '10000');
  const top = list.scrollTop;
  list.listeners.wheel();
  video.currentTime = 9999;
  video.listeners.seeked();
  assert.equal(list.scrollTop, top);
  assert.equal(follow.hidden, false);
  follow.listeners.click();
  assert.equal(active().getAttribute('aria-posinset'), '10000');
  assert.ok(list.scrollTop > top);
  bar.children.find((node: Element) => node.classList.contains('find-line')).listeners.click();
  search.value = 'Sentence 0';
  search.listeners.input();
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children[0].children[1].textContent, 'Sentence 0');
  list.children[0].children[0].listeners.click();
  assert.equal(video.currentTime, 0);
  assert.ok(messages.filter((m) => m.type === 'translate-caption').length < 20);
  assert.ok(!messages.some((m) => m.type === 'open-caption-studio'));
});

test('Subtitles opens the visible track on paused native CC and keeps uncovered live speech separate', async () => {
  const { start, tick, setCaption, box, video, drawer, hud } = automaticFixture();
  video.duration = 180;
  video.paused = true;
  start();
  await tick(550);
  setCaption('Native speech', 13);
  await new Promise((resolve) => setImmediate(resolve));
  hud.children[9].listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  const list = drawer.children[2];
  assert.ok(list.classList.contains('timeline'));
  assert.equal(list.children.length, 3);
  setCaption('Speech outside the transcript', 90);
  assert.equal(box.children[0].textContent, 'Speech outside the transcript');
  assert.equal(list.children.length, 3);
  assert.equal(list.children[2].children[0].children[1].textContent, 'Unseen');
  video.currentTime = 18;
  video.listeners.seeked();
  assert.equal(box.children[0].textContent, 'Unseen');
});

test('Dictation keeps a shared draft through dots, boxes, assisted scoring and retry', () => {
  const { open, find, storageListener, video } = practiceFixture('dictation', 'First phrase here.');
  open();
  const input = find('practice-input');
  input.value = 'First ';
  input.listeners.input();
  storageListener({ youtubeDictationBoxes: { newValue: true }, youtubeDictationStrict: { newValue: true } }, 'sync');
  const boxes = find('dictation-boxes');
  const [first, second, third] = boxes.children;
  assert.equal(input.hidden, true);
  assert.equal(first.value, 'First');
  assert.equal(second.value, '');
  assert.doesNotMatch(second['aria-label'], /phrase/);
  second.listeners.focus();
  find('practice-hint').listeners.click();
  assert.equal(second.placeholder, 'p…');
  find('practice-hint').listeners.click();
  assert.equal(second.placeholder, 'phrase');
  assert.equal(input.value, 'First ');
  second.value = 'retry';
  second.listeners.input({});
  second.listeners.keydown({ key: ' ', preventDefault() {} });
  assert.equal(second['aria-invalid'], 'true');
  second.value = 'phrase';
  second.listeners.input({});
  third.value = 'here';
  third.listeners.input({});
  assert.equal(input.value, 'First phrase here');
  const enter = { key: 'Enter', preventDefault() {} };
  third.listeners.keydown({ ...enter, isComposing: true });
  assert.equal(find('practice-result').textContent, '');
  third.listeners.keydown(enter);
  assert.match(find('practice-result').textContent, /Independent 2.*Assisted 1.*100%/);
  assert.equal(video.paused, true);
  find('practice-reveal').listeners.click();
  assert.equal(input.value, '');
  assert.ok(boxes.children.every((field) => !field.value));
  storageListener({ youtubeDictationBoxes: { newValue: false } }, 'sync');
  assert.equal(input.hidden, false);
  assert.equal(find('mask-remaining').textContent, '••••• •••••• ••••.');
});

test('A–B selection normalizes reversed lines, repeats the last boundary and yields to scrubbing', async () => {
  const { drawer, load, video } = panelFixture([
    ['0:00', 'One'],
    ['0:05', 'Two'],
    ['0:10', 'Three'],
    ['0:15', 'Four'],
  ]);
  await load().listeners.click({ isTrusted: true });
  const footer = drawer.children.find((node) => node.classList.contains('lesson-footer'));
  const loop = footer.children.find((node) => node.classList.contains('loop-ab'));
  loop.listeners.click();
  const play = (i: number) => drawer.children[2].children[i].children[0].listeners.click();
  play(2);
  play(1);
  assert.equal(video.currentTime, 5);
  assert.equal(loop['aria-pressed'], 'true');
  video.paused = false;
  video.currentTime = 15;
  video.listeners.timeupdate();
  assert.equal(video.currentTime, 5);
  video.currentTime = 17;
  video.listeners.seeking();
  assert.equal(loop['aria-pressed'], 'false');
  video.listeners.timeupdate();
  assert.equal(video.currentTime, 17);
});

test('dictation keeps digits masked and hides punctuation-adjacent answers during editing', () => {
  const { open, find } = practiceFixture('dictation', 'On January 1st, 2026.');
  open();
  assert.equal(find('mask-remaining').textContent, '•• ••••••• •••, ••••.');
  const input = find('practice-input');
  input.value = 'On January ';
  input.listeners.input();
  assert.equal(find('mask-remaining').textContent, '•••, ••••.');
});

test('shadowing hides the source on request, compares typed attempts and scopes progress to the same line', () => {
  const { open, find, video } = practiceFixture('shadowing', 'A long journey');
  open();
  const input = find('practice-input');
  find('voice-eye').listeners.click();
  assert.equal(find('speaking')['data-blind'], 'true');
  find('voice-eye').listeners.click();
  find('voice-text').listeners.click();
  const enter = { key: 'Enter', preventDefault() {} };
  input.value = 'A journey';
  input.listeners.keydown(enter);
  assert.match(find('spoken-result').textContent, /Text match/);
  assert.match(find('diff-missing').textContent, /long/);
  find('diff-missing').listeners.click();
  assert.equal(video.currentTime, 12);
  find('practice-reveal').listeners.click();
  input.value = 'A long journey';
  input.listeners.keydown(enter);
  assert.match(find('spoken-result').textContent, /100%.*vs last try/);
});

test('shadowing allows deleting a temporary recording while staying on the same sentence', async () => {
  const voice = voiceFixture();
  const pending = voice.record.listeners.click({ isTrusted: true });
  voice.grant();
  await pending;
  voice.expire();
  await Promise.resolve();
  assert.equal(voice.rec.preview.hidden, false);
  voice.rec.preview.children[2].listeners.click();
  assert.equal(voice.rec.preview.hidden, true);
  assert.equal(voice.rec.empty.hidden, false);
  assert.equal(voice.counts().revoked, 1);
});
