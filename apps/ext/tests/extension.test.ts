import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { renderUiMarkup } from './render-ui-markup.ts';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const root = resolve(__dirname, '..');
const fixtureEntrypoints = {
  'background.js': ['src/background/index.ts', 'startBackground'],
  'content.js': ['src/content/youtube/index.ts', 'startYoutubeContent'],
  'web-content.js': ['src/content/web/index.ts', 'startWebContent'],
};
const fixtures = new Map();
function readExtension(name) {
  if (fixtureEntrypoints[name]) {
    if (!fixtures.has(name)) {
      const [file, start] = fixtureEntrypoints[name];
      const { outputFiles } = buildSync({
        stdin: { contents: `import { ${start} } from "./${file}"; ${start}();`, resolveDir: root },
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        target: 'chrome116',
        loader: { '.css': 'text' },
        define: { __VOCAMORI_API_ORIGIN__: '"http://localhost:3000"' },
      });
      fixtures.set(name, outputFiles[0].text);
    }
    return fixtures.get(name);
  }
  if (name === 'manifest.json') return readFileSync(`${root}/.output/chrome-mv3/manifest.json`, 'utf8');
  if (name === 'popup.html' || name === 'vocabulary.html') {
    const entry = name === 'popup.html' ? 'popup' : 'vocabulary.sidepanel';
    const html = readFileSync(`${root}/entrypoints/${entry}/index.html`, 'utf8');
    return html.replace('<div id="root"></div>', `<div id="root">${renderUiMarkup(name)}</div>`);
  }
  if (name === 'popup.js' || name === 'vocabulary.js') {
    const surface = name === 'popup.js' ? 'popup' : 'sidepanel';
    return readFileSync(`${root}/src/ui/${surface}/controller.ts`, 'utf8');
  }
  return readFileSync(`${root}/${name}`, 'utf8');
}

test('VocaMori branding and supplied assets are used on product surfaces', () => {
  const manifest = JSON.parse(readExtension('manifest.json'));
  const popup = readExtension('popup.html');
  const vocabulary = readExtension('vocabulary.html');
  const webContent = readExtension('web-content.js');
  const page = readFileSync(`${__dirname}/../../web/src/app/page.tsx`, 'utf8');
  const layout = readFileSync(`${__dirname}/../../web/src/app/layout.tsx`, 'utf8');
  const packageScript = readFileSync(`${__dirname}/../scripts/package-extension.ts`, 'utf8');

  assert.match(manifest.name, /^VocaMori/);
  assert.equal(manifest.action.default_title, 'VocaMori');
  assert.match(popup, /<title>VocaMori<\/title>/);
  assert.match(popup, /src="vocamori-logo-horizontal\.svg"/);
  assert.match(vocabulary, /data-panel="vocabulary"/);
  assert.match(vocabulary, /data-panel="settings"/);
  assert.match(vocabulary, /class="side-rail top-nav"/);
  assert.match(webContent, /document\.createTextNode\(['"]VocaMori['"]\)/);
  assert.match(page, /vocamori-extension\.zip/);
  assert.match(page, /aria-label=\{ui\(['"]VocaMori home['"]\)\}/);
  assert.match(layout, /VocaMori — Grow your vocabulary naturally/);
  assert.match(packageScript, /vocamori-extension\.zip/);

  assert.match(vocabulary, /src="vocamori-logo-horizontal\.svg" alt="VocaMori"/);
  for (const name of [
    'vocamori-app-icon.svg',
    'vocamori-logo-horizontal.svg',
    'vocamori-logo-stacked-with-tagline.svg',
  ]) {
    const svg = readFileSync(resolve(root, '../../packages/ui/src/assets', name), 'utf8');
    assert.match(svg, /<title[^>]*>VocaMori<\/title>/);
    for (const dir of ['public', '../web/public/assets', '.output/chrome-mv3']) {
      assert.equal(readFileSync(resolve(root, dir, name), 'utf8'), svg, name);
    }
  }
  for (const size of [16, 32, 48, 128, 180]) {
    const file =
      size === 180 ? '../web/public/assets/vocamori-app-icon.png' : `.output/chrome-mv3/${manifest.icons[size]}`;
    const png = readFileSync(resolve(root, file));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size]);
  }
});

test('free translation engines can be configured separately for web text and captions', () => {
  const panel = readExtension('vocabulary.html');
  const panelScript = readExtension('vocabulary.js');
  const webContent = readExtension('web-content.js');
  const captions = readExtension('content.js');

  assert.match(panel, /id="panel-translation-engine"/);
  assert.match(panel, /id="panel-caption-engine"/);
  assert.match(panel, /Google Translate/);
  assert.match(panel, /MyMemory/);
  assert.match(panelScript, /translationEngine/);
  assert.match(panelScript, /captionEngine/);
  assert.match(webContent, /engine: translationEngine/);
  assert.match(captions, /engine: captionEngine/);
});

test('Vercel packaging requires a deployed Next.js API origin', () => {
  const script = `${__dirname}/../scripts/package-extension.ts`;
  assert.throws(
    () =>
      execFileSync(process.execPath, [script], {
        env: { ...process.env, VERCEL: '1', EXTENSION_API_ORIGIN: '', VERCEL_URL: '' },
        stdio: 'pipe',
      }),
    /Vercel builds require EXTENSION_API_ORIGIN or VERCEL_URL/,
  );
});

test('Web and Extension share the product version and Chrome uses a numeric update version', () => {
  const product = JSON.parse(readFileSync(resolve(root, '../../package.json'), 'utf8')).version;
  for (const path of ['package.json', '../web/package.json']) {
    assert.equal(JSON.parse(readFileSync(resolve(root, path), 'utf8')).version, product);
  }
  const manifest = JSON.parse(readExtension('manifest.json'));
  assert.equal(manifest.version_name, product);
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:\.\d+)?$/);
  assert.equal(manifest.version.split('.').slice(0, 3).join('.'), product.split('-')[0]);
  assert.ok(
    manifest.version.split('.').every((part: string) => Number(part) <= 65535 && String(Number(part)) === part),
  );
});

test('packaging keeps the WXT API origin and runtime assets', () => {
  const script = `${__dirname}/../scripts/package-extension.ts`;
  assert.throws(
    () =>
      execFileSync(process.execPath, [script], {
        env: { ...process.env, VERCEL: '', VERCEL_URL: '', EXTENSION_API_ORIGIN: 'http://localhost:3000' },
        stdio: 'pipe',
      }),
    /Release packaging requires an HTTPS EXTENSION_API_ORIGIN/,
  );
  const output = execFileSync(process.execPath, [script, '--dev'], {
    env: { ...process.env, EXTENSION_API_ORIGIN: 'http://localhost:3000' },
    encoding: 'utf8',
  });
  const zipPath = output.trim();
  assert.equal(zipPath.endsWith('.output/vocamori-extension-dev.zip'), true);
  execFileSync(process.execPath, [script, '--dev', '--verify'], {
    env: { ...process.env, EXTENSION_API_ORIGIN: 'http://localhost:3000' },
  });
  const listing = execFileSync('unzip', ['-p', zipPath, 'background.js'], { encoding: 'utf8' });
  const manifest = JSON.parse(execFileSync('unzip', ['-p', zipPath, 'manifest.json'], { encoding: 'utf8' }));
  const members = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).trim().split('\n');
  assert.match(listing, /http:\/\/localhost:3000/);
  assert.match(listing, /bridge-status/, 'packaged background must include the current session bridge');
  assert.doesNotMatch(listing, /en_US\.txt|azidothymidine/);
  assert.deepEqual(
    members.filter((name) => name.endsWith('manifest.json')),
    ['manifest.json'],
  );
  assert.ok(!members.some((name) => /\.(gz|zip|7z|rar|tar|xz|bz2)$/i.test(name)));
  assert.ok(!members.some((name) => /(?:^|\/)(?:dictionary|ipa)(?:\/|$)|en_US\.txt$/i.test(name)));
  assert.ok(manifest.host_permissions.includes('http://localhost:3000/*'));
  const sourceManifest = JSON.parse(readExtension('manifest.json'));
  assert.deepEqual(manifest, sourceManifest);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.service_worker, 'background.js');
  assert.equal(manifest.background.type, undefined);
  assert.deepEqual(manifest.permissions, ['storage', 'tabs', 'sidePanel']);
  assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128']);
  for (const icons of [manifest.icons, manifest.action.default_icon]) {
    for (const [size, path] of Object.entries<string>(icons)) {
      assert.ok(members.includes(path), path);
      const png = execFileSync('unzip', ['-p', zipPath, path]);
      assert.equal(png.toString('ascii', 12, 16), 'IHDR', path);
      assert.equal(png.readUInt32BE(16), Number(size), path);
      assert.equal(png.readUInt32BE(20), Number(size), path);
    }
  }
  assert.ok(members.includes('background.js'));
  for (const entry of manifest.content_scripts) {
    for (const asset of [...entry.js, ...(entry.css || [])]) assert.ok(members.includes(asset), asset);
  }
  assert.ok(members.includes('popup.html'));
  assert.ok(members.includes('vocabulary.html'));
  assert.equal(members.includes('icons.js'), false);
  for (const page of ['popup.html', 'vocabulary.html']) {
    const html = execFileSync('unzip', ['-p', zipPath, page], { encoding: 'utf8' });
    assert.doesNotMatch(html, /icons\.js/);
  }
  assert.ok(members.some((path) => path.startsWith('chunks/')));
  assert.ok(!members.some((path) => path.startsWith('src/') || path.endsWith('.ts') || path.endsWith('.map')));
});

class Element {
  [key: string]: any;
  constructor(tagName = 'DIV') {
    this.children = [];
    this.listeners = {};
    this.style = {
      setProperty: (name, value) => {
        this.style[name] = value;
      },
    };
    this.classes = new Set();
    this.attributes = {};
    this.parentElement = null;
    this.tagName = tagName.toUpperCase();
    this.classWrites = 0;
    this.classList = {
      add: (name) => {
        this.classWrites++;
        this.classes.add(name);
      },
      remove: (name) => {
        this.classWrites++;
        this.classes.delete(name);
      },
      contains: (name) => this.classes.has(name),
      toggle: (name, force) => {
        const next = force === undefined ? !this.classes.has(name) : Boolean(force);
        if (next) this.classes.add(name);
        else this.classes.delete(name);
        return next;
      },
    };
  }
  set className(value) {
    this.classes = new Set(String(value).split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this.classes].join(' ');
  }
  prepend(child) {
    child.parentElement = this;
    this.children.unshift(child);
  }
  append(...children) {
    for (const child of children) {
      if (child && typeof child === 'object') child.parentElement = this;
      this.children.push(child);
    }
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }
  attachShadow() {
    this.shadowRoot = new Element('shadow-root');
    return this.shadowRoot;
  }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }
  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }
  setAttribute(name, value) {
    this[name] = value;
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  set textContent(value) {
    this._text = value;
    this.children = [];
  }
  get textContent() {
    return this._text ?? this.children.map((child) => child.textContent || '').join('');
  }
  get offsetHeight() {
    if (this.classList.contains('off')) return 0;
    if (this.classList.contains('caption')) return 50;
    if (this.classList.contains('hud')) return 30;
    return 0;
  }
  getBoundingClientRect() {
    if (this.rect) return this.rect;
    const height = this.classList.contains('caption')
      ? this.offsetHeight
      : this.classList.contains('hud')
        ? this.offsetHeight
        : 0;
    return { left: 0, top: 0, right: 980, bottom: height, width: 980, height };
  }
  contains(node) {
    return node === this || this.children.some((child) => child === node || child?.contains?.(node));
  }
  closest() {
    return null;
  }
  querySelector(selector) {
    if (selector === '#movie_player') return this.player || null;
    if (selector === 'video') return this.video || this.children.find((child) => child?.tagName === 'VIDEO') || null;
    if (selector === '.ytp-chrome-bottom') return this.controls || null;
    return this.children.map((child) => child?.querySelector?.(selector)).find(Boolean) || null;
  }
  querySelectorAll(selector) {
    if (selector === '.ytp-caption-segment') return this.captionSegments || [];
    return this.children.flatMap((child) => child?.querySelectorAll?.(selector) || []);
  }
}

function createYoutubeHarness({
  href = 'https://www.youtube.com/watch?v=abcdefghijk',
  mainCaption = 'A subtle difference',
  previewCaption = '',
  autoTranslate = true,
} = {}) {
  const root = new Element('html');
  const documentListeners: Record<string, any> = {};
  const windowListeners: Record<string, any> = {};
  const messages = [];
  const callbacks = [];
  let observer;
  let onStorageChange;
  let watch = null;
  const location = { href };
  const makeVideo = () => {
    const video = new Element('video');
    video.currentTime = 12;
    video.playbackRate = 1;
    video.pause = () => {
      actions.push('pause');
    };
    video.play = () => {};
    return video;
  };
  const actions = [];
  const makePlayer = (caption) => {
    const player = new Element('div');
    player.id = 'movie_player';
    player.rect = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
    player.video = makeVideo();
    player.captionSegments = caption ? [new Element('span')] : [];
    if (caption) player.captionSegments[0].textContent = caption;
    player.append(player.video, ...player.captionSegments);
    return player;
  };
  const makeWatch = (player) => {
    const node = new Element('ytd-watch-flexy');
    node.player = player;
    node.querySelector = (selector) => (selector === '#movie_player' ? node.player : null);
    if (player) node.append(player);
    return node;
  };
  const previewSegments = previewCaption ? [new Element('span')] : [];
  if (previewCaption) previewSegments[0].textContent = previewCaption;
  const previewPlayer = new Element('div');
  previewPlayer.captionSegments = previewSegments;
  previewPlayer.append(...previewSegments);
  const mainPlayer = makePlayer(mainCaption);
  watch = new URL(href).pathname === '/watch' ? makeWatch(mainPlayer) : null;
  const allSegments = () => [...previewSegments, ...(watch?.player?.captionSegments || [])];
  const document = {
    documentElement: root,
    activeElement: null,
    pictureInPictureElement: null,
    fullscreenElement: null,
    createElement: (tagName) => new Element(tagName),
    createTextNode: (text) => ({ textContent: text }),
    querySelector: (selector) => (selector === 'ytd-watch-flexy' ? watch : null),
    querySelectorAll: (selector) => (selector === '.ytp-caption-segment' ? allSegments() : []),
    addEventListener: (name, callback) => {
      documentListeners[name] = callback;
    },
  };
  const chrome = {
    storage: {
      sync: { get: (_defaults, callback) => callback({ enabled: true, sourceLanguage: 'en', targetLanguage: 'vi' }) },
      onChanged: {
        addListener: (callback) => {
          onStorageChange = callback;
        },
      },
    },
    runtime: {
      lastError: null,
      sendMessage: (message, callback) => {
        if (message.type === 'open-caption-word') actions.push('lookup');
        messages.push(message);
        if (callback) {
          if (autoTranslate && message.type === 'translate-caption')
            callback({ translation: `translated:${message.source}` });
          else if (autoTranslate && message.type === 'save-caption-sentence') callback({ pending: true });
          else callbacks.push({ message, callback });
        }
      },
    },
  };
  const window: Record<string, any> = {
    addEventListener: (name, callback) => {
      windowListeners[name] = callback;
    },
  };
  window.top = window;
  runInNewContext(readExtension('content.js'), {
    window,
    document,
    chrome,
    location,
    URL,
    navigator: { language: 'en' },
    MutationObserver: class {
      constructor(callback) {
        observer = callback;
      }
      observe() {}
      disconnect() {}
    },
    AbortController,
    requestAnimationFrame: (callback) => callback(),
  });
  return {
    root,
    document,
    documentListeners,
    windowListeners,
    chrome,
    messages,
    callbacks,
    actions,
    mainPlayer,
    previewPlayer,
    get watch() {
      return watch;
    },
    setLocation(value) {
      location.href = value;
    },
    setWatch(player) {
      watch = player ? makeWatch(player) : null;
    },
    setMainCaption(value) {
      mainPlayer.captionSegments = value ? [new Element('span')] : [];
      if (value) mainPlayer.captionSegments[0].textContent = value;
      mainPlayer.replaceChildren(mainPlayer.video, ...mainPlayer.captionSegments);
    },
    mutate() {
      observer?.();
    },
    changeStorage(changes) {
      onStorageChange(changes, 'sync');
    },
  };
}

test('caption translation, saving with context, and caption removal', () => {
  const harness = createYoutubeHarness();
  const { mainPlayer, messages, actions, root } = harness;
  const host = mainPlayer.children.find((child) => child.id === 'vocamori-extension-root');
  const box = host.shadowRoot.children[1];
  const original = box.children[0];
  assert.equal(messages[0].source, 'A subtle difference');
  assert.equal(messages[0].sourceLanguage, 'en');
  assert.equal(messages[0].language, 'vi');
  assert.equal(box.children[1].textContent, 'translated:A subtle difference');
  assert.equal(mainPlayer.classList.contains('vocamori-captions-active'), true);
  original.children.find((child) => child.textContent === 'subtle').listeners.click();
  assert.deepEqual(actions, ['pause', 'lookup']);
  assert.equal(messages[1].type, 'open-caption-word');
  assert.equal(messages[1].word, 'subtle');
  assert.equal(messages[1].context, 'A subtle difference');
  assert.equal(box.children.length, 2, 'caption clicks should use the shared web word card');

  harness.setMainCaption('');
  harness.mutate();
  assert.equal(box.classList.contains('off'), true);
  assert.equal(mainPlayer.classList.contains('vocamori-captions-active'), false);

  harness.setMainCaption('A new line');
  harness.mutate();
  harness.changeStorage({ enabled: { newValue: false } });
  assert.equal(box.classList.contains('off'), true);
  assert.equal(mainPlayer.classList.contains('vocamori-captions-active'), false);
  harness.changeStorage({ enabled: { newValue: true }, sourceLanguage: { newValue: 'fr' } });
  assert.equal(messages.at(-1).sourceLanguage, 'fr');
  assert.equal(box.classList.contains('off'), false);
  assert.equal(
    root.classList.contains('vocamori-captions-active'),
    false,
    'native CC state belongs to the main player, not the page',
  );
});

test('YouTube preview cards are ignored and watch captions are scoped to the main player', () => {
  const harness = createYoutubeHarness({
    href: 'https://www.youtube.com/',
    mainCaption: '',
    previewCaption: 'Preview card caption',
  });
  assert.equal(harness.messages.length, 0, 'home-page preview captions must not trigger translation');
  assert.equal(
    harness.root.children.some((child) => child.id === 'vocamori-extension-root'),
    false,
  );

  harness.setLocation('https://www.youtube.com/watch?v=abcdefghijk');
  harness.setMainCaption('Main watch caption');
  const secondaryPlayer = new Element('div');
  secondaryPlayer.captionSegments = [new Element('span')];
  secondaryPlayer.captionSegments[0].textContent = 'Adjacent player caption';
  secondaryPlayer.append(...secondaryPlayer.captionSegments);
  harness.setWatch(harness.mainPlayer);
  harness.mainPlayer.append(secondaryPlayer);
  harness.mutate();

  const translationRequests = harness.messages.filter((message) => message.type === 'translate-caption');
  assert.equal(translationRequests.length, 1);
  assert.equal(translationRequests[0].source, 'Main watch caption');
  assert.equal(
    translationRequests.some((message) => message.source.includes('Preview') || message.source.includes('Adjacent')),
    false,
  );
  const host = harness.mainPlayer.children.find((child) => child.id === 'vocamori-extension-root');
  assert.equal(host.parentElement, harness.mainPlayer, 'the Shadow DOM host is attached to the primary watch player');
  assert.match(host.shadowRoot.textContent, /Main watch caption/);
  assert.doesNotMatch(host.shadowRoot.textContent, /Preview card caption|Adjacent player caption/);
});

test('VocaMori restores native CC when the main player is too small, minimized, or in Picture-in-Picture', () => {
  const harness = createYoutubeHarness();
  const player = harness.mainPlayer;
  const host = player.children.find((child) => child.id === 'vocamori-extension-root');
  assert.equal(player.classList.contains('vocamori-captions-active'), true);

  player.rect = { left: 0, top: 0, right: 160, bottom: 90, width: 160, height: 90 };
  harness.mutate();
  assert.equal(host.style.display, 'none', 'an overlay that cannot fit must be hidden');
  assert.equal(
    player.classList.contains('vocamori-captions-active'),
    false,
    'native CC must be restored when space is insufficient',
  );
  harness.documentListeners.keydown({ key: 'd', target: null });
  assert.equal(player.video.currentTime, 12, 'a hidden overlay must not intercept playback shortcuts');

  player.rect = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
  harness.mutate();
  assert.equal(host.style.display, 'flex', 'the overlay can return when the player is large enough');
  assert.equal(player.classList.contains('vocamori-captions-active'), true);

  player.classList.add('ytp-player-minimized');
  harness.mutate();
  assert.equal(host.parentElement, null, 'the host must detach from a minimized player');
  assert.equal(player.classList.contains('vocamori-captions-active'), false);
  player.classList.remove('ytp-player-minimized');
  harness.mutate();
  assert.equal(host.parentElement, player, 'restoring the main player should reattach VocaMori');

  const pipHarness = createYoutubeHarness();
  const pipHost = pipHarness.mainPlayer.children.find((child) => child.id === 'vocamori-extension-root');
  pipHarness.document.pictureInPictureElement = pipHarness.mainPlayer.video;
  pipHarness.mutate();
  assert.equal(pipHost.parentElement, null, 'Picture-in-Picture must not retain the VocaMori overlay');
  assert.equal(pipHarness.mainPlayer.classList.contains('vocamori-captions-active'), false);
  pipHarness.document.pictureInPictureElement = null;
  pipHarness.mainPlayer.video.listeners.leavepictureinpicture();
  assert.equal(
    pipHost.parentElement,
    pipHarness.mainPlayer,
    'leaving Picture-in-Picture should restore the watch overlay',
  );
});

test('unchanged captions do not repeatedly mutate the player class', () => {
  const harness = createYoutubeHarness();
  const writes = harness.mainPlayer.classWrites;
  harness.mutate();
  harness.mutate();
  assert.equal(
    harness.mainPlayer.classWrites,
    writes,
    'an observer rescan must not trigger itself by rewriting the same class',
  );
});

test('late translations cannot cross YouTube video changes, Back navigation, or Studio transfers', () => {
  const harness = createYoutubeHarness({ mainCaption: 'Video A caption', autoTranslate: false });
  const oldTranslation = harness.callbacks.find((entry) => entry.message.type === 'translate-caption');
  assert.ok(oldTranslation);
  harness.documentListeners['yt-navigate-start']();

  const videoB = new Element('div');
  videoB.id = 'movie_player';
  videoB.rect = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
  videoB.video = new Element('video');
  videoB.video.currentTime = 22;
  videoB.video.playbackRate = 1;
  videoB.video.pause = () => {};
  videoB.video.play = () => {};
  videoB.captionSegments = [new Element('span')];
  videoB.captionSegments[0].textContent = 'Video B caption';
  videoB.append(videoB.video, ...videoB.captionSegments);
  harness.setLocation('https://www.youtube.com/watch?v=zyxwvutsrqp');
  harness.setWatch(videoB);
  harness.documentListeners['yt-navigate-finish']();

  const newTranslation = harness.callbacks.find(
    (entry) => entry.message.type === 'translate-caption' && entry.message.source === 'Video B caption',
  );
  assert.ok(newTranslation);
  oldTranslation.callback({ translation: 'stale translation from A' });
  const host = videoB.children.find((child) => child.id === 'vocamori-extension-root');
  const box = host.shadowRoot.children[1];
  assert.equal(box.children[1].textContent, '…', 'the superseded A response is discarded');
  newTranslation.callback({ translation: 'fresh translation from B' });
  assert.equal(box.children[1].textContent, 'fresh translation from B');

  const studioButton = host.shadowRoot.children[2].children.find((button) => button.textContent.includes('Studio'));
  studioButton.listeners.click();
  const transfer = harness.messages.find((message) => message.type === 'open-caption-studio').transfer;
  assert.equal(transfer.videoId, 'zyxwvutsrqp');
  assert.deepEqual(
    Array.from(transfer.cues, (cue: { sourceText: string }) => cue.sourceText),
    ['Video B caption'],
  );

  harness.setLocation('https://www.youtube.com/watch?v=abcdefghijk');
  harness.setWatch(harness.mainPlayer);
  harness.windowListeners.popstate();
  const backTranslation = harness.callbacks
    .filter((entry) => entry.message.type === 'translate-caption' && entry.message.source === 'Video A caption')
    .at(-1);
  assert.ok(backTranslation, 'Back should rebind the original watch player and cue');
  oldTranslation.callback({ translation: 'stale A response after Back' });
  const backHost = harness.mainPlayer.children.find((child) => child.id === 'vocamori-extension-root');
  const backBox = backHost.shadowRoot.children[1];
  assert.equal(backBox.children[1].textContent, '…', 'the original A request is still stale after navigating back');
  backTranslation.callback({ translation: 'fresh A response after Back' });
  assert.equal(backBox.children[1].textContent, 'fresh A response after Back');
  backHost.shadowRoot.children[2].children.find((button) => button.textContent.includes('Studio')).listeners.click();
  const backTransfer = harness.messages.filter((message) => message.type === 'open-caption-studio').at(-1).transfer;
  assert.equal(backTransfer.videoId, 'abcdefghijk');
  assert.deepEqual(
    Array.from(backTransfer.cues, (cue: { sourceText: string }) => cue.sourceText),
    ['Video A caption'],
  );
});

test('a delayed caption save cannot resume after leaving and returning to the same player', () => {
  const harness = createYoutubeHarness({ autoTranslate: false });
  const host = harness.mainPlayer.children.find((child) => child.id === 'vocamori-extension-root');
  host.shadowRoot.children[2].children.find((button) => button.textContent.includes('Save line')).listeners.click();
  const pendingSaveTranslation = harness.callbacks.filter((entry) => entry.message.type === 'translate-caption').at(-1);

  harness.documentListeners['yt-navigate-start']();
  harness.setLocation('https://www.youtube.com/watch?v=zyxwvutsrqp');
  harness.setWatch(null);
  harness.documentListeners['yt-navigate-finish']();
  harness.setLocation('https://www.youtube.com/watch?v=abcdefghijk');
  harness.setWatch(harness.mainPlayer);
  harness.windowListeners.popstate();
  pendingSaveTranslation.callback({ translation: 'stale translation' });

  assert.equal(
    harness.messages.some((message) => message.type === 'save-caption-sentence'),
    false,
  );
});

function readingHarness() {
  class Element {
    [key: string]: any;
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.classes = new Set();
      this.classList = {
        add: (name) => this.classes.add(name),
        remove: (name) => this.classes.delete(name),
        toggle: (name, force) => (force ? this.classes.add(name) : this.classes.delete(name)),
        contains: (name) => this.classes.has(name),
      };
    }
    set className(value) {
      this.classes = new Set(value.split(/\s+/));
    }
    focus() {
      root.children[0].shadowRoot.activeElement = this;
    }
    append(...children) {
      this.children.push(...children);
    }
    attachShadow() {
      this.shadowRoot = new Element();
      return this.shadowRoot;
    }
    replaceChildren(...children) {
      this.children = children;
    }
    addEventListener(name, callback) {
      this.listeners[name] = callback;
    }
    setAttribute(name, value) {
      this[name] = value;
    }
    closest() {
      return null;
    }
    querySelector() {
      return null;
    }
    set textContent(value) {
      this._text = value;
      this.children = [];
    }
    get textContent() {
      return this._text ?? this.children.map((child) => child.textContent || '').join('');
    }
  }

  const root = new Element();
  const paragraph = new Element();
  paragraph.nodeType = 1;
  paragraph.innerText = 'A selected sentence.';
  const selection = {
    toString: () => paragraph.innerText,
    rangeCount: 1,
    anchorNode: { parentElement: new Element() },
    getRangeAt: () => ({
      commonAncestorContainer: paragraph,
      getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 120, width: 120 }),
    }),
  };
  const documentListeners: Record<string, any> = {};
  const document = {
    documentElement: root,
    createElement: () => new Element(),
    createElementNS: (_namespace, name) => {
      const element = new Element();
      element.tagName = name;
      return element;
    },
    createTextNode: (text) => ({ textContent: text }),
    querySelectorAll: () => [],
    addEventListener: (name, callback) => {
      documentListeners[name] = callback;
    },
  };
  let invalidated = false;
  let changeSettings;
  const requests = [];
  const keyboardTimers = new Map<number, () => void>();
  let timer = 0;
  const chrome = {
    storage: {
      sync: { get: (defaults, callback) => callback({ ...defaults, autoTranslateSelection: true }) },
      onChanged: { addListener: (listener) => (changeSettings = listener) },
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: (message, callback) => {
        if (message.type === 'translate-selection') requests.push(message.text);
        if (invalidated) throw new Error('Extension context invalidated.');
        if (message.type === 'get-highlight-words') callback({ words: [] });
      },
    },
  };
  const window: Record<string, any> = { getSelection: () => selection };
  window.top = window;

  runInNewContext(readExtension('web-content.js'), {
    location: { hostname: 'example.com' },
    window,
    document,
    chrome,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class {
      observe() {}
    },
    requestAnimationFrame: (callback) => callback(),
    setTimeout: (callback, delay) => {
      if (delay !== 300) return callback();
      keyboardTimers.set(++timer, callback);
      return timer;
    },
    clearTimeout: (id) => keyboardTimers.delete(id),
    innerWidth: 1200,
    innerHeight: 800,
  });

  const shadow = root.children[0].shadowRoot;
  const bubble = shadow.children[1];
  return {
    bubble,
    shadow,
    requests,
    documentListeners,
    keyboardTimers,
    paragraph,
    settings: (patch) => changeSettings(patch, 'sync'),
    invalidate: () => (invalidated = true),
  };
}

test('web selection waits for the last keyboard change and cancels pending work on Escape or site restriction', () => {
  const { bubble, documentListeners, requests, settings, keyboardTimers, paragraph } = readingHarness();
  const key = { key: 'ArrowRight', shiftKey: true };
  documentListeners.keyup(key);
  paragraph.innerText = 'A selected sentence with more words.';
  documentListeners.keyup(key);
  assert.equal(requests.length, 0);
  assert.equal(keyboardTimers.size, 1);
  for (const callback of keyboardTimers.values()) callback();
  keyboardTimers.clear();
  assert.deepEqual(requests, [paragraph.innerText]);
  documentListeners.mouseup();
  assert.equal(requests.length, 1, 'duplicate selection reuses the open result');
  documentListeners.keyup(key);
  documentListeners.keydown({ key: 'Escape' });
  assert.equal(keyboardTimers.size, 0);
  assert.equal(bubble.classList.contains('open'), false);
  documentListeners.keyup(key);
  settings({ siteMode: { newValue: 'whitelist' } });
  assert.equal(keyboardTimers.size, 0);
  documentListeners.mouseup();
  assert.equal(requests.length, 1);
});

test('selection shortcut only captures an allowed lookup and rechecks site rules after changes', () => {
  const { bubble, shadow, documentListeners, requests, settings } = readingHarness();
  let prevented = 0;
  const shortcut = { key: 'T', shiftKey: true, altKey: true, preventDefault: () => prevented++ };
  settings({ autoTranslateSelection: { newValue: false } });
  documentListeners.keydown(shortcut);
  assert.equal(prevented, 1);
  assert.equal(requests.length, 1);
  assert.equal(shadow.activeElement, bubble);
  settings({ siteRules: { newValue: { blacklist: ['example.com'], whitelist: [] } } });
  assert.equal(bubble.classList.contains('open'), false);
  documentListeners.keydown(shortcut);
  assert.equal(prevented, 1);
  assert.equal(requests.length, 1);
});

test('web selection does not throw when extension context was invalidated', () => {
  const { bubble, invalidate, documentListeners } = readingHarness();
  invalidate();
  assert.doesNotThrow(() => documentListeners.mouseup());
  assert.equal(
    bubble.children.find((child) => child.classList.contains('long-status')).textContent,
    'The extension was updated. Reload this page to continue.',
  );
});

test('selected word card records a lookup without displaying its count and saves without changing known words', () => {
  class Element {
    [key: string]: any;
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.classes = new Set();
      this.classList = {
        add: (name) => this.classes.add(name),
        remove: (name) => this.classes.delete(name),
        toggle: (name, force) => (force ? this.classes.add(name) : this.classes.delete(name)),
        contains: (name) => this.classes.has(name),
      };
    }
    set className(value) {
      this._className = value;
      this.classes = new Set(value.split(/\s+/).filter(Boolean));
    }
    get className() {
      return this._className || '';
    }
    append(...children) {
      this.children.push(...children);
      for (const child of children) child.parent = this;
    }
    remove() {
      if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    }
    focus() {
      root.children[0].shadowRoot.activeElement = this;
    }
    attachShadow() {
      this.shadowRoot = new Element();
      return this.shadowRoot;
    }
    replaceChildren(...children) {
      this.textContent = '';
      this.append(...children);
    }
    prepend(child) {
      this.children.unshift(child);
      child.parent = this;
    }
    get options() {
      return this.children;
    }
    get isConnected() {
      return true;
    }
    addEventListener(name, callback) {
      this.listeners[name] = callback;
    }
    setAttribute(name, value) {
      this[name] = value;
    }
    closest(selector) {
      for (let node = this; node; node = node.parent)
        if (selector.startsWith('.') && node.classList.contains(selector.slice(1))) return node;
      return null;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
      const className = selector.split(/\s+/).at(-1).replace(/^\./, '');
      const found = [];
      const visit = (element) => {
        for (const child of element.children || []) {
          if (!(child instanceof Element)) continue;
          if (selector.startsWith('.') && child.classList.contains(className)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
    set textContent(value) {
      this._text = value;
      this.children = [];
    }
    get textContent() {
      return (this._text ?? '') + this.children.map((child) => child.textContent || '').join('');
    }
  }

  const root = new Element();
  const body = new Element();
  const paragraph = new Element();
  paragraph.nodeType = 1;
  paragraph.innerText = 'Take three minutes.';
  let selectedText = 'minutes';
  const selection = {
    toString: () => selectedText,
    rangeCount: 1,
    anchorNode: { parentElement: new Element() },
    getRangeAt: () => ({
      commonAncestorContainer: paragraph,
      getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 120, width: 60 }),
    }),
  };
  const documentListeners: Record<string, any> = {};
  const document = {
    documentElement: root,
    body,
    createElement: () => new Element(),
    createElementNS: (_namespace, name) => {
      const element = new Element();
      element.tagName = name;
      return element;
    },
    createTextNode: (text) => ({ textContent: text }),
    querySelectorAll: () => [],
    createTreeWalker: () => ({ nextNode: () => false }),
    addEventListener: (name, callback) => {
      documentListeners[name] = callback;
    },
  };
  const messages = [];
  const storageChanges = [];
  let highlightWords = [];
  let deletionCandidates = [];
  let moveFailure = false;
  let saveFailure = true;
  let onStorageChanged;
  const playedAudio = [];
  let stoppedAudio = 0;
  const chrome = {
    storage: {
      sync: {
        get: (defaults, callback) => callback({ ...defaults, uiLanguage: 'vi' }),
        set: (values) => {
          storageChanges.push(values);
          return Promise.resolve();
        },
      },
      onChanged: {
        addListener: (callback) => {
          onStorageChanged = callback;
        },
      },
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: (message, callback) => {
        messages.push(message);
        if (message.type === 'get-highlight-words') callback({ words: highlightWords });
        else if (message.type === 'reading-tools' && message.action === 'load')
          callback({
            enabled: true,
            ownerId: null,
            notes: [],
            items: [{ word: 'minutes', sourceLanguage: 'en', targetLanguage: 'vi', count: 7, saved: true }],
          });
        else if (message.type === 'reading-tools') callback?.({ result: null });
        else if (message.type === 'translate-selection')
          callback({
            translation: 'phút',
            phonetic: 'ˈmɪnɪts',
            pronunciations: {
              US: {
                phonetic: '/ˈmɪnɪt/',
                audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/minutes-us.mp3',
              },
              UK: { phonetic: 'ˈmɪnɪts', audio: 'https://ssl.gstatic.com/dictionary/static/sounds/minutes--_gb_1.mp3' },
            },
            definitions: [{ partOfSpeech: 'noun', definition: 'A period of sixty seconds.' }],
          });
        else if (message.type === 'record-word-lookup') callback({ count: 1 });
        else if (message.type === 'get-word-lookup-count') callback({ count: 1 });
        else if (message.type === 'save-word') {
          if (saveFailure) callback({ error: 'Unable to save word. Please try again.' });
          else {
            deletionCandidates = [
              { word: message.item.word, targetLanguage: message.item.targetLanguage, deck: 'Travel' },
            ];
            callback({ saved: true, pending: true });
          }
        } else if (message.type === 'move-word') callback(moveFailure ? { error: 'Move failed' } : { ok: true });
        else if (message.type === 'select-save-deck') callback({ ok: true });
        else if (message.type === 'list-save-decks')
          callback({ decks: ['My words', 'Travel', 'Work'], activeDeck: 'My words' });
        else if (message.type === 'list-word-deletion-candidates')
          callback({ ownerId: 'user-a', items: deletionCandidates });
        else if (message.type === 'stage-word-deletion') callback({ operation: {} });
      },
    },
  };
  const window: Record<string, any> = { getSelection: () => selection };
  window.top = window;

  runInNewContext(readExtension('web-content.js'), {
    location: { hostname: 'example.com' },
    window,
    document,
    chrome,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class {
      observe() {}
    },
    Audio: class {
      declare src: string;
      constructor(src) {
        this.src = src;
      }
      pause() {
        stoppedAudio++;
      }
      play() {
        playedAudio.push(this.src);
        return Promise.resolve();
      }
    },
    requestAnimationFrame: (callback) => callback(),
    setTimeout: (callback) => callback(),
    innerWidth: 1200,
    innerHeight: 800,
  });
  documentListeners.mouseup();

  const shadow = root.children[0].shadowRoot;
  const bubble = shadow.children[1];
  const trigger = shadow.children.find((child) => child.classList.contains('selection-trigger'));
  assert.equal(trigger.classList.contains('open'), true);
  assert.equal(
    messages.some((message) => message.type === 'translate-selection'),
    false,
  );
  trigger.listeners.click();
  const recordedLookups = messages.filter((message) => message.type === 'record-word-lookup').length;
  onStorageChanged({ uiLanguage: { newValue: 'en' } }, 'sync');
  assert.equal(recordedLookups, 1);
  assert.equal(bubble.querySelector('.saved-word-button').title, 'Save word');
  assert.equal(
    bubble.querySelector('.hover-translation').textContent,
    'phút',
    'dictionary data must retain its original language',
  );
  assert.equal(
    messages.filter((message) => message.type === 'record-word-lookup').length,
    recordedLookups,
    'language change must not count another lookup',
  );
  onStorageChanged({ uiLanguage: { newValue: 'vi' } }, 'sync');
  const saved = bubble.querySelector('.saved-word-button');
  assert.equal(saved.title, 'Lưu từ');
  for (const selector of ['.known-status', '.query-count', '.lookup-footer', '.pin-card']) {
    assert.equal(bubble.querySelector(selector), null, selector);
  }
  assert.equal(
    messages.some((message) => message.type === 'get-word-lookup-count'),
    false,
  );
  const tabs = bubble.querySelector('.vm-tabs').children;
  assert.deepEqual(
    tabs.map((tab) => tab.textContent),
    ['Bản dịch', 'Định nghĩa', 'Ghi chú'],
  );
  assert.match(bubble.querySelector('.word-context').textContent, /Take three minutes/);
  assert.equal(bubble.querySelector('.hover-translation').lang, 'vi');
  const panels = bubble.querySelectorAll('.vm-panel');
  assert.deepEqual(
    panels.map((panel) => panel.hidden),
    [false, true, true],
  );
  const sentence = bubble.querySelector('.context-translate');
  const before = messages.length;
  sentence.listeners.click({ isTrusted: false });
  assert.equal(messages.length, before);
  sentence.listeners.click({ isTrusted: true });
  assert.equal(messages.at(-1).type, 'translate-selection');
  assert.match(messages.at(-1).text, /Take three minutes/);
  assert.equal(sentence.hidden, true);
  const key = (index, key) => tabs[index].listeners.keydown({ key, preventDefault() {} });
  key(0, 'ArrowRight');
  assert.equal(shadow.activeElement, tabs[1]);
  assert.equal(tabs[1]['aria-controls'], panels[1].id);
  assert.equal(panels[1]['aria-labelledby'], tabs[1].id);
  assert.deepEqual(
    panels.map((panel) => panel.hidden),
    [true, false, true],
  );
  assert.equal(panels[1].querySelector('.hover-sense').textContent, 'n.A period of sixty seconds.');
  key(1, 'End');
  assert.equal(tabs[2]['aria-selected'], 'true');
  assert.equal(panels[2].querySelector('.reading-study'), null);
  tabs[2].listeners.click({ isTrusted: true });
  const notes = panels[2].querySelector('.reading-study');
  assert.ok(notes);
  assert.equal(messages.at(-1).action, 'load');
  const review = notes.shadowRoot.querySelector('.notes-tab').textContent;
  assert.match(review, /1 đã lưu · 0 cụm từ/);
  assert.doesNotMatch(review, /lượt tra|mục tra lại/);
  key(2, 'Home');
  assert.equal(panels[2].querySelector('.reading-study'), notes);
  assert.equal(shadow.activeElement, tabs[0]);
  assert.equal(tabs[0].tabIndex, 0);
  assert.equal(tabs[1].tabIndex, -1);
  assert.equal(messages.filter((message) => message.type === 'record-word-lookup').length, recordedLookups);
  const pronunciation = bubble.querySelector('.pronunciation');
  const accent = pronunciation.children[0];
  const phonetic = pronunciation.children[1];
  const speaker = pronunciation.children[2];
  assert.equal(accent.textContent, 'US');
  assert.equal(phonetic.textContent, '/ˈmɪnɪt/');
  accent.listeners.click();
  assert.equal(accent.textContent, 'UK');
  assert.equal(phonetic.textContent, '/ˈmɪnɪts/');
  assert.equal(storageChanges.at(-1).pronunciationAccent, 'UK');
  selectedText = '';
  documentListeners.mouseup({ composedPath: () => [accent, bubble, root.children[0]] });
  assert.equal(bubble.classList.contains('open'), true, 'mouse-up inside the popup should not close it');
  speaker.listeners.click();
  speaker.listeners.click();
  assert.equal(stoppedAudio, 1, 'a second press stops instead of queueing');
  assert.equal(playedAudio.length, 1);
  assert.equal(playedAudio[0], 'https://ssl.gstatic.com/dictionary/static/sounds/minutes--_gb_1.mp3');

  const deckSelect = bubble.querySelector('.word-deck-select');
  documentListeners.keyup({ key: 'ArrowRight', composedPath: () => [deckSelect, bubble, shadow, root.children[0]] });
  assert.equal(bubble.classList.contains('open'), true, 'keyboard interaction inside the card keeps it open');
  deckSelect.value = 'Travel';
  deckSelect.listeners.change();
  assert.equal(
    messages.filter((message) => message.type === 'select-save-deck').at(-1).deck,
    'Travel',
    'an unsaved word changes the default destination',
  );
  assert.equal(
    messages.some((message) => message.type === 'move-word'),
    false,
    'choosing the destination of an unsaved word must not move an existing word',
  );
  saved.listeners.click();
  assert.equal(saved.disabled, false, 'a failed save remains available for retry');
  assert.match(bubble.querySelector('.word-save-status').textContent, /Vui lòng thử lại/);
  saveFailure = false;
  saved.listeners.click();
  assert.equal(bubble.querySelector('.word-save-status').textContent, 'Đã lưu trên thiết bị');
  assert.equal(messages.filter((message) => message.type === 'save-word').at(-1).item.context, 'Take three minutes.');
  assert.equal(messages.filter((message) => message.type === 'save-word').at(-1).item.deck, 'Travel');
  assert.equal(saved.title, 'Xóa từ');
  assert.equal(
    storageChanges.some((change) => 'knownWords' in change),
    false,
  );
  assert.equal(deckSelect.value, 'Travel', 'saved word displays its actual deck');
  onStorageChanged({ activeDeck: { newValue: 'My words' } }, 'sync');
  assert.equal(deckSelect.value, 'Travel', "changing default deck must not replace the saved word's deck");
  const noun = {
    id: '00000000-0000-4000-8000-000000000001',
    revision: '00000000-0000-4000-8000-000000000011',
    word: 'minutes',
    lemma: 'minute',
    partOfSpeech: 'noun',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  const verb = {
    id: '00000000-0000-4000-8000-000000000002',
    revision: '00000000-0000-4000-8000-000000000012',
    word: 'minutes',
    lemma: 'minute',
    partOfSpeech: 'verb',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  deletionCandidates = [noun, verb];
  highlightWords = ['minutes'];
  deckSelect.value = 'Travel';
  deckSelect.listeners.change();
  assert.equal(
    messages.filter((message) => message.type === 'move-word').length,
    0,
    'ambiguous words require a choice before moving',
  );
  let movePicker = bubble.querySelector('.word-move-picker');
  assert.ok(movePicker);
  movePicker.children[2].listeners.click();
  const moveRequest = messages.filter((message) => message.type === 'move-word').at(-1);
  assert.equal(moveRequest.id, verb.id);
  assert.equal(moveRequest.expectedOwnerId, 'user-a');
  assert.equal(moveRequest.deck, 'Travel');
  assert.equal(deckSelect.disabled, false);
  moveFailure = true;
  deletionCandidates = [noun];
  deckSelect.value = 'Work';
  deckSelect.listeners.change();
  assert.equal(deckSelect.value, 'Travel', 'failed move restores the previous destination');
  assert.equal(bubble.querySelector('.word-move-status').textContent, 'Move failed');
  moveFailure = false;
  deletionCandidates = [noun, verb];
  deckSelect.value = 'Work';
  deckSelect.listeners.change();
  assert.ok(bubble.querySelector('.word-move-picker'));
  saved.listeners.click();
  assert.equal(bubble.querySelector('.word-move-picker'), null, 'opening the delete picker cancels the pending move');
  assert.ok(bubble.querySelector('.word-delete-picker'));
  assert.equal(deckSelect.disabled, false);
  onStorageChanged({ session: { newValue: { userId: 'user-b' } } }, 'local');
  assert.equal(bubble.querySelector('.word-move-picker'), null, 'account change clears pending move choices');
  assert.equal(deckSelect.disabled, false);
  saved.listeners.click();
  assert.equal(
    messages.filter((message) => message.type === 'stage-word-deletion').length,
    0,
    'ambiguous words require explicit selection',
  );
  let picker = bubble.querySelector('.word-delete-picker');
  assert.ok(picker);
  onStorageChanged({ session: { newValue: { userId: 'user-b' } } }, 'local');
  assert.equal(bubble.querySelector('.word-delete-picker'), null, "account change clears the old owner's choices");
  saved.listeners.click();
  picker = bubble.querySelector('.word-delete-picker');
  assert.match(picker.children[2].textContent, /verb/);
  picker.children[2].listeners.click();
  const firstDeletion = messages.filter((message) => message.type === 'stage-word-deletion').at(-1);
  assert.equal(firstDeletion.id, verb.id);
  assert.equal(firstDeletion.revision, verb.revision);
  assert.equal(firstDeletion.expectedOwnerId, 'user-a');
  assert.equal(saved.title, 'Xóa từ', 'remaining homonym stays highlighted');
  deletionCandidates = [noun];
  highlightWords = [];
  saved.listeners.click();
  assert.equal(messages.filter((message) => message.type === 'stage-word-deletion').at(-1).id, noun.id);
  assert.equal(saved.title, 'Lưu từ');

  selectedText = 'a '.repeat(1000).trimEnd() + '!';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  assert.equal(trigger.classList.contains('open'), true, '2,000-character selection has a translation trigger');
  trigger.listeners.click();
  assert.equal(messages.filter((message) => message.type === 'translate-selection').at(-1).text, selectedText);
  const count = messages.filter((message) => message.type === 'translate-selection').length;
  selectedText += '!';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  assert.equal(
    messages.filter((message) => message.type === 'translate-selection').length,
    count,
    'over-limit selections are ignored',
  );
  const limit = shadow.children.find((child) => child.classList.contains('selection-limit'));
  assert.match(limit.textContent, /2\.000/, 'over-limit selection explains the limit in the active UI language');
  selectedText = 'minutes';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  documentListeners.keydown({ key: 'Escape', defaultPrevented: true });
  assert.equal(bubble.classList.contains('open'), true, 'the page can consume Escape');
  let consumed = false;
  documentListeners.keydown({
    key: 'Escape',
    preventDefault() {
      consumed = true;
    },
  });
  assert.equal(consumed, true, 'closing the card must not also exit a YouTube lesson');
  assert.equal(bubble.classList.contains('open'), false, 'unhandled Escape closes the card');
});

test('manual selection mode shows a VocaMori button before opening the lookup card', async () => {
  class Element {
    [key: string]: any;
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.dataset = {};
      this.classes = new Set();
      this.classList = {
        add: (name) => this.classes.add(name),
        remove: (name) => this.classes.delete(name),
        toggle: (name, force) => (force ? this.classes.add(name) : this.classes.delete(name)),
        contains: (name) => this.classes.has(name),
      };
    }
    set className(value) {
      this._className = value;
      this.classes = new Set(value.split(/\s+/).filter(Boolean));
    }
    get className() {
      return this._className || '';
    }
    append(...children) {
      this.children.push(...children);
      for (const child of children) child.parent = this;
    }
    get isConnected() {
      return true;
    }
    get childNodes() {
      return this.children;
    }
    prepend(child) {
      this.children.unshift(child);
    }
    focus() {
      root.children[0].shadowRoot.activeElement = this;
    }
    attachShadow() {
      this.shadowRoot = new Element();
      return this.shadowRoot;
    }
    replaceChildren(...children) {
      this.children = [];
      this.append(...children);
    }
    addEventListener(name, callback) {
      this.listeners[name] = callback;
    }
    setAttribute(name, value) {
      this[name] = value;
    }
    closest() {
      return null;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
      const className = selector.split(/\s+/).at(-1).replace(/^\./, '');
      const found = [];
      const visit = (element) => {
        for (const child of element.children || []) {
          if (!(child instanceof Element)) continue;
          if (child.classList?.contains(className)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
    set textContent(value) {
      this._text = value;
      this.children = [];
    }
    get textContent() {
      return this._text ?? this.children.map((child) => child.textContent || '').join('');
    }
  }

  const root = new Element();
  const paragraph = new Element();
  paragraph.nodeType = 1;
  paragraph.innerText = 'A subtle difference.';
  let selectedText = 'subtle';
  const selection = {
    toString: () => selectedText,
    rangeCount: 1,
    anchorNode: { parentElement: new Element() },
    getRangeAt: () => ({
      commonAncestorContainer: paragraph,
      getBoundingClientRect: () => ({ left: 100, top: 100, right: 150, bottom: 120, width: 50 }),
    }),
  };
  const documentListeners: Record<string, any> = {};
  const player = new Element();
  player.contains = (node) => node === player;
  const document = {
    fullscreenElement: null as Element | null,
    getElementById: (id) => (id === 'vocamori-extension-root' ? { closest: () => player } : null),
    documentElement: root,
    body: paragraph,
    createRange: () => ({
      commonAncestorContainer: paragraph,
      text: '',
      selectNodeContents(node) {
        this.text = node.textContent;
      },
      toString() {
        return this.text;
      },
    }),
    createElement: (name) => {
      const element = new Element();
      element.tagName = name;
      return element;
    },
    createElementNS: (_namespace, name) => {
      const element = new Element();
      element.tagName = name;
      return element;
    },
    createTextNode: (text) => ({ textContent: text }),
    querySelectorAll: () => [],
    createTreeWalker: () => ({ nextNode: () => false }),
    addEventListener: (name, callback) => {
      documentListeners[name] = callback;
    },
  };
  const messages = [];
  let receiveMessage;
  const chrome = {
    storage: {
      sync: { get: (defaults, callback) => callback({ ...defaults, autoTranslateSelection: false }) },
      onChanged: { addListener: () => {} },
    },
    runtime: {
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: { addListener: (listener) => (receiveMessage = listener) },
      sendMessage: (message, callback) => {
        messages.push(message);
        if (message.type === 'get-highlight-words') callback({ words: [] });
        else if (message.type === 'reading-tools') callback?.({ result: null });
        else if (message.type === 'translate-selection')
          callback({
            translation: 'tinh tế',
            analysis: { keyTerms: [{ word: 'subtle', role: 'Adjective' }], grammarPatterns: [] },
            comparisons: message.compare ? [{ translation: 'alternative', engine: 'google' }] : [],
            definitions: [{ partOfSpeech: 'adjective', definition: 'Not obvious or easy to notice.' }],
          });
        else if (message.type === 'record-word-lookup') callback({ count: 1 });
        else if (message.type === 'get-word-lookup-count') callback({ count: 1 });
        else if (message.type === 'save-selection-sentence') callback({ saved: true, pending: true });
      },
    },
  };
  const windowListeners: Record<string, any> = {};
  const window: Record<string, any> = {
    getSelection: () => selection,
    addEventListener: (name, callback) => {
      windowListeners[name] = callback;
    },
  };
  window.top = window;

  let clipboardFailure = false;
  const copied = [];
  const navigator = {
    clipboard: {
      writeText: async (value) => {
        if (clipboardFailure) throw new Error('denied');
        copied.push(value);
      },
    },
  };
  let deferSelection = false;
  let timerId = 0;
  const deferredSelections = new Map<number, () => void>();
  runInNewContext(readExtension('web-content.js'), {
    location: { hostname: 'example.com' },
    window,
    document,
    chrome,
    navigator,
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class {
      observe() {}
    },
    requestAnimationFrame: (callback) => callback(),
    setTimeout: (callback, delay) => {
      if (!deferSelection || delay !== 0) return callback();
      deferredSelections.set(++timerId, callback);
      return timerId;
    },
    clearTimeout: (id) => deferredSelections.delete(id),
    innerWidth: 1200,
    innerHeight: 800,
  });

  const host = root.children[0];
  const shadow = host.shadowRoot;
  const bubble = shadow.children[1];
  assert.equal(messages.filter((message) => message.type === 'sync-pending-sentences').length, 1);
  windowListeners.online();
  assert.equal(messages.filter((message) => message.type === 'sync-pending-sentences').length, 2);
  documentListeners.mouseup({ clientX: 100, clientY: 110, composedPath: () => [paragraph] });
  const trigger = shadow.children.find((child) => child.classList.contains('selection-trigger'));
  assert.ok(trigger, 'manual mode should provide the VocaMori selection button');
  assert.equal(trigger.style.left, '82px', 'reverse selection centers the icon above the pointer');
  assert.equal(trigger.style.top, '74px', 'the button ends at the release point');
  documentListeners.mouseup({ clientX: 0, clientY: 799, composedPath: () => [paragraph] });
  assert.equal(trigger.style.left, '8px');
  assert.equal(trigger.style.top, '756px', 'the entire button stays in the viewport');
  documentListeners.mouseup({ clientX: 100, clientY: 10, composedPath: () => [paragraph] });
  assert.equal(trigger.style.left, '100px', 'near the top, show the icon beside the pointer');
  assert.equal(trigger.style.top, '8px');
  documentListeners.mouseup({ clientX: 1199, clientY: 10, composedPath: () => [paragraph] });
  assert.equal(trigger.style.left, '1156px', 'near the top right, use the left side');
  documentListeners.keyup({ key: 'ArrowRight', shiftKey: true });
  assert.equal(trigger.style.left, '156px', 'keyboard selection uses the text bounds');
  assert.equal(trigger.style.top, '58px');
  assert.equal(trigger.children[0].tagName, 'img', 'selection action uses the VocaMori brand icon');
  assert.equal(trigger.children[0].src, 'chrome-extension://test/vocamori-app-icon.png');
  assert.equal(trigger.classList.contains('open'), true);
  assert.equal(bubble.classList.contains('open'), false, 'selecting text alone should not open its lookup card');
  assert.equal(
    messages.some((message) => message.type === 'translate-selection'),
    false,
  );

  trigger.listeners.click();
  assert.equal(bubble.classList.contains('open'), true);
  assert.equal(
    messages.some((message) => message.type === 'translate-selection' && message.text === 'subtle'),
    true,
  );
  assert.equal(bubble.querySelectorAll('.vm-panel')[1].hidden, true);
  assert.ok(bubble.querySelector('.word-save-group').querySelector('.word-deck-select'));
  assert.ok(bubble.querySelector('.word-save-group').querySelector('.saved-word-button'));
  bubble.querySelector('.vm-tabs').children[1].listeners.click({});
  assert.equal(bubble.querySelector('.hover-sense').textContent, 'adj.Not obvious or easy to notice.');
  bubble.querySelector('.vm-tabs').children[0].listeners.click({});
  bubble.getBoundingClientRect = () => ({ left: 940, top: 580, width: 380, height: 300 });
  // A dragged card stays at its current position, clamped to the resized viewport.
  bubble.listeners.pointerdown({
    button: 0,
    pointerId: 1,
    clientX: 950,
    clientY: 600,
    target: { closest: (selector) => selector.includes('.hover-header') },
    preventDefault() {},
  });
  bubble.listeners.pointermove({ pointerId: 1, clientX: 951, clientY: 600, preventDefault() {} });
  bubble.listeners.pointerup({ pointerId: 1 });
  windowListeners.resize();
  assert.equal(bubble.style.left, '808px', 'resize keeps the card inside the right margin');
  assert.equal(bubble.style.top, '488px', 'resize keeps the card inside the bottom margin');
  const mark = {
    textContent: 'subtle',
    parentElement: paragraph,
    getBoundingClientRect: () => ({ left: 100, top: 100, bottom: 120 }),
    closest: () => mark,
  };
  documentListeners.pointerover({ target: mark });
  const hoverCard = shadow.children[2];
  assert.equal(hoverCard.classList.contains('open'), false, 'hover yields to explicit selection');
  documentListeners.mousedown({ composedPath: () => [paragraph, document] });
  documentListeners.pointerover({ target: mark });
  assert.equal(hoverCard.querySelector('.hover-word').textContent, bubble.querySelector('.hover-word').textContent);
  assert.equal(hoverCard.querySelector('.hover-sense'), null);
  assert.equal(hoverCard.querySelector('.vm-tabs'), null);
  assert.match(hoverCard.querySelector('.word-peek').textContent, /tinh tế/);
  const expand = hoverCard.querySelector('.word-detail-button');
  expand.focus();
  assert.equal(hoverCard.querySelector('.word-deck-select'), null, 'Tab skips unloaded deck controls in compact hover');
  expand.listeners.click();
  assert.equal(shadow.activeElement, hoverCard.querySelector('.word-back'));
  assert.equal(hoverCard.querySelector('.vm-tabs').children.length, 3);
  assert.equal(hoverCard.classList.contains('word-detail-open'), true);
  assert.equal(hoverCard.querySelector('.hover-sense').textContent, 'adj.Not obvious or easy to notice.');
  documentListeners.scroll({ composedPath: () => [hoverCard, shadow, host] });
  assert.equal(hoverCard.classList.contains('open'), true, 'scrolling definitions inside the card keeps it open');
  hoverCard.listeners.pointerleave();
  assert.equal(hoverCard.classList.contains('open'), true, 'detail view stays open after pointer leaves hover card');
  hoverCard.querySelector('.word-back').listeners.click();
  assert.equal(shadow.activeElement, hoverCard.querySelector('.word-detail-button'));
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();

  const definitionTab = bubble.querySelector('.vm-tabs').children[1];
  definitionTab.listeners.click({});
  selectedText = '';
  documentListeners.mouseup({ composedPath: () => [definitionTab, bubble, shadow, host] });
  assert.equal(bubble.classList.contains('open'), true, 'interacting inside the card should keep it open');

  documentListeners.mousedown({ composedPath: () => [paragraph, document] });
  assert.equal(bubble.classList.contains('open'), false, 'clicking outside should close the card');

  deferSelection = true;
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  assert.equal(deferredSelections.size, 1);
  document.fullscreenElement = player;
  documentListeners.fullscreenchange();
  assert.equal(player.children.at(-1), host);
  receiveMessage(
    {
      type: 'open-word-card',
      word: 'subtle',
      context: 'A subtle difference.',
      rect: { left: 100, top: 100, bottom: 120, width: 50 },
    },
    {},
    () => {},
  );
  for (const checkSelection of deferredSelections.values()) checkSelection();
  deferSelection = false;
  assert.equal(bubble.classList.contains('open'), true, 'a queued page selection must not dismiss the caption lookup');
  assert.equal(bubble.querySelector('.hover-word').textContent, 'subtle');
  document.fullscreenElement = null;
  documentListeners.fullscreenchange();
  assert.equal(root.children.at(-1), host);
  assert.equal(bubble.classList.contains('open'), true);

  selectedText = 'subtle';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  bubble.querySelector('.close').listeners.click();
  assert.equal(bubble.classList.contains('open'), false, 'the close button should close the card');

  selectedText = 'put off';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  assert.equal(bubble.classList.contains('phrase-card'), true);
  assert.equal(bubble.querySelector('.sentence-save'), null);
  assert.ok(bubble.querySelector('.phrase-kind'));
  bubble.querySelector('.saved-word-button').listeners.click();
  assert.equal(messages.at(-1).type, 'save-word');
  assert.equal(messages.at(-1).item.word, 'put off');
  assert.equal(messages.at(-1).item.partOfSpeech, 'phrase');
  bubble.querySelector('.vm-tabs').children[1].listeners.click({});
  assert.equal(bubble.querySelectorAll('.vm-panel')[1].hidden, false);
  selectedText = 'A subtle difference matters.';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  assert.equal(bubble.classList.contains('long'), true, 'a full sentence opens the passage card');
  assert.equal(bubble.querySelector('.pin-card'), null);
  const tabs = bubble.querySelector('.vm-tabs').children;
  assert.deepEqual(
    tabs.map((tab) => tab.textContent),
    ['Translation', 'Vocabulary', 'Grammar'],
  );
  tabs[2].listeners.click({});
  assert.match(bubble.querySelector('.passage-grammar').textContent, /No grammar notes/);
  tabs[1].listeners.click({});
  const term = bubble.querySelector('.term-chip');
  assert.match(term.textContent, /subtleAdjective/);
  term.listeners.click();
  assert.equal(bubble.querySelector('.hover-word').textContent, 'subtle');
  documentListeners.keydown({ key: 'Escape', preventDefault() {} });
  assert.equal(bubble.querySelector('.passage-vocabulary').hidden, false);
  assert.equal(shadow.activeElement, term);
  tabs[0].listeners.click({});
  const compare = bubble.querySelector('.comparison').children[0];
  assert.equal(compare['aria-expanded'], 'false');
  compare.listeners.click();
  assert.equal(compare['aria-expanded'], 'true');
  compare.listeners.click();
  assert.equal(compare['aria-expanded'], 'false');
  assert.equal(messages.filter((message) => message.compare).length, 1);
  const translate = bubble.querySelector('.long-tool');
  assert.equal(translate['aria-label'], 'Translate selected text');
  assert.match(translate.innerHTML, /<svg/, 'translation tool has its own SVG icon');
  const saveSentence = bubble.querySelector('.sentence-save');
  assert.ok(saveSentence, 'a successful sentence translation offers Save sentence');
  saveSentence.onclick();
  const saveRequest = messages.at(-1);
  assert.equal(saveRequest.type, 'save-selection-sentence');
  assert.equal(saveRequest.sourceText, 'A subtle difference matters.');
  assert.equal(saveRequest.translatedText, 'tinh tế');
  assert.equal(
    saveSentence.getAttribute ? saveSentence.getAttribute('aria-pressed') : saveSentence['aria-pressed'],
    'true',
  );
  assert.equal(bubble.querySelector('.long-status')?.textContent, 'Will sync after sign in or when online.');
  const copy = bubble.querySelectorAll('.long-tool').find((button) => button['aria-label'] === 'Copy translation');
  copy.listeners.click();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(copied, ['tinh tế']);
  assert.equal(bubble.querySelector('.long-status')?.textContent, 'Translation copied.');
  clipboardFailure = true;
  copy.listeners.click();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(bubble.querySelector('.long-status')?.textContent, 'Copy failed. Check clipboard permissions.');
  navigator.clipboard = undefined;
  copy.listeners.click();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(bubble.querySelector('.long-status')?.textContent, 'Copy failed. Check clipboard permissions.');
  translate.listeners.click();
  assert.equal(bubble.querySelector('.long-status')?.textContent, '');
  assert.equal(bubble.querySelectorAll('.long-status').length, 1);

  documentListeners.scroll({ composedPath: () => [bubble, shadow, host] });
  assert.equal(bubble.classList.contains('open'), true, 'scrolling inside the passage keeps it open');
  documentListeners.scroll({ composedPath: () => [document] });
  assert.equal(bubble.classList.contains('open'), false, 'scrolling the page closes the passage');

  selectedText = 'This longer sentence keeps every selected sentence on the same translation card style.';
  documentListeners.mouseup({ composedPath: () => [paragraph] });
  trigger.listeners.click();
  assert.equal(bubble.classList.contains('long'), true, 'long sentences keep using the same sentence card');
  assert.ok(bubble.querySelector('.long-translation'));
  receiveMessage({ type: 'reading-account-changed' }, {}, () => {});
  assert.equal(bubble.classList.contains('open'), false);
  assert.equal(bubble.children.length, 0, 'session change removes previous article data from the shared DOM');
  assert.equal(hoverCard.children.length, 0, 'session change removes cached translations');
});

test('worker signals owner transitions to web readers without sending session data', () => {
  const listeners = [];
  const changed = (changes, area) => listeners.forEach((listener) => listener(changes, area));
  const sent = [];
  const chrome = {
    runtime: { onMessage: { addListener() {} } },
    storage: {
      local: { get: async () => ({}) },
      onChanged: {
        addListener(listener) {
          listeners.push(listener);
        },
      },
    },
    tabs: { query: (_, callback) => callback([{ id: 1 }]), sendMessage: (_, message) => sent.push(message) },
  };
  runInNewContext(readExtension('background.js'), { chrome, URL });
  const first = { userId: 'one', accessToken: 'old' };
  const next = { userId: 'two', accessToken: 'new' };
  changed({ session: { newValue: first } }, 'local');
  changed({ session: { oldValue: first, newValue: { ...first, accessToken: 'renewed' } } }, 'local');
  changed({ session: { oldValue: first, newValue: next } }, 'sync');
  changed({ session: { oldValue: first, newValue: next } }, 'local');
  changed({ session: { oldValue: next } }, 'local');
  assert.deepEqual(
    JSON.parse(JSON.stringify(sent)),
    Array.from({ length: 3 }, () => ({ type: 'reading-account-changed' })),
  );
});

test('background translates only valid YouTube caption requests', async () => {
  let onMessage;
  let fetches = 0;
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    fetch: async () => {
      fetches++;
      return { ok: true, json: async () => ({ translation: 'Xin chào' }) };
    },
  });

  const send = (message, url = 'https://www.youtube.com/watch?v=123') =>
    new Promise<any>((resolve) => {
      onMessage(message, { tab: { url } }, resolve);
    });
  const message = { type: 'translate-caption', source: 'Hello', sourceLanguage: 'en', language: 'vi' };
  assert.equal((await send(message)).translation, 'Xin chào');
  assert.equal((await send(message)).translation, 'Xin chào');
  assert.equal(fetches, 1);
  assert.equal((await send(message, 'https://example.com/')).error, 'Unsupported page');
  assert.equal((await send({ ...message, language: 'invalid' })).error, 'Invalid caption or language');
});

test('translation requests include a timeout signal when AbortController is available', async () => {
  let onMessage;
  let signal;
  class Controller {
    declare signal: { aborted: boolean };
    constructor() {
      this.signal = { aborted: false };
    }
    abort() {
      this.signal.aborted = true;
    }
  }
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    AbortController: Controller,
    setTimeout,
    clearTimeout,
    Date,
    fetch: async (_url, options) => {
      signal = options.signal;
      return { ok: true, json: async () => ({ translation: 'Xin chào' }) };
    },
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-caption', source: 'Timeout check', sourceLanguage: 'en', language: 'vi' },
      { tab: { url: 'https://www.youtube.com/watch?v=123' } },
      resolve,
    ),
  );
  assert.equal(response.translation, 'Xin chào');
  assert.equal(typeof signal, 'object');
  assert.equal(signal.aborted, false);
});

test('SiliconFlow translations use the saved model and caption cache distinguishes model changes', async () => {
  let onMessage;
  let model = 'vendor/first';
  const requests = [];
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
      storage: {
        sync: { get: async () => ({ siliconflowModel: model }) },
        local: { get: async () => ({}) },
      },
    },
    URL,
    TextEncoder,
    Date,
    fetch: async (_url, options) => {
      requests.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ translation: `Result ${requests.length}` }) };
    },
  });
  const send = (message) =>
    new Promise<any>((resolve) => onMessage(message, { tab: { url: 'https://www.youtube.com/watch?v=123' } }, resolve));
  const caption = {
    type: 'translate-caption',
    source: 'Hello again',
    sourceLanguage: 'en',
    language: 'vi',
    engine: 'siliconflow',
  };
  assert.equal((await send(caption)).translation, 'Result 1');
  assert.equal((await send(caption)).translation, 'Result 1');
  model = 'vendor/second';
  assert.equal((await send(caption)).translation, 'Result 2');
  assert.deepEqual(
    requests.map((request) => request.model),
    ['vendor/first', 'vendor/second'],
  );
  await send({
    type: 'translate-selection',
    text: 'A whole sentence',
    sourceLanguage: 'en',
    language: 'vi',
    engine: 'siliconflow',
    model: 'explicit/model',
  });
  assert.equal(requests[2].model, 'explicit/model');
});

test('selection translation accepts 2,000 characters and rejects 2,001', async () => {
  let onMessage;
  let submitted;
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    fetch: async (_url, options) => {
      submitted = JSON.parse(options.body).text;
      return { ok: true, json: async () => ({ translation: 'Bản dịch' }) };
    },
  });
  const send = (text) =>
    new Promise<any>((resolve) =>
      onMessage(
        { type: 'translate-selection', text, sourceLanguage: 'en', language: 'vi' },
        { tab: { url: 'https://example.com/' } },
        resolve,
      ),
    );
  const longText = 'a '.repeat(1000).trimEnd() + '!';
  assert.equal(longText.length, 2000);
  assert.equal((await send(longText)).translation, 'Bản dịch');
  assert.equal(submitted, longText);
  assert.match((await send(longText + '!')).error, /2,000/);
});

test('direct MyMemory fallback translates the entire long selection', async () => {
  let onMessage;
  const chunks = [];
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    TypeError,
    fetch: async (url) => {
      if (String(url).includes('/api/translate')) throw new TypeError('Failed to fetch');
      const chunk = new URL(url).searchParams.get('q');
      chunks.push(chunk);
      return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: chunk } }) };
    },
  });
  const text = '界'.repeat(700);
  const result = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-selection', text, sourceLanguage: 'ja', language: 'vi', engine: 'mymemory' },
      { tab: { url: 'https://example.com/' } },
      resolve,
    ),
  );
  assert.equal(chunks.join(''), text);
  assert.ok(chunks.every((chunk) => new TextEncoder().encode(chunk).length <= 460));
  assert.equal(result.translation.replaceAll(' ', ''), text);
});

test('selection explains when the configured VocaMori API cannot be reached', async () => {
  let onMessage;
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    TypeError,
    fetch: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-selection', text: 'A selected sentence', sourceLanguage: 'en', language: 'vi' },
      { tab: { url: 'https://example.com/' } },
      resolve,
    ),
  );
  assert.match(response.error, /localhost:3000/);
  assert.match(response.error, /bun run dev:web/);
});

test('translation request allows time for both providers before aborting', async () => {
  let onMessage;
  const delays = [];
  class Controller {
    declare signal: object;
    constructor() {
      this.signal = {};
    }
    abort() {}
  }
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    AbortController: Controller,
    setTimeout: (_callback, delay) => {
      delays.push(delay);
      return 1;
    },
    clearTimeout: () => {},
    fetch: async () => ({ ok: true, json: async () => ({ translation: 'Bản dịch' }) }),
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-selection', text: 'A selected sentence', sourceLanguage: 'en', language: 'vi' },
      { tab: { url: 'https://example.com/' } },
      resolve,
    ),
  );
  assert.equal(response.translation, 'Bản dịch');
  assert.ok(
    delays.some((delay) => delay >= 17000),
    `translation timeout was ${delays.join(', ')} ms`,
  );
});

test('caption word opens the shared web card only for a valid YouTube tab', async () => {
  let onMessage;
  const relayed = [];
  const chrome = {
    runtime: {
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    tabs: {
      sendMessage: (tabId, message, callback) => {
        relayed.push({ tabId, message });
        callback({ ok: true });
      },
    },
  };
  runInNewContext(readExtension('background.js'), { chrome, URL, TextEncoder });
  const send = (message, url) => new Promise<any>((resolve) => onMessage(message, { tab: { id: 9, url } }, resolve));
  const message = {
    type: 'open-caption-word',
    word: 'subtle',
    context: 'A subtle difference.',
    rect: { left: 20, top: 40, bottom: 60, width: 50 },
  };
  assert.equal((await send(message, 'https://www.youtube.com/watch?v=1')).ok, true);
  assert.equal(relayed.length, 1);
  assert.equal(relayed[0].message.type, 'open-word-card');
  assert.equal(relayed[0].message.context, 'A subtle difference.');
  assert.equal((await send(message, 'https://example.com/')).error, 'Invalid caption word');
  assert.equal(relayed.length, 1);
});

test('web lookup keeps available US and UK pronunciation variants', async () => {
  let onMessage;
  runInNewContext(readExtension('background.js'), {
    AbortSignal,
    AbortController,
    setTimeout,
    clearTimeout,
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    fetch: async (url) =>
      String(url).endsWith('/api/dictionary')
        ? {
            ok: true,
            json: async () => ({
              entry: {
                phonetic: '/ˈmɪnɪts/',
                phonetics: [
                  { text: '/ˈmɪnɪt/', audio: 'https://localhost:3000/api/dictionary/audio/us/minutes.mp3' },
                  { text: '/ˈmɪnɪts/', audio: 'https://localhost:3000/api/dictionary/audio/gb/minutes.mp3' },
                ],
                meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'A period of sixty seconds.' }] }],
              },
            }),
          }
        : { ok: true, json: async () => ({ translation: 'phút' }) },
  });

  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-selection', text: 'minutes', sourceLanguage: 'en', language: 'vi' },
      { tab: { url: 'https://example.com/' } },
      resolve,
    ),
  );
  assert.equal(response.phonetic, 'ˈmɪnɪts');
  assert.equal(response.pronunciations.US.phonetic, 'ˈmɪnɪt');
  assert.equal(response.pronunciations.UK.phonetic, 'ˈmɪnɪts');
  assert.equal(response.translation, 'phút');
});

test('vocabulary panel translates saved phrases without dictionary lookup', async () => {
  let onMessage;
  const requests = [];
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        getURL: (path) => `chrome-extension://test/${path}`,
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    fetch: async (url) => {
      requests.push(String(url));
      return { ok: true, json: async () => ({ translation: 'một chút' }) };
    },
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'lookup-word', word: 'a little', sourceLanguage: 'en', language: 'vi' },
      { url: 'chrome-extension://test/vocabulary.html' },
      resolve,
    ),
  );
  assert.equal(response.translation, 'một chút');
  assert.equal(
    requests.some((url) => url.endsWith('/api/dictionary')),
    false,
  );
});

test('background falls back when the primary provider rate limits', async () => {
  let onMessage;
  const requests = [];
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    fetch: async (url) => {
      requests.push(String(url));
      return { ok: true, json: async () => ({ translation: 'Xin chào', engine: 'mymemory', fallback: true }) };
    },
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-caption', source: 'Hello', sourceLanguage: 'en', language: 'vi' },
      { tab: { url: 'https://www.youtube.com/watch?v=123' } },
      resolve,
    ),
  );
  assert.equal(response.translation, 'Xin chào');
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/api\/translate$/);
});

test('direct fallback attributes Google results when the server-only Microsoft engine is selected', async () => {
  let onMessage;
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    TypeError,
    fetch: async (url) => {
      if (String(url).includes('/api/translate')) throw new TypeError('Failed to fetch');
      assert.equal(new URL(url).hostname, 'translate.googleapis.com');
      return { ok: true, json: async () => [[['xin chào']]] };
    },
  });
  const result = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-selection', text: 'hello', sourceLanguage: 'en', language: 'vi', engine: 'microsoft' },
      { tab: { url: 'https://example.com/' } },
      resolve,
    ),
  );
  assert.equal(result.translation, 'xin chào');
  assert.equal(result.engine, 'google');
  assert.equal(result.fallback, true);
});

test('background tries the selected free engine first', async () => {
  let onMessage;
  const requests = [];
  runInNewContext(readExtension('background.js'), {
    chrome: {
      runtime: {
        onMessage: {
          addListener: (callback) => {
            onMessage = callback;
          },
        },
      },
    },
    URL,
    TextEncoder,
    fetch: async (url) => {
      requests.push(String(url));
      return { ok: true, json: async () => ({ translation: 'Xin chào từ MyMemory', engine: 'mymemory' }) };
    },
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      { type: 'translate-caption', source: 'Hello', sourceLanguage: 'en', language: 'vi', engine: 'mymemory' },
      { tab: { url: 'https://www.youtube.com/watch?v=123' } },
      resolve,
    ),
  );
  assert.equal(response.translation, 'Xin chào từ MyMemory');
  assert.equal(requests.length, 1);
  assert.match(requests[0], /\/api\/translate$/);
});

test('web vocabulary can be removed by heart and lookup counts are per word', async () => {
  let onMessage;
  let now = Date.now();
  class TestDate extends Date {
    static now() {
      return now;
    }
  }
  const storage: Record<string, any> = { savedWords: [], wordLookupCounts: {} };
  const chrome = {
    runtime: {
      id: 'test',
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: {
      local: {
        get: async (query) =>
          typeof query === 'string'
            ? { [query]: storage[query] }
            : Array.isArray(query)
              ? Object.fromEntries(query.map((key) => [key, storage[key]]))
              : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback])),
        set: async (values) => Object.assign(storage, values),
      },
    },
    tabs: { query: (_query, callback) => callback([]) },
  };
  runInNewContext(readExtension('background.js'), {
    chrome,
    URL,
    TextEncoder,
    Date: TestDate,
    crypto: require('node:crypto').webcrypto,
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  const send = (
    message,
    sender: { id?: string; frameId?: number; url: string; tab?: { id: number; url: string } } = {
      id: 'test',
      frameId: 0,
      url: 'https://example.com/',
      tab: { id: 1, url: 'https://example.com/' },
    },
  ) =>
    new Promise<any>((resolve) => {
      const keepAlive = onMessage(message, sender, resolve);
      if (keepAlive !== true) resolve(undefined);
    });

  await send({ type: 'save-word', item: { word: 'minutes', context: 'Take three minutes.' } });
  assert.equal(storage.savedWords.length, 1);
  assert.equal((await send({ type: 'record-word-lookup', word: 'minutes' })).count, 1);
  assert.equal((await send({ type: 'record-word-lookup', word: 'MINUTES' })).count, 2);
  const candidates = await send({ type: 'list-word-deletion-candidates', word: 'minutes', targetLanguage: 'vi' });
  assert.equal(candidates.items.length, 1);
  assert.ok(
    (await send({ type: 'stage-word-deletion', ...candidates.items[0], expectedOwnerId: candidates.ownerId }))
      .operation,
  );
  assert.equal(storage.savedWords.length, 1);
  now += 5001;
  await send({ type: 'auth-state' }, { url: 'chrome-extension://test/popup.html' });
  for (let i = 0; i < 30 && storage.savedWords.length; i++) await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(storage.savedWords.length, 0);
  await send({
    type: 'save-word',
    item: { word: 'run', sourceLanguage: 'en', targetLanguage: 'vi', translation: 'chạy', context: 'I run.' },
  });
  const base = {
    type: 'list-word-deletion-candidates',
    word: 'ran',
    lemma: 'run',
    sourceLanguage: 'en',
    targetLanguage: 'vi',
  };
  assert.equal((await send(base)).items[0]?.word, 'run');
  assert.equal((await send({ ...base, sourceLanguage: 'fr' })).items.length, 0);
  assert.equal((await send({ ...base, targetLanguage: 'ko' })).items.length, 0);
});

test("web vocabulary heart removes the signed-in user's cloud word", async () => {
  let onMessage;
  let now = Date.now();
  class TestDate extends Date {
    static now() {
      return now;
    }
  }
  const wordId = '123e4567-e89b-12d3-a456-426614174000';
  const revision = '123e4567-e89b-12d3-a456-426614174001';
  const session = {
    accessToken: 'token',
    refreshToken: 'refresh',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    userId: 'reader',
  };
  const storage: Record<string, any> = {
    session,
    savedWords: [],
    wordCache: {
      userId: 'reader',
      cachedAt: Date.now(),
      words: [{ id: wordId, revision, word: 'minutes', targetLanguage: 'vi' }],
    },
  };
  const requests = [];
  const chrome = {
    runtime: {
      id: 'test',
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: {
      local: {
        get: async (query) =>
          typeof query === 'string'
            ? { [query]: storage[query] }
            : Array.isArray(query)
              ? Object.fromEntries(query.map((key) => [key, storage[key]]))
              : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback])),
        set: async (values) => Object.assign(storage, values),
      },
    },
    tabs: { query: (_query, callback) => callback([]) },
  };
  runInNewContext(readExtension('background.js'), {
    chrome,
    URL,
    TextEncoder,
    Date: TestDate,
    crypto: require('node:crypto').webcrypto,
    setTimeout: () => 0,
    clearTimeout: () => {},
    fetch: async (url, options: Record<string, any> = {}) => {
      requests.push({ url: String(url), method: options.method || 'GET' });
      return {
        ok: true,
        json: async () => (options.method === 'DELETE' ? {} : { words: [{ id: wordId, word: 'minutes' }] }),
      };
    },
  });
  const response = await new Promise<any>((resolve) =>
    onMessage(
      {
        type: 'stage-word-deletion',
        id: wordId,
        revision,
        word: 'minutes',
        sourceLanguage: 'en',
        targetLanguage: 'vi',
        lemma: 'minutes',
        partOfSpeech: 'unknown',
        expectedOwnerId: 'reader',
      },
      { id: 'test', frameId: 0, url: 'https://example.com/', tab: { id: 1, url: 'https://example.com/' } },
      resolve,
    ),
  );

  assert.ok(response.operation);
  assert.equal(
    requests.some((request) => request.method === 'DELETE'),
    false,
  );
  now += 5001;
  await new Promise<any>((resolve) =>
    onMessage({ type: 'auth-state' }, { url: 'chrome-extension://test/popup.html' }, resolve),
  );
  for (let i = 0; i < 30 && !requests.some((request) => request.method === 'DELETE'); i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.ok(
    requests.some(
      (request) => request.method === 'DELETE' && request.url.endsWith(`/api/words/${wordId}?revision=${revision}`),
    ),
  );
  for (let i = 0; i < 30 && storage.wordCache.words.length; i++)
    await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(storage.wordCache.words.length, 0);
});

test("offline words and sentences sync after sign-in without importing another account's queue", async () => {
  let onMessage;
  const storage: Record<string, any> = {
    savedWords: [
      {
        word: 'foreign',
        context: 'other account',
        url: 'https://www.youtube.com/watch?v=1',
        savedAt: 1,
        ownerId: 'other',
      },
    ],
    pendingSentences: [
      {
        sourceText: 'Foreign sentence',
        translatedText: 'Câu người khác',
        sourceLanguage: 'en',
        targetLanguage: 'vi',
        sourceUrl: 'https://other.test/',
        timestampMs: null,
        clientMutationId: '00000000-0000-4000-8000-000000000010',
        savedAt: 1,
        ownerId: 'other',
      },
    ],
  };
  const uploads = [];
  const sentenceUploads = [];
  const chrome = {
    runtime: {
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: {
      local: {
        get: async (query) =>
          typeof query === 'string'
            ? { [query]: storage[query] }
            : Array.isArray(query)
              ? Object.fromEntries(query.map((key) => [key, storage[key]]))
              : Object.fromEntries(Object.entries(query).map(([key, fallback]) => [key, storage[key] ?? fallback])),
        set: async (values) => Object.assign(storage, values),
        remove: async (key) => {
          delete storage[key];
        },
      },
    },
  };
  runInNewContext(readExtension('background.js'), {
    chrome,
    URL,
    TextEncoder,
    Date,
    fetch: async (url, options) => {
      if (String(url).endsWith('/api/auth/session'))
        return {
          ok: true,
          json: async () => ({
            session: {
              accessToken: 'token',
              refreshToken: 'refresh',
              expiresAt: Math.floor(Date.now() / 1000) + 3600,
              email: 'reader@example.com',
              userId: 'reader',
            },
          }),
        };
      if (String(url).endsWith('/api/words') && options.method === 'POST') {
        uploads.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ saved: 1 }) };
      }
      if (String(url).endsWith('/api/sentences') && options.method === 'POST') {
        sentenceUploads.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ sentence: { id: 'saved' } }) };
      }
      return { ok: true, json: async () => ({ words: [] }) };
    },
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000011' },
  });
  const send = (message, sender) => new Promise<any>((resolve) => onMessage(message, sender, resolve));
  const youtube = { tab: { url: 'https://www.youtube.com/watch?v=123' } };
  const lesson = { tab: { url: 'https://example.com/lesson' } };
  const popup = { url: 'chrome-extension://test/popup.html' };
  assert.equal(
    (await send({ type: 'save-word', item: { word: 'subtle', context: 'A subtle difference' } }, youtube)).pending,
    true,
  );
  assert.equal(
    (
      await send(
        {
          type: 'save-selection-sentence',
          sourceText: 'We learn together.',
          translatedText: 'Chúng ta học cùng nhau.',
          sourceLanguage: 'en',
          targetLanguage: 'vi',
        },
        lesson,
      )
    ).pending,
    true,
  );
  assert.equal(storage.savedWords.length, 2);
  assert.equal(storage.pendingSentences.length, 2);
  assert.equal(
    (await send({ type: 'sign-in', email: 'reader@example.com', password: 'password' }, popup)).email,
    'reader@example.com',
  );
  assert.equal(uploads.length, 0, "ownerless words must wait for the user's choice");
  assert.equal((await send({ type: 'auth-state' }, popup)).localWordCount, 1);
  assert.equal((await send({ type: 'resolve-local-words', choice: 'import' }, popup)).ok, true);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].words[0].word, 'subtle');
  assert.equal(sentenceUploads.length, 1);
  assert.equal(sentenceUploads[0].sourceText, 'We learn together.');
  assert.equal(sentenceUploads[0].sourceUrl, 'https://example.com/lesson');
  assert.equal(storage.pendingSentences.length, 1);
  assert.equal(storage.pendingSentences[0].ownerId, 'other');
  assert.equal(storage.savedWords.length, 1);
  assert.equal(storage.savedWords[0].word, 'foreign');
});

test('vocabulary decks follow saved words through local save, move, and listing', async () => {
  let onMessage;
  const storage: Record<string, any> = { savedWords: [] };
  const chrome = {
    runtime: {
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: {
      local: {
        get: async (query) =>
          typeof query === 'string'
            ? { [query]: storage[query] }
            : Array.isArray(query)
              ? Object.fromEntries(query.map((key) => [key, storage[key]]))
              : Object.fromEntries(Object.entries(query).map(([name, fallback]) => [name, storage[name] ?? fallback])),
        set: async (values) => Object.assign(storage, values),
      },
    },
    tabs: { query: (_query, callback) => callback([]) },
  };
  runInNewContext(readExtension('background.js'), {
    chrome,
    URL,
    TextEncoder,
    Date,
    crypto: require('node:crypto').webcrypto,
  });
  const send = (message, sender) => new Promise<any>((resolve) => onMessage(message, sender, resolve));
  const page = { tab: { url: 'https://example.com/lesson' } };
  const panel = { url: 'chrome-extension://test/vocabulary.html' };

  await send(
    { type: 'save-word', item: { word: 'subtle', context: 'A subtle difference.', deck: 'Lesson one' } },
    page,
  );
  assert.equal(storage.savedWords[0].deck, 'Lesson one');
  assert.equal((await send({ type: 'list-words' }, panel)).words[0].context, 'A subtle difference.');
  assert.equal((await send({ type: 'move-word', word: 'subtle', deck: 'My words' }, panel)).ok, true);
  assert.equal(storage.savedWords[0].deck, 'My words');
  assert.equal(storage.savedWords[0].context, 'A subtle difference.');
  storage.savedWords.push({ ...storage.savedWords[0], partOfSpeech: 'adjective', deck: 'Other' });
  const ambiguous = await send({ type: 'move-word', word: 'subtle', deck: 'Lesson one', expectedOwnerId: null }, panel);
  assert.match(ambiguous.error, /specific saved word/);
  const moved = await send(
    {
      type: 'move-word',
      word: 'subtle',
      deck: 'Lesson one',
      sourceLanguage: 'en',
      targetLanguage: 'vi',
      lemma: 'subtle',
      partOfSpeech: 'adjective',
      expectedOwnerId: null,
    },
    page,
  );
  assert.equal(moved.ok, true);
  assert.equal(storage.savedWords[0].deck, 'My words');
  assert.equal(storage.savedWords[1].deck, 'Lesson one');
  assert.equal(
    (
      await send(
        {
          type: 'move-word',
          word: 'subtle',
          deck: '__new__',
          sourceLanguage: 'en',
          targetLanguage: 'vi',
          lemma: 'subtle',
          partOfSpeech: 'adjective',
          expectedOwnerId: null,
        },
        panel,
      )
    ).ok,
    true,
  );
  assert.equal(storage.savedWords[1].deck, '__new__');
  const stale = await send(
    { type: 'move-word', word: 'subtle', deck: 'Other', expectedOwnerId: 'different-user' },
    panel,
  );
  assert.match(stale.error, /Account changed/);
});

test('page vocabulary lists exact saved terms even when highlighting is disabled', () => {
  let onPageMessage;
  class Element {
    [key: string]: any;
    constructor() {
      this.children = [];
      this.listeners = {};
      this.style = {};
      this.classes = new Set();
      this.classList = {
        add: (value) => this.classes.add(value),
        remove: (value) => this.classes.delete(value),
        contains: (value) => this.classes.has(value),
      };
    }
    append(...children) {
      this.children.push(...children);
    }
    attachShadow() {
      this.shadowRoot = new Element();
      return this.shadowRoot;
    }
    addEventListener(name, callback) {
      this.listeners[name] = callback;
    }
    setAttribute() {}
    set textContent(value) {
      this._text = value;
      this.children = [];
    }
    get textContent() {
      return this._text || '';
    }
  }
  const root = new Element();
  const document = {
    documentElement: root,
    body: { innerText: 'The minutes reveal a subtle change, not a system.' },
    createElement: () => new Element(),
    createElementNS: (_namespace, name) => {
      const element = new Element();
      element.tagName = name;
      return element;
    },
    createTextNode: (text) => ({ textContent: text }),
    querySelectorAll: () => [],
    createTreeWalker: () => ({ nextNode: () => false }),
    addEventListener: () => {},
  };
  const chrome = {
    storage: {
      sync: { get: (defaults, callback) => callback({ ...defaults, siteMode: 'whitelist' }) },
      onChanged: { addListener: () => {} },
    },
    runtime: {
      getURL: (path) => `chrome-extension://test/${path}`,
      onMessage: {
        addListener: (callback) => {
          onPageMessage = callback;
        },
      },
      sendMessage: (message, callback) => {
        if (message.type === 'get-highlight-words') callback({ words: ['minutes', 'subtle', 'minute', 'absent'] });
      },
    },
  };
  const window: Record<string, any> = {};
  window.top = window;
  runInNewContext(readExtension('web-content.js'), {
    window,
    document,
    chrome,
    location: { hostname: 'example.com' },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1, DOCUMENT_NODE: 9 },
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class {
      observe() {}
    },
    requestAnimationFrame: (callback) => callback(),
    setTimeout: (callback) => callback(),
    innerWidth: 1000,
    innerHeight: 800,
  });
  let result;
  onPageMessage({ type: 'get-page-vocabulary' }, {}, (value) => {
    result = value;
  });
  assert.deepEqual(Array.from(result.words), ['minutes', 'subtle']);
});

test('highlight fetches all source terms without loading word details', async () => {
  let onMessage;
  const storage: Record<string, any> = {
    session: {
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      userId: 'reader',
    },
    savedWords: [],
  };
  const requests = [];
  const terms = Array.from({ length: 1203 }, (_, index) => `word${index}`);
  const chrome = {
    runtime: {
      onMessage: {
        addListener: (callback) => {
          onMessage = callback;
        },
      },
    },
    storage: {
      local: {
        get: async (keys) =>
          typeof keys === 'string'
            ? { [keys]: storage[keys] }
            : Array.isArray(keys)
              ? Object.fromEntries(keys.map((key) => [key, storage[key]]))
              : Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, storage[key] ?? fallback])),
        set: async (values) => Object.assign(storage, values),
      },
    },
  };
  runInNewContext(readExtension('background.js'), {
    chrome,
    URL,
    TextEncoder,
    Date,
    fetch: async (url) => {
      requests.push(String(url));
      return { ok: true, json: async () => ({ words: terms }) };
    },
  });
  const send = () =>
    new Promise<any>((resolve) =>
      onMessage({ type: 'get-highlight-words' }, { tab: { url: 'https://example.com/' } }, resolve),
    );
  const first = await send();
  assert.equal(first.words.length, 1203);
  assert.equal(first.words.at(-1), 'word1202');
  assert.equal(storage.wordCache.terms.length, 1203);
  assert.deepEqual(Array.from(storage.wordCache.words), []);
  assert.deepEqual(requests, ['http://localhost:3000/api/words?view=terms']);
  assert.equal((await send()).words.length, 1203);
  assert.equal(requests.length, 1, 'fresh term cache should avoid another API call');
});

test('a late translation completes its searchable History row without changing the live caption', () => {
  const harness = createYoutubeHarness({ autoTranslate: false, mainCaption: 'First caption' });
  const host = harness.mainPlayer.children.find((child) => child.id === 'vocamori-extension-root');
  const [, box, hud, drawer] = host.shadowRoot.children;
  hud.children[9].listeners.click();
  const [, search, list] = drawer.children;
  search.value = 'đầu tiên';
  search.listeners.input();
  harness.setMainCaption('Second caption');
  harness.mutate();
  const [first, second] = harness.callbacks.filter((item) => item.message.type === 'translate-caption');
  second.callback({ translation: 'Câu tiếp theo' });
  first.callback({ translation: 'Câu đầu tiên' });
  assert.equal(box.children[1].textContent, 'Câu tiếp theo');
  assert.equal(list.children[0].hidden, true);
  assert.equal(list.children[1].hidden, false);
  assert.match(list.children[1].textContent, /Câu đầu tiên/);
});
