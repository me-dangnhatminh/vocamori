import { afterEach, expect, it, vi } from 'vitest';
import { handleSessionRequest } from '../server';
import { confirmationOptions } from '../confirmation';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function signup() {
  return handleSessionRequest(
    new Request('https://untrusted.test/api/auth/session', {
      method: 'POST',
      headers: { 'x-forwarded-host': 'untrusted.test', origin: 'https://untrusted.test' },
      body: JSON.stringify({
        action: 'sign-up',
        email: 'reader@example.test',
        password: 'password',
        redirectTo: 'https://untrusted.test/',
      }),
    }),
  );
}

function configure(target: string) {
  vi.stubEnv('SUPABASE_URL', 'https://' + target + '.supabase.co');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'test-publishable-key');
  vi.stubEnv('VERCEL_ENV', target);
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'production.example.test');
  vi.stubEnv('AUTH_SITE_URL', 'https://' + target + '.example.test/');
}

it.each(['production', 'preview'])(
  'signs up only with the verified %s site from server configuration',
  async (target) => {
    configure(target);
    const expected = 'https://' + target + '.example.test/';
    const send = vi
      .fn()
      .mockResolvedValueOnce(Response.redirect(expected + '#error=access_denied', 303))
      .mockResolvedValue(Response.json({ id: 'user' }));
    vi.stubGlobal('fetch', send);
    const response = await signup();
    expect(await response.json()).toEqual({ confirmationRequired: true });
    expect(send).toHaveBeenCalledTimes(2);
    const [[probe, options], [registration]] = send.mock.calls;
    expect(options.redirect).toBe('manual');
    expect(new URL(probe).pathname).toBe('/auth/v1/verify');
    expect(new URL(probe).searchParams.get('redirect_to')).toBe(expected);
    expect(new URL(registration).pathname).toBe('/auth/v1/signup');
    expect(new URL(registration).searchParams.get('redirect_to')).toBe(expected);
  },
);

it.each(['http://localhost:3000/', 'https://wrong.example.test/', 'https://drift.example.test/wrong', null])(
  'blocks mail on an unsafe fallback %s',
  async (redirect) => {
    configure('drift');
    const send = vi
      .fn()
      .mockResolvedValueOnce(redirect ? Response.redirect(redirect, 303) : new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', send);
    expect((await signup()).status).toBe(503);
    expect(send).toHaveBeenCalledTimes(1);
    expect(new URL(send.mock.calls[0][0]).pathname).toBe('/auth/v1/verify');
  },
);

it.each([
  '',
  'https://localhost:3000',
  'https://127.0.0.1',
  'http://preview.example.test',
  'https://production.example.test',
  'https://user:pass@preview.example.test',
])('rejects invalid Preview configuration %s before any Auth request', async (site) => {
  configure('preview');
  vi.stubEnv('AUTH_SITE_URL', site);
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  expect((await signup()).status).toBe(503);
  expect(send).not.toHaveBeenCalled();
});

it('leaves Docker Site URL local only', async () => {
  const local = { SUPABASE_URL: 'http://127.0.0.1:54321' };
  expect(await confirmationOptions(local)).toBeUndefined();
  await expect(
    confirmationOptions({ ...local, VERCEL_ENV: 'production', AUTH_SITE_URL: 'https://prod.example.test' }),
  ).rejects.toThrow();
});

it('rechecks immediately after repair and shares verified results across concurrent registrations', async () => {
  const env = { SUPABASE_URL: 'https://repair.supabase.co', AUTH_SITE_URL: 'https://dev.example.test/' };
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.redirect('http://localhost:3000/', 303))
    .mockResolvedValue(Response.redirect(env.AUTH_SITE_URL, 303));
  vi.stubGlobal('fetch', send);
  await expect(confirmationOptions(env)).rejects.toThrow();
  await Promise.all([confirmationOptions(env), confirmationOptions(env)]);
  await confirmationOptions(env);
  expect(send).toHaveBeenCalledTimes(2);
});

it('keeps sign-in available when the signup destination is missing', async () => {
  configure('production');
  vi.stubEnv('AUTH_SITE_URL', '');
  const send = vi.fn().mockResolvedValue(Response.json({ message: 'Invalid login credentials' }, { status: 400 }));
  vi.stubGlobal('fetch', send);
  const result = await handleSessionRequest(
    new Request('https://production.example.test/api/auth/session', {
      method: 'POST',
      body: JSON.stringify({ action: 'sign-in', email: 'learner@example.test', password: 'password' }),
    }),
  );
  expect(result.status).toBe(400);
  expect(new URL(send.mock.calls[0][0]).pathname).toBe('/auth/v1/token');
});
