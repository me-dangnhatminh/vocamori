#!/usr/bin/env bun
// Opt-in Chromium layout regression checks using production popup markup and styles.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { renderUiMarkup } from '../../../apps/ext/tests/render-ui-markup.ts';
import { translateFixedUi } from '../../../packages/shared/src/i18n/index.ts';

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
const tokens = css('packages/ui/src/styles/tokens.css');
const brand = `<!doctype html><meta charset="utf-8"><style>${tokens}
${css('packages/ui/src/styles/components.css')}
${css('apps/web/src/styles/global.css')}
${css('apps/web/src/styles/web-ui-theme.css')}
${css('apps/web/src/app/landing.css')}
${css('apps/web/src/features/preferences/settings.css')}
${css('apps/web/src/features/learning-center/recall-deck.css')}
${css('apps/web/src/features/learning-center/youtube-learning.css')}
</style>
<main class="landing-page landing-start"><button class="landing-button landing-button-primary">Start</button></main>
<main class="lc-shell lc-home-page"><a class="lc-nav-link active">Home</a></main>
<main class="lc-shell lc-settings-page"><a class="lc-nav-link active">Settings</a><button class="lg-btn lg-btn-primary">Save</button></main>
<main class="recall-page"><button class="rd-button primary">Review</button></main>
<main class="lc-shell lc-youtube-page"><button class="btn-solid">Open video</button>
<div class="lc-transcript-sidebar"><div class="transcript-cue-item"><button class="tc-source lc-transcript-line">Line</button></div></div>
<div class="yt-mode-picker"><div class="yt-mode-switcher"><button class="yt-mode-btn"><span>Practice</span><small>Listen</small></button></div></div>
<div class="lc-cue-settings"><div class="subtitle-config-bar"><span class="config-label">Size</span></div></div>
</main>`;
const popup = `<!doctype html><meta charset="utf-8"><style>${tokens}\n${css('apps/ext/src/ui/popup/styles.css')}</style>${renderUiMarkup('popup.html')}`;
const sidePanel = `<!doctype html><meta charset="utf-8"><style>${tokens}\n${css('apps/ext/src/ui/sidepanel/styles.css')}</style>${renderUiMarkup('vocabulary.html')}`;
const studio = `<!doctype html><meta charset="utf-8"><style>${css('apps/web/src/styles/global.css')}\n${css('apps/web/src/features/learning-center/youtube-learning.css')}</style>
<main class="lc-youtube-page"><div class="lc-player-controls is-watch" style="margin-top:240px">
<div class="lc-video-progress"><input type="range" aria-label="Seek video"></div>
<div class="lc-controls-row">
<div class="lc-controls-left" role="group" aria-label="Video playback">
<button aria-label="Play video"><svg width="18" height="18"></svg></button>
<button aria-label="Previous caption"><svg width="17" height="17"></svg></button>
<button aria-label="Next caption"><svg width="17" height="17"></svg></button>
<button aria-label="Auto-pause after caption" aria-pressed="true"><svg width="17" height="17"></svg></button>
<span class="lc-control-time">0:00 / 0:00</span>
</div>
<div class="lc-controls-right">
<label class="lc-rate-select"><select aria-label="Playback speed"><option>1×</option></select></label>
<details class="lc-cue-settings"><summary aria-label="Cài đặt phụ đề"><svg width="18" height="18"></svg></summary><div class="subtitle-config-bar"><div class="config-group"><span class="config-label">Hiển thị phụ đề</span><div class="speed-pills"><button class="speed-pill">Gốc</button><button class="speed-pill">Bản dịch</button><button class="speed-pill">Song ngữ</button><button class="speed-pill">Đa ngôn ngữ</button><button class="speed-pill">Làm mờ</button></div></div><div class="config-group"><span class="config-label">Cỡ chữ</span><div class="speed-pills"><button class="speed-pill">sm</button><button class="speed-pill">md</button><button class="speed-pill">lg</button></div></div><div class="config-group lc-language-controls"><label>Gốc<select><option>English</option></select></label><label>Bản dịch<select><option>Tiếng Việt</option></select></label></div></div></details><details class="yt-mode-picker" open><summary aria-label="Chọn chế độ"><svg width="17" height="17"></svg><span>Video</span><svg width="13" height="13"></svg></summary><div class="yt-mode-switcher" role="group">
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Video</span><small>Theo dõi phụ đề</small></button>
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Nói nhại</span><small>So sánh bản chép lời nói</small></button>
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Nghe chép</span><small>Nghe và viết lại</small></button>
</div></details></div></div></div>
<aside><button type="button">Subtitles</button></aside></main>`;
// A lightweight fixture of the catalog form, with the same classes and stylesheet order as the app.
const catalog = `<!doctype html><meta charset="utf-8"><style>${css('packages/ui/src/styles/tokens.css')}\n${css('apps/web/src/styles/global.css')}\n${css('apps/web/src/features/learning-center/youtube-learning.css')}\n${css('apps/web/src/styles/web-ui-theme.css')}</style>
<main class="lc-youtube-page lc-youtube-catalog-page"><form class="lc-catalog-url-form"><label for="catalog-video-url">YouTube URL or video ID</label><div class="lc-catalog-url-controls"><input id="catalog-video-url" type="text" placeholder="Paste a YouTube link or video ID"><button type="submit" class="btn-solid compact-btn">Open video</button></div></form></main>`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), 'vocamori-layout-chrome-'));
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
  async function textContrast(textSelector: string, backgroundSelector: string) {
    return evaluate(String.raw`(() => {
      function luminance(color) {
        const channels = color.match(/\d+/g).slice(0, 3).map((value) => {
          const channel = Number(value) / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      }
      const foreground = getComputedStyle(document.querySelector(${JSON.stringify(textSelector)})).color;
      const background = getComputedStyle(document.querySelector(${JSON.stringify(backgroundSelector)})).backgroundColor;
      const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
      return { foreground, background, ratio: (light + 0.05) / (dark + 0.05) };
    })()`);
  }
  for (const theme of ['light', 'dark']) {
    const withTheme = (html: string) => html.replace('<!doctype html>', `<!doctype html><html data-theme="${theme}">`);
    await load(withTheme(brand), 1180, 770);
    const action = await textContrast('.landing-button-primary', '.landing-button-primary');
    assert.ok(action.ratio >= 4.5, theme + ' primary action');
    for (const selector of [
      '.lc-home-page .active',
      '.lc-settings-page .active',
      '.lg-btn-primary',
      '.rd-button.primary',
      '.btn-solid',
    ]) {
      assert.deepEqual(await textContrast(selector, selector), action, theme + ' ' + selector);
    }
    for (const [text, panel] of [
      ['.tc-source', '.lc-transcript-sidebar'],
      ['.yt-mode-btn span', '.yt-mode-switcher'],
      ['.yt-mode-btn small', '.yt-mode-switcher'],
      ['.config-label', '.subtitle-config-bar'],
    ]) {
      const sample = await textContrast(text, panel);
      assert.ok(sample.ratio >= 4.5, theme + ' ' + text + ' ' + JSON.stringify(sample));
    }
    for (const width of [320, 368]) {
      await load(withTheme(popup), width, 800);
      const lookup = await textContrast('.quick-lookup-form button', '.quick-lookup-form button');
      assert.equal(lookup.background, action.background, theme + ' Popup');
      assert.equal(lookup.foreground, action.foreground);
      const tabs = await textContrast('.popup-tab:not(.active)', '.popup-tabs');
      assert.ok(tabs.ratio >= 4.5, `${theme} inactive tabs: ${JSON.stringify(tabs)}`);
      assert.match(
        await evaluate(`getComputedStyle(document.querySelector('footer a')).textDecorationLine`),
        /underline/,
      );
      await evaluate(`document.querySelector('#tab-controls').hidden = false`);
      for (const color of ['red', 'purple', 'blue', 'teal', 'amber']) {
        const selector = `#tab-controls .row-icon.icon-${color}`;
        const icon = await textContrast(selector, selector);
        assert.ok(icon.ratio >= 4.5, `${theme} ${width}px ${color} settings glyph: ${JSON.stringify(icon)}`);
      }
    }
    await load(withTheme(sidePanel), 320, 800);
    await evaluate('document.querySelector("#practice-start").hidden = false');
    const start = await textContrast('#practice-start', '#practice-start');
    assert.deepEqual(start, action, theme + ' Side Panel');
    assert.ok(start.ratio >= 4.5, `${theme} practice button: ${JSON.stringify(start)}`);
    assert.equal(
      await evaluate(
        'document.querySelector(".side-rail").getBoundingClientRect().bottom <= document.querySelector(".panel-content").getBoundingClientRect().top',
      ),
      true,
    );
    const vocabulary = await textContrast('#vocabulary-title', '.bento-card');
    assert.ok(vocabulary.ratio >= 4.5, `${theme} vocabulary count label: ${JSON.stringify(vocabulary)}`);
  }
  for (const width of [320, 368]) {
    await load(sidePanel, width, 720);
    const highlights = await evaluate(`(() => {
      document.querySelector('[data-panel="vocabulary"]').hidden = true;
      document.querySelector('[data-panel="settings"]').hidden = false;
      document.querySelector('#settings-home-view').hidden = true;
      const view = document.querySelector('#subview-highlights');
      view.hidden = false;
      const contains = (container, bounds) => bounds.width > 0 &&
        bounds.left >= container.left && bounds.right <= container.right;
      const toggle = view.querySelector('#new-words-enabled');
      return {
        toggle: contains(toggle.closest('label').getBoundingClientRect(), toggle.getBoundingClientRect()),
        clipped: [...view.querySelectorAll('.chip-option')].filter((chip) => {
          const range = document.createRange();
          range.selectNodeContents(chip.querySelector('span'));
          return !contains(chip.getBoundingClientRect(), range.getBoundingClientRect());
        }).map((chip) => chip.textContent.trim()),
      };
    })()`);
    assert.equal(highlights.toggle, true, `Highlight suggestions switch must fit at ${width}px`);
    assert.deepEqual(highlights.clipped, [], `Appearance labels must fit at ${width}px`);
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
  }
  await load(sidePanel, 320, 800);
  const engineOptionLabels: string[] = await evaluate(`(() => {
    document.querySelector('[data-panel="vocabulary"]').hidden = true;
    document.querySelector('[data-panel="settings"]').hidden = false;
    document.querySelector('#settings-home-view').hidden = true;
    const view = document.querySelector('#subview-engines');
    view.hidden = false;
    view.querySelector('[for="panel-subtitle-secondary-language"]').hidden = false;
    return [...view.querySelectorAll('option')].map(option => option.label);
  })()`);
  for (const language of ['en', 'vi'] as const) {
    const labels = Object.fromEntries(engineOptionLabels.map((label) => [label, translateFixedUi(label, language)]));
    const clipped = await evaluate(`(async () => {
      await document.fonts.ready;
      const labels = ${JSON.stringify(labels)};
      const canvas = document.createElement('canvas').getContext('2d');
      return [...document.querySelectorAll('#subview-engines select')].flatMap(select => {
        const style = getComputedStyle(select);
        canvas.font = style.font;
        // Leave space for the native dropdown indicator after the control's padding.
        const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24;
        return [...select.options].map(option => labels[option.label])
          .filter(label => canvas.measureText(label).width > available)
          .map(label => ({ select: select.id, label, available }));
      });
    })()`);
    assert.deepEqual(clipped, [], `Engines & Subtitles labels must fit at 320px (${language})`);
  }
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [375, 812],
    [320, 740],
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
    if (width <= 390) {
      const mobile = await evaluate(`(() => {
        const selectors = [
          'button[aria-label="Next caption"]',
          'button[aria-label="Auto-pause after caption"]',
          '.lc-cue-settings > summary',
          '.yt-mode-picker > summary',
        ];
        const targets = selectors.map(selector => {
          const control = document.querySelector(selector);
          const box = control.getBoundingClientRect();
          const x = [box.left + 8, (box.left + box.right) / 2, box.right - 8];
          const y = [box.top + 8, (box.top + box.bottom) / 2, box.bottom - 8];
          const unobscured = x.every(left => y.every(top => control.contains(document.elementFromPoint(left, top))));
          return { selector, bottom: box.bottom, unobscured };
        });
        return { targets, sidebarTop: document.querySelector('aside button').getBoundingClientRect().top };
      })()`);
      assert.ok(
        mobile.targets.every((target) => target.unobscured && target.bottom <= menu.top) &&
          menu.bottom <= mobile.sidebarTop,
        `Open mode menu must fit between the toolbar and sidebar at ${width}×${height}: ${JSON.stringify(mobile)}`,
      );
    }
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
  console.log('Chromium layout checks passed for Popup, Side Panel settings, YouTube mode menu and catalog fixtures.');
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
