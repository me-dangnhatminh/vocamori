#!/usr/bin/env bun
// Captures current Web screens with a synthetic session and in-browser API fixtures.
// No account or database writes are performed. Images go to ignored .tmp/.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

type Dimensions = { scrollWidth: number; clientWidth: number; language: string; previewOverlap: boolean };
type CaptureResult = {
  route: string;
  width: number;
  height: number;
  language: string;
  theme: string;
} & ({ error: string } | (Dimensions & { filename: string; overflow: boolean }));

type DebugTarget = { type: string; webSocketDebuggerUrl: string };
type DebugReply = { id?: number; error?: { message: string }; result?: unknown };
type PendingCommand = { resolve: (value: unknown) => void; reject: (error: Error) => void };

const root = resolve(import.meta.dirname, '../../..');
const landingOnly = process.env.BASELINE_LANDING_ONLY === '1';
const settingsOnly = process.env.BASELINE_SETTINGS_ONLY === '1';
const languageVerification = process.env.BASELINE_VERIFY_LANGUAGE === '1';
const output = join(
  root,
  '.tmp',
  languageVerification
    ? 'language-verification'
    : landingOnly
      ? 'landing-verification'
      : settingsOnly
        ? 'settings-verification'
        : 'web-baseline',
);
const port = 3354;
const origin = `http://127.0.0.1:${port}`;
const cache = join(homedir(), '.cache/ms-playwright');
const cached = existsSync(cache)
  ? readdirSync(cache)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort()
      .reverse()
      .map((name) => join(cache, name, 'chrome-linux64/chrome'))
  : [];
const browser = [process.env.CHROME_BIN, '/usr/bin/chromium', ...cached].find((value) => value && existsSync(value));
if (!browser) throw new Error('Set CHROME_BIN to Chrome or Chromium.');
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), 'vocamori-baseline-'));
let web: ChildProcess | undefined;
let chrome: ChildProcess | undefined;
let socket: WebSocket | undefined;

async function waitFor(check: () => boolean | Promise<boolean>, label: string) {
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      if (await check()) return;
    } catch {}
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main(browser: string) {
  try {
    await fetch(origin);
    throw new Error(`Port ${port} is already in use.`);
  } catch (error) {
    if (error instanceof Error && error.message.includes('already in use')) throw error;
  }
  web = spawn('bun', ['run', '--bun', 'next', 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: process.env.TEST_WEB_DIR || join(root, 'apps/web'),
    env: process.env,
    stdio: 'ignore',
    detached: true,
  });
  await waitFor(async () => (await fetch(origin)).ok, 'Web server');
  chrome = spawn(
    browser,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { env: process.env, stdio: 'ignore', detached: true },
  );
  await waitFor(() => existsSync(join(profile, 'DevToolsActivePort')), 'Chromium');
  const debugPort = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  const targets: DebugTarget[] = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const page = targets.find((target) => target.type === 'page');
  if (!page) throw new Error('Chromium did not expose a page for the baseline capture.');
  const connection = new WebSocket(page.webSocketDebuggerUrl);
  socket = connection;
  await new Promise<void>((resolve, reject) => {
    connection.onopen = () => resolve();
    connection.onerror = reject;
  });
  let sequence = 0;
  const pending = new Map<number, PendingCommand>();
  connection.onmessage = (event) => {
    const message: DebugReply = JSON.parse(event.data);
    if (!message.id) return;
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result);
  };
  const call = <Result = unknown>(method: string, params: Record<string, unknown> = {}): Promise<Result> =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      connection.send(JSON.stringify({ id, method, params }));
    }) as Promise<Result>;
  const evaluate = async <Result>(expression: string): Promise<Result> => {
    const result = await call<{ exceptionDetails?: { text: string }; result: { value: Result } }>('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await call('Page.enable');
  const session = {
    accessToken: 'visual-fixture',
    refreshToken: 'visual-fixture',
    userId: 'visual-fixture',
    email: 'visual-fixture@example.test',
    expiresAt: 4102444800,
  };
  const fixture = `(() => {
    if (location.pathname !== '/') localStorage.setItem('lingora-session', ${JSON.stringify(JSON.stringify(session))});
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return original(input, init);
      const responses = {
        '/api/preferences': {settings:{},updatedAt:null},
        '/api/learning/overview': {overview:{wordCount:0,sentenceCount:0,deckCount:1,dueCount:0,newCount:0,masteredCount:0,reviewsLast7Days:0,activity:[]}},
        '/api/decks': {decks:[{name:'My words'}]}, '/api/words': {words:[],nextCursor:null},
        '/api/sentences': {sentences:[],nextCursor:null}, '/api/reviews': {reviews:[]}
      };
      return Promise.resolve(new Response(JSON.stringify(responses[url.pathname] || {}), {status:200,headers:{'content-type':'application/json'}}));
    };
  })()`;
  await call('Page.addScriptToEvaluateOnNewDocument', { source: fixture });
  mkdirSync(output, { recursive: true });
  const results: CaptureResult[] = [];
  const routes = [
    ['landing', '/', '.landing-preview button:not(:disabled)'],
    ['home', '/home', '.lc-home-page h1'],
    ['learning', '/learning', '.lc-learning-page'],
    ['vocabulary', '/learning/vocab', '.recall-page'],
    ['settings', '/settings', '.lc-settings-page'],
    ['youtube-catalog', '/learning/youtube', '#catalog-video-url'],
    ['youtube-studio', '/learning/youtube/pcOxhdu5gh8', '.lc-youtube-page'],
  ] as const;
  const viewports = landingOnly
    ? [
        [1440, 900],
        [768, 900],
        [390, 844],
        [320, 667],
      ]
    : ([
        [1440, 900],
        [390, 844],
      ] as const);
  for (const [width, height] of viewports)
    for (const language of ['en', 'vi'])
      for (const theme of ['light', 'dark']) {
        await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        for (const [name, route, selector] of landingOnly
          ? routes.slice(0, 1)
          : settingsOnly
            ? routes.filter((item) => item[0] === 'settings')
            : routes) {
          await call('Page.navigate', { url: origin });
          await waitFor(
            () =>
              evaluate<boolean>(`location.origin === ${JSON.stringify(origin)} && document.readyState === 'complete'`),
            'landing',
          );
          await evaluate(
            `localStorage.setItem('lingora-ui-language', ${JSON.stringify(language)}); localStorage.setItem('lingora-theme', ${JSON.stringify(theme)});`,
          );
          await call('Page.navigate', { url: origin + route });
          try {
            await waitFor(
              () =>
                evaluate<boolean>(
                  `location.pathname === ${JSON.stringify(route)} && !!document.querySelector(${JSON.stringify(selector)})`,
                ),
              name,
            );
            await waitFor(
              () => evaluate<boolean>(`document.documentElement.lang === ${JSON.stringify(language)}`),
              `${name} language`,
            );
            await delay(500);
            const { language: capturedLanguage, ...dimensions } = await evaluate<Dimensions>(`(() => {
          const preview = document.querySelector('.landing-preview');
          const bounds = selector => preview?.querySelector(selector)?.getBoundingClientRect();
          const caption = bounds('.landing-caption-panel');
          const controls = bounds('.landing-preview-controls');
          const footer = bounds('.landing-preview-footer');
          const previewOverlap = caption && controls && footer ? caption.bottom > controls.top || controls.bottom > footer.top : false;
          return {scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, language:document.documentElement.lang, previewOverlap};
        })()`);
            const filename = `${name}-${width}-${language}-${theme}.png`;
            const screenshot = await call<{ data: string }>('Page.captureScreenshot', { format: 'png' });
            writeFileSync(join(output, filename), Buffer.from(screenshot.data, 'base64'));
            results.push({
              route,
              width,
              height,
              language: capturedLanguage,
              theme,
              filename,
              ...dimensions,
              overflow: dimensions.scrollWidth > dimensions.clientWidth,
            });
            console.log(
              `${dimensions.scrollWidth > dimensions.clientWidth || dimensions.previewOverlap ? 'OVERLAP' : 'PASS'} ${filename} ${dimensions.scrollWidth}/${dimensions.clientWidth}`,
            );
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            results.push({ route, width, height, language, theme, error: message });
            console.error(`FAILED ${route}: ${message}`);
          }
        }
      }
  writeFileSync(
    join(output, 'results.json'),
    JSON.stringify(
      {
        note: 'Synthetic browser session and API fixtures; current implementation, not a pre-change capture.',
        results,
      },
      null,
      2,
    ),
  );
  if (results.some((result) => 'error' in result || result.overflow || result.previewOverlap)) process.exitCode = 1;
}
main(browser)
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.stack || error.message : error);
    process.exitCode = 1;
  })
  .finally(() => {
    socket?.close();
    for (const child of [chrome, web])
      if (child?.pid)
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {}
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  });
