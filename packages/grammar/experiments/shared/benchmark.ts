import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { startModel } from '../pattern/model.ts';

export const samples = 300;
export const warmup = 40;
const coldStarts = 10;
export const lengths = [100, 500, 2000] as const;
export const inputs = {
  passage:
    'We set off at dawn to catch the first light over the mountains. As the sun rose, the water slowly turned gold. Have you ever seen it? ',
  punctuation: '...?!,;: - !? () [ ] ',
  repeated: 'have have have have have ',
};

export function repeatToLength(seed: string, length: number) {
  return seed.repeat(Math.ceil(length / seed.length)).slice(0, length);
}

function jsonBytes(root: string, excludeProbes = false) {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.json') && !(excludeProbes && name === 'probes.json'))
    .reduce((bytes, name) => bytes + statSync(resolve(root, name)).size, 0);
}

export function grammarBytes() {
  return (
    jsonBytes(resolve(import.meta.dirname, '../../data')) + jsonBytes(resolve(import.meta.dirname, '../../locales'))
  );
}

export function engineBytes(root: string) {
  return jsonBytes(root, true);
}

export function replyWithUsage(
  result: { id: number; notes: unknown[]; traces?: unknown[] },
  model?: ReturnType<typeof startModel>,
) {
  const { user, system } = process.cpuUsage();
  const child = model?.usage();
  console.log(
    JSON.stringify({
      ...result,
      cpuUs: user + system + (child?.cpuUs ?? 0),
      mainKiB: process.resourceUsage().maxRSS,
      pythonKiB: child?.maxRSS ?? 0,
      modelBytes: child?.modelBytes ?? 0,
    }),
  );
}

function launch(script: string, variant: string, supportsTrace: boolean) {
  const worker = spawn(process.execPath, [script, variant], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]();
  const exited = new Promise((resolve) => worker.on('exit', resolve));
  let id = 0;
  async function measure(text: string, start = performance.now(), trace = false) {
    // The original pattern benchmark sends only id and text.
    worker.stdin.write(JSON.stringify({ id: ++id, text, trace: supportsTrace ? trace : undefined }) + '\n');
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

async function measureTraces(worker: ReturnType<typeof launch>, text: string, allowEmpty = false) {
  const times: number[] = [];
  let bytes = 0;
  for (let i = -warmup; i < samples; i++) {
    const { ms, traces } = await worker.measure(text, performance.now(), true);
    if (allowEmpty) assert(Array.isArray(traces));
    else assert(traces.length > 0);
    if (i >= 0) times.push(ms);
    bytes = Buffer.byteLength(JSON.stringify(traces));
  }
  return { ...distribution(times), traceBytes: bytes };
}

type Benchmark<Variant extends string> = {
  variants: readonly Variant[];
  methods: Record<string, string>;
  script: (variant: Variant) => string;
  dataBytes?: () => Record<string, number>;
  competing?: string;
  traces?: { variants: readonly Variant[]; kinds: readonly string[]; allowEmpty?: boolean };
  includeModelMetrics: boolean;
};

export async function runBenchmark<Variant extends string>(benchmark: Benchmark<Variant>) {
  assert.equal(process.platform, 'linux', 'RSS units in this benchmark are for Linux');
  const { variants, traces } = benchmark;
  const passages = (await import('../../evaluation/passages.json')).default;
  const seeds = {
    passage: inputs.passage,
    ...(benchmark.competing && { competing: benchmark.competing }),
    punctuation: inputs.punctuation,
    repeated: inputs.repeated,
    natural: passages.map((row) => row.text).join('\n'),
  };
  assert(seeds.natural.length >= 2000);

  function perMethod<T>(fn: (variant: Variant) => T) {
    return Object.fromEntries(variants.map((v) => [v, fn(v)])) as Record<Variant, T>;
  }
  function rotate(i: number) {
    return variants.map((_, j) => variants[(j + i) % variants.length]);
  }
  function startWorker(variant: Variant) {
    return launch(benchmark.script(variant), variant, !!traces);
  }

  const cold = perMethod(() => [] as number[]);
  for (let i = 0; i < coldStarts; i++)
    for (const variant of rotate(i)) {
      const start = performance.now();
      const worker = startWorker(variant);
      try {
        const { ms } = await worker.measure(seeds.passage.slice(0, 100), start);
        cold[variant].push(Number(ms.toFixed(3)));
      } finally {
        await worker.close();
      }
    }

  const workers = perMethod(startWorker);
  const results = [];
  try {
    for (const [kind, seed] of Object.entries(seeds))
      for (const length of lengths) {
        // Preserve the baseline's length targets after trim, even for trailing spaces.
        const text = repeatToLength(seed, length).replace(/\s$/, '.');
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
                ...(benchmark.includeModelMetrics && { pythonKiB, modelBytes }),
              });
          }
        console.error('Finished', kind, length);
        if (length === 500 && traces?.kinds.includes(kind)) {
          for (const variant of traces.variants) {
            const metrics = await measureTraces(workers[variant], text, traces.allowEmpty);
            results.push({ kind: kind + '-traced', variant, length, ...metrics });
          }
        }
      }
  } finally {
    await Promise.all(variants.map((v) => workers[v].close()));
  }
  const report = {
    methods: benchmark.methods,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
    bun: process.versions.bun,
    jsonBytes: grammarBytes(),
    ...benchmark.dataBytes?.(),
    concurrency: 1,
    warmup,
    samples,
    cold: variants.map((variant) => ({ variant, ...distribution(cold[variant]), timesMs: cold[variant] })),
    results,
  };
  console.log(JSON.stringify(report, null, 2));
}
