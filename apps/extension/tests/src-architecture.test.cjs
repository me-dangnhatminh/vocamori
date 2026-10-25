const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const root = resolve(__dirname, "../../web");
const read = path => readFileSync(resolve(root, path), "utf8");

test("existing extension API paths keep their methods and delegate to feature modules", () => {
  const routes = [
    ["src/app/api/auth/session/route.ts", ["POST"], "features/auth/server", ["handleSessionRequest"]],
    ["src/app/api/words/route.ts", ["GET", "POST"], "features/vocabulary/server", ["handleListWordsRequest", "handleSaveWordsRequest"]],
    ["src/app/api/words/[id]/route.ts", ["PATCH", "DELETE"], "features/vocabulary/server", ["handleMoveWordRequest", "handleDeleteWordRequest"]],
    ["src/app/api/preferences/route.ts", ["GET", "PATCH"], "features/preferences/server", ["handleGetPreferencesRequest", "handlePatchPreferencesRequest"]],
    ["src/app/api/translate/route.ts", ["POST"], "features/translation/server", ["handleTranslationRequest"]],
    ["src/app/api/dictionary/route.ts", ["POST"], "features/dictionary/server", ["handleDictionaryLookupRequest"]],
    ["src/app/api/dictionary/audio/route.ts", ["GET"], "features/dictionary/server", ["handleDictionaryAudioRequest"]],
  ];

  for (const [path, methods, featureModule, handlers] of routes) {
    const source = read(path);
    assert.ok(source.includes(`/${featureModule}"`), `${path} should delegate to its feature module`);
    for (const method of methods) assert.match(source, new RegExp(`export async function ${method}\\(`), `${path} should retain ${method}`);
    for (const handler of handlers) assert.ok(source.includes(handler), `${path} should call ${handler}`);
    assert.match(source, /export const runtime = "nodejs"/);
  }
});

test("dynamic vocabulary IDs remain asynchronous and the account check stays server-side", () => {
  const route = read("src/app/api/words/[id]/route.ts");
  const vocabulary = read("src/features/vocabulary/server.ts");
  const supabase = read("src/lib/supabase/server.ts");

  assert.match(route, /params: Promise<\{ id: string \}>/);
  assert.match(route, /context\.params/);
  assert.match(vocabulary, /await userClient\(request\)/);
  assert.match(vocabulary, /\.eq\("user_id", account\.userId\)/);
  assert.match(supabase, /process\.env\.SUPABASE_URL/);
  assert.match(supabase, /process\.env\.SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(supabase, /SERVICE_ROLE|service_role/i);
});

test("web and extension consume the shared design tokens", () => {
  const packageJson = JSON.parse(read("package.json"));
  const tokens = readFileSync(resolve(__dirname, "../../../packages/design-tokens/tokens.css"), "utf8");
  const webLayout = read("src/app/layout.tsx");
  const popup = readFileSync(resolve(__dirname, "../entrypoints/popup/main.tsx"), "utf8");

  assert.equal(packageJson.dependencies["@lingora/design-tokens"], "workspace:*");
  assert.match(tokens, /--color-bg-surface/);
  assert.match(webLayout, /@lingora\/design-tokens\/tokens\.css/);
  assert.match(popup, /@lingora\/design-tokens\/tokens\.css/);
});
