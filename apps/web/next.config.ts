import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: '/lingora-extension.zip', destination: '/vocamori-extension.zip', permanent: true }];
  },
  transpilePackages: ['@vocamori/shared', '@vocamori/ui', '@vocamori/learning-ui'],
};
export default nextConfig;
