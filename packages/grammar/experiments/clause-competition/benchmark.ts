import { methods, variants, type Method as Variant } from './methods.ts';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { readdirSync, statSync } from 'node:fs';

const coldStarts = 10,
  warmup = 40,
  samples = 300;

async function serve(variant: Variant) {
  assert(variant === 'D' || variant === 'M' || variant === 'DM');
  const { prepare } = await import('../pattern/model.ts');
  const { analyze } = await import('./engine/index.ts');
  for await (const line of createInterface({ input: process.stdin })) {
    const input = JSON.parse(line);
    const result = analyze(prepare(input), variant);
    const { user, system } = process.cpuUsage();
    console.log(
      JSON.stringify({
        id: input.id,
        notes: result.notes,
        traces: input.trace ? result.choices : undefined,
        cpuUs: user + system,
        mainKiB: process.resourceUsage().maxRSS,
      }),
    );
  }
}

function launch(variant: Variant) {
  // Keep each original control isolated in its own worker.
  const script =
    variant === 'A' || variant === 'R'
      ? resolve(import.meta.dirname, '../contextual/benchmark.ts')
      : variant === 'L'
        ? resolve(import.meta.dirname, '../clause/benchmark.ts')
        : import.meta.filename;
  const worker = spawn(process.execPath, [script, variant], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
  const exited = new Promise((resolve) => worker.on('exit', resolve));
  let id = 0;
  async function measure(text: string, start = performance.now(), trace = false) {
    worker.stdin.write(JSON.stringify({ id: ++id, text, trace }) + '\n');
    const line = await lines.next();
    assert(!line.done, 'Benchmark worker exited before replying');
    const result = JSON.parse(line.value);
    assert(result.id === id && Array.isArray(result.notes));
    return { ...result, ms: performance.now() - start };
  }
  return {
    measure,
    close: async () => {
      worker.stdin.end();
      assert.equal(await exited, 0);
    },
  };
}

function distribution(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const p = (q: number) => Number(sorted[Math.ceil(q * sorted.length) - 1].toFixed(3));
  return { p50Ms: p(0.5), p95Ms: p(0.95) };
}

function rotate(i: number) {
  return variants.map((_, j) => variants[(j + i) % variants.length]);
}

function perMethod<T>(fn: (method: Variant) => T) {
  return Object.fromEntries(variants.map((k) => [k, fn(k)])) as Record<Variant, T>;
}

function engineBytes(dir: string) {
  const root = resolve(import.meta.dirname, dir);
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((x) => x.endsWith('.json') && x !== 'probes.json')
    .reduce((bytes, x) => bytes + statSync(resolve(root, x)).size, 0);
}

async function run() {
  assert.equal(process.platform, 'linux', 'RSS units in this benchmark are for Linux');
  const passages = (await import('../../evaluation/passages.json')).default;
  const inputs = {
    passage:
      'We set off at dawn to catch the first light over the mountains. As the sun rose, the water slowly turned gold. Have you ever seen it? ',
    competing:
      'I am used to waiting. The road we took was steep. She has been fencing all week. It was but a short walk. The way we went was blocked. ',
    punctuation: '...?!,;: - !? () [ ] ',
    repeated: 'have have have have have ',
    natural: passages.map((row) => row.text).join('\n'),
  };
  assert(inputs.natural.length >= 2000);
  const cold = perMethod(() => [] as number[]);
  for (let i = 0; i < coldStarts; i++)
    for (const variant of rotate(i)) {
      const start = performance.now();
      const worker = launch(variant);
      try {
        const { ms } = await worker.measure(inputs.passage.slice(0, 100), start);
        cold[variant].push(Number(ms.toFixed(3)));
      } finally {
        await worker.close();
      }
    }
  const workers = perMethod(launch);
  const results = [];
  try {
    for (const [kind, seed] of Object.entries(inputs))
      for (const length of [100, 500, 2000]) {
        // Preserve the baseline's length targets after trim, even for trailing spaces.
        const text = seed
          .repeat(Math.ceil(length / seed.length))
          .slice(0, length)
          .replace(/\s$/, '.');
        assert.equal(text.trim().normalize('NFC').length, length);
        const timings = perMethod(() => [] as number[]);
        const before = perMethod(() => 0);
        for (let i = -warmup; i < samples; i++)
          for (const variant of rotate(i + warmup)) {
            const { ms, cpuUs, mainKiB } = await workers[variant].measure(text);
            if (i === -1) before[variant] = cpuUs;
            if (i >= 0) timings[variant].push(ms);
            if (i === samples - 1)
              results.push({
                kind,
                length,
                variant,
                ...distribution(timings[variant]),
                cpuSecondsPer1000: Number(((cpuUs - before[variant]) / samples / 1000).toFixed(3)),
                mainKiB,
              });
          }
        console.error('Finished', kind, length);
        // Measure the extra cost of requesting and transferring traces for fixed inputs.
        if ((kind === 'natural' || kind === 'competing') && length === 500) {
          for (const variant of ['R', 'L', 'D', 'M', 'DM'] as const) {
            const times: number[] = [];
            let bytes = 0;
            for (let j = -warmup; j < samples; j++) {
              const { ms, traces } = await workers[variant].measure(text, performance.now(), true);
              assert(Array.isArray(traces));
              if (j >= 0) times.push(ms);
              bytes = Buffer.byteLength(JSON.stringify(traces));
            }
            results.push({ kind: kind + '-traced', variant, length, ...distribution(times), traceBytes: bytes });
          }
        }
      }
  } finally {
    await Promise.all(variants.map((v) => workers[v].close()));
  }
  const jsonBytes = ['data', 'locales'].reduce((bytes, dir) => {
    const base = resolve(import.meta.dirname, '../..', dir);
    return (
      bytes +
      readdirSync(base, { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.json'))
        .reduce((sum, name) => sum + statSync(resolve(base, name)).size, 0)
    );
  }, 0);
  return {
    methods,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
    bun: process.versions.bun,
    jsonBytes,
    contextualBytes: engineBytes('../contextual/engine'),
    clauseBytes: engineBytes('../clause/engine'),
    morphologyBytes: engineBytes('data'),
    concurrency: 1,
    warmup,
    samples,
    cold: variants.map((variant) => ({ variant, ...distribution(cold[variant]), timesMs: cold[variant] })),
    results,
  };
}

if (process.argv[2]) await serve(process.argv[2] as Variant);
else console.log(JSON.stringify(await run(), null, 2));
