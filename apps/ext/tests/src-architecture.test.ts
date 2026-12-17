import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = import.meta.dirname;
const root = resolve(__dirname, '../../web');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

test('existing extension and Learning Center API paths keep their methods and delegate to feature modules', () => {
  const routes = [
    ['src/app/api/auth/session/route.ts', ['POST'], 'features/auth/server', ['handleSessionRequest']],
    [
      'src/app/api/words/route.ts',
      ['GET', 'POST', 'DELETE'],
      'features/vocabulary/server',
      ['handleListWordsRequest', 'handleSaveWordsRequest', 'handleDeleteWordByNameRequest'],
    ],
    [
      'src/app/api/words/[id]/route.ts',
      ['PATCH', 'DELETE'],
      'features/vocabulary/server',
      ['handleMoveWordRequest', 'handleDeleteWordRequest'],
    ],
    [
      'src/app/api/preferences/route.ts',
      ['GET', 'PATCH'],
      'features/preferences/server',
      ['handleGetPreferencesRequest', 'handlePatchPreferencesRequest'],
    ],
    ['src/app/api/translate/route.ts', ['POST'], 'features/translation/server', ['handleTranslationRequest']],
    ['src/app/api/dictionary/route.ts', ['POST'], 'features/dictionary/server', ['handleDictionaryLookupRequest']],
    ['src/app/api/dictionary/audio/route.ts', ['GET'], 'features/dictionary/server', ['handleDictionaryAudioRequest']],
    [
      'src/app/api/learning/overview/route.ts',
      ['GET'],
      'features/learning-center/overview-server',
      ['handleLearningOverviewRequest'],
    ],
    [
      'src/app/api/reviews/route.ts',
      ['GET', 'POST'],
      'features/learning-center/reviews-server',
      ['handleListReviewsRequest', 'handleReviewRequest'],
    ],
    [
      'src/app/api/sentences/route.ts',
      ['GET', 'POST'],
      'features/vocabulary/sentences-server',
      ['handleListSentencesRequest', 'handleSaveSentenceRequest'],
    ],
    [
      'src/app/api/sentences/[id]/route.ts',
      ['DELETE'],
      'features/vocabulary/sentences-server',
      ['handleDeleteSentenceRequest'],
    ],
    [
      'src/app/api/decks/route.ts',
      ['GET', 'POST', 'PATCH', 'DELETE'],
      'features/vocabulary/decks-server',
      ['handleListDecksRequest', 'handleCreateDeckRequest', 'handleRenameDeckRequest', 'handleDeleteDeckRequest'],
    ],
  ];

  for (const [path, methods, featureModule, handlers] of routes) {
    const source = read(path);
    assert.ok(new RegExp(`/${featureModule}['"]`).test(source), `${path} should delegate to its feature module`);
    for (const method of methods)
      assert.match(source, new RegExp(`export async function ${method}\\(`), `${path} should retain ${method}`);
    for (const handler of handlers) assert.ok(source.includes(handler), `${path} should call ${handler}`);
    assert.match(source, /export const runtime = ['"]nodejs['"]/);
  }
});

test('Learning Center links have routes and YouTube work stays in the extension', () => {
  const { existsSync } = require('node:fs');
  for (const path of ['', 'home', 'learning', 'learning/vocab', 'learning/youtube', 'learning/youtube/[id]']) {
    assert.ok(
      ['ts', 'tsx'].some((extension) => existsSync(resolve(root, `src/app/${path}/page.${extension}`))),
      path,
    );
  }
  const page = read('src/app/page.tsx');
  assert.match(read('src/features/learning-center/LearningCenterNav.tsx'), /aria-current=/);
});

test('dynamic vocabulary IDs remain asynchronous and the account check stays server-side', () => {
  const route = read('src/app/api/words/[id]/route.ts');
  const vocabulary = read('src/features/vocabulary/server.ts');
  const supabase = read('src/lib/supabase/server.ts');

  assert.match(route, /params: Promise<\{ id: string \}>/);
  assert.match(route, /context\.params/);
  assert.match(vocabulary, /await userClient\(request\)/);
  assert.match(vocabulary, /\.eq\(['"]user_id['"], account\.userId\)/);
  assert.match(supabase, /process\.env\.SUPABASE_URL/);
  assert.match(supabase, /process\.env\.SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(supabase, /SERVICE_ROLE|service_role/i);
});

test('web and extension consume the shared design tokens', () => {
  const packageJson = JSON.parse(read('package.json'));
  const tokens = readFileSync(resolve(__dirname, '../../../packages/ui/src/styles/tokens.css'), 'utf8');
  const webLayout = read('src/app/layout.tsx');
  const popup = readFileSync(resolve(__dirname, '../src/ui/popup/Popup.tsx'), 'utf8');

  assert.equal(packageJson.dependencies['@vocamori/ui'], 'workspace:*');
  assert.match(tokens, /--color-bg-surface/);
  assert.match(webLayout, /@vocamori\/ui\/tokens\.css/);
  assert.match(popup, /@vocamori\/ui\/styles\.css/);
});

test('extension runtime source stays in TypeScript and icons stay inside the UI bundle', () => {
  const extensionRoot = resolve(__dirname, '..');
  const sourceFiles = readdirSync(resolve(extensionRoot, 'src'), { recursive: true });
  assert.equal(
    sourceFiles.some((path) => path.endsWith('.js')),
    false,
  );
  assert.equal(existsSync(resolve(extensionRoot, 'public/icons.js')), false);
  assert.equal(existsSync(resolve(extensionRoot, 'src/ui/icons.ts')), true);
  for (const entry of ['popup', 'vocabulary.sidepanel']) {
    const html = readFileSync(resolve(extensionRoot, `entrypoints/${entry}/index.html`), 'utf8');
    assert.doesNotMatch(html, /icons\.js/);
  }
  const tsconfig = JSON.parse(readFileSync(resolve(extensionRoot, 'tsconfig.json'), 'utf8'));
  assert.equal(tsconfig.compilerOptions.allowJs, undefined);
});
