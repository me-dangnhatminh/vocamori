/** Compare the actual PostgreSQL RPC with every four-grade sequence. Local Docker only. */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { computeSm2Review, parseReviewSchedule, REVIEW_GRADES } from '../../packages/shared/src/srs/index.ts';

const owner = randomUUID();
const sequences = Array.from({ length: REVIEW_GRADES.length ** 4 }, (_, i) =>
  Array.from(
    { length: 4 },
    (_, place) => REVIEW_GRADES[Math.floor(i / REVIEW_GRADES.length ** place) % REVIEW_GRADES.length]!,
  ),
);
const sql = [
  'begin;',
  `insert into auth.users (id, email) values ('${owner}', 'parity-${owner}@example.invalid');`,
  `set local "request.jwt.claim.sub" = '${owner}';`,
];
const cases = sequences.map((grades, i) => {
  const id = randomUUID();
  sql.push(`insert into public.vocabs (id,user_id,word) values ('${id}',auth.uid(),'review sequence ${i}');`);
  for (const grade of grades) {
    const mutation = randomUUID();
    const call = `select public.review_vocab('${id}', '${grade}', '${mutation}');`;
    sql.push(call, call);
  }
  return { id, grades };
});
sql.push('select count(*) from public.reviews where user_id=auth.uid();', 'rollback;');
const output = execFileSync(
  'docker',
  ['exec', '-i', 'supabase_db_lingora', 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  {
    input: sql.join('\n'),
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  },
)
  .trim()
  .split('\n');
let index = 0;
for (const { id, grades } of cases) {
  let previous: ReturnType<typeof computeSm2Review> | undefined;
  for (const grade of grades) {
    const result = JSON.parse(output[index++]!);
    const replay = JSON.parse(output[index++]!);
    assert.equal(result.replayed, false);
    assert.deepEqual(replay, { ...result, replayed: true });
    const actual = parseReviewSchedule(result, id);
    assert.ok(actual);
    previous = computeSm2Review(previous, grade, actual.lastReviewedAt);
    assert.deepEqual(actual, previous, `SQL and preview diverged on ${grade} in ${grades.join(' → ')}`);
  }
}
assert.equal(index, output.length - 1);
assert.equal(Number(output[index]), index / 2);
console.log(
  `PASS: ${cases.length} sequences, ${index / 2} schedules and ${index / 2} idempotent retries. Fixtures rolled back.`,
);
