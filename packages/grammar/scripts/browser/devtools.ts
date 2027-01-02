import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

function chromiumPath() {
  const cache = join(homedir(), '.cache/ms-playwright');
  const cached = existsSync(cache) ? readdirSync(cache).map((dir) => join(cache, dir, 'chrome-linux64/chrome')) : [];
  const binary = [process.env.CHROME_BIN, '/opt/google/chrome/chrome', '/usr/bin/chromium', ...cached].find(
    (path) => path && existsSync(path),
  );
  if (!binary) throw new Error('Set CHROME_BIN to an installed Chromium or Chrome.');
  return binary;
}

function pageControls(connection: WebSocket, timeout: AbortSignal) {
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
    const point = await evaluate<{ x: number; y: number }>(`(() => {
      const item = document.querySelector(${JSON.stringify(selector)});
      item.scrollIntoView({ block: 'nearest' });
      const rect = item.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
  }

  async function press(key: string, code: number) {
    for (const type of ['keyDown', 'keyUp'])
      await call('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: code });
  }

  async function navigate(url: string, width: number, selector: string) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url });

    const ready = `document.readyState==='complete' && !!document.querySelector(${JSON.stringify(selector)})`;
    while (!(await evaluate(ready))) await delay(25, undefined, { signal: timeout });
  }
  const movePointer = (x: number, y: number) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  return { navigate, evaluate, click, press, movePointer };
}

export type Page = ReturnType<typeof pageControls>;

export async function withChromium(check: (page: Page) => Promise<void>) {
  const binary = chromiumPath();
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

    await check(pageControls(connection, timeout));
  } finally {
    socket?.close();
    chrome.kill();
    if (chrome.exitCode === null && chrome.signalCode === null)
      await new Promise((resolve) => chrome.once('exit', resolve));
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
