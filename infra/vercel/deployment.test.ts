import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { extensionOrigin, resolveExtensionOrigin } from '../../scripts/extension-origin.ts';
import { compare, verifyTarget } from './sync.ts';

const env = {
  VERCEL_PROJECT_PRODUCTION_URL: 'prod.example.invalid',
  VERCEL_BRANCH_URL: 'dev.example.invalid',
  VERCEL_URL: 'build.example.invalid',
};

test('Production archives follow the deployed domain or explicit release origin', () => {
  const production = { ...env, VERCEL_ENV: 'production' };
  assert.equal(extensionOrigin(production), 'https://prod.example.invalid');
  assert.equal(
    extensionOrigin({ ...production, EXTENSION_API_ORIGIN: 'https://custom.example.invalid' }),
    'https://custom.example.invalid',
  );
  assert.throws(() => extensionOrigin({ VERCEL_ENV: 'production', VERCEL_URL: env.VERCEL_URL }), /production build/);
  assert.equal(extensionOrigin({}), undefined);
});

test('Preview builds isolate develop and release ZIPs even with a production override', () => {
  const preview = { ...env, VERCEL_ENV: 'preview', EXTENSION_API_ORIGIN: 'https://prod.example.invalid' };
  const dev = { ...preview, VERCEL_GIT_COMMIT_REF: 'develop' };
  assert.equal(extensionOrigin(dev), 'https://dev.example.invalid');
  assert.equal(
    extensionOrigin({ ...preview, VERCEL_GIT_COMMIT_REF: 'release/0.1.0' }),
    'https://build.example.invalid',
  );
  assert.throws(() => extensionOrigin({ ...dev, VERCEL_BRANCH_URL: '' }), /isolated Preview/);
  assert.throws(
    () => extensionOrigin({ ...preview, VERCEL_URL: env.VERCEL_PROJECT_PRODUCTION_URL }),
    /isolated Preview/,
  );
});

test('WXT and ZIP verification use the same API origin as the Web prebuild', () => {
  const preview = { ...env, VERCEL_ENV: 'preview', EXTENSION_API_ORIGIN: 'https://prod.example.invalid' };
  for (const target of [
    { ...env, VERCEL_ENV: 'production' },
    { ...preview, VERCEL_GIT_COMMIT_REF: 'develop' },
    { ...preview, VERCEL_GIT_COMMIT_REF: 'feature' },
  ]) {
    const expected = extensionOrigin(target);
    assert.equal(resolveExtensionOrigin(target, 'build'), expected);
    assert.equal(resolveExtensionOrigin(target, 'release'), expected);
  }
  assert.equal(resolveExtensionOrigin({}, 'build'), 'http://localhost:3000');
  assert.throws(() => resolveExtensionOrigin({}, 'release'), /requires an HTTPS/);
});

test('Vercel settings only apply to the configured GitHub project and production branch', () => {
  const config = JSON.parse(readFileSync(new URL('project.json', import.meta.url), 'utf8'));
  const link = { type: 'github', org: 'me-dangnhatminh', repo: 'vocamori', productionBranch: 'main' };
  const project = { id: config.projectId ?? 'prj_test', name: 'vocamori', accountId: config.teamId, link };
  const pinned = { ...config, projectId: project.id };
  verifyTarget(project, pinned);
  for (const change of [
    { id: 'prj_other' },
    { name: 'unrelated' },
    { accountId: 'team_other' },
    { link: { ...link, repo: 'other' } },
    { link: { ...link, productionBranch: 'develop' } },
  ])
    assert.throws(() => verifyTarget({ ...project, ...change }, pinned));
});

test('project settings keep the default Vercel build ignore behavior and restrict web Git deployments to main and develop', () => {
  const { settings } = JSON.parse(readFileSync(new URL('project.json', import.meta.url), 'utf8'));
  assert.equal(settings.commandForIgnoringBuildStep, null);
  assert.deepEqual(compare({ ...settings, commandForIgnoringBuildStep: undefined }, settings), {});
  assert.deepEqual(compare({ ...settings, commandForIgnoringBuildStep: 'exit 0' }, settings), {
    commandForIgnoringBuildStep: null,
  });
  const webConfig = JSON.parse(readFileSync(new URL('../../apps/web/vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(webConfig.git?.deploymentEnabled, { '*': false, main: true, develop: true });
});
