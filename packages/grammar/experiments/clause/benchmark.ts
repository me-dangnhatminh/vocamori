import { methodNames, variants, type Variant } from './methods.ts';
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
  assert(variant === 'L' || variant === 'Y');
  const { prepare, startModel } = await import('../pattern/model.ts');
  const model = variant === 'Y' ? startModel('C') : undefined;
  const { analyze } = await import('./engine/index.ts');
  try {
    for await (const line of createInterface({ input: process.stdin })) {
      const input = JSON.parse(line);
      const passage = prepare(input);
      const result = analyze(passage, await model?.annotate(passage), { trace: input.trace });
      if (result.fallback) throw Error('Invalid model run: ' + result.fallback);
      const notes = result.notes,
        traces = input.trace ? result.traces : undefined;
      const { user, system } = process.cpuUsage();
      const child = model?.usage();
      console.log(
        JSON.stringify({
          id: input.id,
          notes,
          traces,
          cpuUs: user + system + (child?.cpuUs ?? 0),
          mainKiB: process.resourceUsage().maxRSS,
          pythonKiB: child?.maxRSS ?? 0,
          modelBytes: child?.modelBytes ?? 0,
        }),
      );
    }
  } finally {
    model?.close();
  }
}

function launch(variant: Variant) {
  // Run each control in its original process, with the same request and response protocol.
  const script =
    variant === 'L' || variant === 'Y'
      ? import.meta.filename
      : resolve(import.meta.dirname, '../contextual/benchmark.ts');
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
            const { ms, cpuUs, mainKiB, pythonKiB, modelBytes } = await workers[variant].measure(text);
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
                pythonKiB,
                modelBytes,
              });
          }
        console.error('Finished', kind, length);
        // Repeat a fixed natural sample with trace construction and JSON transfer enabled.
        if (kind === 'natural' && length === 500) {
          for (const variant of ['R', 'S', 'L', 'Y'] as const) {
            const times: number[] = [];
            let bytes = 0;
            for (let j = -warmup; j < samples; j++) {
              const { ms, traces } = await workers[variant].measure(text, performance.now(), true);
              assert(traces.length > 0);
              if (j >= 0) times.push(ms);
              bytes = Buffer.byteLength(JSON.stringify(traces));
            }
            results.push({ kind: 'natural-traced', variant, length, ...distribution(times), traceBytes: bytes });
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
    methods: methodNames(variants),
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
    bun: process.versions.bun,
    jsonBytes,
    contextualBytes: engineBytes('../contextual/engine'),
    clauseBytes: engineBytes('engine'),
    concurrency: 1,
    warmup,
    samples,
    cold: variants.map((variant) => ({ variant, ...distribution(cold[variant]), timesMs: cold[variant] })),
    results,
  };
}

if (process.argv[2]) await serve(process.argv[2] as Variant);
else console.log(JSON.stringify(await run(), null, 2));
