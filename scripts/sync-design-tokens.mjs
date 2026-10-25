import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const source = resolve(root, "src/styles/tokens.css");
const target = resolve(root, "extension/tokens.css");
const tokens = readFileSync(source, "utf8");
if (!tokens.includes(":root") || !tokens.includes("--color-bg-surface")) {
  throw new Error("Website design tokens are missing expected extension tokens.");
}
if (!existsSync(target) || readFileSync(target, "utf8") !== tokens) writeFileSync(target, tokens);
