import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const extension = resolve(root, "extension");
const entrypoints = [
  ["src/background/index.ts", "background.js"],
  ["src/content/youtube.js", "content.js"],
  ["src/content/web.js", "web-content.js"],
  ["src/ui/popup.js", "popup.js"],
  ["src/ui/vocabulary.js", "vocabulary.js"],
];

for (const [entryPoint, outfile] of entrypoints) {
  await build({
    absWorkingDir: extension,
    entryPoints: [entryPoint],
    outfile: resolve(extension, outfile),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome116",
    sourcemap: false,
    minify: false,
    legalComments: "none",
  });
}

const manifest = JSON.parse(readFileSync(resolve(extension, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3 || manifest.background?.service_worker !== "background.js") {
  throw new Error("Expected the existing Manifest V3 background entrypoint.");
}
const referenced = new Set([
  manifest.background.service_worker,
  manifest.action?.default_popup,
  manifest.action?.default_icon,
  manifest.side_panel?.default_path,
  ...Object.values(manifest.icons || {}),
  ...(manifest.content_scripts || []).flatMap(script => [...(script.js || []), ...(script.css || [])]),
]);
for (const html of [manifest.action.default_popup, manifest.side_panel.default_path]) {
  const contents = readFileSync(resolve(extension, html), "utf8");
  for (const match of contents.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (!/^(?:https?:|data:|#)/.test(match[1])) referenced.add(match[1]);
  }
}
for (const asset of referenced) {
  if (!asset || asset.startsWith("/") || asset.includes("..") || !existsSync(resolve(extension, asset))) {
    throw new Error(`Missing or invalid extension runtime asset: ${asset}`);
  }
}

console.log(`Built ${entrypoints.length} Manifest V3 classic-script entrypoints.`);
