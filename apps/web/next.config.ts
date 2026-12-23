import { resolve } from 'node:path';
import type { NextConfig } from 'next';
import { dictionaryFiles, hybridVersion } from '../../scripts/dictionary-mode';
import { dictionaryProbeVersion } from './src/features/dictionary/probe-config';

const hybrid = hybridVersion(process.env);
const probeVersion = dictionaryProbeVersion(process.env);
const includeSnapshot = Boolean(hybrid || probeVersion);
const ipaFiles = '../../packages/dictionary/data/ipa/**/*';
const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_VOCAMORI_HYBRID: probeVersion ? '0' : '1' },
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  outputFileTracingIncludes: {
    '/api/dictionary': [
      ipaFiles,
      ...(includeSnapshot ? dictionaryFiles.map((name) => './data/dictionary/' + name) : []),
    ],
  },
  outputFileTracingExcludes: {
    ...(includeSnapshot ? {} : { '/**': ['./data/dictionary/**/*'] }),
    '/api/dictionary/audio': includeSnapshot ? [ipaFiles, './data/dictionary/**/*'] : [ipaFiles],
  },
  async redirects() {
    return [{ source: '/lingora-extension.zip', destination: '/vocamori-extension.zip', permanent: true }];
  },
  transpilePackages: ['@vocamori/shared', '@vocamori/ui', '@vocamori/learning-ui', '@vocamori/dictionary'],
};
export default nextConfig;
