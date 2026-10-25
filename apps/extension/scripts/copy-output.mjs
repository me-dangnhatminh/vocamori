import { cpSync, existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const source = resolve(".output/chrome-mv3");
const destination = resolve("dist");
if (!existsSync(resolve(source, "manifest.json"))) throw new Error("Missing WXT MV3 output");
rmSync(destination, { recursive: true, force: true });
cpSync(source, destination, { recursive: true });
