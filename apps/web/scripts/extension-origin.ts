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
