import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';

const __dirname = import.meta.dirname;
const root = resolve(__dirname, '../../..');
const apps = ['apps/web', 'apps/ext'];
const sourceRoots = ['apps/web/src', 'apps/ext/src', 'apps/ext/entrypoints'];
const packageRoots = ['packages/shared/src', 'packages/ui/src', 'packages/learning-ui/src'];

function* sourceFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.[cm]?[jt]sx?$/.test(entry.name)) yield path;
  }
}

function imports(source) {
  const paths = [];
  const pattern = /(?:\bfrom\s*|\bimport\s*\(|\brequire\s*\(|\bimport\s*)["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) paths.push(match[1]);
  return paths;
}

test('shared code has no app or browser and framework dependencies', () => {
  for (const file of sourceFiles(resolve(root, 'packages/shared/src'))) {
    for (const specifier of imports(readFileSync(file, 'utf8'))) {
      assert.doesNotMatch(specifier, /^(?:chrome|next|react|react-dom|@vocamori)(?:\/|$)/, file);
      if (specifier.startsWith('.')) {
        assert.ok(resolve(file, '..', specifier).startsWith(resolve(root, 'packages/shared/src') + sep), file);
      }
    }
  }
});

test('generic UI is independent of domain and product UI packages', () => {
  for (const file of sourceFiles(resolve(root, 'packages/ui/src'))) {
    for (const specifier of imports(readFileSync(file, 'utf8'))) {
      assert.doesNotMatch(specifier, /^@vocamori\/(?:shared|learning-ui)(?:\/|$)/, file);
      if (specifier.startsWith('.')) {
        assert.ok(resolve(file, '..', specifier).startsWith(resolve(root, 'packages/ui/src') + sep), file);
      }
    }
  }
});

test('product UI has workspace dependencies and React peers without app runtimes', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'packages/learning-ui/package.json'), 'utf8'));
  assert.deepEqual(manifest.dependencies, { '@vocamori/shared': 'workspace:*', '@vocamori/ui': 'workspace:*' });
  assert.ok(manifest.peerDependencies.react);
  for (const app of apps) {
    const appManifest = JSON.parse(readFileSync(resolve(root, app, 'package.json'), 'utf8'));
    assert.equal(appManifest.dependencies['@vocamori/learning-ui'], 'workspace:*');
  }
  for (const file of sourceFiles(resolve(root, 'packages/learning-ui/src'))) {
    for (const specifier of imports(readFileSync(file, 'utf8'))) {
      assert.doesNotMatch(specifier, /^(?:chrome|next|wxt)(?:\/|$)/, file);
    }
  }
});

test('workspace packages never import app source', () => {
  for (const packageRoot of packageRoots) {
    for (const file of sourceFiles(resolve(root, packageRoot))) {
      for (const specifier of imports(readFileSync(file, 'utf8'))) {
        assert.doesNotMatch(specifier, /^@vocamori\/(?:web|extension)(?:\/|$)/, file);
        if (specifier.startsWith('.')) {
          const target = resolve(file, '..', specifier);
          assert.ok(!apps.some((app) => target.startsWith(resolve(root, app) + sep)), `${file} imports ${specifier}`);
        }
      }
    }
  }
});

test('apps never import another app', () => {
  for (const sourceRoot of sourceRoots.filter((path) => path.startsWith('apps/'))) {
    const owner = apps.find((app) => sourceRoot.startsWith(app + '/'));
    for (const file of sourceFiles(resolve(root, sourceRoot))) {
      for (const specifier of imports(readFileSync(file, 'utf8'))) {
        const other = apps.find((app) => app !== owner);
        assert.ok(
          !specifier.startsWith(`@vocamori/${other.split('/')[1]}`),
          `${relative(root, file)} imports ${specifier}`,
        );
        if (specifier.startsWith('.')) {
          const target = resolve(file, '..', specifier);
          assert.ok(!target.startsWith(resolve(root, other) + sep), `${relative(root, file)} imports ${specifier}`);
        }
      }
    }
  }
});
