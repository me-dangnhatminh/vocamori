import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { lookupBilingual, resetLookupSession } from '../src/features/dictionary/client';
const query = {
  word: 'running',
  sourceLanguage: 'en',
  targetLanguage: 'vi',
  engine: 'google',
  owner: 'one',
  token: null,
};
const result = {
  ...query,
  senses: [{ lemma: 'run', group: 'v', text: 'chạy', sources: ['sqlite'] }],
  meanings: { v: ['chạy'] },
  partial: false,
  datasetVersion: 'one',
};
const fetcher = vi.fn();
const lookup = (signal = new AbortController().signal) => lookupBilingual(query, signal);
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_VOCAMORI_HYBRID', '1');
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => {
  resetLookupSession();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetcher.mockReset();
  vi.useRealTimers();
});
test('one waiter may cancel while the other completes and caches for five minutes', async () => {
  vi.useFakeTimers();
  fetcher.mockImplementation(() => Promise.resolve(Response.json(result)));
  const one = new AbortController();
  const first = lookup(one.signal);
  const second = lookup();
  one.abort();
  await expect(first).rejects.toThrow();
  expect((await second)?.translation).toBe('chạy');
  await lookup();
  expect(fetcher).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(300000);
  await lookup();
  expect(fetcher).toHaveBeenCalledTimes(2);
  resetLookupSession('two');
  await lookup();
  expect(fetcher).toHaveBeenCalledTimes(3);
});
test('legacy reply reuses entry, application errors and incomplete results are never cached', async () => {
  fetcher
    .mockResolvedValueOnce(Response.json({ entry: null }))
    .mockResolvedValueOnce(Response.json({ translation: 'legacy' }));
  expect((await lookup())?.translation).toBe('legacy');
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/dictionary', '/api/translate']);
  for (const status of [429, 503]) {
    fetcher.mockResolvedValueOnce(Response.json({}, { status }));
    await expect(lookup()).rejects.toThrow();
  }
  for (const patch of [{ partial: true }, { engine: 'mymemory', fallback: true }, { senses: [], meanings: {} }]) {
    fetcher.mockResolvedValueOnce(Response.json({ ...result, ...patch }));
    await lookup();
  }
  expect(fetcher).toHaveBeenCalledTimes(7);
});

function delayedFetch() {
  let resolve!: (value: Response) => void;
  const pending = new Promise<Response>((done) => {
    resolve = done;
  });
  // Simulate a transport that still delivers its response after cancellation.
  fetcher.mockReturnValueOnce(pending);
  return resolve;
}
const reply = (word: string, version: string, text: string) =>
  Response.json({
    ...result,
    word,
    datasetVersion: version,
    senses: [{ lemma: word, group: 'v', text, sources: ['sqlite'] }],
    meanings: { v: [text] },
  });
const request = (word: string, owner = 'one', signal = new AbortController().signal) =>
  lookupBilingual({ ...query, owner, word }, signal);

test('late account A reply cannot overwrite a result for account B after sign-out', async () => {
  const release = delayedFetch();
  const stale = request('run');
  resetLookupSession();
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
  fetcher.mockResolvedValueOnce(reply('run', 'one', 'chạy'));
  expect((await request('run', 'two'))?.translation).toBe('chạy');
  release(reply('run', 'one', 'vận hành'));
  await expect(stale).rejects.toThrow();
  expect((await request('run', 'two'))?.translation).toBe('chạy');
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('returning to providers evicts snapshot entries and leaves complete unversioned replies uncached', async () => {
  fetcher.mockResolvedValueOnce(reply('run', 'v1', 'cũ'));
  await request('run');
  fetcher.mockImplementation(async (_url, { body }) =>
    Response.json({
      ...result,
      word: JSON.parse(body).word,
      datasetVersion: null,
      engine: 'google',
      senses: [{ group: 'v', text: 'chạy', sources: ['google'] }],
    }),
  );
  expect(await request('walk')).toMatchObject({ version: null, partial: false });
  expect((await request('run'))?.translation).toBe('chạy');
  await request('run');
  expect(fetcher).toHaveBeenCalledTimes(4);
});

test('a deployment and rollback both evict stale cache entries and pending work', async () => {
  fetcher.mockResolvedValueOnce(reply('run', 'v1', 'cũ'));
  await request('run');
  for (const [version, previous] of [
    ['v2', 'v1'],
    ['v1', 'v2'],
  ]) {
    const release = delayedFetch();
    const stale = request('walk');
    const trigger = version === 'v2' ? 'light' : 'read';
    fetcher.mockResolvedValueOnce(reply(trigger, version, 'đèn'));
    expect((await request(trigger))?.version).toBe(version);
    release(reply('walk', previous, 'đi bộ'));
    await expect(stale).rejects.toThrow();
    fetcher.mockResolvedValueOnce(reply('run', version, 'chạy'));
    expect((await request('run'))?.version).toBe(version);
    await request('run');
  }
  expect(fetcher).toHaveBeenCalledTimes(7);
});

test('a burst of 40 listeners shares one call, cancelling 39 leaves one live subscriber', async () => {
  const release = delayedFetch();
  const controllers = Array.from({ length: 40 }, () => new AbortController());
  const all = Promise.allSettled(controllers.map((c) => request('run', 'one', c.signal)));
  controllers.slice(1).forEach((c) => c.abort());
  await Promise.resolve();
  expect(fetcher.mock.calls[0][1].signal.aborted).toBe(false);
  release(reply('run', 'v1', 'chạy'));
  const results = await all;
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(39);
  expect(results[0]).toMatchObject({ status: 'fulfilled', value: { translation: 'chạy' } });
  await request('run');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test('a full cache evicts the least recently read key and stays useful while offline', async () => {
  const words = Array.from(
    { length: 101 },
    (_, i) => 'term' + String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)),
  );
  for (const word of words.slice(0, 100)) {
    fetcher.mockResolvedValueOnce(reply(word, 'v1', 'từ'));
    await request(word);
  }
  await request(words[0]);
  fetcher.mockResolvedValueOnce(reply(words[100], 'v1', 'từ'));
  await request(words[100]);
  fetcher.mockRejectedValueOnce(new TypeError('offline'));
  expect((await request(words[0]))?.translation).toBe('từ');
  await expect(request(words[1])).rejects.toThrow('offline');
  fetcher.mockResolvedValueOnce(reply(words[1], 'v1', 'trở lại'));
  expect((await request(words[1]))?.translation).toBe('trở lại');
  expect(fetcher).toHaveBeenCalledTimes(103);
});
