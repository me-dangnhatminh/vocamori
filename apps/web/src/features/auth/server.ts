import { authClient } from '../../lib/supabase/server';
import { confirmationOptions } from './confirmation';
import type { Session } from '@vocamori/shared';

export async function handleSessionRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  }
  const input = body as Record<string, unknown>;

  const action = input.action;
  if (!['sign-in', 'sign-up', 'refresh', 'sign-out'].includes(String(action))) {
    return Response.json({ error: 'Invalid action' }, { status: 400 });
  }

  try {
    const auth = authClient().auth;
    if (action === 'refresh' || action === 'sign-out') {
      if (typeof input.refreshToken !== 'string' || input.refreshToken.length > 4096 || !input.refreshToken) {
        return Response.json({ error: 'Invalid refresh token' }, { status: 400 });
      }
      if (action === 'sign-out') {
        if (typeof input.accessToken !== 'string' || input.accessToken.length > 4096) {
          return Response.json({ error: 'Invalid access token' }, { status: 400 });
        }
        const { error: sessionError } = await auth.setSession({
          access_token: input.accessToken,
          refresh_token: input.refreshToken,
        });
        if (sessionError) return Response.json({ error: 'Session expired' }, { status: 401 });
        const { error } = await auth.signOut({ scope: 'local' });
        return error ? Response.json({ error: error.message }, { status: 400 }) : Response.json({ ok: true });
      }
      const { data, error } = await auth.refreshSession({ refresh_token: input.refreshToken });
      if (error) {
        const expired = error.status === 400 || error.status === 401;
        return Response.json(
          { error: expired ? 'Session expired' : 'Authentication service unavailable' },
          { status: expired ? 401 : 503 },
        );
      }
      if (!data.session) return Response.json({ error: 'Session expired' }, { status: 401 });
      return Response.json({ session: publicSession(data.session) });
    }

    const email = typeof input.email === 'string' ? input.email.trim() : '';
    const password = input.password;
    if (
      !email ||
      email.length > 254 ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 6 ||
      password.length > 256
    ) {
      return Response.json({ error: 'Enter a valid email and password (at least 6 characters)' }, { status: 400 });
    }
    let options;
    if (action === 'sign-up') {
      try {
        options = await confirmationOptions(process.env);
      } catch {
        return Response.json(
          { error: 'Email registration is temporarily unavailable. Please try again later.' },
          { status: 503 },
        );
      }
    }
    const result =
      action === 'sign-up'
        ? await auth.signUp({ email, password, options })
        : await auth.signInWithPassword({ email, password });
    if (result.error) return Response.json({ error: result.error.message }, { status: 400 });
    if (!result.data.session) return Response.json({ confirmationRequired: true });
    return Response.json({ session: publicSession(result.data.session) });
  } catch {
    return Response.json({ error: 'Authentication service unavailable' }, { status: 503 });
  }
}

function publicSession(session: {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  user: { id: string; email?: string };
}): Session {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at,
    email: session.user.email,
    userId: session.user.id,
  };
}
