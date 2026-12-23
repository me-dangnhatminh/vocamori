import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { dictionaryFiles, type ReleasePin } from '../../../scripts/dictionary-mode.ts';
import { fingerprint } from '@vocamori/dictionary/probe-storage';
import { schemaVersion, verifySnapshot } from '@vocamori/dictionary/snapshot';

const repoSlug = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const allowedRedirectHosts = new Set(['objects.githubusercontent.com', 'release-assets.githubusercontent.com']);

export function resolveReleaseRepo(explicit?: string): string {
  const candidate = explicit ?? process.env.DICTIONARY_RELEASE_REPO;
  if (candidate) {
    assert(repoSlug.test(candidate), 'Invalid DICTIONARY_RELEASE_REPO');
    return candidate;
  }
  const projectConfig = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../infra/vercel/project.json'), 'utf8'),
  );
  const owner = projectConfig?.git?.owner;
  const repo = projectConfig?.git?.repo;
  const slug = `${owner}/${repo}`;
  assert(typeof owner === 'string' && typeof repo === 'string' && repoSlug.test(slug), 'Invalid repository config');
  return slug;
}

export function validatePin(pin: ReleasePin) {
  const version = pin.datasetVersion;
  assert(
    typeof version === 'string' &&
      /^[a-zA-Z0-9][\w.-]{0,63}$/.test(version) &&
      !version.includes('..') &&
      !version.endsWith('.') &&
      !version.endsWith('.lock') &&
      !/^(?:sample|fixture|evaluation)-/i.test(version),
    'Invalid release version',
  );
  const validTag = ['dictionary-' + version, 'dictionary-v' + version].some(
    (prefix) =>
      pin.tag === prefix ||
      (pin.tag.startsWith(prefix + '-restore-') && /^[A-Za-z0-9_-]{1,64}$/.test(pin.tag.slice(prefix.length + 9))),
  );
  assert(validTag, 'Invalid release tag');
  assert(pin.schemaVersion === schemaVersion && typeof pin.productionEnabled === 'boolean', 'Invalid release pin');
  assert.deepEqual(Object.keys(pin.files).sort(), [...dictionaryFiles].sort());
  for (const name of dictionaryFiles) {
    const file = pin.files[name];
    assert(
      Number.isSafeInteger(file.bytes) &&
        file.bytes > 0 &&
        file.bytes <= (name.endsWith('.db') ? 50000000 : 1048576) &&
        /^[a-f0-9]{64}$/.test(file.sha256),
      'Invalid file pin',
    );
  }
  assert(pin.files['en-vi.db'].bytes + pin.files['vi-en.db'].bytes <= 50000000, 'Dictionary exceeds size budget');
}

export function verifyRelease(dir: string, pin: ReleasePin) {
  validatePin(pin);
  assert(lstatSync(dir).isDirectory(), 'Invalid dictionary directory');
  for (const name of dictionaryFiles) {
    const path = join(dir, name);
    const stat = lstatSync(path);
    assert(stat.isFile() && stat.size === pin.files[name].bytes, 'Wrong dictionary file type or size');
    assert.deepEqual(fingerprint(path), pin.files[name], 'Pinned dictionary digest mismatch');
  }
  verifySnapshot(dir, pin.datasetVersion);
}

async function readBounded(response: Response, limit: number) {
  if (response.status !== 200 || !response.body)
    throw Error('Dictionary download failed (HTTP ' + response.status + ')');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw Error('Oversized dictionary response');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function validateRedirect(location: string | null): string {
  assert(location, 'Missing redirect location');
  const target = new URL(location);
  assert(target.protocol === 'https:' && allowedRedirectHosts.has(target.hostname), 'Untrusted redirect host');
  return target.href;
}

// Download release assets directly from GitHub Releases (no REST API quota for public repos).
// Redirects are handled manually, limited to a single hop to official GitHub asset hosts,
// and never forward Authorization headers.
export async function installRelease(dir: string, pin: ReleasePin, token?: string, request = fetch, repo?: string) {
  validatePin(pin);
  const slug = resolveReleaseRepo(repo);
  const deadline = AbortSignal.timeout(90000);

  async function downloadAsset(url: string, limit: number, authHeader?: Record<string, string>) {
    const response = await request(url, {
      headers: {
        ...(authHeader ?? {}),
      },
      redirect: 'manual',
      cache: 'no-store',
      signal: deadline,
    });
    if (response.status >= 300 && response.status < 400) {
      const target = validateRedirect(response.headers.get('location'));
      const redirected = await request(target, {
        redirect: 'error',
        cache: 'no-store',
        signal: deadline,
      });
      return readBounded(redirected, limit);
    }
    return readBounded(response, limit);
  }

  let privateAssets: Map<string, number> | undefined;
  if (token) {
    const metaResponse = await request(
      `https://api.github.com/repos/${slug}/releases/tags/${encodeURIComponent(pin.tag)}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
        },
        redirect: 'error',
        cache: 'no-store',
        signal: deadline,
      },
    );
    const release = JSON.parse((await readBounded(metaResponse, 1048576)).toString('utf8'));
    assert(release?.tag_name === pin.tag && Array.isArray(release.assets), 'Unexpected release metadata');
    privateAssets = new Map();
    for (const asset of release.assets) {
      if (
        typeof asset?.name === 'string' &&
        Number.isSafeInteger(asset.id) &&
        Number.isSafeInteger(asset.size) &&
        dictionaryFiles.includes(asset.name)
      ) {
        assert(!privateAssets.has(asset.name), 'Duplicate release asset');
        assert(pin.files[asset.name as (typeof dictionaryFiles)[number]].bytes === asset.size, 'Asset size mismatch');
        privateAssets.set(asset.name, asset.id);
      }
    }
    assert(privateAssets.size === dictionaryFiles.length, 'Incomplete release assets');
  }

  // Stage only in the build workspace. Existing, non-matching local data must be
  // moved aside intentionally by the developer, never silently overwritten.
  const parent = dirname(dir);
  mkdirSync(parent, { recursive: true });
  const stage = mkdtempSync(join(parent, '.dictionary-stage-'));
  try {
    for (const name of dictionaryFiles) {
      const expected = pin.files[name];
      const bytes = privateAssets
        ? await downloadAsset(
            `https://api.github.com/repos/${slug}/releases/assets/${privateAssets.get(name)}`,
            expected.bytes,
            { Accept: 'application/octet-stream', Authorization: 'Bearer ' + token },
          )
        : await downloadAsset(
            `https://github.com/${slug}/releases/download/${encodeURIComponent(pin.tag)}/${encodeURIComponent(name)}`,
            expected.bytes,
          );
      assert(
        bytes.length === expected.bytes && createHash('sha256').update(bytes).digest('hex') === expected.sha256,
        'Invalid release bytes for ' + name,
      );
      writeFileSync(join(stage, name), bytes, { flag: 'wx' });
    }
    verifyRelease(stage, pin);
    if (existsSync(dir)) verifyRelease(dir, pin);
    else renameSync(stage, dir);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
