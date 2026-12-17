// Supabase silently falls back to Site URL if redirect_to is outside its allowlist.
// Check the actual destination with a deliberately invalid token. Never follow it.
export async function checkRedirect(supabase: URL, site: URL, useDefault = false): Promise<void> {
  const probe = new URL('/auth/v1/verify', supabase);
  probe.searchParams.set('type', 'signup');
  probe.searchParams.set('token', 'invalid-redirect-check');
  if (!useDefault) probe.searchParams.set('redirect_to', site.href);
  const response = await fetch(probe, {
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  const location = response.headers.get('location');
  if (![302, 303].includes(response.status) || !location) throw new Error('Auth redirect unavailable');
  const destination = new URL(location);
  if (
    destination.origin !== site.origin ||
    destination.pathname !== '/' ||
    destination.username ||
    destination.password
  ) {
    throw new Error('Unexpected Auth redirect');
  }
}

let recent: { key: string; until: number; check: Promise<void> } | undefined;

export async function confirmationOptions(env: Readonly<Record<string, string | undefined>>) {
  const supabase = new URL(env.SUPABASE_URL ?? '');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(supabase.hostname);
  const hosted = env.VERCEL_ENV === 'preview' || env.VERCEL_ENV === 'production';
  if (!hosted && local) return undefined; // Docker owns its local Site URL.
  const site = new URL(env.AUTH_SITE_URL ?? '');
  if (
    local ||
    supabase.protocol !== 'https:' ||
    site.protocol !== 'https:' ||
    !site.hostname.includes('.') ||
    site.hostname.endsWith('.localhost') ||
    /^[\d.]+$/.test(site.hostname) ||
    site.href !== site.origin + '/'
  )
    throw new Error('Expected hosted HTTPS origins');
  const production = env.VERCEL_PROJECT_PRODUCTION_URL;
  const develop = env.VERCEL_GIT_COMMIT_REF === 'develop' && env.VERCEL_ENV === 'preview';
  if (env.VERCEL_ENV === 'preview' && site.host === production) {
    throw new Error('Preview must use a separate Auth site');
  }
  if (
    (env.VERCEL_ENV === 'production' && production && site.host !== production) ||
    (develop && env.VERCEL_BRANCH_URL && site.host !== env.VERCEL_BRANCH_URL)
  ) {
    throw new Error('Auth site does not match the deployment');
  }
  const key = supabase.origin + ' ' + site.origin;
  if (!recent || recent.key !== key || recent.until <= Date.now()) {
    recent = { key, until: Date.now() + 60_000, check: checkRedirect(supabase, site) };
  }
  const current = recent;
  try {
    await current.check;
  } catch (error) {
    if (recent === current) recent = undefined;
    throw error;
  }
  return { emailRedirectTo: site.href };
}
