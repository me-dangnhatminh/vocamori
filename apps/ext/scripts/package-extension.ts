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
import { validateExtensionAssets } from './extension-assets.ts';
import { resolveExtensionOrigin } from '../../../scripts/extension-origin.ts';
import { createZip, verifyZip } from './zip.ts';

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

function packageExtension(args: string[], env: NodeJS.ProcessEnv) {
  const usage = 'Usage: bun scripts/package-extension.ts [--dev] [--verify]';
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage);
    return;
  }
  if (args.some((arg) => arg !== '--dev' && arg !== '--verify')) throw new Error(usage);
  const dev = args.includes('--dev');
  const root = resolve(import.meta.dirname, '..');
  const source = resolve(root, '.output/chrome-mv3');
  const destination = resolve(
    root,
    dev ? '.output/vocamori-extension-dev.zip' : '../../artifacts/vocamori-extension.zip',
  );
  const origin = resolveExtensionOrigin(env, dev ? 'build' : 'release');
  if (!existsSync(resolve(source, 'manifest.json'))) {
    throw new Error('Missing extension build; run bun run build:ext first');
  }

  // Validate the same bytes that will be written to the archive.
  const files = collectFiles(source);
  validateExtensionAssets(files);
  const manifest: ExtensionManifest = JSON.parse(files.get('manifest.json')!.toString());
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
  if (args.includes('--verify')) {
    verifyZip(destination, files);
    console.log(destination);
    return;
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
