import type { FixtureVersion } from '@vocamori/dictionary/probe-storage';

export type { FixtureVersion } from '@vocamori/dictionary/probe-storage';

export function dictionaryProbeVersion(env: NodeJS.ProcessEnv): FixtureVersion | undefined {
  const version = env.VOCAMORI_DICTIONARY_PROBE;
  if (version !== 'fixture-1' && version !== 'fixture-2') return;
  const local = !env.VERCEL && !env.VERCEL_ENV && (env.NODE_ENV === 'development' || env.NODE_ENV === 'test');
  const preview = env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'develop';
  if (local || preview) return version;
}
