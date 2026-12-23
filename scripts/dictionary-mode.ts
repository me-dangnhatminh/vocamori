import { dictionaryFiles } from '../packages/dictionary/src/snapshot-files.ts';

export { dictionaryFiles };
type DictionaryFile = (typeof dictionaryFiles)[number];
export type ReleasePin = {
  datasetVersion: string;
  schemaVersion: string;
  tag: string;
  files: Record<DictionaryFile, { bytes: number; sha256: string }>;
  productionEnabled: boolean;
};

// Only a reviewed source change may select a release. Never pin an evaluation or fixture.
export const dictionaryPin: ReleasePin | null = {
  datasetVersion: '2.0.0',
  schemaVersion: '4',
  tag: 'dictionary-v2.0.0',
  files: {
    'en-vi.db': {
      bytes: 8832000,
      sha256: '65232a62a858649f05ff0a1e500532fc1a75d5fc45c3be040f0d28d96831973d',
    },
    'vi-en.db': {
      bytes: 994304,
      sha256: '0e786536aed67f28d27be497592edb5029d144458a9624a6208f5ec83e19644b',
    },
    'manifest.json': {
      bytes: 2252,
      sha256: 'e3738e29e0802d5699d26a39e4facae9232f0c48d71233f6adfa7567196fd45e',
    },
    'NOTICE.txt': {
      bytes: 1313,
      sha256: 'c10f3938e1708bb9c2ee09f2b2cc70b31370003f5037ab90017843ca3ef718e2',
    },
  },
  productionEnabled: false,
};

export function hybridVersion(
  env: NodeJS.ProcessEnv,
  extensionOrigin?: string,
  pin: ReleasePin | null = dictionaryPin,
) {
  const mode = env.VOCAMORI_HYBRID_DICTIONARY;
  if (!mode) return;
  const preview = env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'develop';
  if (mode === 'release') {
    if (!pin) return;
    if (
      preview ||
      (!env.VERCEL && !env.VERCEL_ENV && (!extensionOrigin || extensionOrigin === 'http://localhost:3000')) ||
      (env.VERCEL_ENV === 'production' && pin.productionEnabled && env.VERCEL_GIT_COMMIT_REF === 'main')
    )
      return pin.datasetVersion;
    return;
  }
  if (mode !== 'sample-1') return;
  // WXT compiles optimized local archives with NODE_ENV=production as well.
  const local =
    !env.VERCEL &&
    !env.VERCEL_ENV &&
    (extensionOrigin === undefined ? env.NODE_ENV !== 'production' : extensionOrigin === 'http://localhost:3000');
  if (local || preview) return mode;
}
