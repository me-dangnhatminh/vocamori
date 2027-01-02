import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { engineBytes, runBenchmark } from '../shared/benchmark.ts';
import { methods, variants, type Method as Variant } from './methods.ts';

async function serve(variant: Variant) {
  assert(variant === 'D' || variant === 'M' || variant === 'DM');
  const { prepare } = await import('../shared/passage.ts');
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

if (process.argv[2]) await serve(process.argv[2] as Variant);
else
  await runBenchmark({
    variants,
    methods,
    // Keep each control isolated in its original worker.
    script: (variant) =>
      variant === 'A' || variant === 'R'
        ? resolve(import.meta.dirname, '../contextual/benchmark.ts')
        : variant === 'L'
          ? resolve(import.meta.dirname, '../clause/benchmark.ts')
          : import.meta.filename,
    includeModelMetrics: false,
    competing:
      'I am used to waiting. The road we took was steep. She has been fencing all week. It was but a short walk. The way we went was blocked. ',
    traces: { variants: ['R', 'L', 'D', 'M', 'DM'], kinds: ['natural', 'competing'], allowEmpty: true },
    dataBytes: () => ({
      contextualBytes: engineBytes(resolve(import.meta.dirname, '../contextual/engine')),
      clauseBytes: engineBytes(resolve(import.meta.dirname, '../clause/engine')),
      morphologyBytes: engineBytes(resolve(import.meta.dirname, 'data')),
    }),
  });
