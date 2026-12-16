import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as listDecks } from '../../../app/api/decks/route';

const authorization = 'Bearer test.access.token';

function request() {
  return new Request('http://localhost/api/decks', { headers: { Authorization: authorization } });
}

describe('protected API session verification', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    { upstreamStatus: 400, expectedStatus: 401 },
    { upstreamStatus: 401, expectedStatus: 401 },
    { upstreamStatus: 403, expectedStatus: 401 },
    { upstreamStatus: 404, expectedStatus: 401 },
    { upstreamStatus: 429, expectedStatus: 503 },
    { upstreamStatus: 500, expectedStatus: 503 },
    { upstreamStatus: 503, expectedStatus: 503 },
  ])('returns $expectedStatus when Auth returns $upstreamStatus', async ({ upstreamStatus, expectedStatus }) => {
    const authOrigin = `https://auth-${upstreamStatus}.example.test`;
    const fetchAuth = vi
      .fn()
      .mockResolvedValue(Response.json({ message: 'Upstream detail' }, { status: upstreamStatus }));
    vi.stubEnv('SUPABASE_URL', authOrigin);
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'test-publishable-key');
    vi.stubGlobal('fetch', fetchAuth);

    const response = await listDecks(request());
    expect(response.status).toBe(expectedStatus);
    expect(await response.json()).toEqual({
      error: expectedStatus === 401 ? 'Sign in required' : 'Decks unavailable',
    });
    expect(fetchAuth).toHaveBeenCalledTimes(1);
    expect(fetchAuth).toHaveBeenCalledWith(
      `${authOrigin}/auth/v1/user`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: authorization }) }),
    );
  });
});
