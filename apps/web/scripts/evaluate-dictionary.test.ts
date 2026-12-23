import { qualityCheck } from '../../../packages/dictionary/scripts/dictionary-quality.ts';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

test('offline evaluation separates source gaps, token POS and anonymous caption counts', () => {
  const input = mkdtempSync(join(tmpdir(), 'vocamori-eval-'));
  const out = join(input, 'results');
  const write = (name: string, text: string) => writeFileSync(join(input, name), text);
  try {
    const files = ['vi.jsonl', 'en.jsonl', 'words.txt', 'en_a', 'en_b', 'vi_c'];
    write('downloads', files.map((name) => 'https://example.invalid/' + name).join('\n'));
    write('vi.jsonl', JSON.stringify({ word: 'đá', pos: 'noun', lang_code: 'vi', senses: [{ glosses: ['stone'] }] }));
    write(
      'en.jsonl',
      [
        { word: 'light', pos: 'noun', senses: [{ glosses: ['ánh sáng'] }] },
        { word: 'light', pos: 'verb', senses: [{ glosses: ['thắp'] }] },
        // No source alias is supplied. The sample's spelling link must never inflate coverage.
        { word: 'color', pos: 'noun', senses: [{ glosses: ['màu'] }] },
        { word: 'blank', pos: 'adj', senses: [{ glosses: ['.'] }] },
        { word: 'excluded', pos: 'name', senses: [{ glosses: ['name'] }] },
        { word: 'alias', pos: 'verb', senses: [{ form_of: [{ word: 'absent' }] }] },
      ]
        .map((row) => JSON.stringify({ ...row, lang_code: 'en' }))
        .join('\n'),
    );
    write('words.txt', 'light 5\nblank 4\nexcluded 3\nalias 2\nmissing 1\ncolour 1');
    for (const name of ['en_a', 'en_b']) write(name, '1\tlight\tlight\tVERB\n2\tmissing\tmissing\tNOUN');
    write('vi_c', '1\tđá\tđá\tNOUN');
    write('captions.tsv', 'en\tlight\nen\tprivatecaptiontoken\nvi\tđá\n');
    execFileSync(
      'bun',
      ['packages/dictionary/scripts/evaluate-dictionary.ts', input, out, join(input, 'captions.tsv')],
      {
        cwd: resolve(import.meta.dirname, '../../..'),
      },
    );
    const report = (file: string) => JSON.parse(readFileSync(join(out, file + '.json'), 'utf8'));
    expect(report('missing-words').top1000Reasons).toEqual({
      blank: 'noUsableGloss',
      excluded: 'filteredEntry',
      alias: 'unresolvedForm',
      missing: 'noRecord',
      colour: 'noRecord',
    });
    expect(report('morphology').morphology.en_a.contentPos).toEqual({ total: 2, first: 0, any: 1 });
    expect(report('coverage').captions.counts).toEqual({ en: { total: 2, hits: 1 }, vi: { total: 1, hits: 1 } });
    const reports = readdirSync(out).filter((name) => name.endsWith('.json'));
    expect(reports).toHaveLength(7);
    for (const file of reports) expect(readFileSync(join(out, file), 'utf8')).not.toContain('privatecaptiontoken');
    const result = qualityCheck(out);
    expect(result.ready).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining(['top1000', 'independent captions', 'reviewer', 'source clearance', 'release candidate']),
    );
    writeFileSync(
      join(out, 'review.json'),
      JSON.stringify({ datasetVersion: result.datasetVersion, manifestSha256: 'stale' }),
    );
    expect(() => qualityCheck(out)).toThrow('Review belongs to another snapshot');
    writeFileSync(join(out, 'coverage.json'), JSON.stringify({ ...report('coverage'), generated: 'stale' }));
    expect(() => qualityCheck(out)).toThrow('Mixed evaluation reports');
  } finally {
    rmSync(input, { recursive: true, force: true });
  }
}, 15000);

test('review contexts are deterministic and independent of lemma answers or lookup success', async () => {
  const { chooseContexts } = await import('../../../packages/dictionary/scripts/dictionary-review.ts');
  const input = '# sent_id = 1\n1\tđá\tđá\tVERB\n2\ttên\ttên\tPROPN\n3\tcông_ty\tcông_ty\tNOUN\n';
  const first = chooseContexts('test', input, 2);
  expect(first.map((r) => r.word).sort()).toEqual(['công ty', 'đá']);
  expect(chooseContexts('test', input.replace('đá\tVERB', 'other\tVERB'), 2)).toEqual(first);
  expect(() => chooseContexts('test', input, 3)).toThrow('Insufficient contexts');
});
