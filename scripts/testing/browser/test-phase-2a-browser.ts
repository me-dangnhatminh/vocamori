#!/usr/bin/env bun
/* Opt-in, dependency-free Chrome/MV3 smoke test against the local Supabase stack. */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../../..');
// Optional isolated test artifacts permit running alongside an existing dev server.
// The extension build must be created separately and target the same localhost port.
const testPort = process.env.TEST_WEB_PORT || '3000';
if (!/^\d+$/.test(testPort) || Number(testPort) < 1 || Number(testPort) > 65535)
  throw new Error('Invalid TEST_WEB_PORT');
const webOrigin = `http://localhost:${Number(testPort)}`;
const testSupabasePort = process.env.TEST_SUPABASE_PORT || '55321';
if (!/^\d+$/.test(testSupabasePort) || Number(testSupabasePort) < 1 || Number(testSupabasePort) > 65535)
  throw new Error('Invalid TEST_SUPABASE_PORT');
const testDbContainer = process.env.TEST_DB_CONTAINER || 'supabase_db_lingora';
if (!/^supabase_db_[A-Za-z0-9_-]+$/.test(testDbContainer)) throw new Error('Invalid test database container name');
const webMode = process.env.TEST_WEB_MODE || 'dev';
if (webMode !== 'dev' && webMode !== 'start') throw new Error('TEST_WEB_MODE must be dev or start');
const testWebDir = process.env.TEST_WEB_DIR ? realpathSync(process.env.TEST_WEB_DIR) : join(root, 'apps/web');
const extension = realpathSync(process.env.TEST_EXTENSION_DIR || join(root, 'apps/ext/.output/chrome-mv3'));
const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'));
if (
  !manifest.host_permissions?.includes(`${webOrigin}/*`) ||
  !readFileSync(join(extension, 'background.js'), 'utf8').includes(webOrigin)
) {
  throw new Error(`The test extension must target ${webOrigin}.`);
}
const extensionId = [...createHash('sha256').update(extension).digest().subarray(0, 16)]
  .map((value) => String.fromCharCode(97 + (value >> 4), 97 + (value & 15)))
  .join('');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sockets = [];
let web, userId, otherUserId;
const browsers = [];
const detached = process.platform !== 'win32';

function stop(processHandle) {
  if (!processHandle?.pid) return;
  try {
    if (detached) process.kill(-processHandle.pid, 'SIGTERM');
    else processHandle.kill('SIGTERM');
  } catch {
    /* The process already exited. */
  }
}

async function waitFor(check, timeout = 20000, description = 'a browser condition') {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      /* Wait for startup or navigation. */
    }
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function cdp(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  sockets.push(socket);
  let sequence = 0;
  const pending = new Map(),
    events = new Map();
  socket.onclose = () => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('The Chromium target closed'));
    }
    pending.clear();
  };
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) {
      events.get(message.method)?.(message.params);
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result);
  };
  const call = (method, params = {}) =>
    new Promise<Record<string, any>>((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) {
        reject(new Error(`Chromium target is unavailable for ${method}`));
        return;
      }
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Chromium did not respond to ${method}`));
      }, 30000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'Browser evaluation failed',
      );
    return result.result.value;
  };
  return { call, evaluate, on: (method, callback) => events.set(method, callback) };
}

async function pressKey(tab, key, windowsVirtualKeyCode) {
  const params = { key, code: key, windowsVirtualKeyCode };
  await tab.call('Input.dispatchKeyEvent', { type: 'keyDown', ...params, ...(key === 'Enter' ? { text: '\r' } : {}) });
  await tab.call('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}

function setSearch(tab, selector, value) {
  return tab.evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', {bubbles:true}));
  })()`);
}

function fitsViewport(tab, selectors) {
  return tab.evaluate(`${JSON.stringify(selectors)}.every(selector => {
    const bounds = document.querySelector(selector)?.getBoundingClientRect();
    return bounds?.width > 0 && bounds.left >= 0 && bounds.right <= innerWidth + 1;
  })`);
}

async function assertFieldThemes(tab, selector) {
  const getTheme = () => tab.evaluate('document.documentElement.getAttribute("data-theme")');
  const setTheme = (value) =>
    tab.evaluate(`(() => {
    const theme = ${JSON.stringify(value)};
    if (theme === null) document.documentElement.removeAttribute("data-theme");
    else document.documentElement.dataset.theme = theme;
  })()`);
  const background = () =>
    tab.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor`);
  const original = await getTheme();
  try {
    await setTheme('light');
    const light = await background();
    await setTheme('dark');
    assert.notEqual(await background(), light, `${selector} resolves each theme's field surface`);
  } finally {
    await setTheme(original);
  }
}

function localConfig() {
  const path = join(root, 'apps/web/.env.local');
  if (!existsSync(path)) throw new Error('Start the local Supabase stack and generate apps/web/.env.local first.');
  const values: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  const url = new URL(values.SUPABASE_URL || 'http://invalid');
  if (
    url.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.port !== String(Number(testSupabasePort)) ||
    !values.SUPABASE_PUBLISHABLE_KEY
  ) {
    throw new Error(`Browser smoke tests require the local Supabase origin on port ${testSupabasePort}.`);
  }
  return { SUPABASE_URL: url.origin, SUPABASE_PUBLISHABLE_KEY: values.SUPABASE_PUBLISHABLE_KEY };
}

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const cache = join(homedir(), '.cache/ms-playwright');
  const cached = existsSync(cache)
    ? readdirSync(cache)
        .filter((name) => /^chromium-\d+$/.test(name))
        .sort()
        .reverse()
        .map((name) => join(cache, name, 'chrome-linux64/chrome'))
    : [];
  const found = ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', ...cached].find(
    existsSync,
  );
  if (!found) throw new Error('Set CHROME_BIN to a Chrome or Chromium executable.');
  return found;
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

async function launchChrome() {
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), 'vocamori-phase2a-chrome-'));
  const chrome = spawn(
    findChrome(),
    [
      '--headless=new',
      '--no-sandbox',
      ...(webMode === 'start' ? ['--host-resolver-rules=MAP localhost 127.0.0.1'] : []),
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${port}`,
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      'about:blank',
    ],
    { env: process.env, stdio: 'ignore', detached },
  );
  browsers.push({ chrome, profile });
  const endpoint = `http://127.0.0.1:${port}`;
  const targets = async () => (await fetch(`${endpoint}/json/list`)).json();
  await waitFor(async () => (await targets()).some((target) => target.type === 'page'));

  return { endpoint, targets };
}

async function testTwoProfiles(targets, session, credentials, words) {
  const authenticate = async (action, account) => {
    const response = await fetch(`${webOrigin}/api/auth/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...account }),
    });
    const result = await response.json();
    if (!response.ok || !/^[0-9a-f-]{36}$/i.test(result.session?.userId))
      throw new Error('Local profile authentication failed');
    return result.session;
  };
  const second = await authenticate('sign-in', credentials);
  assert.equal(second.userId, session.userId);
  const other = await authenticate('sign-up', {
    email: `phase2a-${randomUUID()}@example.com`,
    password: `Test-${randomUUID()}`,
  });
  otherUserId = other.userId;
  const connect = async (list, account) => {
    const tab = await cdp((await list()).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await tab.call('Page.navigate', { url: `chrome-extension://${extensionId}/popup.html` });
    await waitFor(() => tab.evaluate('location.protocol==="chrome-extension:" && !!document.body'));
    const switchTo = (value) => tab.evaluate(`chrome.storage.local.set({session:${JSON.stringify(value)}})`);
    // Prime this profile's localhost connection before simulating offline writes.
    // A cold Next dev route must not count against the worker's request deadline.
    await tab.evaluate(`fetch('${webOrigin}/api/words').then(response=>response.status)`);
    await switchTo(account);
    const worker = await cdp(
      (
        await waitFor(async () =>
          (await list()).find(
            (t) => t.type === 'service_worker' && t.url === `chrome-extension://${extensionId}/background.js`,
          ),
        )
      ).webSocketDebuggerUrl,
    );
    const send = async (type, params = {}) => {
      const result = await tab.evaluate(`chrome.runtime.sendMessage(${JSON.stringify({ ...params, type })})`);
      if (result.error) throw new Error(type + ' ' + result.error);
      return result;
    };
    const read = async () => (await send('list-words')).words;
    const save = (word) =>
      send('save-word', {
        item: {
          word,
          context: 'Test',
          translation: 'nghĩa',
          deck: 'My words',
          sourceLanguage: 'en',
          targetLanguage: 'vi',
        },
      });
    return {
      tab,
      send,
      read,
      save,
      switchTo,
      disconnect: () =>
        worker.evaluate(
          `self.realFetch=self.fetch; self.fetch=(url,options)=>new URL(url).pathname.startsWith('/api/words') ? Promise.reject(new TypeError('Offline')) : self.realFetch(url,options); true`,
        ),
      reconnect: () => worker.evaluate('self.fetch=self.realFetch;delete self.realFetch;true'),
    };
  };
  const a = await connect(targets, session);
  const b = await connect((await launchChrome()).targets, second);
  await a.disconnect();
  assert.equal((await a.save('memory')).pending, true);
  assert.equal((await a.save('memory')).pending, true);
  assert.equal((await b.read()).length, 0);
  await a.switchTo(other);
  await a.reconnect();
  assert.equal((await a.read()).length, 0);
  assert.equal((await words()).length, 0);
  await a.switchTo(session);
  await a.read();
  const entries = await b.read();
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.word, 'memory');
  console.log('PASS: two Chrome profiles, offline save, account isolation and one copy on reconnect.');
  const grade = { wordId: entry.id, grade: 'good', clientMutationId: randomUUID() };
  for (const auth of [session, second]) {
    const result = await fetch(`${webOrigin}/api/reviews`, {
      method: 'POST',
      headers: { authorization: `Bearer ${auth.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(grade),
    });
    assert.equal(result.status, 200);
  }
  const current = (await a.read())[0];
  assert.equal(current.srs.reps, 1);
  await a.disconnect();
  await a.send('move-word', { ...current, deck: 'Browser deck' });
  await b.send('update-word', { ...entry, translation: 'trí nhớ' });
  await a.reconnect();
  await a.read();
  const previousPage = await b.tab.evaluate('performance.timeOrigin');
  await b.tab.call('Page.reload');
  await waitFor(() =>
    b.tab.evaluate(`performance.timeOrigin !== ${previousPage} && document.readyState==="complete" && !!document.body`),
  );
  const moved = (await b.read())[0];
  assert.equal(moved.deck, 'Browser deck');
  assert.equal(moved.translation, 'trí nhớ');
  assert.equal(moved.srs.dueAt, current.srs.dueAt);
  assert.equal(moved.srs.reps, 1);
  const staged = await b.send('stage-word-deletion', moved);
  await b.send('cancel-word-deletion', { operationId: staged.operation.id });
  assert.equal((await b.read())[0].id, entry.id);
  console.log(
    'PASS: offline move preserves another profile’s meaning, Undo, repeated grade and schedule after reload.',
  );
  await a.disconnect();
  await a.send('move-word', { ...moved, deck: 'My words' });
  await a.send('update-word', { ...moved, translation: 'nhớ' });
  await a.save('survivor');
  await b.send('stage-word-deletion', moved);
  await waitFor(
    async () => {
      await b.send('list-pending-undo');
      return (await words()).length === 0;
    },
    15000,
    'deletion on profile B',
  );
  await a.reconnect();
  await a.read();
  assert.deepEqual(
    (await b.read()).map((item) => item.word),
    ['survivor'],
  );
  assert.equal((await a.send('list-rejected-sync')).items.length, 2);
  await a.switchTo(other);
  assert.equal((await a.send('list-rejected-sync')).items.length, 0);
  console.log(
    'PASS: remote deletion survives stale move and edit, other saves sync, only the owner can inspect conflicts.',
  );
  // A full capture has no remote ID. It must also respect deletion, even
  // when the device that captured it has a clock ahead of the server.
  await a.switchTo(session);
  const survivor = (await a.read())[0];
  const reviewed = await b.send('review-word', { ...survivor, grade: 'good' });
  assert.equal(reviewed.srs.reps, 1);
  assert.ok(!reviewed.pending);
  const beforeDeletion = (await b.read())[0];
  assert.equal(beforeDeletion.srs.dueAt, reviewed.srs.dueAt);
  await a.disconnect();
  assert.equal((await a.save('survivor')).pending, true);
  await a.tab.evaluate(`(async () => {
    const {savedWords} = await chrome.storage.local.get('savedWords');
    const stale = savedWords.find(entry => entry.word === 'survivor');
    stale.savedAt += 3600000;
    await chrome.storage.local.set({savedWords});
  })()`);
  await a.save('independent');
  await b.send('stage-word-deletion', beforeDeletion);
  await waitFor(
    async () => {
      await b.send('list-pending-undo');
      return (await words()).length === 0;
    },
    15000,
    'committed deletion before capture replay',
  );
  await a.reconnect();
  await a.read();
  assert.deepEqual(
    (await b.read()).map((item) => item.word),
    ['independent'],
  );
  const conflicts = (await a.send('list-rejected-sync')).items;
  const rejected = conflicts.find((entry) => entry.item.word === 'survivor');
  assert.ok(rejected?.item.deletionId);
  assert.equal(rejected.item.translation, 'nghĩa');
  await a.switchTo(other);
  assert.equal((await a.send('list-rejected-sync')).items.length, 0);
  await a.switchTo(session);
  await a.tab.call('Page.navigate', { url: `chrome-extension://${extensionId}/vocabulary.html` });
  await waitFor(
    () => a.tab.evaluate('document.querySelector("#inspect-sync")?.hidden === false'),
    15000,
    'conflict in the Side Panel',
  );
  await a.tab.evaluate('document.querySelector("#inspect-sync").click()');
  const retry = `[...document.querySelectorAll('#rejected-sync-dialog[open] section')].find(section=>[...section.querySelectorAll('input')].some(input=>input.value==='survivor'))`;
  await waitFor(
    () => a.tab.evaluate(`${retry}?.textContent.includes('start a new review schedule')`),
    10000,
    'deletion warning',
  );
  await a.tab.evaluate(
    `[...${retry}.querySelectorAll('button')].find(button=>button.textContent==='Save again').click()`,
  );
  await waitFor(async () => (await words()).some((item) => item.word === 'survivor'), 10000, 'explicit new capture');
  const restored = (await b.read()).filter((item) => item.word === 'survivor');
  assert.equal(restored.length, 1);
  assert.notEqual(restored[0].id, beforeDeletion.id);
  assert.equal(restored[0].srs.reps, 0);
  assert.equal(restored[0].srs.stage, 'new');
  console.log('PASS: deletion wins over a fast offline clock. Only explicit Inspector retry starts a new schedule.');
}

async function installPlayerFixture(page) {
  const homeFixture = `<!doctype html><html><head><style>
    :root{--color-bg-surface:magenta;--color-study-surface:magenta}
    body{margin:0;background:#222}.preview-card{width:min(320px,100%);height:180px;position:relative}
    .preview-card video{width:100%;height:100%}.ytp-caption-window-container{position:absolute;bottom:24px;left:0;right:0}
  </style></head><body><div class="preview-card"><video></video><div class="ytp-caption-window-container"><span class="ytp-caption-segment">Preview card caption must stay native</span></div></div>
  <div id="editor-fixture" contenteditable="plaintext-only" style="color:white"><span>Editable sentence</span></div>
  <p id="reader-highlight-fixture">Photosynthesis</p><pre id="code-highlight-fixture">Photosynthesis</pre>
  <p id="partial-highlight-fixture">anti<em>Photosynthesis</em></p>
  <p id="bubble-fixture" style="color:white">Exemplary</p></body></html>`;
  const watchFixture = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    :root{--color-study-text:magenta;--radius-pill:0px}
    *{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#202020;color:#fff;font:14px Arial}
    ytd-watch-flexy{display:block;width:min(960px,calc(100vw - 32px));margin:24px auto}
    #movie_player{position:relative;width:100%;height:auto;aspect-ratio:16/9;background:#000;overflow:hidden}
    #movie_player video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    .ytp-caption-window-container{position:absolute;left:0;right:0;bottom:64px;text-align:center;color:white}
    .ytp-chrome-bottom{position:absolute;left:0;right:0;bottom:0;height:56px;background:#000b;opacity:1}
    .related-preview{width:240px;height:135px;position:relative;margin-top:18px}
  </style></head><body>
  <ytd-watch-flexy hidden video-id="stale123456"></ytd-watch-flexy>
  <ytd-watch-flexy video-id="abcdefghijk">
    <div id="movie_player" class="html5-video-player"><video></video>
      <div class="ytp-caption-window-container"><span class="ytp-caption-segment"></span></div>
      <div class="ytp-chrome-bottom"></div>
    </div>
    <div class="related-preview"><video></video><span class="ytp-caption-segment">Adjacent preview caption must be ignored</span></div>
  </ytd-watch-flexy>
  <script>
    const player = document.querySelector('#movie_player');
    const cc = document.createElement('button');
    cc.className = 'ytp-subtitles-button';
    cc.setAttribute('aria-pressed', 'false');
    let switches = 0;
    cc.onclick = () => {
      cc.setAttribute('aria-pressed', String(++switches % 2 === 1));
      if (switches === 3) {
        player.querySelector('video').currentTime = 12;
        player.querySelector('.ytp-caption-segment').textContent = 'Hello captured subtitle';
      }
    };
    player.append(cc);
  </script></body></html>`;
  page.on('Fetch.requestPaused', (event) => {
    if (event.resourceType === 'Document') {
      const body = event.request.url.includes('/watch?') ? watchFixture : homeFixture;
      void page.call('Fetch.fulfillRequest', {
        requestId: event.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
        body: Buffer.from(body).toString('base64'),
      });
    } else void page.call('Fetch.continueRequest', { requestId: event.requestId });
  });
  await page.call('Fetch.enable', { patterns: [{ urlPattern: 'https://www.youtube.com/*', requestStage: 'Request' }] });
}
async function checkQuickControls(page) {
  // A ready player with empty CC must recover before the learner opens the lesson.
  await page.call('Page.navigate', { url: 'https://www.youtube.com/watch?v=abcdefghijk&case=automatic' });
  const automaticRoot = 'document.querySelector("#movie_player #vocamori-extension-root")?.shadowRoot';
  await waitFor(() => page.evaluate(`!!${automaticRoot}`));
  await page.evaluate(`(() => {
    const watch=document.querySelector('ytd-watch-flexy[video-id="abcdefghijk"]');
    const video=watch.querySelector('#movie_player video');
    const description=document.createElement('ytd-video-description-transcript-section-renderer');
    description.innerHTML='<div id="primary-button"><button>Show transcript</button></div>';
    window.opens=0;
    description.querySelector('button').onclick=()=>{
      window.opens++;
      const panel=document.createElement('ytd-engagement-panel-section-list-renderer');
      panel.setAttribute('visibility','ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
      panel.innerHTML='<button aria-label="Close"></button><transcript-segment-view-model><span class="ytwTranscriptSegmentViewModelTimestamp">0:10</span><span role="text">First automatic line</span></transcript-segment-view-model><transcript-segment-view-model><span class="ytwTranscriptSegmentViewModelTimestamp">0:17</span><span role="text">Second automatic line</span></transcript-segment-view-model>';
      for(let index=0;index<18;index++) {
        const row=panel.lastElementChild.cloneNode(true);
        row.querySelector('.ytwTranscriptSegmentViewModelTimestamp').textContent='0:'+(21+index*2);
        row.querySelector('[role=text]').textContent=index===0
          ? 'After college, she asked, “Ready?!” (Yes.)'
          : 'Later line '+index;
        panel.append(row);
      }
      panel.querySelector('button').onclick=()=>panel.remove();
      watch.append(panel);
    };
    watch.append(description);
    // Real media metadata is shared across the page and the MV3 isolated world.
    const audio=new Uint8Array(44+8000*60);
    const view=new DataView(audio.buffer);
    for(const [offset,label] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])audio.set(new TextEncoder().encode(label),offset);
    for(const [offset,value] of [[4,audio.length-8],[16,16],[24,8000],[28,8000],[40,audio.length-44]])view.setUint32(offset,value,true);
    for(const [offset,value] of [[20,1],[22,1],[32,1],[34,8]])view.setUint16(offset,value,true);
    audio.fill(128,44);
    video.onloadedmetadata=()=>video.currentTime=12;
    video.src=URL.createObjectURL(new Blob([audio],{type:'audio/wav'}));
  })()`);
  await waitFor(() =>
    page.evaluate(`${automaticRoot}?.querySelector('.original')?.textContent==='First automatic line'`),
  );
  await page.evaluate(`(()=>{
    const video=document.querySelector('#movie_player video');
    video.currentTime=18;
    video.dispatchEvent(new Event('seeked'));
  })()`);
  await waitFor(() =>
    page.evaluate(`${automaticRoot}?.querySelector('.original')?.textContent==='Second automatic line'`),
  );
  assert.deepEqual(
    await page.evaluate(
      `[window.opens, !!document.querySelector('ytd-engagement-panel-section-list-renderer'),!!document.querySelector('#vocamori-study-panel'),${automaticRoot}.querySelector('.drawer').classList.contains('off')]`,
    ),
    [1, false, false, true],
  );
  assert.equal(
    await page.evaluate(`(() => {
    const line = ${automaticRoot}.querySelector('.original');
    const words = [...line.querySelectorAll('.word')];
    return line.dataset.ink==='mint' && words.every(word=>!word.disabled && word.offsetWidth>0)
      && words.some(word=>{const fill=parseFloat(word.style.getPropertyValue('--read'));return fill>0 && fill<100});
  })()`),
    true,
    'Timed captions show the entire line with a partial Karaoke fill after seeking',
  );
  console.log('PASS: Empty CC uses the watch transcript once without opening Learn or leaving a panel open.');

  // Model both current nested controls and the legacy flat bar. Dispatch real
  // keyboard events so the menu follows the same path as an installed Extension.
  const trigger = 'document.querySelector("#movie_player .vocamori-control")';
  const menu = `${automaticRoot}.querySelector('.player-menu')`;
  const openControls = async () => {
    await page.evaluate(`${trigger}.focus()`);
    await pressKey(page, 'Enter', 13);
    await waitFor(() => page.evaluate(`!!${menu}?.offsetWidth`), 5000, 'VocaMori player menu');
  };
  const activateMenuItem = async (selector: string) => {
    await page.evaluate(`${menu}.querySelector('${selector}').focus()`);
    await pressKey(page, 'Enter', 13);
  };
  await page.evaluate(`(()=>{
    const bar=document.querySelector('#movie_player .ytp-chrome-bottom');
    bar.innerHTML='<div class="ytp-right-controls"><div class="ytp-right-controls-left"><button class="ytp-settings-button">Settings</button></div></div>';
    const group=bar.querySelector('.ytp-right-controls-left');
    group.style.cssText='display:flex;height:40px;float:right';
    const cc=document.querySelector('#movie_player .ytp-subtitles-button');
    cc.textContent='CC';
    group.prepend(cc);
  })()`);
  await waitFor(() => page.evaluate(`!!${trigger}?.offsetWidth && ${automaticRoot}.querySelector('.hud').hidden`));
  assert.equal(await page.evaluate(`${trigger}.nextElementSibling.classList.contains('ytp-subtitles-button')`), true);
  await openControls();
  const dimensions = await page.evaluate(
    `[document.querySelector('#movie_player').clientHeight,${menu}.scrollHeight,${menu}.clientHeight]`,
  );
  assert.ok(dimensions[1] <= dimensions[2] + 1, `Quick controls fit the standard player (${dimensions})`);
  assert.deepEqual(
    await page.evaluate(`(()=>{
    const box=${menu}.getBoundingClientRect();
    const player=document.querySelector('#movie_player').getBoundingClientRect();
    const caption=${automaticRoot}.querySelector('.caption').getBoundingClientRect();
    const bar=document.querySelector('#movie_player .ytp-chrome-bottom').getBoundingClientRect();
    return [${trigger}.getAttribute('aria-expanded'),${automaticRoot}.activeElement?.classList.contains('player-learn'),
      box.right<=player.right && box.top>=player.top && box.bottom<=bar.top,box.bottom<=caption.top && Math.abs((caption.left+caption.right-player.left-player.right)/2)<2,${menu}.scrollWidth<=${menu}.clientWidth];
  })()`),
    ['true', true, true, true, true],
  );
  await pressKey(page, 'Escape', 27);
  assert.equal(await page.evaluate(`document.activeElement===${trigger} && ${menu}.hidden`), true);
  await openControls();
  assert.equal(await page.evaluate(`${menu}.querySelector('.player-source').checkVisibility()`), false);
  assert.equal(await page.evaluate(`${menu}.querySelectorAll('.player-switch[role=switch]').length`), 5);
  await activateMenuItem('.player-advanced summary');
  await activateMenuItem('.player-appearance summary');
  await pressKey(page, 'Escape', 27);
  assert.equal(
    await page.evaluate(
      `!${menu}.querySelector('.player-appearance').open && ${menu}.querySelector('.player-advanced').open`,
    ),
    true,
  );
  await waitFor(() => page.evaluate(`${menu}.querySelector('.player-source').checkVisibility()`));
  await page.evaluate(`${menu}.querySelector('.player-source').focus()`);
  await pressKey(page, 'End', 35);
  await waitFor(
    () =>
      page.evaluate(
        `window.opens===1 && ${menu}.querySelector('.player-source').value==='transcript' && ${automaticRoot}.querySelector('.original').textContent==='Second automatic line'`,
      ),
    5000,
    'pin the existing transcript without reopening YouTube’s panel',
  );
  await activateMenuItem('.player-more');
  await waitFor(() =>
    page.evaluate(
      `${menu}.hidden && ${automaticRoot}.activeElement?.dataset.control==='tools' && !!${automaticRoot}.querySelector('.hud').offsetWidth`,
    ),
  );
  await pressKey(page, 'Escape', 27);
  await waitFor(() =>
    page.evaluate(`document.activeElement===${trigger} && ${automaticRoot}.querySelector('.hud').hidden`),
  );
  await openControls();
  await activateMenuItem('.player-power');
  await waitFor(() =>
    page.evaluate(
      `${trigger}.dataset.off==='true' && !${automaticRoot}.querySelector('.caption').offsetWidth && !document.querySelector('#movie_player').classList.contains('vocamori-captions-active')`,
    ),
  );
  await activateMenuItem('.player-power');
  await waitFor(() =>
    page.evaluate(`${trigger}.dataset.off==='false' && ${automaticRoot}.querySelector('.caption').offsetWidth>0`),
  );
  assert.deepEqual(await page.evaluate(`[window.opens,${menu}.querySelector('.player-source').value]`), [
    1,
    'transcript',
  ]);
  await activateMenuItem('.player-learn');
  await waitFor(() =>
    page.evaluate(
      `${menu}.hidden && ${automaticRoot}.querySelector('.hud').hidden && !!${automaticRoot}.querySelector('.drawer').offsetWidth
        && !${automaticRoot}.querySelector('.lesson-stats').offsetWidth && !${automaticRoot}.querySelector('.use-transcript').offsetWidth`,
    ),
  );
  await page.evaluate(`${automaticRoot}.querySelector('.drawer-close').click()`);
  await waitFor(() =>
    page.evaluate(`document.activeElement===${trigger} && ${automaticRoot}.querySelector('.hud').hidden`),
  );
  return { automaticRoot, trigger, menu, openControls, activateMenuItem };
}

// Reuse the timed track and real media clock from checkQuickControls.
async function checkLessonLayouts(page, resize, { openControls, activateMenuItem, automaticRoot }) {
  await resize(1380, 860);
  await page.evaluate(`(() => {
    const player=document.querySelector('#movie_player');
    const watch=player.closest('ytd-watch-flexy');
    watch.style.margin='20px';
    const below=document.createElement('div');
    below.id='below';
    below.innerHTML='<h1>Video title</h1><div id="comments">Comments</div>';
    const secondary=document.createElement('div');
    secondary.id='secondary';
    secondary.style.cssText='position:absolute;left:1000px;top:20px;width:360px';
    secondary.innerHTML='<div id="recommendations">More videos</div>';
    watch.append(below,secondary);
    const video=player.querySelector('video');
    video.classList.add('html5-main-video');
    window.lessonFixture={video,player};
    player.style.height='';
    video.muted=true;
    video.currentTime=12;
  })()`);
  await waitFor(() =>
    page.evaluate(`${automaticRoot}.querySelector('.original').textContent==='First automatic line'`),
  );
  await page.evaluate('lessonFixture.frame=lessonFixture.player.getBoundingClientRect().toJSON()');
  const panel = 'document.querySelector("#vocamori-study-panel")';
  const lesson = panel + '.shadowRoot';
  const toggle = lesson + '.querySelector(".lesson-layout")';
  const deck = 'document.querySelector("#vocamori-study-deck")';
  const open = async () => {
    await openControls();
    await activateMenuItem('.player-learn');
    await waitFor(() => page.evaluate(`${panel}?.parentElement.id==='secondary'`), 5000, 'default side panel');
  };
  const checkSide = async () => {
    assert.ok(
      await page.evaluate(`(() => {
      const {player,frame,video}=lessonFixture;
      const sibling=document.querySelector('#recommendations');
      const shortcuts=[...${lesson}.querySelectorAll('.lesson-footer .mode-write,.lesson-footer .mode-speak')];
      const title=${lesson}.querySelector('.lesson-bar').getBoundingClientRect();
      const head=${lesson}.querySelector('.drawer-head');
      const actions=['.timeline-count','.find-line','.lesson-layout','.guide-toggle','.drawer-close'];
      if(head.offsetHeight>48 || !actions.every(selector=>{
        const box=head.querySelector(selector).getBoundingClientRect();
        return box.width>0 && box.top>=title.top && box.bottom<=title.bottom;
      }) || head.querySelector('.vocabulary-tab').offsetWidth || !${lesson}.querySelector('.lesson-footer .loop-ab').offsetWidth) return false;
      return !document.documentElement.hasAttribute('data-vocamori-study') && !${deck} &&
        player.querySelector('video')===video && !video.classList.contains('vocamori-lesson-video') &&
        JSON.stringify(frame)===JSON.stringify(player.getBoundingClientRect().toJSON()) &&
        ${toggle}.getAttribute('aria-label')==='Focus mode' && ${toggle}.offsetWidth>0 &&
        !${lesson}.querySelector('.study-modes,.exercise') && ${lesson}.querySelector('.mode-watch').textContent==='Subtitles' &&
        shortcuts.length===2 && shortcuts.every(btn=>btn.offsetWidth && btn.getBoundingClientRect().top>=title.bottom &&
          btn.title.includes('Focus mode') && btn.scrollWidth<=btn.clientWidth) &&
        ${panel}.getBoundingClientRect().left>=frame.right &&
        sibling.getBoundingClientRect().top>=${panel}.getBoundingClientRect().bottom &&
        ['#comments','#below h1','#recommendations','.ytp-chrome-bottom'].every(selector=>
          document.querySelector(selector).checkVisibility({visibilityProperty:true}));
    })()`),
      'Side Panel keeps the original player, page content and controls visible',
    );
  };
  await openControls();
  await activateMenuItem('.player-focus');
  await waitFor(
    () => page.evaluate(`!!${deck}?.offsetWidth && !!${lesson}.querySelector('.timeline')`),
    5000,
    'Focus directly from menu',
  );
  await page.evaluate(`${lesson}.querySelector('.drawer-close').click()`);
  await open();
  await checkSide();
  assert.ok(
    await page.evaluate(`(() => {
    const root=${lesson}, more=root.querySelector('.guide-toggle');
    more.click();
    const terms=root.querySelector('.vocabulary-tab');
    if (!terms.offsetWidth) return false;
    terms.click();
    if (!root.querySelector('.lesson-vocabulary').offsetWidth || root.querySelector('.timeline').offsetWidth) return false;
    root.querySelector('.vocabulary-back').click();
    return root.activeElement===more && more.getAttribute('aria-expanded')==='false' && !!root.querySelector('.timeline').offsetWidth;
  })()`),
    'Vocabulary opens from More and returns to Subtitles',
  );
  await page.evaluate(`${toggle}.focus();lessonFixture.video.play()`);
  await pressKey(page, 'Enter', 13);
  await waitFor(() => page.evaluate(`!!${deck}?.offsetWidth`), 5000, 'focused reading area');
  assert.ok(
    await page.evaluate(`(() => {
    const {video,player}=lessonFixture;
    return !video.paused && video.currentTime>=12 && video.currentTime<17 &&
      player.querySelector('video')===video && ${toggle}.getAttribute('aria-label')==='Back to panel' &&
      ${lesson}.activeElement===${toggle} &&
      !document.querySelector('#comments').checkVisibility({visibilityProperty:true}) &&
      player.querySelector('.ytp-chrome-bottom').checkVisibility({visibilityProperty:true}) &&
      ${deck}.shadowRoot.querySelector('.study-source').textContent==='First automatic line';
  })()`),
    'Keyboard focus, playback and caption survive entry into Focus Mode',
  );
  await page.evaluate('lessonFixture.video.pause();lessonFixture.video.currentTime=21.25');
  const source = `${deck}.shadowRoot.querySelector('.study-source')`;
  await waitFor(() => page.evaluate(`${source}.textContent==='After college, she asked, “Ready?!” (Yes.)'`));
  assert.ok(
    await page.evaluate(`(() => {
      const line=${source};
      const words=[...line.querySelectorAll('button.guide-word')];
      if (words.map(word=>word.textContent).join(' ')!=='After college she asked Ready Yes') return false;
      const groups=[...line.querySelectorAll('.caption-term')];
      if (groups.length!==4) return false;
      const range=document.createRange();
      for (const width of [225,320,425,600]) {
        line.style.width=width+'px';
        if (line.scrollWidth>line.clientWidth) return false;
        for (const group of groups) {
          const word=group.querySelector('button');
          const bounds=word.getBoundingClientRect();
          for (const node of group.childNodes) {
            if (node.nodeType!==Node.TEXT_NODE) continue;
            range.selectNodeContents(node);
            const mark=range.getBoundingClientRect();
            if (!mark.width || mark.top>=bounds.bottom || mark.bottom<=bounds.top) return false;
          }
        }
      }
      line.style.removeProperty('width');
      return true;
    })()`),
    'Focus Mode keeps punctuation on the same line as its clickable word at every reading width',
  );
  await page.evaluate('lessonFixture.video.currentTime=18');
  await waitFor(() =>
    page.evaluate(`${deck}.shadowRoot.querySelector('.study-source').textContent==='Second automatic line'`),
  );
  await pressKey(page, 'Enter', 13);
  await checkSide();
  assert.deepEqual(
    await page.evaluate(`[lessonFixture.video.paused,lessonFixture.video.currentTime,
    ${automaticRoot}.querySelector('.original').textContent]`),
    [true, 18, 'Second automatic line'],
  );

  await page.evaluate(`${lesson}.querySelector('.mode-write').click()`);
  await waitFor(
    () => page.evaluate(`${deck}?.shadowRoot.activeElement?.matches('textarea')`),
    5000,
    'Dictation opens Focus Mode',
  );
  await page.call('Input.insertText', { text: 'Second automatic line' });
  await page.evaluate(`(() => {
    const input=${deck}.shadowRoot.activeElement;
    input.setSelectionRange(3,7);
    lessonFixture.input=input;
  })()`);
  const selection = (root) =>
    page.evaluate(`(() => {
    const input=${root}.activeElement;
    return [input===lessonFixture.input,input?.value,input?.selectionStart,input?.selectionEnd];
  })()`);
  const draft = [true, 'Second automatic line', 3, 7];
  assert.deepEqual(await selection(deck + '.shadowRoot'), draft);
  await resize(390, 720);
  await page.evaluate("document.querySelector('#secondary').hidden=true");
  await waitFor(() => page.evaluate("document.documentElement.dataset.vocamoriStudy==='stack'"));
  assert.deepEqual(await selection(lesson), draft);
  await pressKey(page, 'Escape', 27);
  await waitFor(
    () =>
      page.evaluate(`!!${lesson}.querySelector('.timeline') && !${lesson}.querySelector('.exercise') &&
    document.documentElement.dataset.vocamoriStudy==='stack'`),
    5000,
    'Escape to focused subtitles',
  );
  await pressKey(page, 'Escape', 27);
  await waitFor(() => page.evaluate(`${panel}?.parentElement.id==='below'`), 5000, 'Escape to panel');
  await page.evaluate(`${lesson}.querySelector('.mode-write').click()`);
  assert.equal(await page.evaluate(`${lesson}.activeElement?.value`), draft[1]);
  await pressKey(page, 'Enter', 13);
  await waitFor(
    () => page.evaluate(`${lesson}.querySelector('.practice-result').textContent.includes('100%')`),
    5000,
    'grade original cue',
  );
  await page.evaluate(`${toggle}.click()`);
  assert.ok(
    await page.evaluate(`!${lesson}.querySelector('.exercise') && !document.documentElement.dataset.vocamoriStudy &&
    [...${lesson}.querySelectorAll('.cue-badge')].some(b=>b.textContent.includes('100%'))`),
    'Back to panel retains grade',
  );
  await page.evaluate(`${lesson}.querySelector('.drawer-close').click()`);
  await resize(1380, 860);
  await page.evaluate("document.querySelector('#secondary').hidden=false");
  await waitFor(() => page.evaluate("!!document.querySelector('.vocamori-control')?.offsetWidth"));
  await open();
  await checkSide();
  const timeline = lesson + '.querySelector(".timeline")';
  await page.evaluate(`(() => {
    const list=${timeline};
    list.dispatchEvent(new WheelEvent('wheel'));
    list.scrollTop=400;
    ${toggle}.click();
  })()`);
  for (const focused of [true, false]) {
    await page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    assert.ok(
      await page.evaluate(`${timeline}.scrollTop>300 && !${lesson}.querySelector('.follow-lines').hidden`),
      'Manually scrolled subtitles stay in place across layouts',
    );
    if (focused) await page.evaluate(`${toggle}.click()`);
  }
  await resize(320, 655);
  await page.evaluate("document.querySelector('#secondary').hidden=true");
  await waitFor(
    () => page.evaluate(`${panel}?.parentElement.id==='below' && ${timeline}.scrollTop>0`),
    5000,
    'manual reading position on narrow screens',
  );
  assert.ok(
    await page.evaluate(`(() => {
    const bounds=${panel}.getBoundingClientRect();
    const header=${lesson}.querySelector('.drawer-head');
    const footer=${lesson}.querySelector('.lesson-footer');
    return bounds.left>=0 && bounds.right<=innerWidth && header.scrollWidth<=header.clientWidth &&
      header.offsetHeight<=48 && footer.scrollWidth<=footer.clientWidth && footer.offsetHeight<=50;
  })()`),
    'The complete panel header fits at 320px',
  );
  await resize(1380, 860);
  await page.evaluate("document.querySelector('#secondary').hidden=false");
  await waitFor(
    () => page.evaluate(`${panel}?.parentElement.id==='secondary' && ${timeline}.scrollTop>0`),
    5000,
    'manual reading position after redocking',
  );
  await page.evaluate(`${lesson}.querySelector('.find-line').click()`);
  await page.call('Input.insertText', { text: 'Second' });
  await page.evaluate(`${toggle}.click()`);
  assert.equal(await page.evaluate(`${lesson}.activeElement?.value`), 'Second');
  await page.evaluate("document.querySelector('#vocamori-exit-study').click()");
  assert.equal(await page.evaluate(`${lesson}.activeElement?.value`), 'Second');
  await pressKey(page, 'Escape', 27);
  await page.evaluate(`${lesson}.querySelector('.mode-speak').click()`);
  await page.evaluate(`(() => {
    const root=${lesson};
    lessonFixture.exercise=root.querySelector('.exercise');
    root.querySelector('.voice-eye').click();
  })()`);
  for (const width of [390, 1380]) {
    await resize(width, 860);
    await waitFor(() =>
      page.evaluate(`document.documentElement.dataset.vocamoriStudy==='${width < 880 ? 'stack' : 'deck'}'`),
    );
    assert.ok(
      await page.evaluate(`(() => {
      const practice=${lesson}.querySelector('.exercise');
      return practice===lessonFixture.exercise && practice.dataset.blind==='true' &&
        !!${deck}===${width >= 880} && practice.querySelector('.cue-orig').hidden &&
        ${timeline}?.offsetHeight>0 && ${timeline}.getBoundingClientRect().bottom<=practice.getBoundingClientRect().top+1;
    })()`),
      'Shadowing keeps the same exercise and hidden original through responsive layout changes',
    );
  }
  await page.evaluate(`${lesson}.querySelector('.voice-close').click()`);
  assert.ok(await page.evaluate(`!!${deck} && !${lesson}.querySelector('.exercise') && !!${timeline}`));
  assert.ok(
    await page.evaluate(`(() => {
    const root=${lesson}, gear=root.querySelector('.guide-toggle').getBoundingClientRect();
    return root.elementFromPoint(gear.x+gear.width/2,gear.y+gear.height/2)?.matches('.guide-toggle');
  })()`),
    'Follow playback leaves display settings reachable',
  );
  await page.evaluate(`${deck}.shadowRoot.querySelector('.deck-dictate').click()`);
  await page.evaluate(`${deck}.shadowRoot.querySelector('.exit-writing').click()`);
  assert.ok(await page.evaluate(`!!${deck} && !!${timeline} && !${deck}.shadowRoot.querySelector('.exercise')`));
  await page.evaluate(`${lesson}.querySelector('.mode-speak').click()`);
  await page.evaluate("document.querySelector('#vocamori-exit-study').click()");
  await checkSide();
  await pressKey(page, 'Escape', 27);
  await waitFor(() => page.evaluate(`!${panel}`), 5000, 'last Escape closes panel');
  console.log('PASS: YouTube Side Panel and Focus Mode preserve playback, timed captions, selection and grading.');
}

async function checkGuestWorkspace() {
  const { targets } = await launchChrome();
  const page = await cdp((await targets()).find((t) => t.type === 'page').webSocketDebuggerUrl);
  const visit = async (file: string, selector: string) => {
    await page.call('Page.navigate', { url: `chrome-extension://${extensionId}/${file}.html` });
    await waitFor(() => page.evaluate(`!!document.querySelector('${selector}')`), 10000, file);
  };
  const click = async (selector: string) => page.evaluate(`document.querySelector('${selector}').click()`);
  const visible = async (selector: string) =>
    waitFor(() => page.evaluate(`!!document.querySelector('${selector}')?.offsetWidth`), 5000, selector);
  const resize = (width: number, height: number) =>
    page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  // These are Extension documents in tabs. Chrome sizes its toolbar popup independently.
  const zoom = async (factor: number) => {
    await page.evaluate(`(async()=>{
      const {id}=await chrome.tabs.getCurrent();
      await chrome.tabs.setZoom(id,${factor});
    })()`);
    await waitFor(() => page.evaluate(`Math.abs(devicePixelRatio-${factor})<0.01`), 5000, 'tab zoom ' + factor);
  };
  await visit('popup', '#quick-lookup-form');
  await resize(320, 500);
  assert.equal(await page.evaluate('document.querySelectorAll("[data-popup-tab]").length'), 0);
  await page.evaluate(`chrome.storage.sync.set({uiLanguage:'en',vocabularyDecks:['A','B'],activeDeck:'A'})`);
  await page.evaluate(`(async()=>{
 const send=chrome.runtime.sendMessage.bind(chrome.runtime);
 chrome.runtime.sendMessage=(msg,...args)=>msg.type==='lookup-word'?queueMicrotask(()=>args[0]({translation:'a'.repeat(500),definitions:[{definition:'meaning'.repeat(70)}]})):send(msg,...args);
 for(let i=0;i<55;i++)await send({type:'save-word',item:{word:'sample'+i,sourceLanguage:'en',targetLanguage:'vi',translation:'meaning'+i,deck:i%2?'A':'B',context:'sample'+i}});
 })()`);
  await setSearch(page, '#quick-lookup-input', 'word');
  await click('#quick-lookup-form button');
  await visible('.ql-save-btn');
  await resize(368, 600);
  for (const factor of [1.25, 1.5, 2]) {
    await zoom(factor);
    assert.ok(
      await page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth'),
      'lookup overflow at ' + factor,
    );
  }
  await zoom(1);
  await resize(320, 500);
  await click('.ql-edit');
  await visible('.ql-editor textarea');
  await setSearch(page, '.ql-editor textarea', '  ');
  await click('.ql-save-btn');
  await waitFor(() => page.evaluate("document.querySelector('#quick-lookup-status').textContent.includes('500')"));
  await setSearch(page, '.ql-editor textarea', 'a context-specific meaning');
  await setSearch(page, '.ql-editor label:last-child textarea', 'An edited example.');
  await click('.ql-save-btn');
  await waitFor(
    () => page.evaluate('document.querySelector(".ql-save-btn").textContent.includes("Saved")'),
    5000,
    'guest lookup save',
  );
  assert.equal(await page.evaluate('document.body.scrollWidth<=innerWidth'), true);
  assert.equal(
    await page.evaluate(
      'document.body.scrollHeight<=document.body.clientHeight+1 || getComputedStyle(document.body).overflowY==="visible"',
    ),
    true,
    'Popup has one scroll owner',
  );
  await page.evaluate(
    `chrome.sidePanel.open=async()=>{throw new Error("Panel unavailable")};window.close=()=>{};document.getElementById('open-settings').click()`,
  );
  const target = await waitFor(
    async () => (await targets()).find((target) => target.url === `chrome-extension://${extensionId}/vocabulary.html`),
    5000,
    'the fallback tab',
  );
  const fallback = await cdp(target.webSocketDebuggerUrl);
  await waitFor(
    () => fallback.evaluate('!!document.querySelector("#settings-home-view")?.offsetWidth'),
    5000,
    'fallback Settings',
  );
  await fallback.call('Page.close');
  await visit('vocabulary', '#word-search');
  await visible('#all-words .word-card');
  await resize(320, 400);
  assert.ok(await page.evaluate("document.querySelector('#word-search').getBoundingClientRect().bottom<=innerHeight"));
  await page.evaluate("document.querySelector('main').scrollTop=520");
  const beforeTab = await page.evaluate("document.querySelector('main').scrollTop");
  assert.ok(beforeTab > 0);
  // Pointer selection retains scroll without moving focus into the tab panel.
  await page.evaluate(
    "for(const tab of ['settings','vocab'])document.querySelector('#tab-btn-'+tab).dispatchEvent(new MouseEvent('click',{detail:1}))",
  );
  assert.equal(await page.evaluate("document.querySelector('main').scrollTop"), beforeTab);
  await setSearch(page, '#word-search', 'sample0');
  await visible('#practice-filtered');
  await click('#practice-filtered');
  await visible('#practice-stage .srs-word');
  assert.equal(await page.evaluate('document.querySelector(".srs-word").textContent'), 'sample0');
  await page.evaluate('document.querySelector("main").scrollTop=0');
  assert.ok(await page.evaluate("document.querySelector('.srs-word').getBoundingClientRect().bottom<=innerHeight"));
  await click('#practice-actions summary');
  await click('#practice-actions .row-menu-content > button');
  await visible('#practice-actions form input');
  assert.equal(
    await page.evaluate(
      "document.querySelectorAll('#practice-actions .row-menu-content > button').length > 0 && [...document.querySelectorAll('#practice-actions .row-menu-content > button')].every(el=>!el.offsetWidth)",
    ),
    true,
  );
  await setSearch(page, '#practice-actions form input', 'Revised in practice');
  await click('#practice-actions form button[type=submit]');
  await waitFor(
    () => page.evaluate("document.querySelector('#all-words .word-translation')?.textContent==='Revised in practice'"),
    7000,
    'editing in Practice',
  );
  assert.equal(await page.evaluate("document.querySelector('#practice-tab').hidden"), false);
  await click('[data-practice-mode=dictation]');
  await setSearch(page, '.inline-form input', 'unfinished');
  await click('#session-options summary');
  assert.equal(
    await page.evaluate(
      "document.querySelector('#practice-tab').innerText.split('Ratings update your review schedule.').length-1",
    ),
    1,
  );
  await page.evaluate(
    `document.querySelector('#practice-picker').value='A'; document.querySelector('#session-form').requestSubmit()`,
  );
  await visible('#pause-session');
  await click('#pause-session');
  await visible('#resume-session');
  await click('#resume-session');
  await waitFor(
    () => page.evaluate('document.querySelector(".inline-form input")?.value==="unfinished"'),
    5000,
    'resume draft',
  );
  await click('#tab-btn-vocab');
  assert.equal(await page.evaluate('document.querySelector("#word-search").value'), 'sample0');
  await page.evaluate(
    `const picker=document.querySelector('#deck-select');picker.value='B';picker.dispatchEvent(new Event('change'))`,
  );
  assert.equal(await page.evaluate('chrome.storage.sync.get("activeDeck").then(s=>s.activeDeck)'), 'A');
  await click('#toggle-word-selection');
  await click('#all-words input[type=checkbox]');
  assert.equal(await page.evaluate('document.querySelector("#practice-filtered").hidden'), true);
  await click('#practice-selected');
  await visible('#change-session');
  await click('#change-session button[value=cancel]');
  await waitFor(() => page.evaluate("!document.querySelector('#change-session').open"));
  assert.equal(await page.evaluate("document.querySelector('#all-words input[type=checkbox]').checked"), true);
  await click('#toggle-word-selection');
  await page.evaluate(
    "document.querySelector('#deck-select').value='all';document.querySelector('#deck-select').dispatchEvent(new Event('change'))",
  );
  await setSearch(page, '#word-search', 'a context-specific meaning');
  await waitFor(
    () => page.evaluate("document.querySelector('#all-words').innerText.includes('An edited example.')"),
    5000,
    'edited meaning and context reach the shelf',
  );
  await click('#shelf-tools > summary');
  await visible('#reading-history summary');
  await click('#reading-history summary');
  await visible('#reading-history .btn-secondary');
  await click('#reading-history .btn-secondary');
  await waitFor(
    () => page.evaluate('document.querySelector("#reading-history [aria-pressed=true]")!==null'),
    5000,
    'reading consent',
  );
  for (const language of ['vi', 'en']) {
    await page.evaluate(`chrome.storage.sync.set({uiLanguage:'${language}'})`);
    await waitFor(() => page.evaluate(`document.documentElement.lang==='${language}'`));
    await resize(400, 760);
    for (const factor of [1.25, 1.5, 2]) {
      await zoom(factor);
      for (const tab of ['vocab', 'practice', 'settings']) {
        await click('#tab-btn-' + tab);
        assert.ok(
          await page.evaluate(
            `[...document.querySelectorAll('.panel-content,.side-rail,.word-expand,.practice-tools,.menu-row-btn')].every(el=>el.scrollWidth<=el.clientWidth+1)`,
          ),
          'panel overflow ' + [factor, tab, language],
        );
      }
    }
    await zoom(1);
    for (const [w, h] of [
      [320, 400],
      [400, 500],
      [500, 720],
      [520, 600],
      [521, 600],
      [640, 360],
      [640, 800],
    ] as const) {
      await resize(w, h);
      for (const tab of ['vocab', 'practice', 'settings']) {
        await click('#tab-btn-' + tab);
        const fit = await page.evaluate(
          `[...document.querySelectorAll('.panel-content,.side-rail')].every(el=>el.scrollWidth<=el.clientWidth+1)`,
        );
        assert.ok(fit, `overflow at ${w}x${h} ${tab} ${language}`);
      }
      for (const dest of ['account', 'languages', 'reading', 'engines', 'access', 'highlights']) {
        await click('[data-open-subview=' + dest + ']');
        assert.ok(
          await page.evaluate(
            'document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+1',
          ),
          dest,
        );
        if (dest === 'account') {
          assert.ok(
            await page.evaluate(
              `(() => {const input=document.getElementById('email'), box=input.closest('.subview-card').getBoundingClientRect(), field=input.getBoundingClientRect();return field.left-box.left>=6 && box.right-field.right>=6})()`,
            ),
            'Room for the email focus outline',
          );
        }
        if (dest === 'engines') {
          assert.ok(
            await page.evaluate(
              `[...document.querySelectorAll('#subview-engines input[role=switch]')].filter(el=>el.offsetWidth).every(el=>{ const r=el.getBoundingClientRect(),label=el.closest('label').getBoundingClientRect();return r.height>=24 && label.right-r.right<=18 && r.width<=48; })`,
            ),
            'YouTube switches align with their labels',
          );
        }
        await click('#subview-' + dest + ' [data-back-settings]');
      }
    }
  }
  console.log(
    'PASS: guest lookup, 55 words, filtered practice, pause/resume, independent Deck, local history, EN/VI panel layouts.',
  );
  await resize(1280, 800);
  await installPlayerFixture(page);
  const { menu, openControls, activateMenuItem, automaticRoot } = await checkQuickControls(page);
  await page.evaluate("document.querySelector('#movie_player').style.height='321px'");
  await openControls();
  await waitFor(
    () => page.evaluate(`!!${menu}.querySelector('.player-adjust').offsetWidth`),
    5000,
    'shallow player controls',
  );
  assert.equal(
    await page.evaluate(
      `${menu}.scrollHeight<=${menu}.clientHeight+1 && !${menu}.querySelector('.player-mode').offsetWidth`,
    ),
    true,
  );
  await activateMenuItem('.player-adjust');
  assert.equal(
    await page.evaluate(
      `!!${menu}.querySelector('.player-mode').offsetWidth && !!${menu}.querySelector('.player-speed').offsetWidth`,
    ),
    true,
  );
  await pressKey(page, 'Escape', 27);
  assert.equal(
    await page.evaluate(
      `${automaticRoot}.activeElement===${menu}.querySelector('.player-adjust') && !${menu}.querySelector('.player-mode').offsetWidth`,
    ),
    true,
  );
  await pressKey(page, 'Escape', 27);
  await page.evaluate("document.querySelector('#movie_player').style.height='261px'");
  const captionTop = () => page.evaluate(`${automaticRoot}.querySelector('.caption').getBoundingClientRect().top`);
  await page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const beforeMenu = await captionTop();
  await openControls();
  assert.equal(await captionTop(), beforeMenu, 'opening the menu must not move captions');
  assert.ok(
    await page.evaluate(
      `${menu}.scrollHeight<=${menu}.clientHeight+1 && ${menu}.scrollWidth<=${menu}.clientWidth+1 && !!${menu}.querySelector('.player-current').textContent`,
    ),
    'short player quick controls fit',
  );
  await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 2, y: 2, button: 'left', clickCount: 1 });
  await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 2, button: 'left', clickCount: 1 });
  assert.ok(
    await page.evaluate(
      `${menu}.hidden && document.querySelector('.vocamori-control').getAttribute('aria-expanded')==='false'`,
    ),
    'outside pointer closes the menu',
  );
  await checkLessonLayouts(page, resize, { openControls, activateMenuItem, automaticRoot });
  console.log('PASS: integrated player menu, shortcuts, appearance, source selection, lesson, power and focus.');
}
// Run against a local sample-1 server with the matching opt-in extension.
async function checkBilingualLookup(
  browser?: Awaited<ReturnType<typeof launchChrome>>,
  signedIn?: { session: { userId: string }; words: () => Promise<any[]> },
) {
  const { endpoint, targets } = browser ?? (await launchChrome());
  const page = await cdp((await targets()).find((t) => t.type === 'page').webSocketDebuggerUrl);
  await page.call('Page.navigate', { url: `chrome-extension://${extensionId}/popup.html` });
  await waitFor(() => page.evaluate('!!document.querySelector("#quick-lookup-form")'));
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 360,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const pair = async (sourceLanguage: string, targetLanguage: string) => {
    await page.evaluate(
      `chrome.storage.sync.set(${JSON.stringify({ sourceLanguage, targetLanguage, uiLanguage: 'en' })})`,
    );
    await waitFor(() => page.evaluate(`document.querySelector('#source-language')?.value === '${sourceLanguage}'`));
  };
  const choose = async (word: string, meaning: string) => {
    await setSearch(page, '#quick-lookup-input', word);
    await page.evaluate('document.querySelector("#quick-lookup-form").requestSubmit()');
    const button = `[...document.querySelectorAll(".vm-senses button")].find(el=>el.textContent.trim()===${JSON.stringify(meaning)})`;
    await waitFor(() => page.evaluate(`!!${button}`), 12000, word);
    await page.evaluate(`${button}.focus()`);
    await pressKey(page, 'Enter', 13);
    await waitFor(() => page.evaluate(`${button}.getAttribute("aria-pressed")==="true"`));
    assert.equal(await page.evaluate('document.querySelector(".ql-head strong").textContent'), meaning);
  };
  await page.evaluate(`fetch('${webOrigin}/api/words').then(response=>response.status)`);
  if (signedIn) await page.evaluate(`chrome.storage.local.set({session:${JSON.stringify(signedIn.session)}})`);
  await pair('en', 'vi');
  await page.call('Page.reload');
  await waitFor(() => page.evaluate('document.activeElement?.id==="quick-lookup-input"'));
  await choose('corporation', 'công ty');
  await choose('light', 'thắp');
  await choose('running', 'chạy');
  if (signedIn) {
    const { session, words } = signedIn;
    const worker = await cdp(
      (
        await waitFor(async () =>
          (await targets()).find(
            (t) => t.type === 'service_worker' && t.url === `chrome-extension://${extensionId}/background.js`,
          ),
        )
      ).webSocketDebuggerUrl,
    );
    await worker.evaluate(
      `self.beforeOffline=self.fetch; self.fetch=(url,init)=>new URL(url).pathname==='/api/words'&&init?.method==='POST'?Promise.reject(new TypeError('Offline')):self.beforeOffline(url,init);true`,
    );
    try {
      await waitFor(() => page.evaluate('!!document.querySelector(".ql-save-btn:enabled")'));
      await page.evaluate('document.querySelector(".ql-save-btn").focus()');
      await pressKey(page, 'Enter', 13);
      const queued = `(async()=> (await chrome.storage.local.get("savedWords")).savedWords?.filter(item=>item.ownerId===${JSON.stringify(session.userId)}&&item.word==="running"&&item.translation==="chạy"&&item.lemma==="run"&&item.partOfSpeech==="verb").length===1)()`;
      await waitFor(() => page.evaluate(queued), 15000, 'offline bilingual queue');
      await page.call('Page.reload');
      await waitFor(() => page.evaluate('!!document.querySelector("#quick-lookup-form")'));
      assert.ok(await page.evaluate(queued));
      assert.equal((await words()).length, 0);
    } finally {
      await worker.evaluate('self.fetch=self.beforeOffline;delete self.beforeOffline;true');
    }
    const reconnect = 'chrome.runtime.sendMessage({type:"list-words"})';
    await page.evaluate(`Promise.all([${reconnect},${reconnect}])`);
    await waitFor(async () => (await words()).length === 1, 20000, 'single synced word');
    const [saved] = await words();
    assert.deepEqual(
      [saved.word, saved.lemma, saved.partOfSpeech, saved.translation],
      ['running', 'run', 'verb', 'chạy'],
    );
    assert.ok(saved.id);
    await page.evaluate(reconnect);
    assert.deepEqual(
      (await words()).map((w) => w.id),
      [saved.id],
    );
    console.log(
      'PASS: signed-in bilingual keyboard save survived offline POST, Popup reload and concurrent reconnect with one persisted verb.',
    );
    return;
  }
  await waitFor(() => page.evaluate('!!document.querySelector(".ql-save-btn:enabled")'));
  await page.evaluate('document.querySelector(".ql-save-btn").click()');
  await waitFor(
    () =>
      page.evaluate(`(async()=>{
    const {savedWords}=await chrome.storage.local.get("savedWords");
    return savedWords?.some(item=>item.word==="running"&&item.lemma==="run"&&item.partOfSpeech==="verb"&&item.translation==="chạy");
  })()`),
    8000,
    'saved surface, lemma, POS and sense',
  );
  await pair('vi', 'en');
  await choose('phát triển', 'grow');
  console.log('PASS: bilingual Popup selection, guest save and Vietnamese phrase lookup.');

  await pair('en', 'vi');
  await page.evaluate('chrome.storage.sync.set({enabled:true})');
  const target = await (await fetch(`${endpoint}/json/new?about:blank`, { method: 'PUT' })).json();
  const reader = await cdp(target.webSocketDebuggerUrl);
  await installPlayerFixture(reader);
  await reader.call('Page.navigate', { url: 'https://www.youtube.com/' });
  await reader.call('Page.bringToFront');
  const root = 'document.querySelector("#vocamori-web-tools-root")?.shadowRoot';
  await waitFor(() => reader.evaluate(`!!${root}&&!!document.querySelector('#bubble-fixture')`));
  await reader.evaluate(`(()=>{
    const term=document.querySelector('#bubble-fixture');
    term.textContent='light';
    getSelection().selectAllChildren(term);
    term.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
  })()`);
  const click = async (selector: string) => {
    const button = `${root}.querySelector(${JSON.stringify(selector)})`;
    await waitFor(() => reader.evaluate(`!!${button}`), 12000, selector);
    await reader.evaluate(`${button}.click()`);
  };
  await click('.selection-trigger.open');
  const choice = `[...${root}.querySelectorAll('.bubble button')].find(b=>b.textContent==='thắp')`;
  await waitFor(() => reader.evaluate(`!!${choice}`), 12000, 'page verb');
  await reader.evaluate(`${choice}.click()`);
  await click('.bubble .saved-word-button[data-saved="false"]:enabled');
  const savedVerb = `(async()=>{
    const {savedWords}=await chrome.storage.local.get("savedWords");
    return savedWords?.some(item=>item.word==="light"&&item.partOfSpeech==="verb"&&item.translation==="thắp");
  })()`;
  await waitFor(() => page.evaluate(savedVerb), 8000, 'saved page verb');
  await click('.bubble .saved-word-button[data-saved="true"]:enabled');
  const undo = `${root}.querySelector('.vocamori-undo-toast .vocamori-undo-btn')`;
  await waitFor(() => reader.evaluate(`!!${undo}`), 3500, 'word-card Undo');
  await reader.evaluate(`${undo}.focus()`);
  await pressKey(reader, 'Enter', 13);
  await waitFor(
    () => reader.evaluate(`!${undo}&&!!${root}.querySelector('.bubble .saved-word-button[data-saved="true"]:enabled')`),
    3500,
    'restored page verb',
  );
  assert.ok(await page.evaluate(savedVerb));
  console.log('PASS: a selected verb survives page save and keyboard Undo.');
}

async function main() {
  if (process.env.TEST_HYBRID_DICTIONARY === '1') return checkBilingualLookup();
  if (process.env.TEST_GUEST_WORKSPACE === '1') return checkGuestWorkspace();

  if (typeof WebSocket !== 'function')
    throw new Error('The browser smoke test requires a runtime with WebSocket support.');
  const config = localConfig();
  assert.equal(
    (await fetch(`http://127.0.0.1:${Number(testSupabasePort)}/auth/v1/health`)).status,
    200,
    'Local Supabase must be running',
  );
  try {
    await fetch(`${webOrigin}/`, { signal: AbortSignal.timeout(3000) });
    throw new Error(`Port ${testPort} is already in use; stop the existing Web server before this test.`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(`Port ${testPort}`)) throw error;
  }
  // Use the Node runtime for optimized builds that load node:sqlite.
  const nextBin = existsSync(join(testWebDir, 'node_modules/next/dist/bin/next'))
    ? join(testWebDir, 'node_modules/next/dist/bin/next')
    : join(root, 'node_modules/next/dist/bin/next');
  const [runtime, ...args] = webMode === 'start' ? ['node', nextBin] : ['bun', 'run', '--bun', 'next'];
  web = spawn(
    runtime,
    [...args, webMode, '--hostname', webMode === 'start' ? '127.0.0.1' : 'localhost', '--port', testPort],
    {
      cwd: testWebDir,
      env: { ...process.env, ...config },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached,
    },
  );
  let startupLog = '';
  const captureStartupLog = (chunk) => {
    startupLog = (startupLog + chunk.toString()).slice(-4000);
  };
  web.stdout.on('data', captureStartupLog);
  web.stderr.on('data', captureStartupLog);
  try {
    await waitFor(
      async () => (await fetch(`${webOrigin}/`, { signal: AbortSignal.timeout(30000) })).ok,
      90000,
      'the local Web server',
    );
  } catch (error) {
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}
${startupLog}`,
      { cause: error },
    );
  }
  const { endpoint, targets } = await launchChrome();
  const credentials = { email: `phase2a-${randomUUID()}@example.com`, password: `Test-${randomUUID()}` };
  // Preview mode intentionally refuses local Auth redirects. A second local
  // server can issue the disposable session without changing Auth policy.
  const authPort = process.env.TEST_HYBRID_OFFLINE === '1' ? process.env.TEST_HYBRID_AUTH_PORT : undefined;
  if (authPort && (!/^\d+$/.test(authPort) || Number(authPort) < 1 || Number(authPort) > 65535))
    throw new Error('Invalid local auth port');
  const signupOrigin = authPort ? 'http://localhost:' + Number(authPort) : webOrigin;
  const signup = await fetch(`${signupOrigin}/api/auth/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'sign-up',
      ...credentials,
    }),
  });
  const auth = await signup.json();
  if (!signup.ok || !auth.session || !/^[0-9a-f-]{36}$/i.test(auth.session.userId))
    throw new Error('Unable to create a disposable local account.');
  const session = auth.session;
  userId = session.userId;
  const authorization = `Bearer ${session.accessToken}`;
  const words = async () => {
    const response = await fetch(`${webOrigin}/api/words`, { headers: { authorization } });
    return (await response.json()).words;
  };
  const createdDeck = await fetch(`${webOrigin}/api/decks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({ name: 'Browser deck' }),
  });
  assert.equal(createdDeck.status, 201);
  if (process.env.TEST_HYBRID_OFFLINE === '1') return checkBilingualLookup({ endpoint, targets }, { session, words });
  if (process.env.TEST_TWO_PROFILES === '1') return testTwoProfiles(targets, session, credentials, words);
  const page = await cdp((await targets()).find((target) => target.type === 'page').webSocketDebuggerUrl);
  await page.call('Page.enable');
  await page.call('Page.navigate', { url: `chrome-extension://${extensionId}/vocabulary.html` });
  await waitFor(() => page.evaluate('!!document.querySelector("#tab-btn-settings")'));
  await page.evaluate(
    'document.querySelector("#tab-btn-settings").click();document.querySelector("[data-open-subview=account]").click()',
  );
  await waitFor(() => page.evaluate('!!document.querySelector("#email").offsetWidth'), 5000, 'the account form');
  await setSearch(page, '#email', credentials.email);
  await setSearch(page, '#password', credentials.password);
  // Warm the local Next dev route in Chromium before timing the worker's API call.
  await page.evaluate(
    `fetch('${webOrigin}/api/auth/session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(response=>response.status)`,
  );
  await page.evaluate('document.querySelector("#auth-form").requestSubmit()');
  const loginState = await waitFor(
    async () => {
      const state = await page.evaluate(
        `({match:document.querySelector('#account-email').textContent===${JSON.stringify(credentials.email)},busy:document.querySelector('#sign-up').disabled,status:document.querySelector('#account-status').textContent})`,
      );
      return state.match || (!state.busy && state.status) ? state : null;
    },
    20000,
    'signing in from the panel',
  );
  if (!loginState.match)
    console.error(startupLog.split('\n').filter((line) => line.includes('POST /api/auth/session ')));
  assert.ok(loginState.match, loginState.status);
  console.log('PASS: Account management signs in from Side Panel Settings.');
  await page.evaluate('chrome.storage.sync.set({enabled:true,sourceLanguage:"en",targetLanguage:"vi"})');
  await page.call('Page.navigate', { url: `${webOrigin}/` });
  await waitFor(() => page.evaluate(`location.origin === ${JSON.stringify(webOrigin)} && !!document.body`));
  await page.evaluate(`localStorage.setItem("lingora-session",${JSON.stringify(JSON.stringify(session))})`);
  await page.call('Page.navigate', { url: `${webOrigin}/learning/youtube` });
  await waitFor(() => page.evaluate('!!document.querySelector("#catalog-video-url")'));
  const fillCatalog = async (value) => {
    await setSearch(page, '#catalog-video-url', value);
    await page.evaluate('document.querySelector(".lc-catalog-url-form").requestSubmit()');
  };
  await fillCatalog('not-a-url');
  await waitFor(() => page.evaluate('!!document.querySelector("#catalog-video-error[role=alert]")'));
  assert.equal(await page.evaluate('location.pathname'), '/learning/youtube');
  await fillCatalog(' https://www.youtube.com/watch?v=pcOxhdu5gh8&t=30s ');
  await waitFor(
    () => page.evaluate('location.pathname === "/learning/youtube/pcOxhdu5gh8"'),
    90000,
    'the Studio route after catalog submission',
  );
  console.log('PASS: YouTube catalog validates and opens a submitted video URL.');
  await installPlayerFixture(page);
  const readerWorkerTarget = await waitFor(async () =>
    (await targets()).find(
      (target) => target.type === 'service_worker' && target.url === `chrome-extension://${extensionId}/background.js`,
    ),
  );
  const readerWorker = await cdp(readerWorkerTarget.webSocketDebuggerUrl);
  await readerWorker.evaluate('chrome.storage.sync.set({sourceLanguage: "en", newWordsEnabled: true})');
  await page.call('Page.navigate', { url: 'https://www.youtube.com/' });
  await waitFor(() =>
    page.evaluate('location.hostname === "www.youtube.com" && !!document.querySelector(".preview-card")'),
  );
  await delay(250);
  assert.equal(
    await page.evaluate('!!document.querySelector("#vocamori-extension-root")'),
    false,
    'YouTube home preview captions must not mount VocaMori',
  );
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(() => page.evaluate('!!document.querySelector("#vocamori-web-tools-root")?.shadowRoot'));
  const bubbleHost = 'document.querySelector("#vocamori-web-tools-root").shadowRoot';
  try {
    await waitFor(
      () => page.evaluate('!!document.querySelector("#reader-highlight-fixture [data-vocamori-new-word]")'),
      10000,
      'the suggested word in the reader fixture',
    );
    assert.equal(
      await page.evaluate('!!document.querySelector("#code-highlight-fixture [data-vocamori-new-word]")'),
      false,
      'Suggestions must leave code untouched',
    );
    assert.equal(
      await page.evaluate('!!document.querySelector("#partial-highlight-fixture [data-vocamori-new-word]")'),
      false,
      'Suggestions must leave partial words split by inline formatting untouched',
    );
    await page.evaluate(`document.querySelector('#editor-fixture').append(
      document.querySelector('#reader-highlight-fixture').firstChild
    )`);
    await waitFor(() =>
      page.evaluate(`(() => {
      const editor = document.querySelector('#editor-fixture');
      return editor.textContent.includes('Photosynthesis') && !editor.querySelector('[data-vocamori-new-word]');
    })()`),
    );
  } finally {
    await readerWorker.evaluate('chrome.storage.sync.set({newWordsEnabled: false})');
  }
  await page.evaluate(`(() => {
    const editor = document.querySelector('#editor-fixture');
    getSelection().selectAllChildren(editor);
    editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  })()`);
  await delay(100);
  assert.equal(
    await page.evaluate(`!!${bubbleHost}.querySelector('.selection-trigger.open, .bubble.open')`),
    false,
    'Selecting text in a plaintext editor must leave the website editor in control',
  );
  await page.evaluate(`(() => {
    document.documentElement.dataset.theme = "light";
    const prompt = document.querySelector("#bubble-fixture");
    const selection = getSelection();
    selection.selectAllChildren(prompt);
    prompt.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  })()`);
  await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector(".selection-trigger.open")`));
  await page.evaluate(`${bubbleHost}.querySelector(".selection-trigger").click()`);
  await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector(".bubble.open")`));
  assert.equal(
    await page.evaluate(`getComputedStyle(${bubbleHost}.querySelector(".bubble")).backgroundColor`),
    'rgb(255, 255, 255)',
  );
  assert.equal(
    await page.evaluate(`(() => {
    const bubble = ${bubbleHost}.querySelector(".bubble");
    const rect = bubble.getBoundingClientRect();
    return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
  })()`),
    true,
    'Word bubble fits a 320px viewport',
  );
  await page.evaluate('document.documentElement.dataset.theme = "dark"');
  await waitFor(() =>
    page.evaluate(`getComputedStyle(${bubbleHost}.querySelector(".bubble")).backgroundColor === "rgb(24, 27, 34)"`),
  );
  assert.equal(
    await page.evaluate('getComputedStyle(document.documentElement).getPropertyValue("--color-bg-surface").trim()'),
    'magenta',
    'VocaMori tokens must stay scoped to its own Shadow DOM',
  );
  await page.call('Emulation.clearDeviceMetricsOverride');
  console.log('PASS: Web bubble resolves light and dark shared tokens inside Shadow DOM on a narrow page.');

  const { automaticRoot, trigger, menu, openControls, activateMenuItem } = await checkQuickControls(page);
  // A manual CC choice stops automatic capture. With the HUD hidden the player
  // must still offer an explicit, keyboard-accessible route to the transcript.
  const recover = `${automaticRoot}.querySelector('.recover-transcript')`;
  await page.evaluate(`document.querySelector('#movie_player .ytp-subtitles-button').focus()`);
  await pressKey(page, 'Enter', 13);
  await page.evaluate(`(async () => {
    const video=document.querySelector('#movie_player video');
    video.muted=true;
    video.currentTime=3;
    await video.play();
  })()`);
  await waitFor(() => page.evaluate(`!!${recover}.offsetWidth`), 16000, 'manual CC transcript offer');
  await page.evaluate(`document.querySelector('#movie_player video').pause()`);
  assert.deepEqual(
    await page.evaluate(`(() => {
    const offer=${recover}.getBoundingClientRect();
    const bar=document.querySelector('#movie_player .ytp-chrome-bottom').getBoundingClientRect();
    ${recover}.click();
    return [offer.bottom<=bar.top,window.opens,${automaticRoot}.querySelector('.hud').hidden];
  })()`),
    [true, 1, true],
  );
  await page.evaluate(`${recover}.focus()`);
  await pressKey(page, 'Enter', 13);
  await waitFor(() =>
    page.evaluate(
      `window.opens===2 && ${recover}.hidden && ${automaticRoot}.querySelector('.original').textContent==='First automatic line'`,
    ),
  );
  console.log('PASS: a trusted key recovers manual CC through the transcript while the toolbar is hidden.');
  await openControls();
  await page.evaluate('document.querySelector(".ytp-settings-button").focus()');
  assert.equal(await page.evaluate(`${menu}.hidden`), true);
  await page.evaluate(
    `document.querySelector('.ytp-right-controls').innerHTML='<button class="ytp-settings-button">Settings</button>'`,
  );
  await waitFor(() => page.evaluate(`${trigger}?.nextElementSibling?.classList.contains('ytp-settings-button')`));
  assert.equal(await page.evaluate('document.querySelectorAll(".vocamori-control").length'), 1);
  await page.evaluate(`(()=>{
    const bar=document.querySelector('.ytp-right-controls');
    window.firstTrigger=${trigger};
    bar.replaceWith(bar.cloneNode(true));
  })()`);
  await waitFor(() =>
    page.evaluate(
      `document.querySelectorAll('.vocamori-control').length===1 && window.firstTrigger===${trigger} && !!${trigger}?.offsetHeight`,
    ),
  );
  await openControls();
  await pressKey(page, 'Escape', 27);
  await page.evaluate('document.querySelector("#movie_player").style.width="460px"');
  await waitFor(() => page.evaluate(`!${trigger} && !!${automaticRoot}.querySelector('.hud').offsetWidth`));
  await page.evaluate('document.querySelector("#movie_player").style.width=""');
  await waitFor(() => page.evaluate(`!!${trigger} && ${automaticRoot}.querySelector('.hud').hidden`));
  await page.evaluate('document.querySelector("#movie_player").classList.add("ad-showing")');
  await waitFor(() => page.evaluate(`!${trigger}`));
  await page.evaluate('document.querySelector("#movie_player").classList.remove("ad-showing")');
  await waitFor(() => page.evaluate(`!!${trigger}`));
  await page.evaluate('document.dispatchEvent(new Event("yt-navigate-start"))');
  await waitFor(() => page.evaluate(`!${trigger}`));
  console.log(
    'PASS: VocaMori player control handles keyboard, caption clearance, native CC, Learn, narrow layout, bar replacement, ads and navigation.',
  );

  await page.call('Page.navigate', { url: 'https://www.youtube.com/watch?v=abcdefghijk' });
  const ccAction =
    'document.querySelector("#vocamori-extension-root")?.shadowRoot.querySelector(".caption-tip:enabled")';
  await waitFor(() => page.evaluate(`!!${ccAction}`));
  assert.equal(await page.evaluate('document.querySelector(".ytp-subtitles-button").ariaPressed'), 'false');
  await page.evaluate(`${ccAction}.click()`);
  await waitFor(() => page.evaluate('document.querySelector(".ytp-subtitles-button").ariaPressed === "true"'));
  await page.evaluate(`(async () => {
    const video = document.querySelector("#movie_player video");
    for (let i = 0; i <= 9; i++) {
      video.currentTime = i;
      video.dispatchEvent(new Event("timeupdate"));
      await new Promise(requestAnimationFrame);
    }
  })()`);
  await waitFor(() => page.evaluate(`!!${ccAction}`));
  assert.equal(
    await page.evaluate('document.querySelector("#movie_player").classList.contains("vocamori-captions-active")'),
    false,
  );
  await page.evaluate(`${ccAction}.click()`);
  await page.evaluate(`document.querySelector("ytd-watch-flexy[hidden]").remove();
    document.querySelector("ytd-watch-flexy").removeAttribute("video-id");`);

  await waitFor(() =>
    page.evaluate(
      'document.querySelector("#movie_player #vocamori-extension-root")?.shadowRoot?.textContent.includes("Hello captured subtitle")',
    ),
  );
  assert.equal(
    await page.evaluate('document.querySelector("#vocamori-extension-root").parentElement.id'),
    'movie_player',
    'the Shadow DOM host must be attached to the main player',
  );
  const scopedCaptionText = await page.evaluate(
    'document.querySelector("#vocamori-extension-root").shadowRoot.textContent',
  );
  assert.match(scopedCaptionText, /Hello captured subtitle/);
  assert.doesNotMatch(scopedCaptionText, /Preview card caption|Adjacent preview caption/);
  assert.deepEqual(
    await page.evaluate(`(() => {
    const shadow = document.querySelector("#vocamori-extension-root").shadowRoot;
    const caption = shadow.children[1];
    const button = shadow.querySelector(".hud-btn:not(.active)");
    const styles = getComputedStyle(button);
    return { caption: caption.classList.contains("caption"), lineCount: caption.children.length,
      original: caption.children[0]?.classList.contains("original"), translation: caption.children[1]?.classList.contains("translation"),
      color: styles.color, radius: styles.borderTopLeftRadius };
  })()`),
    { caption: true, lineCount: 2, original: true, translation: true, color: 'rgb(242, 244, 248)', radius: '999px' },
    'Media HUD uses scoped shared tokens and keeps the caption child structure',
  );
  console.log('PASS: YouTube preview cards are ignored and captions are read from the main watch player only.');

  const assertPlayerGeometry = async (label) => {
    const geometry = await page.evaluate(`(() => {
      const player=document.querySelector('#movie_player'),host=player.querySelector('#vocamori-extension-root');
      const shadow=host.shadowRoot,caption=shadow.querySelector('.caption'),hud=shadow.querySelector('.hud');
      const controls=player.querySelector('.ytp-chrome-bottom');
      const rect=element=>{const r=element.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
      return {player:rect(player),host:rect(host),hostDisplay:getComputedStyle(host).display,hostDirection:getComputedStyle(host).flexDirection,
        captionClass:caption.className,hudClass:hud.className,caption:rect(caption),hud:rect(hud),controls:rect(controls),
        wrap:getComputedStyle(caption).whiteSpace,flexWrap:getComputedStyle(hud).flexWrap,overflowX:getComputedStyle(hud).overflowX,
        nativeHidden:getComputedStyle(player.querySelector('.ytp-caption-window-container')).visibility==='hidden'};
    })()`);
    assert.ok(
      geometry.caption.left >= geometry.player.left + 7,
      `${label}: caption must keep an 8px horizontal inset (${JSON.stringify(geometry)})`,
    );
    assert.ok(geometry.caption.right <= geometry.player.right - 7, `${label}: caption must remain inside the player`);
    assert.ok(geometry.caption.width <= 980, `${label}: caption width must be capped at 980px`);
    assert.ok(
      geometry.caption.bottom <= geometry.controls.top + 1,
      `${label}: caption must not overlap YouTube controls`,
    );
    assert.ok(geometry.hud.bottom <= geometry.controls.top + 1, `${label}: HUD must not overlap YouTube controls`);
    assert.equal(geometry.wrap, 'normal', `${label}: long captions must wrap`);
    assert.equal(geometry.flexWrap, 'nowrap', `${label}: HUD must remain a single row`);
    assert.equal(geometry.overflowX, 'auto', `${label}: HUD must scroll horizontally`);
    assert.equal(
      geometry.nativeHidden,
      true,
      `${label}: native CC should be hidden only while VocaMori captions are visible`,
    );
  };
  await assertPlayerGeometry('normal player');
  await page.evaluate(`(() => {
    const player=document.querySelector('#movie_player');
    const node=player.querySelector('.ytp-caption-segment');
    node.textContent=${JSON.stringify('A deliberately long bilingual subtitle sentence for responsive layout testing. '.repeat(7).trim())};
    const translation=document.querySelector('#vocamori-extension-root').shadowRoot.querySelector('.translation');
    translation.textContent=${JSON.stringify('Một câu phụ đề song ngữ rất dài để kiểm tra khả năng tự xuống dòng và giới hạn chiều cao trong khung video. '.repeat(5).trim())};
  })()`);
  await delay(250);
  await assertPlayerGeometry('long bilingual caption');
  const longCaptionHeight = await page.evaluate(
    'document.querySelector("#vocamori-extension-root").shadowRoot.querySelector(".caption").getBoundingClientRect().height',
  );
  const normalPlayerHeight = await page.evaluate(
    'document.querySelector("#movie_player").getBoundingClientRect().height',
  );
  assert.ok(longCaptionHeight <= normalPlayerHeight * 0.33 + 2, 'long bilingual caption must stay height-limited');

  await page.evaluate(`(() => {
    const watch=document.querySelector('ytd-watch-flexy'),player=document.querySelector('#movie_player');
    watch.style.width='100vw';watch.style.margin='0';player.style.width='100%';player.style.height='min(70vh, 800px)';player.style.aspectRatio='auto';
    window.dispatchEvent(new Event('resize'));
  })()`);
  await delay(250);
  await assertPlayerGeometry('theater layout');

  await page.call('Page.bringToFront');
  const fullscreenResult = await page.call('Runtime.evaluate', {
    expression: "document.querySelector('#movie_player').requestFullscreen().then(()=>true).catch(()=>false)",
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (fullscreenResult.result?.value) {
    await waitFor(() => page.evaluate('document.fullscreenElement === document.querySelector("#movie_player")'));
    await delay(200);
    await assertPlayerGeometry('fullscreen player');
    await page.evaluate('document.exitFullscreen()');
    await waitFor(() => page.evaluate('document.fullscreenElement === null'));
  } else {
    console.log('SKIP: Chromium did not grant fullscreen in this headless session.');
  }

  await page.evaluate(
    `(() => {const player=document.querySelector('#movie_player');player.style.height='auto';player.style.aspectRatio='16/9';window.dispatchEvent(new Event('resize'));})()`,
  );
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await delay(300);
  assert.equal(await page.evaluate('document.querySelector("#movie_player").clientWidth'), 390);
  await assertPlayerGeometry('narrow player');
  assert.equal(
    await page.evaluate(`(() => {
    const shadow=document.querySelector('#vocamori-extension-root').shadowRoot;
    const hud=shadow.querySelector('.hud'),more=shadow.querySelector('.more-controls');
    const visible=()=>[...hud.querySelectorAll('[data-control]')].filter(button=>button.offsetWidth>0).map(button=>button.dataset.control);
    if(visible().sort().join(',')!=='history,replay,save,tools')return false;
    const tools=hud.querySelector('[data-control=tools]');
    tools.click();
    if(!visible().includes('studio')) return false;
    if(more.hidden) {
      const fits=hud.scrollWidth<=hud.clientWidth;
      tools.click();
      return fits;
    }
    more.click();
    const scrolled=hud.scrollLeft>0;
    for(let i=0;i<5 && hud.scrollLeft>0;i++)more.click();
    const returned=scrolled && hud.scrollLeft===0;
    tools.click();
    return returned;
  })()`),
    true,
    'The narrow toolbar offers a visible way to reach all controls and return',
  );
  await page.evaluate(`(() => {
    const host=document.querySelector('#vocamori-extension-root'),shadow=host.shadowRoot;
    shadow.querySelector('[data-control=history]').click();
  })()`);
  await delay(100);
  const drawerGeometry = await page.evaluate(`(() => {
    const player=document.querySelector('#movie_player'),shadow=document.querySelector('#vocamori-extension-root').shadowRoot;
    const drawer=shadow.querySelector('.drawer'),caption=shadow.querySelector('.caption');
    const p=player.getBoundingClientRect(),d=drawer.getBoundingClientRect(),c=caption.getBoundingClientRect();
    return {visible:getComputedStyle(drawer).display!=='none',playerTop:p.top,playerBottom:p.bottom,drawerTop:d.top,drawerBottom:d.bottom,captionTop:c.top,overflow:getComputedStyle(drawer).overflowY};
  })()`);
  assert.equal(drawerGeometry.visible, true, 'History drawer should open in the remaining player area');
  assert.ok(drawerGeometry.drawerTop >= drawerGeometry.playerTop, 'drawer must stay inside the player top edge');
  assert.ok(drawerGeometry.drawerBottom <= drawerGeometry.captionTop + 1, 'drawer must open above the caption');
  assert.equal(drawerGeometry.overflow, 'auto', 'drawer content must scroll within its available height');
  await page.call('Emulation.clearDeviceMetricsOverride');
  await page.evaluate(
    `(() => {const player=document.querySelector('#movie_player');player.style.width='';player.style.height='';player.style.aspectRatio='16/9';document.querySelector('ytd-watch-flexy').style.width='';document.querySelector('ytd-watch-flexy').style.margin='';window.dispatchEvent(new Event('resize'));})()`,
  );
  await delay(200);
  console.log(
    'PASS: captions and HUD stay inside normal, theater, fullscreen (when granted), and narrow Chromium player layouts.',
  );

  const ytShadow = 'document.querySelector("#vocamori-extension-root").shadowRoot';
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 850,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(() =>
    page.evaluate('document.querySelector("#vocamori-extension-root").getAttribute("data-split")==="true"'),
  );
  assert.equal(
    await page.evaluate(`(() => {
    const shadow=${ytShadow},player=document.querySelector('#movie_player');
    const picture=player.querySelector('video').getBoundingClientRect(),panel=shadow.querySelector('.drawer').getBoundingClientRect();
    return picture.height>200 && picture.width>400 && picture.right<=panel.left && panel.right<=player.getBoundingClientRect().right;
  })()`),
    true,
    'Learning mode fits the picture beside the lesson on the same watch page',
  );
  const setCaption = (time: number, text: string) =>
    page.evaluate(`(() => {
    document.querySelector('#movie_player video').currentTime=${time};
    document.querySelector('#movie_player .ytp-caption-segment').textContent=${JSON.stringify(text)};
  })()`);
  await page.evaluate(`(() => {
    ${ytShadow}.querySelector('.find-line').click();
    const input=${ytShadow}.querySelector('.history-search');
    input.focus();
    input.value='Hello captured';
    input.dispatchEvent(new Event('input'));
  })()`);
  await setCaption(19, '');
  await waitFor(() => page.evaluate(`${ytShadow}.querySelector('.caption').classList.contains('off')`));
  await setCaption(20, 'A different caption');
  await waitFor(() =>
    page.evaluate(`${ytShadow}.querySelector('.original').textContent.includes('A different caption')`),
  );
  assert.deepEqual(
    await page.evaluate(`(() => {
    const shadow=${ytShadow};
    return [shadow.activeElement?.value,shadow.querySelectorAll('.history-item:not([hidden])').length];
  })()`),
    ['Hello captured', 1],
    'History keeps focus and its filter across caption gaps',
  );
  await pressKey(page, 'ArrowDown', 40);
  assert.equal(await page.evaluate(`${ytShadow}.activeElement?.classList.contains('cue-row')`), true);
  await pressKey(page, 'Tab', 9);
  assert.equal(await page.evaluate(`${ytShadow}.activeElement?.dataset.icon`), 'dictate');
  await pressKey(page, 'Enter', 13);
  const panelHost = 'document.querySelector("#vocamori-study-panel")';
  const lesson = panelHost + '.shadowRoot';
  // Entering Dictation moves the editor to Focus Mode. The video caption stays in the player.
  assert.equal(await page.evaluate("document.documentElement.hasAttribute('data-vocamori-study')"), true);
  assert.equal(await page.evaluate(`${lesson}.activeElement?.tagName`), 'TEXTAREA');
  await page.call('Input.insertText', { text: 'Hello cap' });
  assert.deepEqual(
    await page.evaluate(`(() => {
      const shadow=${lesson}, input=shadow.activeElement, mask=shadow.querySelector('.cue-mask');
      const field=input.getBoundingClientRect(), guide=mask.getBoundingClientRect();
      return [input.value,mask.querySelector('.mask-remaining').textContent,
        ['top','left','width','height'].every(key=>Math.abs(field[key]-guide[key])<1),
        shadow.elementFromPoint(guide.x+guide.width/2,guide.y+guide.height/2)===input];
    })()`),
    ['Hello cap', '••••• ••••••••', true, true],
    'The remaining dots share the editable field and clicks reach the native textarea',
  );
  await page.call('Input.insertText', { text: 'tured subtitle' });
  await setCaption(23, 'Keep the previous draft');
  await waitFor(() =>
    page.evaluate(`${ytShadow}.querySelector('.original').textContent.includes('Keep the previous draft')`),
  );
  assert.deepEqual(
    await page.evaluate(`(() => {
    const shadow=${lesson};
    return [shadow.activeElement?.value,!!${ytShadow}.querySelector('.caption.masked'),shadow.querySelector('.drawer-head').textContent.includes('00:12')];
  })()`),
    ['Hello captured subtitle', true, true],
    'Dictation pins the selected history line as new captions arrive',
  );
  const primaryTop = await page.evaluate(
    `${lesson}.querySelector('.dictation-row button').getBoundingClientRect().top`,
  );
  await pressKey(page, 'Enter', 13);
  await waitFor(() => page.evaluate(`${lesson}.querySelector('.practice-result').textContent.includes('100%')`));
  assert.equal(
    await page.evaluate(`${lesson}.querySelector('.practice-next').getBoundingClientRect().top`),
    primaryTop,
    'Checking a short line keeps Next at the same position as Check',
  );
  await page.evaluate(`${lesson}.querySelector('.practice-reveal').click()`);
  assert.equal(await page.evaluate(`${lesson}.activeElement?.value`), '');
  await pressKey(page, 'Escape', 27);
  assert.equal(
    await page.evaluate(`${lesson}.activeElement?.classList.contains('cue-row')`),
    true,
    'Escape returns to the selected line so it can be replayed by keyboard',
  );
  assert.equal(await page.evaluate(`${lesson}.querySelector('.cue-badge:not([hidden])').textContent`), '100%');
  assert.equal(await page.evaluate(`${lesson}.querySelector('.history-search').value`), 'Hello captured');
  await pressKey(page, 'Escape', 27);
  assert.equal(
    await page.evaluate(
      `${lesson}.activeElement?.classList.contains('find-line') && ${lesson}.querySelector('.history-search').hidden`,
    ),
    true,
    'A second Escape leaves search before closing the lesson',
  );
  await pressKey(page, 'Escape', 27);
  await waitFor(
    () => page.evaluate(`!${panelHost} && !!${ytShadow}.querySelector('.drawer:not(.off)')`),
    5000,
    'Return from Focus Mode to the in-player history when the watch page has no sidebar slots',
  );
  await pressKey(page, 'Escape', 27);
  await waitFor(() =>
    page.evaluate('!document.querySelector("#movie_player video").classList.contains("vocamori-lesson-video")'),
  );
  assert.equal(await page.evaluate(`${ytShadow}.activeElement?.dataset.control`), 'history');
  await page.call('Emulation.clearDeviceMetricsOverride');
  console.log('PASS: History search, pinned Dictation, grading, retry and keyboard focus survive caption changes.');

  // Add the optional watch-page slots after verifying the in-player fallback.
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 1380,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.evaluate(`(() => {
    const watch=document.querySelector('#movie_player').closest('ytd-watch-flexy');
    watch.style.margin='20px';
    const secondary=document.createElement('div');
    secondary.id='secondary';
    secondary.style.cssText='position:absolute;left:1000px;top:20px;width:360px';
    const below=document.createElement('div');
    below.id='below';
    watch.append(secondary,below);
    // Mirror the real player: the absolutely positioned video contributes no intrinsic height.
    const video=document.querySelector('#movie_player video');
    const container=document.createElement('div');
    container.className='html5-video-container';
    container.style.cssText='position:relative;height:100%';
    video.classList.add('html5-main-video');
    video.before(container);
    container.append(video);
    ${ytShadow}.querySelector('[data-control=history]').click();
  })()`);
  await waitFor(() => page.evaluate(`${panelHost}?.parentElement.id==='secondary'`));
  assert.equal(
    await page.evaluate(`(() => {
    const player=document.querySelector('#movie_player'), frame=player.getBoundingClientRect();
    return frame.height > 0 && player.querySelector('video').getBoundingClientRect().height === frame.height &&
      !player.querySelector('video').classList.contains('vocamori-lesson-video') &&
      frame.right <= ${panelHost}.getBoundingClientRect().left &&
      ${lesson}.querySelector('.history-item:not([hidden]) .hud-btn').offsetWidth > 0;
  })()`),
    true,
    'The side panel leaves the picture at its original size',
  );
  await page.evaluate(`${lesson}.querySelector('.history-item:not([hidden]) .hud-btn').click()`);
  await page.call('Input.insertText', { text: 'persistent draft' });
  await page.evaluate(`${lesson}.activeElement.setSelectionRange(3, 7)`);
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.evaluate(
    `document.querySelector('#secondary').hidden=true;document.documentElement.setAttribute('dark','');`,
  );
  await waitFor(() =>
    page.evaluate(`document.documentElement.dataset.vocamoriStudy==='stack' && ${panelHost}.dataset.theme==='dark'`),
  );
  assert.deepEqual(
    await page.evaluate(`(() => {
    const drawer=${lesson}.querySelector('.drawer');
    const input=${lesson}.activeElement;
    return [input?.value, input?.selectionStart, input?.selectionEnd, drawer.scrollWidth<=drawer.clientWidth,
      drawer.getBoundingClientRect().top>=document.querySelector('#movie_player').getBoundingClientRect().bottom,
      ${ytShadow}.querySelector('[data-control=history]').hasAttribute('aria-controls')];
  })()`),
    ['persistent draft', 3, 7, true, true, false],
    'Narrow layout moves the exercise below the picture without losing focus',
  );
  await page.evaluate(`${lesson}.querySelector('.back-lines').click()`);
  await page.evaluate(`${lesson}.querySelector('.history-item:not([hidden]) .hud-btn').click()`);
  assert.equal(await page.evaluate(`${lesson}.activeElement?.value`), 'persistent draft');
  await page.evaluate(`${lesson}.querySelector('.drawer-close').click()`);
  assert.equal(await page.evaluate(`!!${panelHost}`), false);
  await page.evaluate(`(() => {
    const shadow=${ytShadow};
    shadow.querySelector('[data-control=tools]').click();
    shadow.querySelectorAll('.extra-tool')[1].click();
  })()`);
  assert.equal(
    await page.evaluate(`!${ytShadow}.querySelector('.caption').offsetWidth &&
    !document.querySelector('#movie_player').classList.contains('vocamori-captions-active') &&
    ${ytShadow}.querySelector('.restore').offsetWidth > 0`),
    true,
    'Minimizing restores native CC',
  );
  await page.evaluate(`${ytShadow}.querySelector('.restore').click()`);
  // Keep the 390 × 720 layout through practice. Headless Chromium can default
  // to a viewport shorter than the minimum height for Focus Mode.
  console.log('PASS: YouTube lesson moves beside and below the video, restores drafts and minimizes to native CC.');

  await setCaption(
    28,
    "It's nearly eight o'clock. " + 'The twenty-one flowers are turning toward the light. '.repeat(5),
  );
  await waitFor(() => page.evaluate(`${ytShadow}.querySelector('.original').textContent.includes('twenty-one')`));
  await page.evaluate(`${ytShadow}.querySelector('[data-control=history]').click()`);
  await waitFor(() => page.evaluate(`!!${panelHost}`));
  await page.evaluate(`${lesson}.querySelector('.mode-write').click()`);
  await page.call('Input.insertText', { text: "It's nearly eight o'clock. The twenty-one flowers are turning" });
  assert.equal(
    await page.evaluate(`(() => {
    const input=${lesson}.activeElement, mask=${lesson}.querySelector('.cue-mask');
    const a=input.getBoundingClientRect(), b=mask.getBoundingClientRect();
    return b.height>120 && ['x','y','width','height'].every(k=>Math.abs(a[k]-b[k])<1)
      && mask.querySelector('.mask-remaining').textContent.includes('•');
  })()`),
    true,
    'Multiline dots remain inside the editable textarea',
  );
  await page.evaluate(`${lesson}.querySelector('.drawer-close').click()`);
  await setCaption(30, 'Listen to this');
  await waitFor(() => page.evaluate(`${ytShadow}.querySelector('.original').textContent.includes('Listen to this')`));
  await page.evaluate(`${ytShadow}.querySelector('[data-control=history]').click()`);
  await waitFor(() => page.evaluate(`!!${panelHost}`));
  await page.evaluate(`(() => {
    const panel=${lesson};
    if (!panel.querySelector('.history-search').hidden) panel.querySelector('.find-line').click();
    panel.querySelector('.mode-write').click();
  })()`);
  const phaseIs = (phase: string) =>
    page.evaluate(`${lesson}.querySelector('.turn-status')?.dataset.phase === '${phase}'`);
  await page.call('Input.insertText', { text: 'Listen to this' });
  await setCaption(32, '');
  await waitFor(() => phaseIs('turn'));
  await pressKey(page, 'Enter', 13);
  await pressKey(page, 'Enter', 13);
  await waitFor(() => phaseIs('search'));
  await setCaption(33, 'Now say this');
  await waitFor(() => phaseIs('sample'));
  assert.equal(await page.evaluate(`${lesson}.activeElement?.value`), '');
  await setCaption(35, 'My next line');
  await waitFor(() => phaseIs('turn'));
  await page.evaluate(`${lesson}.querySelector('.mode-speak').click()`);
  assert.equal(await page.evaluate(`${lesson}.querySelector('.exercise > .cue-orig').textContent`), 'Now say this');
  // Shadowing opens on the exercise. Enter activates Next only when that button has focus.
  await page.evaluate(`${lesson}.querySelector('.voice-next').focus()`);
  assert.equal(await page.evaluate(`${lesson}.activeElement.classList.contains('voice-next')`), true);
  await pressKey(page, 'Enter', 13);
  await waitFor(() => page.evaluate(`${lesson}.querySelector('.exercise > .cue-orig').textContent==='My next line'`));
  await setCaption(42, 'My next line');
  await page.evaluate(`document.querySelector('#movie_player video').dispatchEvent(new Event('timeupdate'))`);
  await waitFor(() => phaseIs('limit'));
  assert.equal(await page.evaluate(`${lesson}.querySelector('.listen-more').hidden`), false);
  await page.evaluate(`${lesson}.querySelector('.drawer-close').click()`);
  console.log(
    'PASS: Dictation crosses a silent gap, Shadowing advances by Enter and a stalled line has a bounded stop.',
  );

  // Drive the same visible transcript UI via a real keyboard activation.
  await setCaption(42, '');
  await page.evaluate(`(() => {
    const watch=document.querySelector('#movie_player').closest('ytd-watch-flexy');
    watch.setAttribute('video-id','abcdefghijk');
    const description=document.createElement('ytd-video-description-transcript-section-renderer');
    description.innerHTML='<div id="primary-button"><button>Show transcript</button></div>';
    const transcript=document.createElement('ytd-engagement-panel-section-list-renderer');
    transcript.innerHTML='<transcript-segment-view-model><span class="ytwTranscriptSegmentViewModelTimestamp">0:40</span><span role="text">Recovered speech</span></transcript-segment-view-model><transcript-segment-view-model><span class="ytwTranscriptSegmentViewModelTimestamp">0:46</span><span role="text">Next recovered line</span></transcript-segment-view-model>';
    description.querySelector('button').onclick=()=>{
      transcript.setAttribute('visibility','ENGAGEMENT_PANEL_VISIBILITY_EXPANDED');
      watch.append(transcript);
    };
    watch.append(description);
    ${ytShadow}.querySelector('[data-control=history]').click();
  })()`);
  // There is already retained history. A brief gap must not add another header row.
  const useTranscript = `${lesson}.querySelector('.use-transcript')`;
  await waitFor(() => page.evaluate(`!!${panelHost} && !!${lesson}.querySelector('.panel-tools')?.offsetWidth`));
  assert.equal(await page.evaluate(`${useTranscript}.hidden`), true);
  await page.evaluate(`${lesson}.querySelector('.panel-tools').focus()`);
  await pressKey(page, 'Enter', 13);
  await waitFor(() => page.evaluate(`!!${panelHost} && !!${useTranscript}?.offsetWidth`));
  await page.evaluate(`${useTranscript}.focus()`);
  await pressKey(page, 'Enter', 13);
  await waitFor(() => page.evaluate(`${ytShadow}.querySelector('.original').textContent==='Recovered speech'`));
  assert.equal(await page.evaluate(`${useTranscript}.getAttribute('aria-pressed')`), 'true');
  assert.equal(await page.evaluate(`${lesson}.querySelector('.mode-watch').textContent`), 'Subtitles');
  assert.deepEqual(
    await page.evaluate(`[...${lesson}.querySelectorAll('.timeline .cue-orig')].map(line=>line.textContent)`),
    ['Recovered speech', 'Next recovered line'],
  );
  await page.evaluate(`(() => {
    const video=document.querySelector('#movie_player video');
    video.currentTime=47;
    video.dispatchEvent(new Event('seeked'));
  })()`);
  await waitFor(() => page.evaluate(`${ytShadow}.querySelector('.original').textContent==='Next recovered line'`));
  await page.evaluate(`document.querySelector('ytd-watch-flexy').removeAttribute('video-id')`);
  await page.call('Emulation.clearDeviceMetricsOverride');
  console.log('PASS: Explicit transcript activation recovers the current line and follows seeks with empty CC.');

  await page.evaluate(`(() => {
    const oldPlayer=document.querySelector('#movie_player');
    document.dispatchEvent(new Event('yt-navigate-start'));
    history.pushState({},'', '/watch?v=zyxwvutsrqp');
    const next=document.createElement('div');next.id='movie_player';next.className='html5-video-player';
    next.innerHTML='<video></video><div class="ytp-caption-window-container"><span class="ytp-caption-segment">Video B: Hello captured subtitle</span></div><div class="ytp-chrome-bottom"></div>';
    next.querySelector('video').currentTime=22;
    oldPlayer.replaceWith(next);
    document.dispatchEvent(new Event('yt-navigate-finish'));
  })()`);
  await waitFor(() =>
    page.evaluate(
      'document.querySelector("#movie_player #vocamori-extension-root")?.shadowRoot?.textContent.includes("Video B: Hello captured subtitle")',
    ),
  );
  const videoBOverlay = await page.evaluate(`(() => {
    const player=document.querySelector('#movie_player'),host=player.querySelector('#vocamori-extension-root');
    return {parent:host.parentElement.id,text:host.shadowRoot.textContent,nativeHidden:getComputedStyle(player.querySelector('.ytp-caption-window-container')).visibility==='hidden'};
  })()`);
  assert.equal(videoBOverlay.parent, 'movie_player');
  assert.match(videoBOverlay.text, /Video B: Hello captured subtitle/);
  assert.doesNotMatch(videoBOverlay.text, /Adjacent preview caption|Preview card caption/);
  assert.equal(videoBOverlay.nativeHidden, true);
  console.log('PASS: same-tab video A → B navigation detaches the old overlay and captures only B cues.');

  await page.evaluate(
    `(() => {
      const hud=${ytShadow}.querySelector('.hud');
      if(hud.dataset.view!=='tools')hud.querySelector('[data-control=tools]').click();
      const studio=hud.querySelector('[data-control=studio]');
      if(!studio.offsetWidth)throw new Error('Studio is not reachable in tools');
      studio.click();
    })()`,
  );
  const studioTarget = await waitFor(async () =>
    (await targets()).find(
      (target) => target.type === 'page' && target.url.includes('/learning/youtube/zyxwvutsrqp?t=22'),
    ),
  );
  const studio = await cdp(studioTarget.webSocketDebuggerUrl);
  // Focus reconnects Studio to the Extension and can reload the transcript.
  // Activate the tab before selecting a word, as a learner would.
  await studio.call('Page.bringToFront');
  await waitFor(() => studio.evaluate('document.body?.innerText.includes("Hello captured subtitle")'));
  const text = await studio.evaluate('document.body.innerText');
  assert.match(text, /Partial captions captured on YouTube/);
  assert.match(text, /Times are estimated/);
  console.log('PASS: packaged Extension transferred observed captions to Studio at the current time.');
  const lookupFixture = `(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.pathname === '/api/dictionary') return Promise.resolve(new Response(JSON.stringify({entry:{lemma:'subtle',phonetic:'/sʌtəl/',meanings:[{partOfSpeech:'adjective',definitions:[{example:'A subtle difference'}]}]}}),{status:200,headers:{'content-type':'application/json'}}));
      if (url.pathname === '/api/translate') return Promise.resolve(new Response(JSON.stringify({translation:'tinh tế'}),{status:200,headers:{'content-type':'application/json'}}));
      return original(input, options);
    };
  })();`;
  await studio.call('Page.enable');
  await studio.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await studio.call('Page.addScriptToEvaluateOnNewDocument', { source: lookupFixture });
  await studio.evaluate(lookupFixture);
  await studio.evaluate(`(() => {
    const button = [...document.querySelectorAll(".transcript-list .lc-lookup-token")].find(button => button.textContent === "Hello");
    if (!button) throw new Error("Studio transcript lookup control unavailable");
    // Leave room for the player to finish sizing above the transcript at 320px.
    button.scrollIntoView({ block: "center", behavior: "instant" });
    button.focus({ preventScroll: true });
    button.click();
  })()`);
  try {
    await waitFor(() =>
      studio.evaluate(
        '!!document.querySelector(".lc-word-save:not([disabled])") && [...document.querySelectorAll(".lc-word-popover select option")].some(option=>option.value==="Browser deck")',
      ),
    );
  } catch (error) {
    const state = await studio.evaluate(`(() => {
      const save = document.querySelector('.lc-word-save');
      return {hasSave:!!save, saveDisabled:save?.disabled, deckOptions:[...document.querySelectorAll('.lc-word-popover select option')].map(option=>option.value)};
    })()`);
    throw new Error(`Studio lookup did not become ready: ${JSON.stringify(state)}`, { cause: error });
  }
  assert.equal(
    await studio.evaluate('document.querySelector(".lc-word-popover select.lg-select").value'),
    'My words',
    'Studio recognizes the default Deck in the shared selector',
  );
  assert.equal(await fitsViewport(studio, ['.lc-word-popover select.lg-select', '.lc-word-save.lg-btn']), true);
  await assertFieldThemes(studio, '.lc-word-popover .lg-select');
  await studio.evaluate(
    `(() => { window.speechSynthesis.speak = utterance => { window.testSpeechLocale = utterance.lang; }; document.querySelector('.lc-word-phonetic button').click(); })()`,
  );
  assert.equal(
    await studio.evaluate('window.testSpeechLocale'),
    'en-US',
    'Studio lookup falls back to speech when dictionary audio is absent',
  );
  await studio.evaluate(
    `(() => {const select=document.querySelector('.lc-word-popover select');select.value='Browser deck';select.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
  await waitFor(() => studio.evaluate('document.querySelector(".lc-word-popover select")?.value === "Browser deck"'));
  await waitFor(
    async () =>
      (await (await fetch(`${webOrigin}/api/preferences`, { headers: { authorization } })).json()).settings
        ?.activeDeck === 'Browser deck',
  );
  assert.ok(
    !(await words()).some((entry) => entry.word.toLowerCase() === 'hello'),
    "Changing Studio's Deck does not save a word",
  );
  assert.equal(await studio.evaluate('document.hasFocus()'), true, 'Studio is active for the keyboard save');
  await studio.evaluate('document.querySelector(".lc-word-popover select").focus()');
  await pressKey(studio, 'Tab', 9);
  assert.equal(await studio.evaluate('document.activeElement.matches(".lc-word-save:focus-visible")'), true);
  assert.equal(
    await studio.evaluate(`(() => {
    const button = document.activeElement.getBoundingClientRect();
    const panel = document.querySelector(".lc-word-popover").getBoundingClientRect();
    return button.top >= panel.top && button.bottom <= Math.min(panel.bottom, innerHeight);
  })()`),
    true,
    'The focused Save button remains inside the popover and visible viewport',
  );
  await studio.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`);
  assert.equal(await studio.evaluate('document.activeElement.matches(".lc-word-save:enabled")'), true);
  await pressKey(studio, 'Enter', 13);
  try {
    await waitFor(
      () => studio.evaluate('document.querySelector(".lc-word-save")?.dataset.saved === "true"'),
      30000,
      'Studio to confirm the keyboard save',
    );
  } catch (error) {
    const state = await studio.evaluate(`(() => {
      const save=document.querySelector('.lc-word-save');
      return {focused:document.activeElement.tagName,visible:document.visibilityState,hasFocus:document.hasFocus(),
      save:save?.textContent,busy:save?.disabled,alert:document.querySelector('.lc-word-popover [role=alert]')?.textContent?.slice(0,100),deck:document.querySelector('.lc-word-popover select')?.value};
    })()`);
    throw new Error('Studio save state: ' + JSON.stringify(state), { cause: error });
  }
  await waitFor(async () =>
    (await words()).some((entry) => entry.word.toLowerCase() === 'hello' && entry.deck === 'Browser deck'),
  );
  await studio.call('Emulation.clearDeviceMetricsOverride');
  console.log('PASS: Studio synchronizes the shared Deck selector and saves to it by keyboard at 320px.');

  await page.evaluate(
    `(() => {
      const hud=${ytShadow}.querySelector('.hud');
      if(hud.dataset.view!=='tools')hud.querySelector('[data-control=tools]').click();
      const studio=hud.querySelector('[data-control=studio]');
      if(!studio.offsetWidth)throw new Error('Studio is not reachable in tools');
      studio.click();
    })()`,
  );
  const secondStudioTarget = await waitFor(async () =>
    (await targets()).find(
      (target) =>
        target.type === 'page' &&
        target.id !== studioTarget.id &&
        target.url.includes('/learning/youtube/zyxwvutsrqp?t=22'),
    ),
  );
  const secondStudio = await cdp(secondStudioTarget.webSocketDebuggerUrl);
  await waitFor(() =>
    secondStudio.evaluate(
      '[...document.querySelectorAll("button")].some(button=>button.textContent.includes("Use captured captions"))',
    ),
  );
  await secondStudio.evaluate(
    `(() => { const input=document.querySelector('#youtube-video-url'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'abcdefghijk'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`,
  );
  await secondStudio.evaluate('document.querySelector(".lc-video-form").requestSubmit()');
  await waitFor(() => secondStudio.evaluate('location.pathname === "/learning/youtube/abcdefghijk"'));
  await delay(500);
  assert.equal(
    await secondStudio.evaluate(
      `(JSON.parse(localStorage.getItem(${JSON.stringify(`lingora-youtube-transcripts-v1:${session.userId}`)}) || '[]')).some(track=>track.videoId==='abcdefghijk')`,
    ),
    false,
    'A pending transfer must not be saved to another video',
  );
  assert.equal(
    await secondStudio.evaluate(
      '[...document.querySelectorAll("button")].some(button=>button.textContent.includes("Use captured captions"))',
    ),
    false,
  );
  console.log('PASS: pending captions are discarded when Studio changes video.');

  // Hold the superseded refresh across an in-app video change. A late result for
  // the old video must not populate the new video's collection.
  await secondStudio.evaluate(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.pathname === '/api/words' && !window.oldVideoRefreshStarted) {
        window.oldVideoRefreshStarted = true;
        return new Promise(resolve => { window.releaseOldVideoRefresh = () => resolve(new Response(JSON.stringify({ words: [{
          id: '00000000-0000-4000-8000-000000000099', word: 'staleVideoWord', context: '', deck: 'My words',
          savedAt: Date.now(), url: 'https://www.youtube.com/watch?v=abcdefghijk'
        }], nextCursor: null }), { status: 200, headers: { 'content-type': 'application/json' } })); });
      }
      return original(input, options);
    };
    window.dispatchEvent(new CustomEvent('vocamori-deletion-superseded', {detail:{owner:${JSON.stringify(session.userId)},kind:'words'}}));
  })()`);
  await waitFor(() => secondStudio.evaluate('window.oldVideoRefreshStarted'));
  await secondStudio.evaluate(
    `(() => { const input=document.querySelector('#youtube-video-url'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'lmnopqrstuv'); input.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.lc-video-form').requestSubmit(); })()`,
  );
  await waitFor(() => secondStudio.evaluate('location.pathname === "/learning/youtube/lmnopqrstuv"'));
  await secondStudio.evaluate('window.releaseOldVideoRefresh()');
  await delay(500);
  await secondStudio.evaluate(
    '[...document.querySelectorAll("[role=tab]")].find(button=>button.textContent.includes("Words")).click()',
  );
  assert.equal(
    await secondStudio.evaluate('document.body.innerText.includes("staleVideoWord")'),
    false,
    'A late old-video refresh must be discarded',
  );
  console.log('PASS: a delayed superseded refresh cannot populate another video.');

  await page.evaluate(
    `(() => {
      const hud=${ytShadow}.querySelector('.hud');
      if(hud.dataset.view!=='tools')hud.querySelector('[data-control=tools]').click();
      const studio=hud.querySelector('[data-control=studio]');
      if(!studio.offsetWidth)throw new Error('Studio is not reachable in tools');
      studio.click();
    })()`,
  );
  const expiryTarget = await waitFor(async () =>
    (await targets()).find(
      (target) =>
        target.type === 'page' &&
        target.id !== studioTarget.id &&
        target.id !== secondStudioTarget.id &&
        target.url.includes('/learning/youtube/zyxwvutsrqp?t=22'),
    ),
  );
  const expiryStudio = await cdp(expiryTarget.webSocketDebuggerUrl);
  await waitFor(() =>
    expiryStudio.evaluate(
      '[...document.querySelectorAll("button")].some(button=>button.textContent.includes("Use captured captions"))',
    ),
  );
  const savedTrackKey = `lingora-youtube-transcripts-v1:${session.userId}`;
  const originalTrack = await expiryStudio.evaluate(`localStorage.getItem(${JSON.stringify(savedTrackKey)})`);
  await expiryStudio.evaluate('Date.now = () => new Date().getTime() + 16 * 60 * 1000');
  await expiryStudio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent.includes("Use captured captions")).click()',
  );
  await waitFor(() => expiryStudio.evaluate('document.body.innerText.includes("Caption transfer unavailable")'));
  assert.equal(
    await expiryStudio.evaluate(`localStorage.getItem(${JSON.stringify(savedTrackKey)})`),
    originalTrack,
    'An expired transfer must not overwrite the existing transcript',
  );
  console.log('PASS: a transfer cannot be applied after it expires in Studio.');
  // This tab uses an accelerated clock. Close it before exercising shared Undo
  // storage so its timer cannot commit a new deletion fifteen minutes early.
  await expiryStudio.call('Page.close');

  const popupTarget = await (
    await fetch(`${endpoint}/json/new?chrome-extension://${extensionId}/popup.html`, { method: 'PUT' })
  ).json();
  const popup = await cdp(popupTarget.webSocketDebuggerUrl);
  await popup.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(() => popup.evaluate('!!document.querySelector("#quick-lookup-form")'));
  // Hold the first deck response to exercise overlapping lookups deterministically.
  await popup.evaluate(`(() => { const send=chrome.runtime.sendMessage.bind(chrome.runtime); let deckCalls=0;
    chrome.runtime.sendMessage=(message,...args) => {
      if(message.type==='lookup-word') return queueMicrotask(()=>args[0]({translation:message.word,phonetic:'/test/',definitions:[]}));
      if(message.type==='list-save-decks' && ++deckCalls===1) return void (window.releaseFirstLookup=()=>args[0]({decks:['My words'],activeDeck:'My words'}));
      if(message.type==='list-save-decks') return queueMicrotask(()=>args[0]({decks:['My words'],activeDeck:'My words'}));
      return send(message,...args);
    };
  })()`);
  await popup.evaluate(
    `(() => { const input=document.querySelector('#quick-lookup-input'); input.value='first'; document.querySelector('#quick-lookup-form').requestSubmit(); })()`,
  );
  await waitFor(() => popup.evaluate('typeof window.releaseFirstLookup === "function"'));
  await popup.evaluate(
    `(() => { const input=document.querySelector('#quick-lookup-input'); input.value='second'; document.querySelector('#quick-lookup-form').requestSubmit(); })()`,
  );
  await waitFor(() => popup.evaluate('document.querySelectorAll(".ql-save-btn.lg-btn").length === 1'));
  await popup.evaluate('window.releaseFirstLookup()');
  await delay(50);
  assert.equal(
    await popup.evaluate('document.querySelectorAll(".ql-save-btn").length'),
    1,
    'A delayed lookup must not add stale controls',
  );
  assert.equal(await popup.evaluate('document.querySelector(".ql-head strong").textContent'), 'second');
  assert.equal(await popup.evaluate('document.querySelector(".ql-phonetic").textContent'), '/test/');
  assert.equal(await popup.evaluate('document.querySelector(".ql-deck-select.lg-select").value'), 'My words');
  const popupTimeOrigin = await popup.evaluate('performance.timeOrigin');
  await popup.call('Page.reload');
  await waitFor(
    () =>
      popup.evaluate(`performance.timeOrigin !== ${popupTimeOrigin} && !!document.querySelector("#quick-lookup-form")`),
    20000,
    'the reloaded Popup',
  );
  // Stub the external lookup and one rejected save. The retry uses the real worker and API.
  await popup.evaluate(`(() => { const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.rejectNextLookupSave = true;
    chrome.runtime.sendMessage = (message, ...args) => {
      if (message.type === 'lookup-word') return queueMicrotask(() => args[0]({translation:message.word==='queuedlookup'?'nghĩa ngoại tuyến':'nghĩa kiểm thử',phonetic:'',lemma:'',definitions:[{example:'A real example.'}]}));
      if (message.type !== 'save-word') return send(message,...args);
      if (window.rejectNextLookupSave) {
        window.rejectNextLookupSave = false;
        return queueMicrotask(() => args[0]({error:'Unable to save word. Please try again.'}));
      }
      return send(message, response => { window.testSaveResponse=response; args[0](response); });
    };
  })()`);
  await popup.evaluate(
    ` document.querySelector('#quick-lookup-input').value='browserlookup'; document.querySelector('#quick-lookup-form').requestSubmit()`,
  );
  await waitFor(() =>
    popup.evaluate(
      '[...document.querySelectorAll(".ql-deck-select option")].some(option=>option.value==="Browser deck")',
    ),
  );
  await popup.evaluate(
    `(() => { const select=document.querySelector('.ql-deck-select');select.value='My words';select.dispatchEvent(new Event('change',{bubbles:true})); })()`,
  );
  await waitFor(() =>
    popup.evaluate('(async()=> (await chrome.storage.sync.get("activeDeck")).activeDeck === "My words")()'),
  );
  assert.equal(
    (await words()).some((entry) => entry.word === 'browserlookup'),
    false,
    'Choosing a Deck must not save the word',
  );
  await popup.evaluate(
    `(() => { const select=document.querySelector('.ql-deck-select');select.value='Browser deck';select.dispatchEvent(new Event('change',{bubbles:true})); })()`,
  );
  await waitFor(() =>
    popup.evaluate('(async()=> (await chrome.storage.sync.get("activeDeck")).activeDeck === "Browser deck")()'),
  );
  await waitFor(
    async () =>
      (await (await fetch(`${webOrigin}/api/preferences`, { headers: { authorization } })).json()).settings
        ?.activeDeck === 'Browser deck',
  );
  assert.equal(await fitsViewport(popup, ['.ql-deck-select.lg-select', '.ql-save-btn.lg-btn']), true);
  await assertFieldThemes(popup, '.ql-deck-select');
  assert.equal(
    await popup.evaluate('document.querySelector(".ql-deck-select").getAttribute("aria-label")'),
    'Save to Deck',
  );
  await popup.evaluate('chrome.storage.sync.set({uiLanguage:"vi"})');
  await waitFor(() =>
    popup.evaluate('document.querySelector(".ql-deck-select")?.getAttribute("aria-label") === "Lưu vào bộ từ"'),
  );
  await popup.evaluate('document.querySelector(".ql-save-btn").click()');
  await waitFor(() =>
    popup.evaluate(
      'document.body.innerText.includes("Vui lòng thử lại") && !document.querySelector(".ql-save-btn").disabled',
    ),
  );
  assert.equal(await popup.evaluate('document.querySelector(".ql-deck-select:not(:disabled)").value'), 'Browser deck');
  await popup.evaluate('chrome.storage.sync.set({uiLanguage:"en"})');
  await waitFor(() =>
    popup.evaluate('document.querySelector(".ql-deck-select")?.getAttribute("aria-label") === "Save to Deck"'),
  );
  await popup.evaluate('document.querySelector(".ql-deck-select").focus()');
  await pressKey(popup, 'Tab', 9);
  assert.equal(await popup.evaluate('document.activeElement.matches(".ql-save-btn:focus-visible")'), true);
  await pressKey(popup, 'Enter', 13);
  await waitFor(() => popup.evaluate('!!window.testSaveResponse'));
  assert.equal(await popup.evaluate('window.testSaveResponse.error || ""'), '', 'Popup save should succeed');
  await waitFor(async () =>
    (await words()).some((entry) => entry.word === 'browserlookup' && entry.deck === 'Browser deck'),
  );
  const popupSaved = (await words()).find((entry) => entry.word === 'browserlookup');
  assert.equal(popupSaved.context, 'A real example.', 'Popup saves the actual dictionary example as context');
  assert.equal(await popup.evaluate('document.querySelectorAll("[data-popup-tab]").length'), 0);
  console.log(
    'PASS: Popup synchronizes the Deck, localizes controls, retries a failed save by keyboard and saves the example.',
  );
  await popup.evaluate('chrome.runtime.sendMessage({type:"auth-state"})');
  const offlineWorkerTarget = await waitFor(async () =>
    (await targets()).find(
      (target) => target.type === 'service_worker' && target.url === `chrome-extension://${extensionId}/background.js`,
    ),
  );
  const offlineWorker = await cdp(offlineWorkerTarget.webSocketDebuggerUrl);
  await offlineWorker.evaluate(`(() => {
    self.fixtureFetch = self.fetch;
    self.fetch = (url, options) => new URL(url).pathname === '/api/words' && options?.method === 'POST'
      ? Promise.reject(new TypeError('Failed to fetch')) : self.fixtureFetch(url, options);
  })()`);
  try {
    await popup.evaluate(`
      document.querySelector('#quick-lookup-input').value='queuedlookup';
      document.querySelector('#quick-lookup-form').requestSubmit()`);
    await waitFor(
      () =>
        popup.evaluate(
          'document.querySelector(".ql-head strong")?.textContent === "nghĩa ngoại tuyến" && document.querySelector(".ql-deck-select")?.value === "Browser deck" && !!document.querySelector(".ql-save-btn:enabled")',
        ),
      20000,
      'the ready offline Popup lookup',
    );
    await popup.evaluate('window.testSaveResponse = null; document.querySelector(".ql-save-btn").click()');
    await waitFor(
      () => popup.evaluate('window.testSaveResponse?.pending && document.body.innerText.includes("Saved locally")'),
      20000,
      'the Popup queued-save feedback',
    );
    const queued = await popup.evaluate(`(async () => (await chrome.storage.local.get('savedWords')).savedWords
      .find(item => item.word === 'queuedlookup'))()`);
    assert.equal(queued.deck, 'Browser deck');
    assert.equal(queued.ownerId, session.userId);
    assert.ok(!(await words()).some((entry) => entry.word === 'queuedlookup'));
  } finally {
    await offlineWorker.evaluate('self.fetch = self.fixtureFetch; delete self.fixtureFetch; true');
  }
  await popup.evaluate('chrome.runtime.sendMessage({type:"list-words"})');
  await waitFor(async () =>
    (await words()).some((entry) => entry.word === 'queuedlookup' && entry.deck === 'Browser deck'),
  );
  console.log('PASS: Popup saves offline to the selected Deck and the same queue syncs on reconnect.');

  const emptyDeck = await fetch(`${webOrigin}/api/decks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({ name: 'Bubble deck' }),
  });
  assert.equal(emptyDeck.status, 201);
  await popup.evaluate('chrome.runtime.sendMessage({type:"auth-state"})');
  const bubbleWorkerTarget = await waitFor(
    async () =>
      (await targets()).find(
        (target) =>
          target.type === 'service_worker' && target.url === `chrome-extension://${extensionId}/background.js`,
      ),
    10000,
    'the word-card worker',
  );
  const bubbleWorker = await cdp(bubbleWorkerTarget.webSocketDebuggerUrl);
  await bubbleWorker.evaluate(`(() => {
    self.fixtureFetch = self.fetch;
    self.fetch = (input, options) => {
      const path = new URL(input).pathname;
      if (path === "/api/dictionary") return Promise.resolve(new Response(JSON.stringify({ entry: { phonetic: "/test/" } })));
      if (path === "/api/translate") return Promise.resolve(new Response(JSON.stringify({ translation: "gương mẫu", engine: "google" })));
      if (path === "/api/words" && options?.method === "POST") return Promise.reject(new TypeError("Failed to fetch"));
      return self.fixtureFetch(input, options);
    };
  })()`);
  try {
    await page.call('Page.navigate', { url: 'https://www.youtube.com/' });
    await page.call('Emulation.setDeviceMetricsOverride', {
      width: 320,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await waitFor(() => page.evaluate(`!!document.querySelector("#bubble-fixture") && !!${bubbleHost}`));
    await page.evaluate(`(() => {
      const prompt=document.createElement('p');
      prompt.id='reading-passage';
      prompt.textContent='They decided to put off the meeting until next week.';
      document.body.prepend(prompt);
      getSelection().selectAllChildren(prompt);
      prompt.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
    })()`);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector(".selection-trigger.open")`));
    await page.evaluate(`${bubbleHost}.querySelector('.selection-trigger').click()`);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector('.long-translation')`));
    assert.equal(
      await page.evaluate(`(() => {
      const root=${bubbleHost}, card=root.querySelector('.bubble');
      const bounds=card.getBoundingClientRect(), selection=getSelection().getRangeAt(0).getBoundingClientRect();
      return card.scrollWidth===card.clientWidth && bounds.top>=selection.bottom &&
        [...root.querySelectorAll('.long-tools button')].every(b=>b.hidden||b.getBoundingClientRect().right<=bounds.right);
    })()`),
      true,
      'Passage controls fit at 320px and leave the reading line visible',
    );
    await page.evaluate(`${bubbleHost}.querySelector('.source-token').click()`);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector('.word-card .hover-translation')`));
    await page.call('Page.bringToFront');
    await pressKey(page, 'Escape', 27);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector('.bubble.long.open')`));
    await page.evaluate(`${bubbleHost}.querySelector('.pin-card').click();document.dispatchEvent(new Event('scroll'))`);
    assert.equal(await page.evaluate(`!!${bubbleHost}.querySelector('.bubble.long.open')`), true);
    await pressKey(page, 'Escape', 27);
    await page.evaluate(`(() => {
      const text = document.querySelector('#reading-passage').firstChild;
      const start = text.textContent.indexOf('off');
      getSelection().setBaseAndExtent(text, start, text, start+3);
      text.parentElement.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
    })()`);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector('.selection-trigger.open')`));
    await page.evaluate(`${bubbleHost}.querySelector('.selection-trigger').click()`);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector('.expand-selection-toggle')`));
    await page.evaluate(`${bubbleHost}.querySelector('.expand-selection-toggle').click()`);
    for (const [action, expected] of [
      ['left', 'put off'],
      ['sentence', 'They decided to put off the meeting until next week.'],
      ['undo', 'put off'],
    ]) {
      await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector('[data-expand="${action}"]:enabled')`));
      await page.evaluate(`${bubbleHost}.querySelector('[data-expand="${action}"]').click()`);
      assert.equal(await page.evaluate('getSelection().toString()'), expected);
    }
    await pressKey(page, 'Escape', 27);
    console.log('PASS: Selection expands to adjacent word and sentence and Undo restores the selection.');
    await page.evaluate(`document.querySelector('#reading-passage').remove()`);
    console.log('PASS: Narrow reading, nested word lookup, focus restoration and pinning.');

    await page.evaluate(`(() => {
      const prompt = document.querySelector("#bubble-fixture");
      getSelection().selectAllChildren(prompt);
      prompt.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    })()`);
    await waitFor(() => page.evaluate(`!!${bubbleHost}.querySelector(".selection-trigger.open")`));
    await page.evaluate(`${bubbleHost}.querySelector(".selection-trigger").click()`);
    await waitFor(() =>
      page.evaluate(`${bubbleHost}.querySelector(".hover-translation")?.textContent === "gương mẫu"`),
    );
    await waitFor(() =>
      page.evaluate(
        `[...${bubbleHost}.querySelectorAll(".word-deck-select option")].some(option => option.value === "Bubble deck")`,
      ),
    );
    await page.evaluate(`${bubbleHost}.querySelector('.deck-toggle').click()`);
    assert.equal(await page.evaluate(`${bubbleHost}.querySelector('.word-deck-select').offsetWidth>0`), true);
    assert.equal(await page.evaluate(`${bubbleHost}.querySelector(".word-deck-select").value`), 'Browser deck');
    await page.evaluate(`(() => {
      const select = ${bubbleHost}.querySelector(".word-deck-select");
      select.value = "Bubble deck";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await waitFor(() =>
      popup.evaluate('(async () => (await chrome.storage.sync.get("activeDeck")).activeDeck === "Bubble deck")()'),
    );
    assert.ok(!(await words()).some((entry) => entry.word.toLowerCase() === 'exemplary'));
    await page.call('Page.bringToFront');
    await waitFor(
      () =>
        page.evaluate(`${bubbleHost}.querySelector(".word-deck-select")?.value === "Bubble deck" &&
      !!${bubbleHost}.querySelector(".saved-word-button:enabled")`),
      10000,
      'the enabled word-card save control',
    );
    assert.equal(
      await page.evaluate(`(() => {
      const button = ${bubbleHost}.querySelector(".saved-word-button");
      button.focus();
      return ${bubbleHost}.activeElement === button;
    })()`),
      true,
    );
    await pressKey(page, 'Enter', 13);
    await waitFor(() =>
      page.evaluate(`${bubbleHost}.querySelector(".word-save-status")?.textContent === "Saved locally"`),
    );
    const queued = await popup.evaluate(`(async () => (await chrome.storage.local.get("savedWords")).savedWords
      .find(item => item.word.toLowerCase() === "exemplary"))()`);
    assert.equal(queued.deck, 'Bubble deck');
    assert.equal(queued.ownerId, session.userId);
  } finally {
    await bubbleWorker.evaluate('self.fetch = self.fixtureFetch; delete self.fixtureFetch; true');
    await page.call('Emulation.clearDeviceMetricsOverride');
  }
  await popup.evaluate('chrome.runtime.sendMessage({type:"list-words"})');
  await waitFor(async () =>
    (await words()).some((entry) => entry.word.toLowerCase() === 'exemplary' && entry.deck === 'Bubble deck'),
  );
  console.log('PASS: Shadow DOM word card selects an empty Deck, saves by keyboard offline, and syncs on reconnect.');

  await waitFor(
    () =>
      page.evaluate(
        `[...document.querySelectorAll('mark[data-vocamori-highlight]')].some(m=>m.textContent.toLowerCase()==='exemplary')`,
      ),
    6000,
    'saved term highlighted on the page',
  );
  const capturedWord = (await words()).find(
    (entry) => entry.word.toLowerCase() === 'exemplary' && entry.deck === 'Bubble deck',
  );
  assert.ok(capturedWord?.id);
  await studio.call('Page.bringToFront');
  await studio.call('Page.navigate', { url: `${webOrigin}/learning/vocab?deck=Bubble%20deck` });
  await waitFor(
    () =>
      studio.evaluate(
        `document.querySelector('.rd-hero-actions button.primary:enabled') && document.body.innerText.toLowerCase().includes('exemplary')`,
      ),
    12000,
    'the synced reading term in its Web Deck',
  );
  await studio.evaluate(`document.querySelector('.rd-hero-actions button.primary').click()`);
  await waitFor(
    () => studio.evaluate(`!!document.querySelector('.rd-reveal:enabled')`),
    8000,
    'the first Web flashcard',
  );
  await studio.evaluate(`document.querySelector('.rd-reveal').click()`);
  await waitFor(
    () =>
      studio.evaluate(
        `!!document.querySelector('.rd-grade-good:enabled') && document.body.innerText.includes('gương mẫu')`,
      ),
    8000,
    'the saved Vietnamese meaning and grade control',
  );
  // The server commits the grade, but this document never receives the response.
  await studio.evaluate(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (url, options) => {
      const response = await original(url, options);
      if (String(url).includes('/api/reviews') && options?.method === 'POST' && response.ok)
        return new Promise(() => {});
      return response;
    };
    document.querySelector('.rd-grade-good').click();
  })()`);
  await waitFor(
    async () => (await words()).some((entry) => entry.id === capturedWord.id && entry.srs.reps === 1),
    18000,
    'the first Web grade on the captured term',
  );
  await studio.call('Page.reload');
  await waitFor(
    () =>
      studio.evaluate(`(() => {
      const retry=document.querySelector(".rd-review-retry .primary:enabled");
      if (!retry) return false;
      retry.click();
      return true;
    })()`),
    12000,
    'unconfirmed rating after reload',
  );
  await waitFor(
    () => studio.evaluate('!document.querySelector(".rd-review-retry")'),
    10000,
    'retried grade confirmation',
  );
  const reviewLog = await fetch(`${webOrigin}/api/reviews`, { headers: { authorization } });
  assert.equal(reviewLog.status, 200);
  assert.equal((await reviewLog.json()).reviews.filter((event) => event.wordId === capturedWord.id).length, 1);
  assert.equal((await words()).find((item) => item.id === capturedWord.id).srs.reps, 1);
  console.log('PASS: reloading before Web grade confirmation and retrying records exactly one review.');
  console.log(
    'PASS: A highlighted web selection reaches its Deck, reveals its saved meaning and persists a Web Good grade.',
  );

  // Keep the surface term highlighted even while its Vietnamese entry is temporarily hidden.
  const otherTarget = await fetch(`${webOrigin}/api/words`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({
      word: 'Exemplary',
      context: 'A second target.',
      url: '',
      savedAt: Date.now(),
      deck: 'Bubble deck',
      sourceLanguage: 'en',
      targetLanguage: 'ja',
    }),
  });
  assert.equal(otherTarget.status, 200);
  await popup.evaluate('chrome.runtime.sendMessage({type:"list-words"})');
  await page.call('Page.bringToFront');
  const savedCardButton = `${bubbleHost}.querySelector('.saved-word-button[data-saved="true"]:enabled')`;
  await waitFor(() => page.evaluate(`!!${savedCardButton}`), 12000, 'the saved word-card action after sync');
  await page.evaluate(`${savedCardButton}.click()`);
  await waitFor(
    () => page.evaluate(`!!${bubbleHost}.querySelector('.saved-word-button[data-saved="false"]:enabled')`),
    3500,
    'the staged word-card save state',
  );
  await waitFor(
    () =>
      page.evaluate(`(() => {
    const undo = ${bubbleHost}.querySelector(".vocamori-undo-toast .vocamori-undo-btn");
    if (!undo) return false;
    undo.focus();
    return ${bubbleHost}.activeElement === undo;
  })()`),
    3500,
    'the word-card Undo action inside Shadow DOM',
  );
  assert.equal(
    await popup.evaluate('document.querySelectorAll(".vocamori-undo-toast").length'),
    0,
    'Card Undo stays in the originating tab',
  );
  await pressKey(page, 'Enter', 13);
  // The key must still cancel the staged deletion within its original deadline.
  // Refreshing authenticated highlights and matching saved forms can require several reads.
  await waitFor(
    () =>
      popup.evaluate(
        '(async()=>!(await chrome.storage.local.get("pendingUndoDeletions")).pendingUndoDeletions?.length)()',
      ),
    3500,
    'Undo cancellation',
  );
  await waitFor(() => page.evaluate(`!!${savedCardButton}`), 15000, 'word-card save state after Undo');
  assert.ok((await words()).some((entry) => entry.word.toLowerCase() === 'exemplary' && entry.deck === 'Bubble deck'));
  console.log(
    'PASS: Shadow DOM keyboard Undo restores the saved word-card state while another target keeps the term highlighted.',
  );

  const japanese = await fetch(`${webOrigin}/api/words`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({
      word: '日本語',
      lemma: '日本語',
      partOfSpeech: 'unknown',
      context: '',
      url: '',
      savedAt: Date.now(),
      deck: 'My words',
      sourceLanguage: 'ja',
      targetLanguage: 'vi',
    }),
  });
  assert.equal(japanese.status, 200);
  const panelTarget = await (
    await fetch(`${endpoint}/json/new?chrome-extension://${extensionId}/vocabulary.html`, { method: 'PUT' })
  ).json();
  const panel = await cdp(panelTarget.webSocketDebuggerUrl);
  await panel.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(() => panel.evaluate('location.protocol === "chrome-extension:" && !!document.body'));
  await waitFor(() => panel.evaluate('document.querySelectorAll("#all-words .word-card").length > 0'));
  assert.equal(await fitsViewport(panel, ['#word-search.lg-input', '.sub-scope-bar']), true);
  await assertFieldThemes(panel, '#word-search');
  await setSearch(panel, '#word-search', 'nghĩa kiểm thử');
  await waitFor(() => panel.evaluate('document.querySelector("#all-words")?.textContent.includes("browserlookup")'));
  assert.equal(
    await panel.evaluate('document.querySelector("#all-words .word-translation")?.textContent'),
    'nghĩa kiểm thử',
  );
  await setSearch(panel, '#word-search', '');
  const previousHighlight = await panel.evaluate(
    'chrome.storage.sync.get({highlightStyle:"text-color",highlightColor:"#e7853d"})',
  );
  const setPanelScheme = (value) =>
    panel.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
  try {
    await setPanelScheme('light');
    await panel.evaluate(
      'document.querySelector("#tab-btn-settings").click();document.querySelector("[data-open-subview=highlights]").click()',
    );
    await panel.evaluate('chrome.storage.sync.set({highlightStyle:"text-color",highlightColor:"#ffffff"})');
    await waitFor(() =>
      panel.evaluate(`(() => {
        const sample = document.querySelector('#style-preview');
        return document.querySelector('#highlight-color').value === '#ffffff' &&
          !document.querySelector('#highlight-preview-note').hidden &&
          sample.dataset.previewInk === 'black' && getComputedStyle(sample).color === 'rgb(0, 0, 0)';
      })()`),
    );
    await setPanelScheme('dark');
    await waitFor(() =>
      panel.evaluate(`(() => {
        const sample = document.querySelector('#style-preview');
        return document.querySelector('#highlight-preview-note').hidden &&
          !sample.dataset.previewInk && getComputedStyle(sample).color === 'rgb(255, 255, 255)';
      })()`),
    );
    assert.equal(
      await panel.evaluate('chrome.storage.sync.get("highlightColor").then(p => p.highlightColor)'),
      '#ffffff',
    );
  } finally {
    await panel.evaluate(`chrome.storage.sync.set(${JSON.stringify(previousHighlight)})`);
    await panel.call('Emulation.setEmulatedMedia', { features: [] });
    await panel.evaluate('document.querySelector("#tab-btn-vocab").click()');
  }
  console.log('PASS: Side Panel highlight preview adjusts contrast and retains the chosen color across themes.');
  assert.equal(
    await panel.evaluate('document.querySelector("#word-search").getAttribute("aria-label")'),
    'Search saved words',
  );
  await panel.evaluate(
    `(() => { const send=chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage=(message,...args) => message.type==='lookup-word' ? queueMicrotask(()=>args[0]({translation:'tiếng Nhật',definitions:[]})) : send(message,...args); window.speechSynthesis.speak = utterance => { window.testSpeechLocale = utterance.lang; }; })()`,
  );
  await waitFor(() =>
    panel.evaluate(
      `[...document.querySelectorAll('#all-words .word-card')].some(row=>row.textContent.includes('日本語'))`,
    ),
  );
  await panel.evaluate(
    `[...document.querySelectorAll('#all-words .word-card')].find(row=>row.textContent.includes('日本語')).querySelector('.word-expand').click()`,
  );
  await waitFor(() =>
    panel.evaluate(
      `[...document.querySelectorAll('#all-words .word-card')].find(row=>row.textContent.includes('日本語'))?.querySelector('.pronunciation button')`,
    ),
  );
  await panel.evaluate(
    `[...document.querySelectorAll('#all-words .word-card')].find(row=>row.textContent.includes('日本語')).querySelector('.pronunciation button').click()`,
  );
  assert.equal(
    await panel.evaluate('window.testSpeechLocale'),
    'ja-JP',
    'Side Panel speaks a saved word in its own language',
  );
  await panel.evaluate(
    `(() => { document.querySelector('#toggle-word-selection').click(); const box=document.querySelector('#all-words input[type=checkbox]'); box.checked=true; box.dispatchEvent(new Event('change',{bubbles:true})); })()`,
  );
  await setSearch(panel, '#word-search', 'no matching word 9dbf4e');
  await waitFor(() =>
    panel.evaluate(
      'document.querySelector("#library-empty:not([hidden]) .lg-text.empty-title")?.textContent === "No matches."',
    ),
  );
  assert.equal(
    await panel.evaluate('document.querySelector("#batch-delete").disabled'),
    true,
    'Hidden selected words must not be processed',
  );
  await panel.evaluate('chrome.storage.sync.set({uiLanguage: "vi"})');
  await waitFor(() =>
    panel.evaluate('document.querySelector("#word-search")?.getAttribute("aria-label") === "Tìm từ đã lưu"'),
  );
  assert.match(await panel.evaluate('document.querySelector(".lg-text.empty-title").textContent'), /Không tìm thấy/);
  assert.equal(await panel.evaluate('document.querySelector("#word-search").value'), 'no matching word 9dbf4e');
  await panel.evaluate('chrome.storage.sync.set({uiLanguage: "en"})');
  await waitFor(() =>
    panel.evaluate('document.querySelector("#word-search")?.getAttribute("aria-label") === "Search saved words"'),
  );
  await panel.evaluate('document.querySelector("[data-vocab-scope=page]").click()');
  await waitFor(() =>
    panel.evaluate('document.querySelector(".lg-btn[data-vocab-scope=page]")?.getAttribute("aria-pressed") === "true"'),
  );
  assert.equal(
    await panel.evaluate('document.querySelectorAll("#page-words input[type=checkbox]").length'),
    0,
    'On-page words cannot expose selection controls',
  );
  assert.equal(await panel.evaluate('document.querySelector("#batch-action-bar").hidden'), true);
  await panel.evaluate('document.querySelector("#bento-open-library").click()');
  await waitFor(() => panel.evaluate('document.activeElement.id === "word-search"'));
  await setSearch(panel, '#word-search', '');
  await waitFor(() => panel.evaluate('document.querySelectorAll("#all-words .word-card").length > 0'));
  await panel.call('Emulation.clearDeviceMetricsOverride');
  console.log(
    'PASS: Side Panel shared filters preserve scope, selection, and the search term across both languages at 320px.',
  );
  await panel.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await panel.call('Page.bringToFront');
  await panel.evaluate('document.querySelector("#tab-btn-vocab").focus()');
  await pressKey(panel, 'ArrowDown', 40);
  const practiceWord = await waitFor(() =>
    panel.evaluate('document.querySelector("#practice-stage .srs-word")?.textContent'),
  );
  const queueSize = Number(
    (await panel.evaluate('document.querySelector("#practice-stage .srs-meta span").textContent')).match(
      /of (\d+)$/,
    )?.[1],
  );
  assert.ok(queueSize > 1, 'Practice should start with a multi-card snapshot');
  assert.equal(
    await panel.evaluate('document.querySelector(".rail-nav").getAttribute("aria-orientation")'),
    'horizontal',
  );
  await panel.evaluate('document.querySelector("[data-practice-mode=dictation]").click()');
  await waitFor(() => panel.evaluate('document.activeElement.matches("#practice-stage input")'));
  assert.equal(await fitsViewport(panel, ['#practice-stage input', '#practice-stage .quiet-button']), true);
  await setSearch(panel, '#practice-stage input', 'unfinished 12');
  await panel.evaluate('document.querySelector("[data-practice-mode=flashcard]").click()');
  await waitFor(() => panel.evaluate('!!document.querySelector(".srs-word")'));
  await panel.evaluate('document.querySelector("#tab-btn-vocab").click()');
  await panel.evaluate('document.querySelector("#practice-start").click()');
  await panel.evaluate('document.querySelector("[data-practice-mode=dictation]").click()');
  await waitFor(() => panel.evaluate('document.querySelector("#practice-stage input")?.value === "unfinished 12"'));
  await panel.evaluate('document.querySelector("#practice-stage .quiet-button").click()');
  await waitFor(() => panel.evaluate('!!document.querySelector(".srs-feedback")'));
  await panel.evaluate('document.querySelector("[data-practice-mode=flashcard]").click()');
  await waitFor(() => panel.evaluate('!!document.querySelector("#practice-stage .srs-reveal-btn")'));
  await panel.evaluate('document.querySelector("#practice-stage .srs-reveal-btn").focus()');
  await pressKey(panel, 'Enter', 13);
  await waitFor(
    () => panel.evaluate('document.querySelectorAll("#practice-stage .srs-grade-btn").length === 4'),
    15000,
    'the practice grade controls',
  );
  assert.equal(await fitsViewport(panel, ['.srs-grade-bar', '.srs-grade-btn.grade-good']), true);
  await panel.evaluate('chrome.storage.sync.set({uiLanguage: "vi"})');
  await waitFor(() =>
    panel.evaluate('document.querySelector("#practice-stage .srs-meta span")?.textContent.startsWith("Thẻ 1")'),
  );
  assert.equal(await panel.evaluate('document.querySelector(".grade-good .grade-name").textContent'), 'Tốt');
  assert.equal(await panel.evaluate('document.querySelector("#practice-stage .srs-word").textContent'), practiceWord);
  await panel.evaluate('chrome.storage.sync.set({uiLanguage: "en"})');
  await waitFor(() => panel.evaluate('document.querySelector(".grade-good .grade-name")?.textContent === "Good"'));
  await panel.evaluate('document.querySelector(".grade-good").focus()');
  await pressKey(panel, 'Enter', 13);
  await waitFor(
    () =>
      panel.evaluate(
        `document.querySelector("#practice-stage .srs-meta span")?.textContent === "Card 2 of ${queueSize}"`,
      ),
    15000,
    'the next snapshotted practice card',
  );
  await waitFor(
    () => panel.evaluate('document.activeElement.classList.contains("srs-meta")'),
    3000,
    'keyboard focus on the next card',
  );
  await waitFor(
    async () => (await words()).some((entry) => entry.word === practiceWord && entry.srs?.reps > 0),
    15000,
    'the persisted review',
  );
  await panel.evaluate('document.querySelector("#tab-btn-vocab").click()');
  await panel.call('Emulation.clearDeviceMetricsOverride');
  console.log(
    'PASS: Side Panel Practice uses localized grade controls, saves a keyboard grade, and retains its queue snapshot.',
  );

  const word = `undo${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const saved = await fetch(`${webOrigin}/api/words`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({
      word,
      context: '',
      url: '',
      savedAt: Date.now(),
      deck: 'My words',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
    }),
  });
  assert.equal(saved.status, 200);
  const item = (await words()).find((entry) => entry.word === word);
  assert.ok(item?.id);
  const stage = () =>
    panel.evaluate(
      `chrome.runtime.sendMessage(${JSON.stringify({ type: 'stage-word-deletion', id: item.id, word, targetLanguage: 'vi', sourceLanguage: item.sourceLanguage, lemma: item.lemma, partOfSpeech: item.partOfSpeech, revision: item.revision, savedAt: item.savedAt })})`,
    );
  const firstStage = await stage();
  assert.ok(firstStage.operation?.id);
  await waitFor(
    () => panel.evaluate('!!document.querySelector(".vocamori-undo-toast .vocamori-undo-btn")'),
    3500,
    'the Side Panel Undo action',
  );
  assert.equal(
    await page.evaluate(`${bubbleHost}.querySelectorAll('.vocamori-undo-toast').length`),
    0,
    'Panel Undo must not reappear in the previously active web card',
  );
  assert.equal(await popup.evaluate('document.querySelectorAll(".vocamori-undo-toast").length'), 0);
  await panel.call('Page.bringToFront');
  await panel.evaluate('document.querySelector(".vocamori-undo-toast .vocamori-undo-btn").focus()');
  await pressKey(panel, 'Enter', 13);
  await waitFor(() =>
    panel.evaluate('(async()=> (await chrome.runtime.sendMessage({type:"list-pending-undo"})).items?.length === 0)()'),
  );
  assert.ok(
    (await words()).some((entry) => entry.id === item.id),
    'Keyboard Undo retains the original word',
  );
  const staged = await stage();
  assert.ok(staged.operation?.id);
  assert.ok(
    (await words()).some((entry) => entry.id === item.id),
    'Deletion must wait for Undo',
  );
  const worker = await waitFor(async () =>
    (await targets()).find(
      (target) => target.type === 'service_worker' && target.url === `chrome-extension://${extensionId}/background.js`,
    ),
  );
  const browser = await cdp((await (await fetch(`${endpoint}/json/version`)).json()).webSocketDebuggerUrl);
  assert.equal((await browser.call('Target.closeTarget', { targetId: worker.id })).success, true);
  const bridgeOwner = await studio.evaluate(`(async () => {
    const requestId = crypto.randomUUID();
    return await new Promise(resolve => {
      const timeout = setTimeout(() => { window.removeEventListener('message', receive); resolve(null); }, 5000);
      function receive(event) {
        if (event.source !== window || event.origin !== location.origin || event.data?.channel !== 'lingora.auth.v1' ||
          event.data?.direction !== 'extension' || event.data?.requestId !== requestId) return;
        clearTimeout(timeout); window.removeEventListener('message', receive); resolve(event.data.result?.userId || null);
      }
      window.addEventListener('message', receive);
      window.postMessage({channel:'lingora.auth.v1', direction:'web', requestId, type:'bridge-status', payload:{}}, location.origin);
    });
  })()`);
  assert.equal(bridgeOwner, session.userId, 'Web bridge must recover the owning session after worker restart');
  // The worker removes the local operation after the server confirms deletion.
  // Observe both commits within the same deadline.
  const pendingDeletions = () =>
    panel.evaluate('(async()=> (await chrome.storage.local.get("pendingUndoDeletions")).pendingUndoDeletions || [])()');
  await waitFor(
    async () =>
      !(await words()).some((entry) => entry.id === item.id) &&
      !(await pendingDeletions()).some((entry) => entry.id === staged.operation.id),
    12000,
    'worker timer to commit the recovered Undo operation and clear its local record',
  );
  const pending = await pendingDeletions();
  assert.equal(
    pending.some((entry) => entry.id === staged.operation.id),
    false,
  );
  console.log('PASS: Web bridge and staged deletion recovered after the Extension worker restarted.');

  const extensionConflictWord = `crosssurface${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const extensionPayload = {
    word: extensionConflictWord,
    lemma: extensionConflictWord,
    partOfSpeech: 'noun',
    context: 'initial',
    url: '',
    savedAt: Date.now(),
    deck: 'My words',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  assert.equal(
    (
      await fetch(`${webOrigin}/api/words`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify(extensionPayload),
      })
    ).status,
    200,
  );
  const extensionConflictItem = (await words()).find((entry) => entry.word === extensionConflictWord);
  assert.ok(extensionConflictItem?.revision);
  const extensionConflictStage = await panel.evaluate(
    `chrome.runtime.sendMessage(${JSON.stringify({ type: 'stage-word-deletion', ...extensionConflictItem })})`,
  );
  assert.ok(extensionConflictStage.operation?.id);
  assert.equal(
    (
      await fetch(`${webOrigin}/api/words`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify({ ...extensionPayload, context: 'saved from Web', savedAt: Date.now() }),
      })
    ).status,
    200,
  );
  await delay(5700);
  await panel.evaluate('chrome.runtime.sendMessage({type:"auth-state"})');
  await waitFor(() =>
    panel.evaluate('(async()=> (await chrome.runtime.sendMessage({type:"list-pending-undo"})).notices?.length > 0)()'),
  );
  assert.ok(
    (await words()).some((entry) => entry.id === extensionConflictItem.id && entry.context === 'saved from Web'),
    'A newer Web save must survive the Extension deletion',
  );
  console.log('PASS: Extension Undo cannot delete a later Web save.');

  const rejectedWord = `recover${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  await panel.evaluate(
    `chrome.storage.local.set({rejectedSyncItems:[{kind:'word',ownerId:${JSON.stringify(session.userId)},error:'Invalid word',item:{word:'',context:'',url:'chrome-extension://test/popup.html',deck:'My words',savedAt:1,ownerId:${JSON.stringify(session.userId)},sourceLanguage:'en',targetLanguage:'vi'}}]})`,
  );
  await panel.call('Page.enable');
  await panel.call('Page.reload');
  await waitFor(
    () => panel.evaluate('document.querySelector("#inspect-sync")?.hidden === false'),
    20000,
    'the Sync Inspector trigger',
  );
  await panel.call('Page.bringToFront');
  await panel.evaluate(
    'document.querySelector("#inspect-sync").focus(); document.querySelector("#inspect-sync").click()',
  );
  const hasInspectorInput = () =>
    panel.evaluate('!!document.querySelector("#rejected-sync-dialog[open] #rejected-sync-items input")');
  await waitFor(hasInspectorInput, 20000, 'the first Sync Inspector input');
  assert.equal(await panel.evaluate('document.querySelector("#rejected-sync-dialog").matches(":modal")'), true);
  assert.equal(
    await panel.evaluate('document.querySelector("#rejected-sync-dialog").contains(document.activeElement)'),
    true,
  );
  await panel.call('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  });
  await panel.call('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  });
  await waitFor(
    () =>
      panel.evaluate(
        '!document.querySelector("#rejected-sync-dialog").open && !document.querySelector("#rejected-sync-items").childElementCount',
      ),
    20000,
    'the Sync Inspector close and cleanup',
  );
  assert.equal(await panel.evaluate('document.activeElement.id'), 'inspect-sync', 'Closing the dialog restores focus');
  await panel.evaluate('document.querySelector("#inspect-sync").click()');
  await waitFor(hasInspectorInput, 20000, 'the reopened Sync Inspector input');
  await panel.evaluate(`document.querySelector('#rejected-sync-items input').value=${JSON.stringify(rejectedWord)}`);
  await panel.evaluate(
    `[...document.querySelectorAll('#rejected-sync-items label')].find(label=>label.textContent.includes('Source URL')).querySelector('input').value='https://example.com/'`,
  );
  await panel.evaluate(
    '[...document.querySelectorAll("#rejected-sync-items button")].find(button=>button.textContent==="Retry").click()',
  );
  await waitFor(
    async () => (await words()).some((entry) => entry.word === rejectedWord),
    20000,
    'the repaired word to sync',
  );
  console.log('PASS: Side Panel repaired and retried a rejected sync item.');

  await panel.evaluate(
    `chrome.storage.local.set({rejectedSyncItems:[{kind:'word',ownerId:${JSON.stringify(session.userId)},error:'Invalid word',item:{word:'private-inspector-word',context:'private content',url:'',deck:'My words',savedAt:1,ownerId:${JSON.stringify(session.userId)}}}]})`,
  );
  await panel.call('Page.reload');
  await waitFor(() =>
    panel.evaluate('!!document.querySelector("#inspect-sync") && !document.querySelector("#inspect-sync").hidden'),
  );
  await panel.evaluate('document.querySelector("#inspect-sync").click()');
  await waitFor(() =>
    panel.evaluate(
      'document.querySelector("#rejected-sync-items")?.textContent.includes("Word") && !!document.querySelector("#rejected-sync-items input")',
    ),
  );
  assert.equal(
    await panel.evaluate('document.querySelector("#rejected-sync-items input").value'),
    'private-inspector-word',
  );
  const otherSession = { ...session, userId: '00000000-0000-4000-8000-000000000099' };
  await panel.evaluate(`chrome.storage.local.set({session:${JSON.stringify(otherSession)}})`);
  await waitFor(() =>
    panel.evaluate(
      '!document.querySelector("#rejected-sync-dialog").open && !document.querySelector("#rejected-sync-items").children.length',
    ),
  );
  await panel.evaluate(`chrome.storage.local.set({session:${JSON.stringify(session)}})`);
  await panel.call('Page.reload');
  await waitFor(() =>
    panel.evaluate('!!document.querySelector("#inspect-sync") && !document.querySelector("#inspect-sync").hidden'),
  );
  await panel.evaluate(`(() => { const original=chrome.runtime.sendMessage.bind(chrome.runtime); chrome.runtime.sendMessage=(message,...args) =>
    message.type === 'list-rejected-sync' ? original(message,response => {window.releaseInspectorReply=()=>args[0](response);}) : original(message,...args); })()`);
  await panel.evaluate('document.querySelector("#inspect-sync").click()');
  await waitFor(() => panel.evaluate('typeof window.releaseInspectorReply === "function"'));
  await panel.evaluate(`chrome.storage.local.set({session:${JSON.stringify(otherSession)}})`);
  await waitFor(() => panel.evaluate('!document.querySelector("#rejected-sync-dialog").open'));
  await panel.evaluate('window.releaseInspectorReply()');
  await delay(100);
  assert.equal(
    await panel.evaluate('document.querySelector("#rejected-sync-items").children.length'),
    0,
    "An old Inspector response must not repopulate the next account's view",
  );
  await panel.evaluate(`chrome.storage.local.set({session:${JSON.stringify(session)}})`);
  console.log('PASS: Inspector closes and discards stale responses on account change.');

  const webWord = `webundo${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const webSaved = await fetch(`${webOrigin}/api/words`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({
      word: webWord,
      context: '',
      url: '',
      savedAt: Date.now(),
      deck: 'My words',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
    }),
  });
  assert.equal(webSaved.status, 200);
  const webItem = (await words()).find((entry) => entry.word === webWord);
  assert.ok(webItem?.id);
  await studio.call('Page.bringToFront');
  await studio.call('Page.navigate', { url: `${webOrigin}/learning/vocab` });
  const recallSearch = '.rd-search input.lg-input';
  await studio.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 750,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitFor(() =>
    studio.evaluate(`location.pathname === '/learning/vocab'
      && document.querySelector(${JSON.stringify(recallSearch)}) instanceof HTMLInputElement
      && [...document.querySelectorAll(".rd-deck-name button")].some(button => button.textContent === "Browser deck")`),
  );
  await setSearch(studio, recallSearch, 'Browser deck');
  await waitFor(() =>
    studio.evaluate(
      '[...document.querySelectorAll(".rd-deck-name button")].map(button => button.textContent).join() === "Browser deck"',
    ),
  );
  await setSearch(studio, recallSearch, '');
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent==="My words")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent==="My words").click()',
  );
  const deleteSelector = `[aria-label="Delete ${webWord}"]`;
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(deleteSelector)})`));
  const recallStatus = '.rd-filters .lg-select';
  assert.equal(await fitsViewport(studio, [recallSearch, recallStatus]), true, 'Recall controls fit a 320px viewport');
  await assertFieldThemes(studio, recallStatus);
  await studio.evaluate(`document.querySelector(${JSON.stringify(recallSearch)}).focus()`);
  await setSearch(studio, recallSearch, webWord);
  await pressKey(studio, 'Tab', 9);
  assert.equal(
    await studio.evaluate(`document.activeElement.matches(${JSON.stringify(`${recallStatus}:focus-visible`)})`),
    true,
  );
  const setRecallStatus = (value) =>
    studio.evaluate(`(() => {
    const status = document.querySelector(${JSON.stringify(recallStatus)});
    status.value = ${JSON.stringify(value)};
    status.dispatchEvent(new Event('change', {bubbles:true}));
  })()`);
  await setRecallStatus('mastered');
  await waitFor(() =>
    studio.evaluate('!!document.querySelector(".rd-empty.lg-text") && !document.querySelector(".rd-word-row")'),
  );
  await setRecallStatus('all');
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(deleteSelector)})`));
  // Keep the target word in view even when the unfiltered first page is full.
  await studio.call('Emulation.clearDeviceMetricsOverride');
  console.log('PASS: Recall shared search and status filter keep the scoped empty state and keyboard order at 320px.');
  // Recall unmounts its sidebar during refresh. Assert the first rendered count, including zero.
  const deckWordCount = async () => {
    const text = await waitFor(
      () =>
        studio.evaluate(
          `[...document.querySelectorAll('.rd-side-row')].find(row => row.querySelector('span')?.textContent === 'Total Vocab')?.querySelector('strong')?.textContent`,
        ),
      1000,
      'the Recall sidebar count',
    );
    return Number(text);
  };
  const countBeforeDelete = await deckWordCount();
  await studio.evaluate(`document.querySelector(${JSON.stringify(deleteSelector)}).click()`);
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent.includes("Undo"))'),
  );
  assert.equal(await deckWordCount(), countBeforeDelete - 1, 'Deck count reflects staged deletion immediately');
  assert.ok((await words()).some((entry) => entry.id === webItem.id));
  const previousDocument = await studio.evaluate('performance.timeOrigin');
  await studio.call('Page.reload');
  await waitFor(
    () =>
      studio.evaluate(`(() => {
    if (performance.timeOrigin === ${previousDocument}) return false;
    const button = document.querySelector(".vocamori-undo-toast .vocamori-undo-btn");
    if (!button) return false;
    button.click();
    return true;
  })()`),
    3500,
    'Undo in the reloaded document',
  );
  await waitFor(() =>
    studio.evaluate('![...document.querySelectorAll("button")].some(button=>button.textContent.includes("Undo"))'),
  );
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent==="My words")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent==="My words").click()',
  );
  await waitFor(() => studio.evaluate('!!document.querySelector(".rd-side-row strong")'));
  assert.equal(await deckWordCount(), countBeforeDelete, 'Undo restores the visible Deck count');
  assert.ok(
    (await words()).some((entry) => entry.id === webItem.id),
    'Undo after reload must retain the original word',
  );

  const editWord = `editing${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const editLemma = `lemma${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const editedWord = `${editWord}ed`;
  const editPayload = {
    word: editWord,
    lemma: editLemma,
    partOfSpeech: 'noun',
    phonetic: '/old/',
    context: '',
    url: '',
    savedAt: Date.now(),
    deck: 'My words',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  assert.equal(
    (
      await fetch(`${webOrigin}/api/words`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify(editPayload),
      })
    ).status,
    200,
  );
  const editItem = (await words()).find((entry) => entry.word === editWord);
  assert.ok(editItem?.id);
  const filteredResponse = await fetch(
    `${webOrigin}/api/words?${new URLSearchParams({ deck: 'My words', q: editWord, status: 'new' })}`,
    { headers: { authorization } },
  );
  assert.equal(filteredResponse.status, 200);
  assert.ok(
    (await filteredResponse.json()).words.some((entry) => entry.id === editItem.id),
    'Filtered vocabulary must include the matching owned word',
  );
  assert.equal(
    (
      await fetch(`${webOrigin}/api/reviews`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify({ wordId: editItem.id, grade: 'good', clientMutationId: randomUUID() }),
      })
    ).status,
    200,
  );
  const historyResponse = await fetch(`${webOrigin}/api/reviews?limit=30`, { headers: { authorization } });
  assert.equal(historyResponse.status, 200);
  const history = await historyResponse.json();
  assert.ok(
    history.reviews.some((entry) => entry.wordId === editItem.id && entry.grade === 'good'),
    'Review history includes the recorded grade',
  );
  const reviewedItem = (await words()).find((entry) => entry.id === editItem.id);
  assert.ok(reviewedItem.srs.reps > 0, 'The fixture has review progress before editing');
  await studio.call('Page.reload');
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent==="My words")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent==="My words").click()',
  );
  const editSelector = `[aria-label="Edit ${editWord}"]`;
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(editSelector)})`));
  await studio.evaluate(`document.querySelector(${JSON.stringify(editSelector)}).click()`);
  await waitFor(() => studio.evaluate('document.querySelector(".rd-modal h2")?.textContent === "Edit Vocab"'));
  const originalFields = await studio.evaluate(
    `(() => { const labels = [...document.querySelectorAll('.rd-modal label')]; const value = label => labels.find(el => el.textContent.trim().startsWith(label))?.querySelector('input')?.value; return { word: value('Vocab'), phonetic: value('Pronunciation'), partOfSpeech: value('Part of speech') }; })()`,
  );
  assert.deepEqual(originalFields, { word: editWord, phonetic: '/old/', partOfSpeech: 'noun' });
  await studio.evaluate(
    `(() => { const labels = [...document.querySelectorAll('.rd-modal label')]; const set = (label, value) => { const input = labels.find(el => el.textContent.trim().startsWith(label)).querySelector('input'); Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); }; set('Vocab', ${JSON.stringify(editedWord)}); set('Pronunciation', '/new/'); set('Part of speech', 'verb'); document.querySelector('.rd-modal form').requestSubmit(); })()`,
  );
  await waitFor(() => studio.evaluate('!document.querySelector(".rd-modal")'));
  const edited = (await words()).find((entry) => entry.id === editItem.id);
  assert.equal(edited.word, editedWord);
  assert.equal(edited.phonetic, '/new/');
  assert.equal(edited.partOfSpeech, 'verb');
  assert.equal(edited.lemma, editLemma, 'Editing the surface form and part of speech preserves the lemma');
  assert.deepEqual(edited.srs, reviewedItem.srs, 'Editing preserves SRS progress');
  console.log('PASS: Edit Vocab updates word, pronunciation and part of speech while preserving lemma and SRS.');

  const auditDeck = `Audit ${randomUUID().slice(0, 8)}`;
  const renamedDeck = `${auditDeck} renamed`;
  const auditWord = `audit${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  assert.equal(
    (
      await fetch(`${webOrigin}/api/decks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify({ name: auditDeck }),
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await fetch(`${webOrigin}/api/words`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify({
          word: auditWord,
          context: '',
          url: '',
          savedAt: Date.now(),
          deck: auditDeck,
          sourceLanguage: 'en',
          targetLanguage: 'vi',
        }),
      })
    ).status,
    200,
  );
  const auditItem = (await words()).find((entry) => entry.word === auditWord);
  assert.ok(auditItem?.id);
  await studio.call('Page.reload');
  await waitFor(() =>
    studio.evaluate(
      `[...document.querySelectorAll('button')].some(button => button.textContent === ${JSON.stringify(auditDeck)})`,
    ),
  );
  await studio.evaluate(
    `document.querySelector(${JSON.stringify(`[aria-label="Set ${auditDeck} as save destination"]`)}).click()`,
  );
  await waitFor(
    async () =>
      (await (await fetch(`${webOrigin}/api/preferences`, { headers: { authorization } })).json()).settings
        ?.activeDeck === auditDeck,
  );
  await studio.evaluate(
    `[...document.querySelectorAll('button')].find(button => button.textContent === ${JSON.stringify(auditDeck)}).click()`,
  );
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button => button.textContent === "Rename Deck")'),
  );
  await studio.evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Select ${auditWord}"]`)}).click()`);
  assert.equal(
    await studio.evaluate('!!document.querySelector(".rd-batch-bar")'),
    true,
    'Selecting a word exposes batch actions',
  );
  await studio.evaluate('document.querySelector(".rd-batch-bar button").nextElementSibling.click()');
  await studio.evaluate(
    '[...document.querySelectorAll("button[role=tab]")].find(button => button.textContent.includes("Setup")).click()',
  );
  await waitFor(() => studio.evaluate('document.querySelectorAll(".rd-setting input[type=checkbox]").length === 4'));
  await studio.evaluate('document.querySelectorAll(".rd-setting input[type=checkbox]")[1].click()');
  assert.equal(
    await studio.evaluate('document.querySelectorAll(".rd-setting input[type=checkbox]:checked").length'),
    2,
    'Two learning modes can be selected',
  );
  await studio.evaluate(
    `(() => { const input=document.querySelector('.rd-custom-limit input'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(input,'50');input.dispatchEvent(new Event('input',{bubbles:true})); })()`,
  );
  assert.equal(await studio.evaluate('document.querySelector(".rd-custom-limit input").value'), '50');
  await studio.evaluate(
    `(() => { const input=document.querySelector('.rd-custom-limit input'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true})); })()`,
  );
  assert.equal(
    await studio.evaluate('document.querySelector(".rd-custom-limit input").value'),
    '',
    'A saved custom count can be cleared for editing',
  );
  assert.equal(
    await studio.evaluate('document.querySelector(".rd-start").disabled'),
    true,
    'An empty custom count cannot start a session',
  );
  await studio.evaluate(
    `(() => { const input=document.querySelector('.rd-custom-limit input'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(input,'30');input.dispatchEvent(new Event('input',{bubbles:true})); })()`,
  );
  assert.equal(await studio.evaluate('document.querySelector(".rd-custom-limit input").value'), '30');
  await studio.call('Page.navigate', { url: `${webOrigin}/learning/vocab?deck=${encodeURIComponent(auditDeck)}` });
  await waitFor(() =>
    studio.evaluate(
      '[...document.querySelectorAll("button[role=tab]")].some(button => button.textContent.includes("Setup"))',
    ),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button[role=tab]")].find(button => button.textContent.includes("Setup")).click()',
  );
  await waitFor(() => studio.evaluate('!!document.querySelector(".rd-custom-limit input")'));
  assert.equal(
    await studio.evaluate('document.querySelector(".rd-custom-limit input").value'),
    '30',
    'A direct deck link restores the saved custom count',
  );
  assert.equal(
    await studio.evaluate('document.querySelector(".rd-start").disabled'),
    false,
    'The saved custom count must allow starting a session',
  );
  assert.ok(
    await studio.evaluate(
      'document.querySelector(".rd-hero-actions small").textContent.includes("Flashcard") && document.querySelector(".rd-hero-actions small").textContent.includes("Active Recall")',
    ),
    'Quick Learn summarizes every selected mode',
  );
  await studio.evaluate(
    `window.__originalFetch = window.fetch; window.fetch = (...args) => String(args[0]).includes('/api/translate') ? Promise.resolve(new Response('{}', {status:503,headers:{'content-type':'application/json'}})) : window.__originalFetch(...args)`,
  );
  await studio.evaluate(
    '[...document.querySelectorAll(".rd-hero-actions button")].find(button => button.textContent.includes("Quick Learn")).click()',
  );
  await waitFor(() =>
    studio.evaluate(
      '[...document.querySelectorAll("button")].some(button => button.textContent.trim() === "Reveal answer")',
    ),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Reveal answer").click()',
  );
  await waitFor(() => studio.evaluate('document.querySelectorAll(".rd-rating button").length === 4'));
  assert.equal(
    await studio.evaluate('document.querySelectorAll(".rd-rating button").length'),
    4,
    'A failed meaning lookup still allows grading a revealed flashcard',
  );
  await studio.evaluate(
    'window.fetch = window.__originalFetch; [...document.querySelectorAll("button")].find(button => button.textContent.includes("End session")).click()',
  );
  await waitFor(() =>
    studio.evaluate(
      '[...document.querySelectorAll("button[role=tab]")].some(button => button.textContent.includes("Overview"))',
    ),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button[role=tab]")].find(button => button.textContent.includes("Overview")).click()',
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button => button.textContent === "Rename Deck").click()',
  );
  await studio.evaluate(
    `(() => {const input=document.querySelector('.rd-modal-body input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(renamedDeck)});input.dispatchEvent(new Event('input',{bubbles:true}));input.form.requestSubmit();})()`,
  );
  await waitFor(async () => (await words()).some((entry) => entry.id === auditItem.id && entry.deck === renamedDeck));
  const moveSelector = `[aria-label="Move ${auditWord} to a deck"]`;
  await waitFor(() =>
    studio.evaluate(
      `!!document.querySelector(${JSON.stringify(moveSelector)}) && !document.querySelector(${JSON.stringify(moveSelector)}).disabled`,
    ),
  );
  await studio.evaluate(
    `(() => {const select=document.querySelector(${JSON.stringify(moveSelector)});select.value='deck:My words';select.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
  await waitFor(async () => (await words()).some((entry) => entry.id === auditItem.id && entry.deck === 'My words'));
  await waitFor(() =>
    studio.evaluate(
      '[...document.querySelectorAll("button")].some(button => button.textContent.trim() === "Delete Deck" && !button.disabled)',
    ),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Delete Deck").click()',
  );
  await studio.evaluate('document.querySelector("dialog[open]").querySelectorAll("button")[1].click()');
  await waitFor(
    async () =>
      !(await (await fetch(`${webOrigin}/api/decks`, { headers: { authorization } })).json()).decks.some(
        (deck) => deck.name === renamedDeck,
      ),
  );
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button => button.textContent === "My words")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button => button.textContent === "My words").click()',
  );
  const auditDelete = `[aria-label="Delete ${auditWord}"]`;
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(auditDelete)})`));
  await studio.evaluate(`document.querySelector(${JSON.stringify(auditDelete)}).click()`);
  await waitFor(async () => !(await words()).some((entry) => entry.id === auditItem.id), 12000);
  console.log('PASS: Web Deck rename/delete and word move/delete persisted in local Supabase.');

  const webConflictWord = `webcross${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const webPayload = {
    word: webConflictWord,
    lemma: webConflictWord,
    partOfSpeech: 'noun',
    context: 'initial',
    url: '',
    savedAt: Date.now(),
    deck: 'My words',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  assert.equal(
    (
      await fetch(`${webOrigin}/api/words`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify(webPayload),
      })
    ).status,
    200,
  );
  const webConflictItem = (await words()).find((entry) => entry.word === webConflictWord);
  assert.ok(webConflictItem?.revision);
  await studio.call('Page.reload');
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent==="My words")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent==="My words").click()',
  );
  const webConflictDelete = `[aria-label="Delete ${webConflictWord}"]`;
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(webConflictDelete)})`));
  await studio.evaluate(`document.querySelector(${JSON.stringify(webConflictDelete)}).click()`);
  await waitFor(() =>
    studio.evaluate(
      `[...document.querySelectorAll('.vocamori-undo-toast')].some(toast => toast.textContent.includes(${JSON.stringify(webConflictWord)}))`,
    ),
  );
  const savedFromExtension = await panel.evaluate(
    `chrome.runtime.sendMessage(${JSON.stringify({ type: 'save-word', item: { ...webPayload, context: 'saved from Extension' } })})`,
  );
  assert.equal(savedFromExtension.error, undefined);
  const savedRevision = await waitFor(
    async () =>
      (await words()).find(
        (entry) =>
          entry.id === webConflictItem.id &&
          entry.context === 'saved from Extension' &&
          entry.revision !== webConflictItem.revision,
      )?.revision,
    12000,
    'the newer Extension revision before Web completes deletion',
  );
  // This includes the five-second Undo window plus the conditional DELETE round trip.
  await waitFor(
    () => studio.evaluate('document.body.innerText.includes("This word changed after deletion was requested")'),
    20000,
    'the Web conflict notice after the stale DELETE',
  );
  assert.deepEqual(
    (await words())
      .filter((entry) => entry.word === webConflictWord)
      .map(({ id, revision, context }) => ({ id, revision, context })),
    [{ id: webConflictItem.id, revision: savedRevision, context: 'saved from Extension' }],
    'Web must preserve exactly one copy of the newer Extension save, including its revision',
  );
  console.log('PASS: Web Undo cannot delete a later Extension save.');
  const fillerSentences = [];
  for (let i = 0; i < 9; i += 1) {
    const response = await fetch(`${webOrigin}/api/sentences`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization },
      body: JSON.stringify({
        sourceText: `Pagination ${i} ${randomUUID()}`,
        translatedText: 'Một câu',
        sourceLanguage: 'en',
        targetLanguage: 'vi',
        sourceUrl: 'https://example.com/',
        clientMutationId: randomUUID(),
      }),
    });
    assert.equal(response.status, 200);
    fillerSentences.push((await response.json()).sentence.id);
  }
  const sentenceText = `Sentence ${randomUUID()}`;
  const sentenceResponse = await fetch(`${webOrigin}/api/sentences`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({
      sourceText: sentenceText,
      translatedText: 'Một câu',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
      sourceUrl: 'https://example.com/',
      clientMutationId: randomUUID(),
    }),
  });
  assert.equal(sentenceResponse.status, 200);
  const sentence = (await sentenceResponse.json()).sentence;
  const sentences = async () =>
    (await (await fetch(`${webOrigin}/api/sentences`, { headers: { authorization } })).json()).sentences;
  await studio.call('Page.navigate', { url: `${webOrigin}/learning/vocab?tab=sentences` });
  await waitFor(() => studio.evaluate('document.querySelectorAll(".rd-sentence-row").length === 8'));
  assert.equal(
    await studio.evaluate(`!!document.querySelector('.rd-header .rd-icon-button[aria-expanded]')`),
    false,
    'Saved sentences do not show a Deck sidebar toggle',
  );
  await studio.evaluate(`document.querySelector('.rd-pager button[aria-label="Next page"]').click()`);
  await waitFor(() => studio.evaluate('document.querySelectorAll(".rd-sentence-row").length === 2'));
  await studio.evaluate(`document.querySelector('.rd-pager button[aria-label="Previous page"]').click()`);
  await Promise.all(
    fillerSentences.map((id) =>
      fetch(`${webOrigin}/api/sentences/${id}`, { method: 'DELETE', headers: { authorization } }),
    ),
  );
  await studio.call('Page.reload');
  await waitFor(() => studio.evaluate(`document.querySelectorAll('.rd-sentence-row').length === 1`));
  await delay(250);
  await studio.evaluate(
    `(() => { const original = indexedDB.open.bind(indexedDB); window.undoStorageReads = 0; indexedDB.open = function(name, ...args) { if(name === 'lingora-undo-deletions-v1') window.undoStorageReads++; return original(name, ...args); }; })()`,
  );
  await delay(2200);
  assert.equal(await studio.evaluate('window.undoStorageReads'), 0, 'Idle Undo performs no periodic IndexedDB reads');
  const sentenceDelete = `[aria-label="Delete sentence: ${sentenceText}"]`;
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(sentenceDelete)})`));
  await studio.evaluate(
    `Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined }); document.querySelector(${JSON.stringify(sentenceDelete)}).click()`,
  );
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent.includes("Undo"))'),
  );
  await studio.evaluate(`delete crypto.randomUUID`);
  assert.ok(
    (await sentences()).some((entry) => entry.id === sentence.id),
    'Sentence deletion must wait for Undo',
  );
  const preSentenceReload = await studio.evaluate('performance.timeOrigin');
  await studio.call('Page.reload');
  await waitFor(
    () =>
      studio.evaluate(`(() => {
    if (performance.timeOrigin === ${preSentenceReload}) return false;
    const button = document.querySelector(".vocamori-undo-toast .vocamori-undo-btn");
    if (!button) return false;
    button.click();
    return true;
  })()`),
    3500,
    'Undo in the reloaded document',
  );
  await waitFor(() => studio.evaluate(`!!document.querySelector(${JSON.stringify(sentenceDelete)})`));
  assert.ok(
    (await sentences()).some((entry) => entry.id === sentence.id),
    'Undo after reload must retain the sentence',
  );
  await studio.evaluate(`document.querySelector(${JSON.stringify(sentenceDelete)}).click()`);
  await waitFor(async () => !(await sentences()).some((entry) => entry.id === sentence.id), 12000);
  console.log('PASS: sentence Undo survives reload and deletion commits after the deadline.');
  const nounResponse = await fetch(`${webOrigin}/api/words`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization },
    body: JSON.stringify({
      word: 'subtle',
      lemma: 'subtle',
      partOfSpeech: 'noun',
      context: '',
      url: '',
      savedAt: Date.now(),
      deck: 'My words',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
    }),
  });
  assert.equal(nounResponse.status, 200);
  const noun = (await words()).find((entry) => entry.word === 'subtle' && entry.partOfSpeech === 'noun');
  assert.ok(noun?.id);
  await studio.call('Page.navigate', { url: `${webOrigin}/learning/vocab` });
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent==="My words")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent==="My words").click()',
  );
  await waitFor(() => studio.evaluate('!!document.querySelector(\'[aria-label="Delete subtle"]\')'));
  await studio.evaluate('document.querySelector(\'[aria-label="Delete subtle"]\').click()');
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent.includes("Undo"))'),
  );
  await waitFor(() =>
    studio.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent.trim()==="Add Vocab")'),
  );
  await studio.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent.trim()==="Add Vocab").click()',
  );
  await waitFor(() => studio.evaluate('!!document.querySelector(".rd-modal")'));
  await studio.evaluate(
    `(() => { const modal=document.querySelector('.rd-modal'); const set=(element,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,value);element.dispatchEvent(new Event('input',{bubbles:true}));}; set(modal.querySelector('input'),'subtle'); const meaning=[...modal.querySelectorAll('label')].find(label=>label.textContent.includes('Meaning / Translation')).querySelector('input');set(meaning,'my own meaning'); })()`,
  );
  await waitFor(() =>
    studio.evaluate(
      '[...document.querySelectorAll(".rd-modal label")].find(label=>label.textContent.includes("Pronunciation"))?.querySelector("input")?.value === "/sʌtəl/"',
    ),
  );
  const form = await studio.evaluate(
    `(() => {const labels=[...document.querySelectorAll('.rd-modal label')];const value=name=>labels.find(label=>label.textContent.includes(name)).querySelector('input,textarea').value;return {translation:value('Meaning / Translation'),phonetic:value('Pronunciation'),part:value('Part of speech'),example:value('Example sentence')};})()`,
  );
  assert.deepEqual(form, {
    translation: 'my own meaning',
    phonetic: '/sʌtəl/',
    part: 'adjective',
    example: 'A subtle difference',
  });
  await studio.evaluate(
    '[...document.querySelectorAll(".rd-modal button")].find(button=>button.textContent.includes("Save & Add another")).click()',
  );
  await waitFor(() =>
    studio.evaluate(
      '!!document.querySelector(".rd-modal input") && document.querySelector(".rd-modal input").value === ""',
    ),
  );
  await waitFor(async () => !(await words()).some((entry) => entry.id === noun.id), 12000);
  assert.ok(
    (await words()).some((entry) => entry.word === 'subtle' && entry.partOfSpeech === 'adjective'),
    'Saving another sense must not cancel the noun deletion',
  );
  console.log('PASS: Web Undo survives reload and Auto-fill preserves manually entered text.');

  // Keep an account A refresh unresolved while signing in to B in the same
  // document, then release it after B has opened the vocabulary workspace.
  const otherEmail = `phase2a-${randomUUID()}@example.com`,
    otherPassword = `Test-${randomUUID()}`;
  const otherSignup = await fetch(`${webOrigin}/api/auth/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'sign-up', email: otherEmail, password: otherPassword }),
  });
  const otherAuth = await otherSignup.json();
  if (!otherSignup.ok || !otherAuth.session || !/^[0-9a-f-]{36}$/i.test(otherAuth.session.userId))
    throw new Error('Unable to create the second disposable account.');
  otherUserId = otherAuth.session.userId;
  const guardTarget = await (await fetch(`${endpoint}/json/new?${webOrigin}/learning/vocab`, { method: 'PUT' })).json();
  const guard = await cdp(guardTarget.webSocketDebuggerUrl);
  await waitFor(() =>
    guard.evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent==="My words")'),
  );
  await guard.evaluate(
    '[...document.querySelectorAll("button")].find(button=>button.textContent==="My words").click()',
  );
  await waitFor(() => guard.evaluate(`!!document.querySelector(${JSON.stringify(deleteSelector)})`));
  await guard.evaluate(`document.querySelector(${JSON.stringify(deleteSelector)}).click()`);
  await waitFor(() =>
    guard.evaluate(
      `document.body.innerText.includes(${JSON.stringify(webWord)}) && [...document.querySelectorAll('button')].some(button=>button.textContent.includes('Undo'))`,
    ),
  );
  await guard.evaluate(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.pathname === '/api/words' && !window.oldAccountRefreshStarted) {
        window.oldAccountRefreshStarted = true;
        return new Promise(resolve => { window.releaseOldAccountRefresh = () => resolve(new Response(JSON.stringify({ words: [{
          id: '00000000-0000-4000-8000-000000000098', word: 'staleAccountWord', context: '', deck: 'My words', savedAt: Date.now(), url: ''
        }], nextCursor: null }), {status: 200, headers: {'content-type':'application/json'}})); });
      }
      return original(input, options);
    };
    window.dispatchEvent(new CustomEvent('vocamori-deletion-superseded', {detail:{owner:${JSON.stringify(session.userId)},kind:'words'}}));
  })()`);
  await waitFor(() => guard.evaluate('window.oldAccountRefreshStarted'));
  await guard.evaluate(
    "window.dispatchEvent(new StorageEvent('storage',{key:'lingora-session',oldValue:localStorage.getItem('lingora-session'),newValue:null,storageArea:localStorage}))",
  );
  await waitFor(() => guard.evaluate('location.pathname === "/"'));
  assert.equal(
    await guard.evaluate(`document.body.innerText.includes(${JSON.stringify(webWord)})`),
    false,
    "The previous account's pending deletion must be hidden after sign-out",
  );
  await waitFor(() =>
    guard.evaluate(
      '[...document.querySelectorAll(".landing-header-actions button")].some(button=>button.textContent.trim()==="Sign in")',
    ),
  );
  await guard.evaluate(
    '[...document.querySelectorAll(".landing-header-actions button")].find(button=>button.textContent.trim()==="Sign in").click()',
  );
  await waitFor(() => guard.evaluate('!!document.querySelector(".lc-auth-form")'));
  await guard.evaluate(
    `(() => {const set=(element,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(element,value);element.dispatchEvent(new Event('input',{bubbles:true}));};set(document.querySelector('.lc-auth-form input[type=email]'),${JSON.stringify(otherEmail)});set(document.querySelector('.lc-auth-form input[type=password]'),${JSON.stringify(otherPassword)});})()`,
  );
  await guard.evaluate('document.querySelector(".lc-auth-form").requestSubmit()');
  await waitFor(() => guard.evaluate('location.pathname === "/home"'));
  await waitFor(() => guard.evaluate('!!document.querySelector(\'a[href="/learning/vocab"]\')'));
  await guard.evaluate('document.querySelector(\'a[href="/learning/vocab"]\').click()');
  await waitFor(() =>
    guard.evaluate(
      'location.pathname === "/learning/vocab" && [...document.querySelectorAll("button")].some(button=>button.textContent==="My words")',
    ),
  );
  await guard.evaluate('window.releaseOldAccountRefresh()');
  await delay(500);
  assert.equal(
    await guard.evaluate(
      `document.body.innerText.includes(${JSON.stringify(webWord)}) || document.body.innerText.includes('staleAccountWord')`,
    ),
    false,
    "Account A's pending notice or delayed refresh must not appear for B",
  );
  console.log('PASS: account change hides pending Undo and discards a delayed refresh.');
}

main()
  .catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const socket of sockets) socket.close();
    for (const { chrome } of browsers) stop(chrome);
    stop(web);
    for (const testUserId of [userId, otherUserId].filter(Boolean)) {
      try {
        execFileSync(
          'docker',
          [
            'exec',
            testDbContainer,
            'psql',
            '-U',
            'postgres',
            '-d',
            'postgres',
            '-v',
            'ON_ERROR_STOP=1',
            '-c',
            `DELETE FROM auth.users WHERE id = '${testUserId}'::uuid AND email LIKE 'phase2a-%@example.com'`,
          ],
          { stdio: 'ignore' },
        );
      } catch {
        console.error('Failed to remove the disposable local test account.');
        process.exitCode = 1;
      }
    }
    for (const { profile } of browsers) {
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        /* Chrome may still be closing. */
      }
    }
  });
