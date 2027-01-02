import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { replyWithUsage, runBenchmark } from '../shared/benchmark.ts';
import { methodNames, contextualVariants as variants } from '../shared/methods.ts';

type Variant = (typeof variants)[number];

async function serve(variant: Variant) {
  const { analyzeGrammar } = await import('../../src/index.ts');
  const model = variant === 'A' || variant === 'R' ? undefined : (await import('../pattern/model.ts')).startModel('C');
  const prepare = variant !== 'A' && (await import('../shared/passage.ts')).prepare;
  const analyze = (variant === 'R' || variant === 'S') && (await import('./engine/index.ts')).analyze;
  const detect = variant === 'C' && (await import('../pattern/signals.ts')).detect;
  try {
    for await (const line of createInterface({ input: process.stdin })) {
      const input = JSON.parse(line);
      let notes, traces;
      if (prepare && analyze) {
        const passage = prepare(input);
        const result = analyze(passage, await model?.annotate(passage), { trace: input.trace });
        if (result.fallback) throw new Error('Invalid model run: ' + result.fallback);
        notes = result.notes;
        if (input.trace) traces = result.traces;
      } else if (model && prepare && detect) {
        const passage = prepare(input);
        const results = await model.annotate(passage);
        notes = results.flatMap((result, i) => {
          if ('error' in result) throw new Error('Invalid benchmark run: ' + result.error);
          return detect(passage.text, passage.tokens[i], result.tags, result.relations);
        });
      } else notes = analyzeGrammar(input.text);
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
    script: () => import.meta.filename,
    includeModelMetrics: true,
    traces: { variants: ['R', 'S'], kinds: ['natural'] },
    dataBytes: () => ({
      contextualBytes: readdirSync(resolve(import.meta.dirname, 'engine'))
        .filter((x) => ['lexicon.json', 'templates.json'].includes(x))
        .reduce((n, k) => n + statSync(resolve(import.meta.dirname, 'engine', k)).size, 0),
    }),
  });
