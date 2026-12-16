import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database';

function configuration() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase is not configured');
  return { url, key };
}

export function authClient() {
  const { url, key } = configuration();
  return createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function userClient(request: Request) {
  const authorization = request.headers.get('authorization') || '';
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
  if (!match) return null;
  const token = match[1];
  const verifier = authClient();
  const { data, error } = await verifier.auth.getUser(token);
  if (error) {
    if (error.status === 400 || error.status === 401 || error.status === 403 || error.status === 404) return null;
    // Protected handlers return 503 for upstream failures so clients keep their session.
    throw new Error('Authentication service unavailable');
  }
  if (!data.user) return null;
  const { url, key } = configuration();
  const database = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { database, userId: data.user.id };
}
