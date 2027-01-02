import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { score } from '../../scripts/score.ts';
import { sha } from '../clause/integrity.ts';
import { domains, type Item } from '../clause-competition/evaluation/protocol.ts';
import { protocol, digest } from '../clause-competition/confirmation.ts';
import type { Input } from '../shared/passage.ts';
import { inspectChanges } from './ablation.ts';
import { configs, configurations, methods } from './config.ts';
import { loadCorpus } from './corpus.ts';
import { loadIndex } from './lookup.ts';
import { predict } from './regression.ts';
import { evaluate } from './report.ts';

function run(out: string) {
  const frozen = protocol();
  const { sets, all, rows, source, reference } = loadCorpus();
  const index = loadIndex(join(out, 'index.json'));
  const { byId, coverage, traces } = predict(all, source, index);
  const files: Record<string, string> = {};
  function save(name: string, value: unknown, compress = false) {
    const json = JSON.stringify(value) + '\n';
    const bytes = compress ? gzipSync(json) : Buffer.from(json);
    writeFileSync(join(out, name), bytes);
    files[name] = sha(bytes);
  }
  for (const { key } of configs)
    if (traces[key].length) save('trace-' + key.replace(':', '-') + '.json.gz', traces[key], true);
  const predictions = (items: Input[]) => items.map((row) => byId.get(row.id)!);
  const selected = predictions(rows);

  for (const [i, p] of selected.entries())
    for (const m of methods) assert.deepEqual(p.notes[m], reference[i][m], 'Parity failed: ' + p.id + ' ' + m);
  save('predictions.json', selected);
  save('regression.json.gz', predictions(all), true);
  const regression = Object.fromEntries(
    Object.entries(sets).map(([name, items]) => [
      name,
      configurations((key) => {
        let i = 0;
        const { total, byConcept } = score(items, [], () => byId.get(items[i++].id)!.notes[key]);
        return { ...total, byConcept };
      }),
    ]),
  );
  const split = (items: Item[]) => evaluate(items, predictions(items));
  const result = {
    kind: 'development',
    decision: null,
    lexicalAccuracy: null,
    reviewed: false,
    frozen,
    inputsSha256: digest(all),
    indexSha256: index.sha256,
    labelled: 1630,
    unscored: 217,
    coverage,
    regression,
    cases: split(sets.contextualCases),
    passages: split(sets.contextualPassages),
    domains: Object.fromEntries(domains.map((domain) => [domain, split(rows.filter((r) => r.domain === domain))])),
  };
  save('result.json', result);
  save('ablation.json', inspectChanges(index, source, selected));
  const checks = Object.entries(files)
    .map(([name, hash]) => hash + '  ' + name + '\n')
    .join('');
  for (const [name, hash] of Object.entries(files)) assert.equal(sha(readFileSync(join(out, name))), hash);
  writeFileSync(join(out, 'results.sha256'), checks);
  return {
    labelled: result.labelled,
    unscored: result.unscored,
    index: index.sha256,
    results: files['result.json'],
    decision: result.decision,
  };
}

if (import.meta.main) console.log(JSON.stringify(run(process.argv[2] ?? '.tmp/grammar-four')));
