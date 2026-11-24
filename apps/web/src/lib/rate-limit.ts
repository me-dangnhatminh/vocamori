import { randomUUID } from "node:crypto";

const buckets = new Map<string, { count: number; resetAt: number }>();
const MAX_BUCKETS = 5000;
let warnedRedisFailure = false;
let warnedMissingRedis = false;

// A single atomic script uses Redis's clock so independent instances agree.
const SLIDING_WINDOW_SCRIPT = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[1])
if count >= tonumber(ARGV[1]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {0, math.max(1, math.ceil((tonumber(oldest[2]) + window - now) / 1000))}
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return {1, 0}
`;

export function extractClientIp(request: Request): string {
  // On Vercel this header is overwritten by the platform. Elsewhere the last
  // forwarded address is the peer seen by the nearest configured proxy.
  const forwarded = (process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for") : null) || request.headers.get("x-forwarded-for");
  return (forwarded?.split(",").at(-1) || request.headers.get("x-real-ip") || "unknown").trim().slice(0, 128) || "unknown";
}

export function checkRateLimit(request: Request, scope: string, limit: number, windowMs = 60_000): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const address = extractClientIp(request);
  const key = `${scope}:${address}`;
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) {
      for (const [item, value] of buckets) if (value.resetAt <= now) buckets.delete(item);
      if (buckets.size >= MAX_BUCKETS) {
        for (let i = 0; i < MAX_BUCKETS / 10; i++) {
          const oldest = buckets.keys().next().value;
          if (oldest === undefined) break;
          buckets.delete(oldest);
        }
      }
    }
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  } else {
    // Map insertion order tracks the least recently used buckets.
    buckets.delete(key);
    buckets.set(key, bucket);
  }
  if (bucket.count >= limit) return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  bucket.count++;
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function rateLimitResponse(request: Request, scope: string, limit: number): Promise<Response | null> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const production = process.env.NODE_ENV === "production";
  let result: { allowed: boolean; retryAfterSeconds: number } | undefined;
  if (redisUrl && redisToken) {
    try {
      const url = new URL(redisUrl);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid Redis URL");
      const response = await fetch(url, {
        method: "POST", headers: { Authorization: `Bearer ${redisToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", SLIDING_WINDOW_SCRIPT, "1", `lingora:rate:${scope}:${extractClientIp(request)}`, String(limit), "60000", randomUUID()]),
        signal: AbortSignal.timeout(1500),
      });
      if (!response.ok) throw new Error("Redis request failed");
      const body: unknown = await response.json();
      const value = body && typeof body === "object" && "result" in body ? body.result : null;
      if (!Array.isArray(value) || value.length !== 2 || ![0, 1].includes(value[0]) || !Number.isFinite(value[1])) throw new Error("Invalid Redis response");
      result = { allowed: value[0] === 1, retryAfterSeconds: Math.max(0, Math.ceil(value[1])) };
      warnedRedisFailure = false;
    } catch {
      if (!warnedRedisFailure) console.warn(production ? "Rate limit store unavailable; rejecting requests." : "Rate limit store unavailable; using per-instance limits.");
      warnedRedisFailure = true;
      if (production) return Response.json({ error: "Rate limit service unavailable" }, { status: 503, headers: { "Retry-After": "5", "Cache-Control": "no-store" } });
    }
  } else if (production) {
    if (!warnedMissingRedis) console.warn("Rate limit store is not configured; rejecting requests.");
    warnedMissingRedis = true;
    return Response.json({ error: "Rate limit service unavailable" }, { status: 503, headers: { "Retry-After": "5", "Cache-Control": "no-store" } });
  }
  result ??= checkRateLimit(request, scope, limit);
  return result.allowed ? null : Response.json({ error: "Too many requests. Please wait a moment and try again." },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } });
}

export function resetRateLimits(): void { buckets.clear(); warnedRedisFailure = false; warnedMissingRedis = false; }
