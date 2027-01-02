import assert from 'node:assert/strict';
import { methods as competitionMethods } from '../../experiments/clause-competition/methods.ts';
import { methodNames, patternVariants, contextualVariants, clauseVariants } from '../../experiments/shared/methods.ts';
import type { Card } from './card.ts';

function replayControls(card: Card) {
  const { click, evaluate, checkLayout, highlighted, source, press } = card;
  async function selectRun(condition: string) {
    const index = await evaluate<number>(`runs.findIndex(r=>${condition})`);
    assert(index >= 0, condition);
    await evaluate(`examples.value=String(${index});examples.onchange()`);

    await checkLayout();
  }

  async function checkPair() {
    await selectRun('r.pair');
    const first = await source();
    await click('#sibling');
    assert.notEqual(await source(), first);
    await click('#sibling');
    assert.equal(await source(), first);

    return first;
  }

  async function checkFilter(filter: string, count: number) {
    assert.equal(await evaluate(`subset.querySelector('[value="${filter}"]').disabled`), !count);
    if (count) {
      await evaluate(`subset.value='${filter}';subset.onchange()`);
      assert.equal(await evaluate('examples.length'), count);
    }
  }

  async function checkEmpty(code: string) {
    await click(`[data-variant=${code}]`);
    assert.deepEqual(await highlighted(), []);
    assert.equal(await evaluate("!!document.querySelector('#grammar p')"), true);
  }

  async function activate(selector: string) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await press(' ', 32);
  }

  return { ...card, selectRun, checkPair, checkFilter, checkEmpty, activate };
}

type Replay = ReturnType<typeof replayControls>;

async function checkCompetition(replay: Replay) {
  const { click, evaluate, source, highlighted } = replay;
  assert.deepEqual(await evaluate('modes'), competitionMethods);
  await evaluate("subset.value='all';subset.onchange()");
  await replay.selectRun('r.results.DM.some(n=>n.spans.length>1)');
  const original = await source();
  for (const code of Object.keys(competitionMethods)) {
    await replay.activate(`[data-variant=${code}]`);
    assert.equal(await evaluate('variant'), code);
    await replay.checkLayout();
    assert.equal(await source(), original);
    assert.equal(await evaluate("$('peers').querySelectorAll('details').length"), 5);
  }
  const index = await evaluate<number>('selected.results.DM.findIndex(n=>n.spans.length>1)');
  await click(`#grammar button:nth-child(${index + 1})`);
  const segments = await evaluate<string[]>(
    `selected.results.DM[${index}].spans.map(s=>selected.text.slice(s.start,s.end))`,
  );
  assert.deepEqual(await highlighted(), segments);

  await replay.checkTabs(original, segments);
  await replay.checkPair();

  for (const filter of ['DM-L', 'DM-D', 'DM-M', 'D-L', 'M-L', 'DM-A', 'DM-R']) {
    const [a, b] = filter.split('-');
    const count = await evaluate<number>(
      `runs.filter(r=>JSON.stringify(r.results.${a})!==JSON.stringify(r.results.${b})).length`,
    );
    await replay.checkFilter(filter, count);
  }
  await evaluate("subset.value='all';subset.onchange()");
  if (await evaluate('!!selected.traces')) {
    await replay.selectRun('r.traces.DM.some(c=>c.readings.length>1)');
    await click('#audit > summary');
    assert.equal(await evaluate("$('audit').querySelectorAll('section').length===selected.traces.DM.length"), true);
    await click('#audit section details summary');
    assert.equal(await evaluate("!!$('audit').querySelector('section details[open]')"), true);
  } else assert.equal(await evaluate("$('audit').hidden"), true);
  await replay.selectRun('!r.results.DM.length');
  await replay.checkEmpty('DM');
  await replay.checkLayout();
}

async function checkClause(replay: Replay) {
  const { click, evaluate, source, highlighted } = replay;
  await evaluate("subset.value='all';subset.onchange()");
  await replay.selectRun(
    "['L','Y'].every(key=>r.results[key].some(n=>n.conceptId==='present-perfect' && n.spans.length>1))",
  );
  const passage = await source();
  for (const key of ['L', 'Y']) {
    if (key === 'L') await click('[data-variant=L]');
    else await replay.activate('[data-variant=Y]');
    assert.equal(await evaluate('variant'), key);
    assert.equal(await source(), passage);
    assert.deepEqual(
      await evaluate("[...$('peers').querySelectorAll('summary')].map(s=>s.firstChild.textContent)"),
      key === 'L' ? ['pattern', 'contextual'] : ['pattern-syntax', 'contextual-syntax'],
    );
    const index = await evaluate<number>('selected.results[variant].findIndex(n=>n.spans.length>1)');
    const selector = `#grammar button:nth-child(${index + 1})`;
    if (key === 'L') await click(selector);
    else await replay.activate(selector);
    assert.equal(await evaluate(`document.querySelector('${selector}').getAttribute('aria-pressed')`), 'true');
    const spans = await evaluate(
      `selected.results[variant][${index}].spans.map(s=>selected.text.slice(s.start,s.end))`,
    );
    assert.deepEqual(await highlighted(), spans);
    if (await evaluate('!!selected.traces')) {
      if (!(await evaluate("$('audit').open"))) await click('#audit > summary');
      const subject = await evaluate<string>(`(() => {
        const trace = selected.traces[variant].find(t => t.roles);
        return selected.words[trace.sentence][trace.roles.subject] ?? '—';
      })()`);
      assert.equal(await evaluate("$('audit').querySelector('dl dd').textContent"), subject);
      assert.equal(
        await evaluate("$('audit').querySelectorAll('section').length===selected.traces[variant].length"),
        true,
      );
      await click('#audit section details summary');
      assert.equal(await evaluate("!!$('audit').querySelector('section details[open] p')"), true);
    } else assert.equal(await evaluate("$('audit').hidden"), true);
    await replay.checkLayout();
  }
  for (const [a, b] of ['LR', 'YS', 'LA', 'YC', 'YL']) {
    const count = await evaluate<number>(`(() => {
      const output = notes => JSON.stringify(notes.map(n=>[n.conceptId,n.pattern,n.explanation,n.spans.map(s=>[s.start,s.end])]));
      return runs.filter(r=>output(r.results.${a})!==output(r.results.${b})).length
    })()`);
    await replay.checkFilter(a + b, count);
  }
  await evaluate("subset.value='all';subset.onchange()");
  await replay.selectRun('!r.results.L.length && !r.results.Y.length');
  for (const key of ['L', 'Y']) await replay.checkEmpty(key);
}

export async function checkReplay(card: Card) {
  const replay = replayControls(card);
  const { click, evaluate, highlighted, press, source } = replay;
  if (await evaluate("!!$('competition')")) {
    await checkCompetition(replay);
    return 'competition';
  }

  const contextual = await evaluate("!!$('subset')");
  const labels = await evaluate(
    `Object.fromEntries(Array.from(document.querySelectorAll('[data-variant]'), b => [b.dataset.variant,b.firstChild.textContent]))`,
  );
  const clause = await evaluate("!!$('peers')");
  assert.deepEqual(labels, methodNames(clause ? clauseVariants : contextual ? contextualVariants : patternVariants));
  if (contextual) await evaluate("subset.value='all';subset.onchange()");
  else if (await evaluate("$('different').checked")) await click('#different');
  await replay.selectRun('r.results.C.length >= 2');
  const original = await source();
  await click('[data-variant=A]');
  await replay.activate('[data-variant=C]');
  assert.equal(await evaluate('variant'), 'C');
  assert.equal(await source(), original);
  await click('#grammar button:nth-child(2)');
  const expected = await evaluate("selected.results.C[1].spans.map(s=>selected.text.slice(s.start,s.end)).join('')");
  assert.ok(expected);

  const selection = await highlighted();
  assert.equal(selection.join(''), expected);
  await replay.checkTabs(original, selection);
  if (contextual) {
    const first = await replay.checkPair();
    await click('[data-variant=R]');
    assert.equal(await source(), first);
    await replay.selectRun('r.changed && !r.results.A.length && r.results.S.length');
  } else await replay.selectRun('r.changed && !r.results.A.length && r.results.B.length');
  const before = await source();

  await replay.checkEmpty('A');
  await press('Escape', 27);
  await click('#selection');
  assert.equal(await evaluate("$('card').hidden || $('hint').textContent.includes('Tự nhập')"), false);
  await click(contextual ? '[data-variant=S]' : '[data-variant=B]');
  assert.equal(await source(), before);
  assert.equal(await evaluate("!!document.querySelector('#source .highlight')"), true);
  if (contextual) await evaluate("subset.value='changed';subset.onchange()");
  else await click('#different');
  assert.equal(await evaluate('examples.length===runs.filter(r=>r.changed).length'), true);
  assert.equal(await source(), before);
  await click('#next');
  await click('#prev');
  assert.equal(await source(), before);

  if (clause) await checkClause(replay);
  return clause ? 'clause' : contextual ? 'contextual' : 'pattern';
}
