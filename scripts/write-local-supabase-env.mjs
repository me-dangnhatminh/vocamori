import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const result = spawnSync("pnpm", ["exec", "supabase", "status", "--output", "json"], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 1024 * 1024,
});

if (result.error || result.status !== 0) {
  console.error("Local Supabase is not running. Start it with `pnpm supabase:start`, then run `pnpm dev:web`.");
  process.exit(1);
}

let status;
try { status = JSON.parse(result.stdout); }
catch {
  console.error("Could not read Supabase CLI status. Run `pnpm supabase:status` and check that the local stack is healthy.");
  process.exit(1);
}

const values = new Map();
function collect(value) {
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") values.set(key.toUpperCase().replaceAll("-", "_"), item);
    else collect(item);
  }
}
collect(status);

const url = values.get("API_URL") || values.get("SUPABASE_URL");
const key = values.get("PUBLISHABLE_KEY") || values.get("SUPABASE_PUBLISHABLE_KEY") || values.get("ANON_KEY");
if (!url || !key) {
  console.error("Supabase CLI status did not include its API URL and publishable key.");
  process.exit(1);
}

const envPath = resolve(root, "apps/web/.env.local");
const existing = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const preserved = existing.split(/\r?\n/).filter(line => !/^\s*(SUPABASE_URL|SUPABASE_PUBLISHABLE_KEY)\s*=/.test(line));
while (preserved.length && preserved[preserved.length - 1] === "") preserved.pop();
preserved.push(`SUPABASE_URL=${url}`, `SUPABASE_PUBLISHABLE_KEY=${key}`, "");
writeFileSync(envPath, preserved.join("\n"), { mode: 0o600 });
chmodSync(envPath, 0o600);
console.log("Wrote local Supabase URL and publishable key to apps/web/.env.local (values hidden).");
