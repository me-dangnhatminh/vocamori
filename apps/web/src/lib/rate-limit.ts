const buckets = new Map<string, { count: number; resetAt: number }>();
const MAX_BUCKETS = 5000;

export function checkRateLimit(request: Request, scope: string, limit: number, windowMs = 60_000): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const address = (request.headers.get("x-forwarded-for")?.split(",")[0] || request.headers.get("x-real-ip") || "unknown").trim().slice(0, 128);
  const key = `${scope}:${address}`;
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) {
      for (const [item, value] of buckets) if (value.resetAt <= now) buckets.delete(item);
      if (buckets.size >= MAX_BUCKETS) return { allowed: false, retryAfterSeconds: Math.ceil(windowMs / 1000) };
    }
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  if (bucket.count >= limit) return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  bucket.count++;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function rateLimitResponse(request: Request, scope: string, limit: number): Response | null {
  const result = checkRateLimit(request, scope, limit);
  return result.allowed ? null : Response.json({ error: "Too many requests. Please wait a moment and try again." },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } });
}

export function resetRateLimits(): void { buckets.clear(); }
