#!/usr/bin/env bun
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createZip } from './zip.ts';

type RuntimeAssets = { js?: string[]; css?: string[] };
type ExtensionManifest = {
  manifest_version: number;
  version: string;
  version_name: string;
  background?: { service_worker?: string };
  permissions?: string[];
  host_permissions?: string[];
  icons?: Record<string, string>;
  action?: { default_popup?: string; default_icon?: string | Record<string, string> };
  side_panel?: { default_path?: string };
  content_scripts?: RuntimeAssets[];
};

function collectFiles(directory: string, prefix = '', files = new Map<string, Buffer>()) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    const path = resolve(directory, entry.name);
    if (entry.name.includes('\\') || entry.isSymbolicLink()) throw new Error(`Unsafe extension runtime asset: ${name}`);
    if (entry.isDirectory()) collectFiles(path, name + '/', files);
    else if (entry.isFile()) files.set(name, readFileSync(path));
  }
  return files;
}

function getOrigin(env: NodeJS.ProcessEnv, dev: boolean) {
  const origin = (
    env.EXTENSION_API_ORIGIN || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : 'http://localhost:3000')
  ).replace(/\/+$/, '');
  const parsed = URL.parse(origin);
  if (!parsed || !/^https?:\/\/[^/?#\\\s]+$/i.test(origin) || parsed.username || parsed.password || !parsed.hostname) {
    throw new Error('EXTENSION_API_ORIGIN must be an origin, such as https://example.com');
  }
  const host = origin.slice(origin.indexOf('://') + 3);
  if (parsed.protocol !== 'https:' && host !== 'localhost:3000') {
    throw new Error('EXTENSION_API_ORIGIN must use HTTPS outside localhost:3000');
  }
  if ((env.VERCEL === '1' || env.VERCEL === 'true') && parsed.host === 'localhost:3000') {
    throw new Error('Vercel builds require EXTENSION_API_ORIGIN or VERCEL_URL; refusing to package a localhost API');
  }
  if (parsed.protocol !== 'https:' && !dev) {
    throw new Error('Release packaging requires an HTTPS EXTENSION_API_ORIGIN; use --dev for a local archive');
  }
  return origin;
}

function packageExtension(args: string[], env: NodeJS.ProcessEnv) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: bun scripts/package-extension.ts [--dev]');
    return;
  }
  if (args.some((arg) => arg !== '--dev')) throw new Error('Usage: bun scripts/package-extension.ts [--dev]');
  const dev = args.includes('--dev');
  const root = resolve(import.meta.dirname, '..');
  const source = resolve(root, '.output/chrome-mv3');
  const destination = resolve(
    root,
    dev ? '.output/vocamori-extension-dev.zip' : '../../artifacts/vocamori-extension.zip',
  );
  const origin = getOrigin(env, dev);
  if (!existsSync(resolve(source, 'manifest.json'))) {
    throw new Error('Missing extension build; run bun run build:ext first');
  }

  // Validate the same bytes that will be written to the archive.
  const files = collectFiles(source);
  const manifestData = files.get('manifest.json');
  if (!manifestData) throw new Error('WXT output is incomplete: missing manifest.json');
  const manifest: ExtensionManifest = JSON.parse(manifestData.toString());
  if (manifest.manifest_version !== 3 || manifest.background?.service_worker !== 'background.js') {
    throw new Error('Expected the VocaMori Manifest V3 service worker');
  }
  const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  if (
    manifest.version_name !== version ||
    manifest.version.split('.').slice(0, 3).join('.') !== version.split('-')[0]
  ) {
    throw new Error('Extension version differs from package.json. Check the Chrome update number and rebuild.');
  }
  if (JSON.stringify(manifest.permissions) !== JSON.stringify(['storage', 'tabs', 'sidePanel'])) {
    throw new Error('Extension permissions changed unexpectedly');
  }
  if (manifest.action?.default_popup !== 'popup.html' || manifest.side_panel?.default_path !== 'vocabulary.html') {
    throw new Error('Extension UI paths changed unexpectedly');
  }
  if (JSON.stringify(manifest.host_permissions) !== JSON.stringify(['http://*/*', 'https://*/*', `${origin}/*`])) {
    throw new Error('WXT build API origin differs from packaging origin; rebuild the extension');
  }

  const required = new Set([
    'manifest.json',
    'background.js',
    'popup.html',
    'vocabulary.html',
    'vocamori-app-icon.png',
    'vocamori-logo-horizontal.svg',
    ...Object.values(manifest.icons ?? {}),
  ]);
  const actionIcon = manifest.action?.default_icon;
  if (typeof actionIcon === 'string') required.add(actionIcon);
  else for (const path of Object.values(actionIcon ?? {})) required.add(path);
  for (const script of manifest.content_scripts ?? []) {
    for (const file of [...(script.js ?? []), ...(script.css ?? [])]) required.add(file);
  }
  for (const page of ['popup.html', 'vocabulary.html']) {
    const html = files.get(page)?.toString() ?? '';
    for (const [, path] of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
      if (path && !/^(?:https:|http:|data:|#)/.test(path)) required.add(path.replace(/^\/+/, ''));
    }
  }
  for (const name of required) {
    if (name.startsWith('/') || name.split('/').includes('..') || !files.has(name)) {
      throw new Error(`Missing or unsafe extension runtime asset: ${name}`);
    }
  }

  if (!files.get('background.js')?.includes(origin)) {
    throw new Error('Background API origin differs from packaging origin; rebuild the extension');
  }
  const credentialMarker =
    /SUPABASE_(?:SERVICE_ROLE_KEY|SECRET_KEY)|(?:OPENAI|ANTHROPIC)_API_KEY|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:process|import\.meta)\.env/;
  const sensitiveValues = Object.entries(env).flatMap(([name, value]) =>
    value && Array.from(value).length >= 16 && /SECRET|TOKEN|PASSWORD|PRIVATE_KEY|SERVICE_ROLE/i.test(name)
      ? [Buffer.from(value)]
      : [],
  );
  for (const [name, data] of files) {
    if (/\.(?:map|ts|tsx)$/.test(name) || /^(?:src|\.wxt|node_modules)\//.test(name) || `/${name}`.includes('/.env')) {
      throw new Error('Refusing to package source or environment files');
    }
    if (credentialMarker.test(data.toString('latin1')) || sensitiveValues.some((value) => data.includes(value))) {
      throw new Error(`Refusing to package possible credentials in ${name}`);
    }
  }
  const archive = createZip(files);
  const directory = dirname(destination);
  mkdirSync(directory, { recursive: true });
  const staging = mkdtempSync(resolve(directory, '.package-'));
  try {
    const zip = resolve(staging, 'extension.zip');
    writeFileSync(zip, archive);
    renameSync(zip, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log(destination);
}

try {
  packageExtension(process.argv.slice(2), process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
