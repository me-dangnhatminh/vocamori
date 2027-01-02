import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import { grammarBytes, inputs, lengths, repeatToLength, samples, warmup } from '../experiments/shared/benchmark.ts';

function benchmark(analyze: (text: string) => unknown) {
  const results = [];
  for (const [kind, seed] of Object.entries(inputs)) {
    for (const length of lengths) {
      const text = repeatToLength(seed, length);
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
        jsonBytes: grammarBytes(),
        engines,
      },
      null,
      2,
    ),
  );
}
