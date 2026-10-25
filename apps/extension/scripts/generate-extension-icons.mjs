import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const lucideRoot = resolve(root, "node_modules/lucide/dist/esm/icons");
const names = {
  bookOpen: "book-open.mjs",
  settings: "settings.mjs",
  x: "x.mjs",
  heart: "heart.mjs",
  refreshCw: "refresh-cw.mjs",
  chevronDown: "chevron-down.mjs",
  play: "play.mjs",
  copy: "copy.mjs",
  pencil: "pencil.mjs",
  externalLink: "external-link.mjs",
  volume2: "volume-2.mjs"
};

const icons = {};
for (const [name, file] of Object.entries(names)) {
  const module = await import(resolve(lucideRoot, file));
  icons[name] = module.default;
}

mkdirSync(dirname(resolve(root, "extension/public/icons.js")), { recursive: true });
const runtime = `/* Generated from lucide. Run: pnpm sync:icons */
const LUCIDE_ICONS = ${JSON.stringify(icons)};
function lucideIcon(name, label = "") {
  const nodes = LUCIDE_ICONS[name];
  if (!nodes) return "";
  const title = label ? "<title>" + label + "</title>" : "";
  const content = nodes.map(([tag, attrs]) => "<" + tag + " " + Object.entries(attrs).map(([key, value]) => key + "='" + value + "'").join(" ") + "></" + tag + ">").join("");
  return '<svg class="icon" aria-hidden="' + (label ? "false" : "true") + '" ' + (label ? 'role="img" aria-label="' + label + '"' : "") + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + title + content + "</svg>";
}
function renderLucideIcons(root = document) {
  root.querySelectorAll("[data-lucide]").forEach(element => {
    const name = element.dataset.lucide;
    const label = element.getAttribute("aria-label") || "";
    element.innerHTML = lucideIcon(name, label);
  });
}
`;
writeFileSync(resolve(root, "extension/public/icons.js"), runtime);
