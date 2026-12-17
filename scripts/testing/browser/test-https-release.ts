#!/usr/bin/env node
// Run against a production Web build made with VERCEL_PROJECT_PRODUCTION_URL=localhost:3443.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID, X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '../../..');
const web = join(root, 'apps/web');
const origin = 'https://localhost:3443';
const chrome = process.env.CHROME_BIN;
assert.ok(chrome, 'Set CHROME_BIN to a Chrome for Testing or Chromium executable.');
const config = parseEnv(readFileSync(join(web, '.env.local'), 'utf8'));
assert.ok(
  /^http:\/\/(127\.0\.0\.1|localhost):55321\/?$/.test(config.SUPABASE_URL) && config.SUPABASE_PUBLISHABLE_KEY,
  'Requires local Supabase on port 55321.',
);
Object.assign(process.env, {
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  SUPABASE_URL: 'http://127.0.0.1:55321',
  SUPABASE_PUBLISHABLE_KEY: config.SUPABASE_PUBLISHABLE_KEY,
});
const next = createRequire(join(web, 'package.json'))('next');
const app = next({ dir: web, dev: false, hostname: 'localhost', port: 3443 });
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'vocamori-https-')));
const credentials = { email: `https-${randomUUID()}@example.com`, password: `Test-${randomUUID()}` };
const marker = randomUUID();

function certificate() {
  const key = join(temp, 'key.pem');
  const cert = join(temp, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  );
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

function send(ca: Buffer, path: string, body?: object, token?: string) {
  return new Promise<Buffer>((resolve, reject) => {
    const req = request(
      origin + path,
      {
        family: 4,
        ca,
        method: body ? 'POST' : 'GET',
        signal: AbortSignal.timeout(15000),
        headers: {
          ...(body && { 'content-type': 'application/json' }),
          ...(token && { authorization: 'Bearer ' + token }),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          if (res.statusCode !== 200) reject(new Error(`${path} failed with HTTP ${res.statusCode}`));
          else resolve(Buffer.concat(chunks));
        });
      },
    );
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
}

async function popupSocket(profile: string, url: string) {
  const signal = AbortSignal.timeout(15000);
  let popupId: string | undefined;
  while (!signal.aborted) {
    await delay(100);
    try {
      const port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
      const endpoint = `http://127.0.0.1:${port}/json`;
      const targets = await (await fetch(endpoint + '/list', { redirect: 'error', signal })).json();
      if (!popupId) {
        // Navigating before Chrome starts the MV3 worker can land on chrome-error://.
        if (
          !targets.some(
            (item) => item.type === 'service_worker' && item.url === url.replace('popup.html', 'background.js'),
          )
        )
          continue;
        const popup = await fetch(endpoint + '/new?' + url, { method: 'PUT', redirect: 'error', signal });
        if (popup.ok) popupId = (await popup.json()).id;
        continue;
      }
      const popup = targets.find((item) => item.id === popupId && item.url === url);
      if (popup?.webSocketDebuggerUrl.startsWith(`ws://127.0.0.1:${port}/`))
        return new WebSocket(popup.webSocketDebuggerUrl);
    } catch {
      // Chrome has not finished publishing its local debugging endpoint.
    }
  }
  throw new Error('Cannot open the packaged popup. Check Chrome extension support and sandbox availability.');
}

async function checkWorker(extension: string, cert: Buffer, owner: string) {
  const profile = join(temp, 'profile');
  const id = [...createHash('sha256').update(extension).digest().subarray(0, 16)]
    .map((n) => String.fromCharCode(97 + (n >> 4), 97 + (n & 15)))
    .join('');
  const url = `chrome-extension://${id}/popup.html`;
  const spki = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
  const pin = createHash('sha256').update(spki).digest('base64');
  const browser = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-background-networking',
      '--no-first-run',
      '--no-proxy-server',
      '--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND',
      ...(process.env.TEST_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
      `--ignore-certificate-errors-spki-list=${pin}`,
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let ws: WebSocket;
  try {
    await once(browser, 'spawn');
    ws = await popupSocket(profile, url);
    const signal = AbortSignal.timeout(30000);
    await once(ws, 'open', { signal });
    // Use the popup's existing runtime contract. Never inject sessions or read them from Chrome storage.
    const expression = `(async () => {
      if (location.href !== ${JSON.stringify(url)} || chrome.runtime?.id !== ${JSON.stringify(id)}) return 'popup not ready';
      if (document.readyState !== 'complete') await new Promise(resolve=>addEventListener('load',resolve,{once:true}));
      const account = await chrome.runtime.sendMessage({type:'sign-in', ...${JSON.stringify(credentials)}});
      if(account?.email !== ${JSON.stringify(credentials.email)}) return 'login failed';
      const library = await chrome.runtime.sendMessage({type:'list-words'});
      if (!library?.online || library.ownerId !== ${JSON.stringify(owner)}) return 'owner or connection mismatch';
      if (library.words.length !== 1 || library.words[0].word !== 'Hello' ||
        library.words[0].translation !== ${JSON.stringify(marker)}) return 'saved word mismatch';
      const saved = await chrome.runtime.sendMessage({type:'save-word', item:{
        word:'reconnect', context:'Test capture', translation:${JSON.stringify(marker)}
      }});
      if (!saved?.pending) return 'protection page acknowledged a write';
      const retry = await chrome.runtime.sendMessage({type:'list-words'});
      return retry?.online && retry.words.some(word => word.id && word.word === 'reconnect') ? 'ok' : 'retry failed';
    })()`;
    const result = once(ws, 'message', { signal });
    ws.send(
      JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true },
      }),
    );
    const [message] = await result;
    const response = JSON.parse(message.data);
    assert.ok(!response.error && !response.result?.exceptionDetails, 'Popup runtime messaging failed');
    assert.equal(response.result?.result?.value, 'ok', 'Extension sign-in and vocabulary read');
  } finally {
    ws?.close();
    browser.kill();
    if (browser.pid && browser.exitCode === null && !browser.signalCode) {
      const timer = setTimeout(() => browser.kill('SIGKILL'), 3000);
      await once(browser, 'exit');
      clearTimeout(timer);
    }
  }
}

function localSql(statement: string) {
  return execFileSync(
    'docker',
    ['exec', 'supabase_db_lingora', 'psql', '-XqAt', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', statement],
    { encoding: 'utf8', timeout: 15000 },
  ).trim();
}

async function run() {
  const tls = certificate();
  await app.prepare();
  const handle = app.getRequestHandler();
  let intercept = false;
  const server = createServer(tls, (req, res) => {
    // Simulate a deployment protection page on the first worker capture only.
    if (intercept && req.method === 'POST' && req.url === '/api/words') {
      intercept = false;
      req.resume();
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>Sign in</html>');
      return;
    }
    return handle(req, res);
  });
  server.listen(3443, '127.0.0.1');
  await once(server, 'listening');
  let owner: string;
  const where = `email='${credentials.email}'`;
  let requested = false;
  try {
    const homepage = await send(tls.cert, '/');
    assert.ok(homepage.includes('/vocamori-extension.zip'), 'Homepage has a release download');
    const archive = await send(tls.cert, '/vocamori-extension.zip');
    assert.ok(archive.equals(readFileSync(join(root, 'artifacts/vocamori-extension.zip'))), 'Served ZIP matches build');
    const zip = join(temp, 'download.zip');
    const extension = join(temp, 'extension');
    writeFileSync(zip, archive);
    execFileSync('unzip', ['-q', zip, '-d', extension]);
    const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.host_permissions, ['http://*/*', 'https://*/*', origin + '/*']);
    assert.ok(readFileSync(join(extension, 'background.js')).includes(origin), 'Worker uses local HTTPS origin');
    console.log('PASS: HTTPS homepage, downloaded ZIP, manifest and worker origin.');
    assert.equal(localSql(`SELECT count(*) FROM auth.users WHERE ${where}`), '0', 'Disposable email must be unused');
    requested = true;
    const auth = await send(tls.cert, '/api/auth/session', { action: 'sign-up', ...credentials });
    const { session } = JSON.parse(auth.toString());
    assert.ok(/^[0-9a-f-]{36}$/i.test(session?.userId) && session.accessToken, 'Expected disposable local session');
    owner = session.userId;
    const save = await send(
      tls.cert,
      '/api/words',
      {
        word: 'Hello',
        partOfSpeech: 'adjective',
        translation: marker,
        savedAt: Date.now(),
      },
      session.accessToken,
    );
    assert.equal(JSON.parse(save.toString()).saved, 1);
    intercept = true;
    await checkWorker(extension, tls.cert, owner);
    assert.equal(intercept, false);
    const library = JSON.parse((await send(tls.cert, '/api/words', undefined, session.accessToken)).toString());
    assert.equal(library.words.length, 2);
    assert.ok(library.words.some((word) => word.word === 'reconnect' && word.translation === marker));
    console.log('PASS: HTML protection page kept the word pending until a real HTTPS retry persisted it.');
    console.log('PASS: Packaged Extension signed in and read the Web fixture over HTTPS from local Supabase.');
  } finally {
    server.close();
    server.closeAllConnections();
    if (requested) {
      // Clean up by the unique test email even if the sign-up response was interrupted.
      const removed = localSql(`DELETE FROM auth.users WHERE ${where} RETURNING id`);
      if (owner) assert.equal(removed, owner, 'Clean up the local test account');
    }
  }
}

try {
  await run();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  await app.close();
}
