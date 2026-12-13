#!/usr/bin/env bun
// Opt-in Chromium layout regression checks using production popup markup and styles.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { renderUiMarkup } from '../../../apps/ext/tests/render-ui-markup.ts';

const root = resolve(import.meta.dirname, '../../..');
const cache = join(homedir(), '.cache/ms-playwright');
const cached = existsSync(cache)
  ? readdirSync(cache)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort()
      .reverse()
      .map((name) => join(cache, name, 'chrome-linux64/chrome'))
  : [];
const browser = [process.env.CHROME_BIN, '/opt/google/chrome/chrome', '/usr/bin/chromium', ...cached].find(
  (path) => path && existsSync(path),
);
if (!browser) throw new Error('Set CHROME_BIN to an installed Chrome or Chromium executable.');
const css = (path) => readFileSync(join(root, path), 'utf8');
const popup = `<!doctype html><meta charset="utf-8"><style>${css('apps/ext/src/ui/popup/styles.css')}</style>${renderUiMarkup('popup.html')}`;
const studio = `<!doctype html><meta charset="utf-8"><style>${css('apps/web/src/styles/global.css')}\n${css('apps/web/src/features/learning-center/youtube-learning.css')}</style>
<main class="lc-youtube-page"><div style="position:absolute;bottom:20px;right:20px"><div class="lc-controls-right"><details class="lc-cue-settings"><summary aria-label="Cài đặt phụ đề"><svg width="18" height="18"></svg></summary><div class="subtitle-config-bar"><div class="config-group"><span class="config-label">Hiển thị phụ đề</span><div class="speed-pills"><button class="speed-pill">Gốc</button><button class="speed-pill">Bản dịch</button><button class="speed-pill">Song ngữ</button><button class="speed-pill">Đa ngôn ngữ</button><button class="speed-pill">Làm mờ</button></div></div><div class="config-group"><span class="config-label">Cỡ chữ</span><div class="speed-pills"><button class="speed-pill">sm</button><button class="speed-pill">md</button><button class="speed-pill">lg</button></div></div><div class="config-group lc-language-controls"><label>Gốc<select><option>English</option></select></label><label>Bản dịch<select><option>Tiếng Việt</option></select></label></div></div></details><details class="yt-mode-picker" open><summary aria-label="Chọn chế độ"><svg width="17" height="17"></svg><svg width="13" height="13"></svg></summary><div class="yt-mode-switcher" role="group">
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Video</span><small>Theo dõi phụ đề</small></button>
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Nói nhại</span><small>So sánh bản chép lời nói</small></button>
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Nghe chép</span><small>Nghe và viết lại</small></button>
</div></details></div></div></main>`;
// A lightweight fixture of the catalog form, with the same classes and stylesheet order as the app.
const catalog = `<!doctype html><meta charset="utf-8"><style>${css('packages/ui/src/styles/tokens.css')}\n${css('apps/web/src/styles/global.css')}\n${css('apps/web/src/features/learning-center/youtube-learning.css')}\n${css('apps/web/src/styles/web-ui-theme.css')}</style>
<main class="lc-youtube-page lc-youtube-catalog-page"><form class="lc-catalog-url-form"><label for="catalog-video-url">YouTube URL or video ID</label><div class="lc-catalog-url-controls"><input id="catalog-video-url" type="text" placeholder="Paste a YouTube link or video ID"><button type="submit" class="btn-solid compact-btn">Open video</button></div></form></main>`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), 'lingora-layout-chrome-'));
const chrome = spawn(
  browser,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
let socket;

async function main() {
  let port;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (chrome.exitCode !== null) throw new Error('Chromium exited before starting; check its runtime libraries.');
    if (existsSync(join(profile, 'DevToolsActivePort'))) {
      port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      break;
    }
    await delay(100);
  }
  if (!port) throw new Error('Timed out starting Chromium.');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result);
  };
  const call = (method, params = {}) =>
    new Promise<Record<string, any>>((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  async function load(html, width, height) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const url = `data:text/html;base64,${Buffer.from(html).toString('base64')}`;
    await call('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`)) return;
      await delay(50);
    }
    throw new Error('Timed out loading layout fixture.');
  }
  for (const width of [320, 368])
    for (const language of ['en', 'vi']) {
      await load(popup, width, 800);
      const boxes = await evaluate(`(() => {
      const vi = ${JSON.stringify(language)} === 'vi';
      document.querySelector('#ui-language-label').textContent = vi ? 'Ngôn ngữ giao diện' : 'Interface language';
      document.querySelector('label[for="source-language"] span').textContent = vi ? 'Đang học' : 'Learning';
      document.querySelector('label[for="language"] span').textContent = vi ? 'Dịch sang' : 'Translate to';
      document.querySelector('#open-vocabulary span').textContent = vi ? 'Không gian học' : 'Workspace';
      const r = el => { const b = el.getBoundingClientRect(); return { left:b.left, right:b.right, width:b.width, top:b.top, bottom:b.bottom }; };
      return { selects:[...document.querySelectorAll('.language-section select')].map(r), button:r(document.querySelector('#open-vocabulary')), text:r(document.querySelector('#open-vocabulary span')) };
    })()`);
      assert.equal(boxes.selects.length, 3);
      assert.ok(
        boxes.selects.every((box) => box.width >= 100 && box.left >= 0 && box.right <= width),
        `Language selectors must fit at ${width}px (${language}): ${JSON.stringify(boxes)}`,
      );
      assert.ok(
        boxes.selects[0].top < boxes.selects[1].top && boxes.selects[1].top === boxes.selects[2].top,
        'Learning and target selectors share the second row',
      );
      assert.ok(
        boxes.button.left >= 0 &&
          boxes.button.right <= width &&
          boxes.text.top >= boxes.button.top &&
          boxes.text.bottom <= boxes.button.bottom &&
          boxes.text.right <= boxes.button.right,
        `Workspace label must fit its button: ${JSON.stringify(boxes)}`,
      );
    }
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [375, 812],
  ]) {
    await load(studio, width, height);
    const menu = await evaluate(`(() => {
      const menu = document.querySelector('.yt-mode-switcher');
      const r = menu.getBoundingClientRect();
      return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, buttons:[...menu.querySelectorAll('button')].map(el => { const b = el.getBoundingClientRect(); return { width:b.width, top:b.top }; }) };
    })()`);
    assert.ok(
      menu.left >= 0 && menu.right <= width && menu.top >= 0 && menu.bottom <= height,
      `Mode menu must fit at ${width}×${height}: ${JSON.stringify(menu)}`,
    );
    assert.equal(new Set(menu.buttons.map((button) => button.top)).size, 3, 'Mode choices must stack vertically');
    assert.ok(
      menu.buttons.every((button) => button.width >= 180),
      'Mode choices must remain readable',
    );
    const settings = await evaluate(`(() => {
      document.querySelector('.yt-mode-picker').open = false;
      document.querySelector('.lc-cue-settings').open = true;
      const el = document.querySelector('.subtitle-config-bar');
      const r = el.getBoundingClientRect();
      return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, scrollWidth:el.scrollWidth, clientWidth:el.clientWidth };
    })()`);
    assert.ok(
      settings.left >= 0 && settings.right <= width && settings.top >= 0 && settings.bottom <= height,
      `Subtitle settings must fit at ${width}×${height}: ${JSON.stringify(settings)}`,
    );
    assert.ok(
      settings.scrollWidth <= settings.clientWidth + 1,
      `Subtitle settings must not overflow horizontally: ${JSON.stringify(settings)}`,
    );
  }
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [768, 900],
    [390, 844],
    [360, 844],
  ]) {
    for (const language of ['en', 'vi']) {
      await load(catalog, width, height);
      const result = await evaluate(`(() => {
        const vi = ${JSON.stringify(language)} === 'vi';
        const form = document.querySelector('.lc-catalog-url-form');
        const label = form.querySelector('label');
        const controls = form.querySelector('.lc-catalog-url-controls');
        const input = form.querySelector('input');
        const button = form.querySelector('button');
        label.textContent = vi ? 'URL hoặc ID video YouTube' : 'YouTube URL or video ID';
        input.placeholder = vi ? 'Dán liên kết hoặc ID video YouTube' : 'Paste a YouTube link or video ID';
        button.textContent = vi ? 'Mở video' : 'Open video';
        const rect = el => { const r = el.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height, scrollWidth:el.scrollWidth, clientWidth:el.clientWidth }; };
        return { form:rect(form), label:rect(label), controls:rect(controls), input:rect(input), button:rect(button), documentWidth:document.documentElement.scrollWidth };
      })()`);
      for (const part of ['form', 'label', 'controls', 'input', 'button']) {
        const box = result[part];
        assert.ok(
          box.width > 0 &&
            box.height > 0 &&
            box.left >= 0 &&
            box.right <= width &&
            box.top >= 0 &&
            box.bottom <= height,
          `Catalog ${part} must fit at ${width}×${height} (${language}): ${JSON.stringify(result)}`,
        );
        assert.ok(
          box.scrollWidth <= box.clientWidth + 1,
          `Catalog ${part} must not overflow horizontally at ${width}px (${language}): ${JSON.stringify(result)}`,
        );
      }
      assert.ok(
        result.documentWidth <= width,
        `Catalog must not overflow the viewport at ${width}px (${language}): ${JSON.stringify(result)}`,
      );
      assert.ok(
        result.input.width >= 100,
        `Catalog input must remain usable at ${width}px (${language}): ${JSON.stringify(result)}`,
      );
      if (width <= 480)
        assert.ok(
          result.input.bottom <= result.button.top,
          `Catalog controls should stack at ${width}px: ${JSON.stringify(result)}`,
        );
      else
        assert.ok(
          result.input.right <= result.button.left,
          `Catalog controls should share a row at ${width}px: ${JSON.stringify(result)}`,
        );
    }
  }
  console.log('Chromium layout checks passed for popup languages, YouTube mode menu and catalog form fixtures.');
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    socket?.close();
    chrome.kill();
    chrome.once('exit', () => rmSync(profile, { recursive: true, force: true }));
  });
