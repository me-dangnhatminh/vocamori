import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { sha } from '../clause/integrity.ts';
import { prepare, type Input } from '../shared/passage.ts';
import { contextualManifest, verifiedJson } from '../clause-competition/history.ts';
import { configs, type Prediction } from './config.ts';
import { createRunner } from './infer.ts';
import { loadIndex } from './lookup.ts';

function measure(key: string, file: string) {
  const config = configs.find((c) => c.key === key);
  assert(config);
  const inputs = verifiedJson<Input[]>('.tmp/grammar-contextual', contextualManifest, 'inputs.json');
  const start = performance.now();
  const index = config.mode === 'base' ? undefined : loadIndex(file);
  const loaded = performance.now();
  const run = createRunner(index, config.method, config.mode);
  const ready = performance.now();
  for (const input of inputs.slice(0, 40)) run(prepare(input));
  const times: number[] = [];
  const cpu = process.cpuUsage();
  const notes = inputs.map((input) => {
    const before = performance.now();
    const { notes } = run(prepare(input));
    times.push(performance.now() - before);
    return notes;
  });
  const { user, system } = process.cpuUsage(cpu);
  const peakKiB = process.resourceUsage().maxRSS;
  times.sort((a, b) => a - b);
  return {
    key,
    inputs: inputs.length,
    index: index?.sha256 ?? null,
    output: sha(JSON.stringify(notes)),
    loadMs: loaded - start,
    setupMs: ready - loaded,
    p50Ms: times[Math.ceil(times.length * 0.5) - 1],
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    cpuMs: (user + system) / 1000,
    peakKiB,
  };
}

function benchmark(dir: string) {
  assert.equal(process.platform, 'linux', 'RSS units in this benchmark are for Linux');
  const file = join(dir, 'index.json');
  const bytes = readFileSync(file);
  const index = sha(bytes);
  const rows: Prediction[] = JSON.parse(readFileSync(join(dir, 'predictions.json'), 'utf8'));
  const source = verifiedJson<Input[]>('.tmp/grammar-contextual', contextualManifest, 'inputs.json');
  assert.deepEqual(
    rows.map((r) => r.id),
    source.map((r) => r.id),
    'Benchmark inputs changed',
  );
  const samples: ReturnType<typeof measure>[] = [];
  // Run one fresh process per configuration per round. Rotate which method starts.
  for (let round = 0; round < 3; round++) {
    for (const [i] of configs.entries()) {
      const { key, mode } = configs[(i + round * 5) % configs.length];
      const result: ReturnType<typeof measure> = JSON.parse(
        execFileSync(process.execPath, [import.meta.filename, 'worker', key, file], { encoding: 'utf8' }),
      );
      assert.equal(result.key, key);
      assert.equal(result.index, mode === 'base' ? null : index);
      assert.equal(
        result.output,
        sha(JSON.stringify(rows.map((row) => row.notes[key]))),
        'Worker predictions differ for ' + key,
      );
      samples.push(result);
    }
  }
  const median = Object.fromEntries(
    configs.map(({ key }) => {
      const runs = samples.filter((r) => r.key === key);
      const fields = ['loadMs', 'setupMs', 'p50Ms', 'p95Ms', 'cpuMs', 'peakKiB'] as const;
      return [
        key,
        Object.fromEntries(fields.map((field) => [field, runs.map((r) => r[field]).sort((a, b) => a - b)[1]])),
      ];
    }),
  );
  return {
    runtime: process.versions.bun,
    cpu: cpus()[0].model,
    bytes: bytes.length,
    gzipBytes: gzipSync(bytes).length,
    index,
    median,
    samples,
  };
}
if (import.meta.main) {
  const [arg, key, file] = process.argv.slice(2);
  console.log(JSON.stringify(arg === 'worker' ? measure(key, file) : benchmark(arg ?? '.tmp/grammar-four'), null, 2));
}
