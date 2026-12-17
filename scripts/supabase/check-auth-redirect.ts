import { checkRedirect, confirmationOptions } from '../../apps/web/src/features/auth/confirmation.ts';

// Run with the hosted server environment. This never creates accounts or sends mail.
try {
  const options = await confirmationOptions(process.env);
  if (!options) throw new Error('Hosted Supabase URL required');
  await checkRedirect(new URL(process.env.SUPABASE_URL!), new URL(options.emailRedirectTo), true);
  console.log('Supabase Site URL and signup redirect match', options.emailRedirectTo);
} catch {
  console.error('Check AUTH_SITE_URL, Supabase Site URL and Redirect URLs before releasing.');
  process.exitCode = 1;
}
