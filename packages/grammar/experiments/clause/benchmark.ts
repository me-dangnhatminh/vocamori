import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { engineBytes, replyWithUsage, runBenchmark } from '../shared/benchmark.ts';
import { methodNames, clauseVariants as variants } from '../shared/methods.ts';

type Variant = (typeof variants)[number];

async function serve(variant: Variant) {
  assert(variant === 'L' || variant === 'Y');
  const { prepare } = await import('../shared/passage.ts');
  const { startModel } = await import('../pattern/model.ts');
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
      replyWithUsage({ id: input.id, notes, traces }, model);
    }
  } finally {
    model?.close();
  }
}

if (process.argv[2]) await serve(process.argv[2] as Variant);
else
  await runBenchmark({
    variants,
    methods: methodNames(variants),
    // Keep each control isolated in its original worker.
    script: (variant) =>
      variant === 'L' || variant === 'Y'
        ? import.meta.filename
        : resolve(import.meta.dirname, '../contextual/benchmark.ts'),
    includeModelMetrics: true,
    traces: { variants: ['R', 'S', 'L', 'Y'], kinds: ['natural'] },
    dataBytes: () => ({
      contextualBytes: engineBytes(resolve(import.meta.dirname, '../contextual/engine')),
      clauseBytes: engineBytes(resolve(import.meta.dirname, 'engine')),
    }),
  });
