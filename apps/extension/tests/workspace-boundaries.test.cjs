const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readdirSync, readFileSync } = require("node:fs");
const { resolve, relative, sep } = require("node:path");

const root = resolve(__dirname, "../../..");
const apps = ["apps/web", "apps/extension"];
const sourceRoots = ["apps/web/src", "apps/extension/src", "apps/extension/entrypoints"];
const packageRoots = ["packages/shared/src", "packages/ui/src"];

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

test("shared code has no app or browser and framework dependencies", () => {
  for (const file of sourceFiles(resolve(root, "packages/shared/src"))) {
    for (const specifier of imports(readFileSync(file, "utf8"))) {
      assert.doesNotMatch(specifier, /^(?:chrome|next|react|react-dom|@lingora\/(?:web|extension|ui))(?:\/|$)/, file);
    }
  }
});

test("workspace packages never import app source", () => {
  for (const packageRoot of packageRoots) {
    for (const file of sourceFiles(resolve(root, packageRoot))) {
      for (const specifier of imports(readFileSync(file, "utf8"))) {
        assert.doesNotMatch(specifier, /^@lingora\/(?:web|extension)(?:\/|$)/, file);
        if (specifier.startsWith(".")) {
          const target = resolve(file, "..", specifier);
          assert.ok(!apps.some(app => target.startsWith(resolve(root, app) + sep)), `${file} imports ${specifier}`);
        }
      }
    }
  }
});

test("apps never import another app", () => {
  for (const sourceRoot of sourceRoots.filter(path => path.startsWith("apps/"))) {
    const owner = apps.find(app => sourceRoot.startsWith(app + "/"));
    for (const file of sourceFiles(resolve(root, sourceRoot))) {
      for (const specifier of imports(readFileSync(file, "utf8"))) {
        const other = apps.find(app => app !== owner);
        assert.ok(!specifier.startsWith(`@lingora/${other.split("/")[1]}`), `${relative(root, file)} imports ${specifier}`);
        if (specifier.startsWith(".")) {
          const target = resolve(file, "..", specifier);
          assert.ok(!target.startsWith(resolve(root, other) + sep), `${relative(root, file)} imports ${specifier}`);
        }
      }
    }
  }
});
