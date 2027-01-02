import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { methods as competitionMethods } from '../experiments/clause-competition/methods.ts';
import { methodNames as clauseMethods } from '../experiments/clause/methods.ts';
import { methodNames } from '../experiments/methods.ts';
import { buildPreview } from './build-preview.ts';

const cache = join(homedir(), '.cache/ms-playwright');
const cached = existsSync(cache) ? readdirSync(cache).map((dir) => join(cache, dir, 'chrome-linux64/chrome')) : [];
const binary = [process.env.CHROME_BIN, '/opt/google/chrome/chrome', '/usr/bin/chromium', ...cached].find(
  (path) => path && existsSync(path),
);
if (!binary) throw new Error('Set CHROME_BIN to an installed Chromium or Chrome.');
const replay = process.argv[2];
const url = replay ? pathToFileURL(replay).href : buildPreview();
const profile = mkdtempSync(join(tmpdir(), 'vocamori-grammar-'));
const chrome = spawn(
  binary,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
const timeout = AbortSignal.timeout(20000);
let socket: WebSocket | undefined;
try {
  const portFile = join(profile, 'DevToolsActivePort');
  while (!existsSync(portFile)) await delay(50, undefined, { signal: timeout });
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  const page = targets.find((t) => t.type === 'page');
  assert.ok(page);
  const connection = new WebSocket(page.webSocketDebuggerUrl);
  socket = connection;
  await new Promise<void>((resolve, reject) => {
    connection.onopen = () => resolve();
    connection.onerror = reject;
  });
  let id = 0;
  // Serial requests, each with a single outstanding reply.
  function call<T = unknown>(method: string, params: object = {}): Promise<T> {
    timeout.throwIfAborted();
    return new Promise((resolve, reject) => {
      const abort = () => reject(new Error(`Timeout during ${method}`));
      timeout.addEventListener('abort', abort, { once: true });
      connection.onmessage = (event) => {
        const reply = JSON.parse(event.data);
        if (reply.id !== id) return;
        timeout.removeEventListener('abort', abort);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve(reply.result);
      };
      connection.send(JSON.stringify({ id: ++id, method, params }));
    });
  }
  async function evaluate<T = unknown>(expression: string): Promise<T> {
    const reply = await call<{ result: { value: T }; exceptionDetails?: unknown }>('Runtime.evaluate', {
      expression,
      returnByValue: true,
    });
    assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  }
  async function click(selector: string) {
    const point = await evaluate<{ x: number; y: number }>(`(()=>{
      const item=document.querySelector('${selector}');
      item.scrollIntoView({block:'nearest'});
      const rect=item.getBoundingClientRect();
      return {x:rect.x+rect.width/2,y:rect.y+rect.height/2}
    })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  }
  async function press(key: string, code: number) {
    for (const type of ['keyDown', 'keyUp'])
      await call('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: code });
  }
  const highlighted = () => evaluate(`[...document.querySelectorAll('#source .highlight')].map(n=>n.textContent)`);
  const source = () => evaluate(`document.getElementById('source').textContent`);
  const fits = () =>
    evaluate(
      `document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('#card,#source,#tabs,#grammar,.bar,#editor')].every(el=>el.scrollWidth<=el.clientWidth+1)`,
    );
  async function submit(text: string) {
    await click('#custom');
    assert.equal(await evaluate('document.activeElement.id'), 'input');
    await evaluate(`document.getElementById('input').value=${JSON.stringify(text)}`);
    assert.equal(await fits(), true);
    await click('[type=submit]');
    // The closed dialog can leave the pointer over a different note's hover preview.
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  }
  for (const width of [320, 1280]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url });
    if (replay) {
      while (!(await evaluate("document.readyState==='complete' && !!document.querySelector('#examples option')")))
        await delay(25, undefined, { signal: timeout });
      assert.equal(await fits(), true);
      if (await evaluate("!!$('competition')")) {
        const switchTo = async (code: string) => {
          await evaluate(`document.querySelector('[data-variant=${code}]').focus()`);
          await press(' ', 32);
          assert.equal(await evaluate('variant'), code);
          assert.equal(await fits(), true);
        };
        assert.deepEqual(await evaluate('modes'), competitionMethods);
        await evaluate("subset.value='all';subset.onchange()");
        const pick = async (condition: string) => {
          const index = await evaluate<number>(`runs.findIndex(r=>${condition})`);
          assert(index >= 0, condition);
          await evaluate(`examples.value=String(${index});examples.onchange()`);
        };
        await pick('r.results.DM.some(n=>n.spans.length>1)');
        const original = await source();
        for (const code of Object.keys(competitionMethods)) {
          await switchTo(code);
          assert.equal(await source(), original);
          assert.equal(await evaluate("$('peers').querySelectorAll('details').length"), 5);
        }
        const index = await evaluate<number>('selected.results.DM.findIndex(n=>n.spans.length>1)');
        await click(`#grammar button:nth-child(${index + 1})`);
        const segments = await evaluate(
          `selected.results.DM[${index}].spans.map(s=>selected.text.slice(s.start,s.end))`,
        );
        assert.deepEqual(await highlighted(), segments);
        await click('#tab-grammar');
        await press('ArrowLeft', 37);
        assert.equal(await evaluate('document.activeElement.id'), 'tab-vocabulary');
        await press('ArrowRight', 39);
        assert.equal(await source(), original);
        assert.deepEqual(await highlighted(), segments);
        await pick('r.pair');
        const first = await source();
        await click('#sibling');
        assert.notEqual(await source(), first);
        await click('#sibling');
        assert.equal(await source(), first);
        for (const filter of ['DM-L', 'DM-D', 'DM-M', 'D-L', 'M-L', 'DM-A', 'DM-R']) {
          const [a, b] = filter.split('-');
          const count = await evaluate<number>(
            `runs.filter(r=>JSON.stringify(r.results.${a})!==JSON.stringify(r.results.${b})).length`,
          );
          assert.equal(await evaluate(`subset.querySelector('[value="${filter}"]').disabled`), !count);
          if (count) {
            await evaluate(`subset.value='${filter}';subset.onchange()`);
            assert.equal(await evaluate('examples.length'), count);
          }
        }
        await evaluate("subset.value='all';subset.onchange()");
        if (await evaluate('!!selected.traces')) {
          await pick('r.traces.DM.some(c=>c.readings.length>1)');
          await click('#audit > summary');
          assert.equal(
            await evaluate("$('audit').querySelectorAll('section').length===selected.traces.DM.length"),
            true,
          );
          await click('#audit section details summary');
          assert.equal(await evaluate("!!$('audit').querySelector('section details[open]')"), true);
        } else assert.equal(await evaluate("$('audit').hidden"), true);
        await pick('!r.results.DM.length');
        await click('[data-variant=DM]');
        assert.deepEqual(await highlighted(), []);
        assert.equal(await evaluate("!!document.querySelector('#grammar p')"), true);
        assert.equal(await fits(), true);
        console.log(`Passage Card competition passed at ${width}px`);
        continue;
      }
      const contextual = await evaluate("!!$('subset')");
      const labels = await evaluate(
        `Object.fromEntries(Array.from(document.querySelectorAll('[data-variant]'), b => [b.dataset.variant,b.firstChild.textContent]))`,
      );
      const clause = await evaluate("!!$('peers')");
      assert.deepEqual(
        labels,
        clause ? clauseMethods() : methodNames(contextual ? ['A', 'C', 'R', 'S'] : ['A', 'B', 'C']),
      );
      if (contextual) await evaluate("subset.value='all';subset.onchange()");
      else if (await evaluate("$('different').checked")) await click('#different');
      const selectRun = async (condition: string) => {
        await evaluate(`examples.value = String(runs.findIndex(r=>${condition})); examples.onchange()`);
        assert.equal(await fits(), true);
      };
      await selectRun('r.results.C.length >= 2');
      const original = await source();
      await click('[data-variant=A]');
      await evaluate("document.querySelector('[data-variant=C]').focus()");
      await press(' ', 32);
      assert.equal(await evaluate('variant'), 'C');
      assert.equal(await source(), original);
      await click('#grammar button:nth-child(2)');
      const expected = await evaluate(
        "selected.results.C[1].spans.map(s=>selected.text.slice(s.start,s.end)).join('')",
      );
      assert.ok(expected);
      assert.equal(
        await evaluate("Array.from(document.querySelectorAll('#source .highlight'), n=>n.textContent).join('')"),
        expected,
      );
      const selection = await highlighted();
      await click('#tab-grammar');
      await press('ArrowLeft', 37);
      assert.equal(await evaluate('document.activeElement.id'), 'tab-vocabulary');
      await press('ArrowRight', 39);
      assert.equal(await source(), original);
      assert.deepEqual(await highlighted(), selection);
      if (contextual) {
        await selectRun('r.pair');
        const first = await source();
        await click('#sibling');
        assert.notEqual(await source(), first);
        await click('#sibling');
        assert.equal(await source(), first);
        await click('[data-variant=R]');
        assert.equal(await source(), first);
        await selectRun('r.changed && !r.results.A.length && r.results.S.length');
      } else await selectRun('r.changed && !r.results.A.length && r.results.B.length');
      const before = await source();
      await click('[data-variant=A]');
      assert.deepEqual(await highlighted(), []);
      assert.equal(await evaluate("!!document.querySelector('#grammar p')"), true);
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
      if (clause) {
        await evaluate("subset.value='all';subset.onchange()");
        await selectRun(
          "['L','Y'].every(key=>r.results[key].some(n=>n.conceptId==='present-perfect' && n.spans.length>1))",
        );
        const passage = await source();
        for (const key of ['L', 'Y']) {
          if (key === 'L') await click('[data-variant=L]');
          else {
            await evaluate("document.querySelector('[data-variant=Y]').focus()");
            await press(' ', 32);
          }
          assert.equal(await evaluate('variant'), key);
          assert.equal(await source(), passage);
          assert.deepEqual(
            await evaluate("[...$('peers').querySelectorAll('summary')].map(s=>s.firstChild.textContent)"),
            key === 'L' ? ['pattern', 'contextual'] : ['pattern-syntax', 'contextual-syntax'],
          );
          const index = await evaluate<number>('selected.results[variant].findIndex(n=>n.spans.length>1)');
          const selector = `#grammar button:nth-child(${index + 1})`;
          if (key === 'L') await click(selector);
          else {
            await evaluate(`document.querySelector('${selector}').focus()`);
            await press(' ', 32);
          }
          assert.equal(await evaluate(`document.querySelector('${selector}').getAttribute('aria-pressed')`), 'true');
          const spans = await evaluate(
            `selected.results[variant][${index}].spans.map(s=>selected.text.slice(s.start,s.end))`,
          );
          assert.deepEqual(await highlighted(), spans);
          if (await evaluate('!!selected.traces')) {
            if (!(await evaluate("$('audit').open"))) await click('#audit > summary');
            const subject = await evaluate<string>(`(()=>{
              const trace=selected.traces[variant].find(t=>t.roles);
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
          assert.equal(await fits(), true);
        }
        for (const [a, b] of ['LR', 'YS', 'LA', 'YC', 'YL']) {
          const count = await evaluate<number>(`(()=>{
            const output = notes => JSON.stringify(notes.map(n=>[n.conceptId,n.pattern,n.explanation,n.spans.map(s=>[s.start,s.end])]));
            return runs.filter(r=>output(r.results.${a})!==output(r.results.${b})).length
          })()`);
          assert.equal(await evaluate(`subset.querySelector('[value=${a}${b}]').disabled`), !count);
          if (count) {
            await evaluate(`subset.value='${a}${b}';subset.onchange()`);
            assert.equal(await evaluate('examples.length'), count);
          }
        }
        await evaluate("subset.value='all';subset.onchange()");
        await selectRun('!r.results.L.length && !r.results.Y.length');
        for (const key of ['L', 'Y']) {
          await click(`[data-variant=${key}]`);
          assert.deepEqual(await highlighted(), []);
          assert.equal(await evaluate("!!document.querySelector('#grammar p')"), true);
        }
      }
      console.log(`Passage Card ${clause ? 'clause' : contextual ? 'contextual' : 'pattern'} passed at ${width}px`);
      continue;
    }
    while (!(await evaluate("document.readyState==='complete' && !!document.querySelector('#grammar .study')")))
      await delay(25, undefined, { signal: timeout });
    assert.equal(await fits(), true);
    const text = await source();
    assert.equal(await evaluate('document.querySelectorAll("#grammar .study").length'), 3);
    assert.deepEqual(await highlighted(), ['to', 'catch', 'the', 'first', 'light']);
    await click('#grammar button:nth-child(2)');
    assert.deepEqual(await highlighted(), ['As', 'the', 'sun', 'rose']);
    await press('Tab', 9);
    await press(' ', 32);
    assert.deepEqual(await highlighted(), ['turned', 'gold']);
    await click('#tab-grammar');
    await press('ArrowLeft', 37);
    assert.equal(await evaluate('document.activeElement.id'), 'tab-vocabulary');
    await press('ArrowRight', 39);
    assert.equal(await source(), text);
    assert.deepEqual(await highlighted(), ['turned', 'gold']);

    const repeated = '🍁 Cafe\u0301.\nHas she eaten yet? I’ve gone. I’ve gone.';
    await submit(repeated);
    assert.equal(await source(), repeated.normalize('NFC'));
    assert.deepEqual(await highlighted(), ['Has', 'eaten']);
    await click('#grammar button:last-child');
    assert.deepEqual(await highlighted(), ['’ve gone']);
    assert.equal(
      await evaluate('Number(document.querySelector("#source .highlight").dataset.offset)'),
      repeated.normalize('NFC').lastIndexOf('’'),
    );
    await submit('<img src=x> ' + 'x'.repeat(300));
    assert.equal(
      await evaluate('document.querySelectorAll("#source img,#grammar .study,#source .highlight").length'),
      0,
    );
    assert.equal(await fits(), true);
    await click('#custom');
    await press('Escape', 27);
    assert.equal(
      await evaluate('document.querySelector("#editor").open || document.querySelector("#card").hidden'),
      false,
    );
    console.log(`Passage Card passed at ${width}px`);
  }
} finally {
  socket?.close();
  chrome.kill();
  if (chrome.exitCode === null && chrome.signalCode === null)
    await new Promise((resolve) => chrome.once('exit', resolve));
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
