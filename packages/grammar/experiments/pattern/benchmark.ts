import { createInterface } from 'node:readline';
import { replyWithUsage, runBenchmark } from '../shared/benchmark.ts';
import { methodNames, patternVariants as variants } from '../shared/methods.ts';

type Variant = (typeof variants)[number];

async function serve(variant: Variant) {
  const { analyzeGrammar } = await import('../../src/index.ts');
  const model = variant === 'A' ? undefined : (await import('./model.ts')).startModel(variant);
  const prepare = model && (await import('../shared/passage.ts')).prepare;
  const detect = model && (await import('./signals.ts')).detect;
  try {
    for await (const line of createInterface({ input: process.stdin })) {
      const input = JSON.parse(line);
      let notes;
      if (model && prepare && detect) {
        const passage = prepare(input);
        const results = await model.annotate(passage);
        notes = results.flatMap((result, i) => {
          if ('error' in result) throw new Error('Invalid benchmark run: ' + result.error);
          return detect(passage.text, passage.tokens[i], result.tags, result.relations);
        });
      } else notes = analyzeGrammar(input.text);
      replyWithUsage({ id: input.id, notes }, model);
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
  });
