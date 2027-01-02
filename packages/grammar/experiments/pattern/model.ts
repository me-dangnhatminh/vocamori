import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { normalize, sentences, type Token } from '../../src/tokens.ts';

export type Pos = { tag: string; pos: string };
export type Relation = { head: number; dep: string };
export type Failure = 'alignment' | 'missing' | 'model' | 'timeout' | 'pos-mismatch';
export type Annotation = { tags: Pos[]; relations?: Relation[] } | { error: Failure };
export type Input = { id: string; text: string };
export type Passage = Input & { tokens: Token[][] };

export function prepare({ id, text }: Input): Passage {
  text = normalize(text);
  if (text.length > 2000) throw new RangeError('Grammar input exceeds 2,000 UTF-16 code units');
  return { id, text, tokens: [...sentences(text)] };
}

export function align(text: string, tokens: Token[], raw: unknown, parse: boolean): Annotation {
  if (!Array.isArray(raw)) return { error: 'missing' };
  if (raw.length !== tokens.length) return { error: 'alignment' };
  const tags: Pos[] = [];
  const relations: Relation[] = [];
  for (const [i, { start, end }] of tokens.entries()) {
    const t = raw[i];
    if (!t || t.start !== start || t.end !== end || t.text !== text.slice(start, end)) return { error: 'alignment' };
    if (typeof t.tag !== 'string' || !t.tag || typeof t.pos !== 'string' || !t.pos) return { error: 'missing' };
    tags.push({ tag: t.tag, pos: t.pos });
    if (parse) {
      if (!Number.isInteger(t.head) || !tokens[t.head] || typeof t.dep !== 'string' || !t.dep)
        return { error: 'missing' };
      relations.push({ head: t.head, dep: t.dep });
    } else if ('head' in t || 'dep' in t) return { error: 'model' };
  }
  return parse ? { tags, relations } : { tags };
}

// One request at a time per persistent process. Abort the stream on a timeout
// so a late reply cannot be mistaken for a subsequent passage.
export function startModel(variant: 'B' | 'C', timeoutMs = 15000) {
  const worker = spawn(
    process.env.GRAMMAR_PYTHON ?? 'python3',
    ['-I', '-u', resolve(import.meta.dirname, 'worker.py'), variant],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1', MKL_NUM_THREADS: '1' },
    },
  );
  const reader = createInterface({ input: worker.stdout });
  const lines = reader[Symbol.asyncIterator]();
  let failed: Failure | undefined;
  let usage = { cpuUs: 0, maxRSS: 0, modelBytes: 0 };
  const stop = (reason: Failure) => {
    if (failed) return;
    failed = reason;
    reader.close();
    worker.kill('SIGKILL');
  };
  worker.on('error', () => stop('model'));
  worker.stdin.on('error', () => stop('model'));

  async function annotate({ id, text, tokens }: Passage): Promise<Annotation[]> {
    const failure = (error: Failure) => tokens.map(() => ({ error }));
    if (failed) return failure(failed);
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    try {
      const sentences = tokens.map((ts) => ts.map((t) => text.slice(t.start, t.end)));
      worker.stdin.write(JSON.stringify({ id, text, sentences }) + '\n');
      const line = await lines.next();
      if (line.done) return failure(failed ?? 'model');
      const row = JSON.parse(line.value);
      if (row?.id !== id) return failure('missing');
      if (row.error) return failure('model');
      if (!Array.isArray(row.sentences) || row.sentences.length !== tokens.length) return failure('missing');
      usage = { cpuUs: row.cpuUs, maxRSS: row.maxRSS, modelBytes: row.modelBytes };
      return tokens.map((ts, i) => align(text, ts, row.sentences[i], variant === 'C'));
    } catch {
      stop('model');
      return failure(failed ?? 'model');
    } finally {
      clearTimeout(timer);
    }
  }
  return { annotate, usage: () => usage, close: () => worker.stdin.end() };
}
