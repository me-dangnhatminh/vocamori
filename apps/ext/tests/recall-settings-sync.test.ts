import { createModuleShim } from '../../../scripts/testing/module-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const entry = resolve(__dirname, '../../web/src/features/preferences/recall-settings-storage.ts');
const bundled = buildSync({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', write: false })
  .outputFiles[0].text;
const mod = createModuleShim();
new Function('module', 'exports', 'require', bundled)(mod, mod.exports, require);
const { createRecallSettingsStore } = mod.exports;
const first = { order: 'priority', scope: 'dueNew', mode: 'flashcard', limit: 10, direction: 'envi' };
const second = { ...first, limit: 20 };
function storage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key(i) {
      return Array.from(data.keys())[i] ?? null;
    },
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}
const ok = (data) => ({ ok: true, json: async () => data });

test('valid Deck names matching object properties retain isolated settings', async () => {
  const local = storage();
  let cloud: Record<string, any> = {};
  const store = createRecallSettingsStore({
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => true,
    notify() {},
    fetch: async (_url, init) => {
      if (init.method === 'PATCH') cloud = { ...cloud, ...JSON.parse(init.body).recallSettings };
      return ok({ settings: { recallSettings: cloud } });
    },
  });
  const updates = JSON.parse(JSON.stringify({ ['__proto__']: first, constructor: second, prototype: first }));
  store.put(updates);
  await store.synchronize();
  const saved = store.read();
  assert.equal(saved.__proto__.limit, 10);
  assert.equal(saved.constructor.limit, 20);
  assert.equal(saved.prototype.limit, 10);
  assert.equal(Object.getPrototypeOf(saved), Object.prototype);
});

test('recall settings merge across devices without claiming unowned legacy data', async () => {
  const local = storage();
  local.setItem('lingora-recall-settings-v1', JSON.stringify({ Private: first }));
  let cloud: Record<string, any> = { Other: second };
  const request = async (_url, init) => {
    if (init.method === 'PATCH') cloud = { ...cloud, ...JSON.parse(init.body).recallSettings };
    return ok({ settings: { recallSettings: cloud } });
  };
  const store = createRecallSettingsStore({
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => true,
    fetch: request,
    notify() {},
  });
  store.put({ Mine: first });
  await store.synchronize();
  assert.deepEqual(store.read(), { Mine: first, Other: second });
  assert.equal(cloud.Private, undefined);
  assert.ok(local.getItem('lingora-recall-settings-v1'));
  const other = createRecallSettingsStore({
    ownerId: 'other',
    storage: local,
    getToken: async () => 'other',
    isCurrent: () => true,
    fetch: request,
    notify() {},
  });
  assert.deepEqual(other.read(), {});
});

test('pending edits made while a request is in flight survive and are retried', async () => {
  const local = storage();
  let release, start;
  const entered = new Promise<any>((resolve) => {
    start = resolve;
  });
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  let cloud: Record<string, any> = {},
    calls = 0;
  const store = createRecallSettingsStore({
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => true,
    notify() {},
    fetch: async (_url, init) => {
      if (init.method === 'PATCH') {
        if (++calls === 1) {
          start();
          await gate;
        }
        cloud = { ...cloud, ...JSON.parse(init.body).recallSettings };
      }
      return ok({ settings: { recallSettings: cloud } });
    },
  });
  store.put({ Mine: first });
  const earlier = store.synchronize();
  await entered;
  store.put({ Mine: second });
  const later = store.synchronize();
  release();
  await Promise.all([earlier, later]);
  assert.equal(calls, 2);
  assert.equal(cloud.Mine.limit, 20);
  assert.equal(store.read().Mine.limit, 20);
});

test("a switched account cannot apply an earlier account's response", async () => {
  const local = storage();
  let current = true,
    release,
    start;
  const entered = new Promise<any>((resolve) => {
    start = resolve;
  });
  const gate = new Promise<any>((resolve) => {
    release = resolve;
  });
  const store = createRecallSettingsStore({
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => current,
    notify() {},
    fetch: async () => {
      start();
      await gate;
      return ok({ settings: { recallSettings: { Remote: first } } });
    },
  });
  const pending = store.synchronize();
  await entered;
  current = false;
  release();
  await pending;
  assert.deepEqual(store.read(), {});
});

test('offline changes survive a failed sync and a fresh store retries them', async () => {
  const local = storage();
  let online = false;
  const cloud: Record<string, any> = {};
  const options: Record<string, any> = {
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => true,
    notify() {},
    fetch: async (_url, init) => {
      if (!online) throw new Error('offline');
      if (init.method === 'PATCH') Object.assign(cloud, JSON.parse(init.body).recallSettings);
      return ok({ settings: { recallSettings: cloud } });
    },
  };
  createRecallSettingsStore(options).put({ Mine: first });
  await assert.rejects(createRecallSettingsStore(options).synchronize(), /offline/);
  online = true;
  const restored = createRecallSettingsStore(options);
  await restored.synchronize();
  assert.equal(cloud.Mine.limit, 10);
  assert.equal(restored.read().Mine.limit, 10);
});

test('deleting a Deck setting sends a tombstone without removing another Deck', async () => {
  const local = storage();
  const cloud: Record<string, any> = { Mine: first, Other: second };
  const store = createRecallSettingsStore({
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => true,
    notify() {},
    fetch: async (_url, init) => {
      if (init.method === 'PATCH')
        for (const [name, value] of Object.entries(JSON.parse(init.body).recallSettings)) {
          if (value === null) delete cloud[name];
          else cloud[name] = value;
        }
      return ok({ settings: { recallSettings: cloud } });
    },
  });
  await store.synchronize();
  store.put({ Mine: null });
  await store.synchronize();
  assert.deepEqual(store.read(), { Other: second });
  assert.equal(cloud.Mine, undefined);
});

test("an older tab's acknowledgement cannot erase a newer tab's edit", async () => {
  const local = storage();
  const cloud: Record<string, any> = {};
  let inject = false,
    other;
  const originalSet = local.setItem;
  local.setItem = (key, value) => {
    if (inject && key.includes('#ack#')) {
      inject = false;
      other.put({ Mine: second });
    }
    originalSet(key, value);
  };
  const options: Record<string, any> = {
    ownerId: 'reader',
    storage: local,
    getToken: async () => 'token',
    isCurrent: () => true,
    notify() {},
    fetch: async (_url, init) => {
      if (init.method === 'PATCH') Object.assign(cloud, JSON.parse(init.body).recallSettings);
      return ok({ settings: { recallSettings: cloud } });
    },
  };
  const firstTab = createRecallSettingsStore(options);
  other = createRecallSettingsStore(options);
  firstTab.put({ Mine: first });
  inject = true;
  await firstTab.synchronize();
  assert.equal(other.read().Mine.limit, 20, 'newer pending edit remains visible after older acknowledgement');
  await other.synchronize();
  assert.equal(cloud.Mine.limit, 20, 'the newer edit is retried and persisted');
});
