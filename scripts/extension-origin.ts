// A develop ZIP must keep working after the next branch deployment.
// Other previews stay tied to their own build, even if a global override exists.
export function extensionOrigin(env: NodeJS.ProcessEnv) {
  if (env.VERCEL_ENV === 'preview') {
    const domain = env.VERCEL_GIT_COMMIT_REF === 'develop' ? env.VERCEL_BRANCH_URL : env.VERCEL_URL;
    if (!domain || domain === env.VERCEL_PROJECT_PRODUCTION_URL) {
      throw new Error('Expected an isolated Preview URL. Enable Vercel System Environment Variables.');
    }
    return `https://${domain}`;
  }
  if (env.EXTENSION_API_ORIGIN || env.VERCEL_ENV !== 'production') return env.EXTENSION_API_ORIGIN;
  if (!env.VERCEL_PROJECT_PRODUCTION_URL) {
    throw new Error('Set EXTENSION_API_ORIGIN or enable Vercel System Environment Variables for the production build.');
  }
  return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
}

export function resolveExtensionOrigin(env: NodeJS.ProcessEnv, mode: 'build' | 'release') {
  const origin = (
    extensionOrigin(env) || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : 'http://localhost:3000')
  ).replace(/\/+$/, '');
  const parsed = URL.parse(origin);
  if (!parsed || !/^https?:\/\/[^/?#\\\s]+$/i.test(origin) || parsed.username || parsed.password || !parsed.hostname) {
    throw new Error('EXTENSION_API_ORIGIN must be an origin, such as https://example.com');
  }
  const host = origin.slice(origin.indexOf('://') + 3);
  if (parsed.protocol !== 'https:' && host !== 'localhost:3000') {
    throw new Error('EXTENSION_API_ORIGIN must use HTTPS outside localhost:3000');
  }
  if ((env.VERCEL === '1' || env.VERCEL === 'true') && parsed.host === 'localhost:3000') {
    throw new Error('Vercel builds require EXTENSION_API_ORIGIN or VERCEL_URL; refusing to package a localhost API');
  }
  if (parsed.protocol !== 'https:' && mode === 'release') {
    throw new Error('Release packaging requires an HTTPS EXTENSION_API_ORIGIN; use --dev for a local archive');
  }
  return origin;
}
