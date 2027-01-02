import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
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
      const contextual = await evaluate("!!$('subset')");
      const labels = await evaluate(
        `Object.fromEntries(Array.from(document.querySelectorAll('[data-variant]'), b => [b.dataset.variant,b.firstChild.textContent]))`,
      );
      assert.deepEqual(labels, methodNames(contextual ? ['A', 'C', 'R', 'S'] : ['A', 'B', 'C']));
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
      console.log(`Passage Card ${contextual ? 'contextual' : 'pattern'} passed at ${width}px`);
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
