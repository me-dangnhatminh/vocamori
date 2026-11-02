#!/usr/bin/env node
// Opt-in Chromium layout regression checks using production popup markup and styles.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } = require("node:fs");
const { homedir, tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { renderUiMarkup } = require("../apps/extension/tests/render-ui-markup.cjs");

const root = resolve(__dirname, "..");
const cache = join(homedir(), ".cache/ms-playwright");
const cached = existsSync(cache) ? readdirSync(cache).filter(name => /^chromium-\d+$/.test(name)).sort().reverse()
  .map(name => join(cache, name, "chrome-linux64/chrome")) : [];
const browser = [process.env.CHROME_BIN, "/opt/google/chrome/chrome", "/usr/bin/chromium", ...cached]
  .find(path => path && existsSync(path));
if (!browser) throw new Error("Set CHROME_BIN to an installed Chrome or Chromium executable.");
const css = path => readFileSync(join(root, path), "utf8");
const popup = `<!doctype html><meta charset="utf-8"><style>${css("apps/extension/src/ui/popup.css")}</style>${renderUiMarkup("popup.html")}`;
const studio = `<!doctype html><meta charset="utf-8"><style>${css("apps/web/src/styles/global.css")}\n${css("apps/web/src/features/learning-center/youtube-learning.css")}</style>
<main class="lc-youtube-page"><div class="lc-controls-right" style="position:absolute;bottom:20px;right:20px"><details class="yt-mode-picker" open><summary>Chọn chế độ</summary><div class="yt-mode-switcher" role="group">
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Video</span><small>Theo dõi phụ đề</small></button>
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Nói nhại</span><small>So sánh bản chép lời nói</small></button>
<button class="yt-mode-btn"><svg width="16" height="16"></svg><span>Nghe chép</span><small>Nghe và viết lại</small></button>
</div></details></div></main>`;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), "lingora-layout-chrome-"));
const chrome = spawn(browser, ["--headless=new", "--no-sandbox", "--disable-gpu", `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank"], { stdio: "ignore" });
let socket;

async function main() {
  let port;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (chrome.exitCode !== null) throw new Error("Chromium exited before starting; check its runtime libraries.");
    if (existsSync(join(profile, "DevToolsActivePort"))) { port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; break; }
    await delay(100);
  }
  if (!port) throw new Error("Timed out starting Chromium.");
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const item = pending.get(message.id); pending.delete(message.id);
    message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result);
  };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  async function load(html, width, height) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const url = `data:text/html;base64,${Buffer.from(html).toString("base64")}`;
    await call("Page.navigate", { url });
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`)) return;
      await delay(50);
    }
    throw new Error("Timed out loading layout fixture.");
  }
  for (const width of [320, 368]) {
    await load(popup, width, 800);
    const boxes = await evaluate(`(() => {
      document.querySelector('#ui-language-label').textContent = 'Ngôn ngữ giao diện';
      return [...document.querySelectorAll('.language-section select')].map(el => { const r = el.getBoundingClientRect(); return { left:r.left, right:r.right, width:r.width, top:r.top }; });
    })()`);
    assert.equal(boxes.length, 3);
    assert.ok(boxes.every(box => box.width >= 100 && box.left >= 0 && box.right <= width), `Language selectors must fit at ${width}px: ${JSON.stringify(boxes)}`);
    assert.ok(boxes[0].top < boxes[1].top && boxes[1].top === boxes[2].top, "Learning and target selectors share the second row");
  }
  for (const width of [320, 768, 1280]) {
    await load(studio, width, 900);
    const menu = await evaluate(`(() => {
      const menu = document.querySelector('.yt-mode-switcher');
      const r = menu.getBoundingClientRect();
      return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, buttons:[...menu.querySelectorAll('button')].map(el => { const b = el.getBoundingClientRect(); return { width:b.width, top:b.top }; }) };
    })()`);
    assert.ok(menu.left >= 0 && menu.right <= width && menu.top >= 0 && menu.bottom <= 900, `Mode menu must fit at ${width}px: ${JSON.stringify(menu)}`);
    assert.equal(new Set(menu.buttons.map(button => button.top)).size, 3, "Mode choices must stack vertically");
    assert.ok(menu.buttons.every(button => button.width >= 180), "Mode choices must remain readable");
  }
  console.log("Chromium layout checks passed for popup languages and YouTube mode menu.");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  socket?.close(); chrome.kill();
  chrome.once("exit", () => rmSync(profile, { recursive: true, force: true }));
});
