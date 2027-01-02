import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const samples = 300;
const warmup = 40;
const inputs = {
  passage:
    'We set off at dawn to catch the first light over the mountains. As the sun rose, the water slowly turned gold. Have you ever seen it? ',
  punctuation: '...?!,;: - !? () [ ] ',
  repeated: 'have have have have have ',
};
function benchmark(analyze: (text: string) => unknown) {
  const results = [];
  for (const [kind, seed] of Object.entries(inputs)) {
    for (const length of [100, 500, 2000]) {
      const text = seed.repeat(Math.ceil(length / seed.length)).slice(0, length);
      for (let i = 0; i < warmup; i++) analyze(text);
      const timings: number[] = [];
      for (let i = 0; i < samples; i++) {
        const start = performance.now();
        analyze(text);
        timings.push((performance.now() - start) * 1000);
      }
      timings.sort((a, b) => a - b);
      const percentile = (p: number) => Number(timings[Math.ceil(samples * p) - 1].toFixed(2));
      results.push({ kind, length, p50Us: percentile(0.5), p95Us: percentile(0.95) });
    }
  }
  return results;
}

const engine = process.argv[2];
if (engine === 'core' || engine === 'poc') {
  const before = process.memoryUsage().rss;
  const start = performance.now();
  const analyze =
    engine === 'poc'
      ? (await import('../src/index.ts')).analyzeGrammar
      : (await import('../../dictionary/src/analysis.ts')).analyzeSourceText;
  const initMs = Number((performance.now() - start).toFixed(3));
  const after = process.memoryUsage().rss;
  const results = benchmark(analyze);
  console.log(
    JSON.stringify({
      engine,
      initMs,
      rssBefore: before,
      rssAfterImport: after,
      rssAfterRun: process.memoryUsage().rss,
      results,
    }),
  );
} else {
  const engines = ['core', 'poc'].map((id) =>
    JSON.parse(execFileSync(process.execPath, [import.meta.filename, id], { encoding: 'utf8' })),
  );
  const jsonBytes = ['data', 'locales'].reduce((sum, dir) => {
    const base = resolve(import.meta.dirname, '..', dir);
    for (const name of readdirSync(base, { recursive: true, encoding: 'utf8' })) {
      if (name.endsWith('.json')) sum += statSync(resolve(base, name)).size;
    }
    return sum;
  }, 0);
  console.log(
    JSON.stringify(
      {
        runtime: process.version,
        bun: process.versions.bun,
        platform: process.platform,
        arch: process.arch,
        cpu: cpus()[0]?.model,
        warmup,
        samples,
        jsonBytes,
        engines,
      },
      null,
      2,
    ),
  );
}
