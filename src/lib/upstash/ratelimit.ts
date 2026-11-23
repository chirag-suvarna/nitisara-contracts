import "server-only";

import { Ratelimit } from "@upstash/ratelimit";
import { NextResponse } from "next/server";

import { missingRedisDecision, RATE_LIMIT_WINDOW } from "@/lib/config/server-props";
import { projectSlug, rateLimitPrefix } from "@/lib/config/slug";
import { clientIp } from "@/lib/http/client-ip";
import { API_RATE_LIMIT, rateLimitHeaders, retryAfterSeconds } from "@/lib/http/limits";
import { getRedis } from "@/lib/upstash/redis";

let limiter: Ratelimit | undefined;
let limiterSlug: string | undefined;

// The SDK stores this map on the limiter. A blocked key skips Redis until the window ends.
// A new slug gets a new map so two names do not share in-memory blocks.
// Leave timeout unset so a slow Redis stays a 503. Analytics would add another Redis command.
let blockedUntil = new Map<string, number>();

function getLimiter(slug: string): Ratelimit | null {
  const redis = getRedis();
  if (!redis) return null;

  if (!limiter || limiterSlug !== slug) {
    blockedUntil = new Map();
    limiterSlug = slug;
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(API_RATE_LIMIT, RATE_LIMIT_WINDOW),
      prefix: rateLimitPrefix(slug),
      ephemeralCache: blockedUntil,
    });
  }

  return limiter;
}

export type RateLimitDecision =
  | { limited: false; headers: Headers }
  | { limited: true; response: NextResponse };

export async function checkApiRateLimit(request: Request): Promise<RateLimitDecision> {
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) {
    return {
      limited: true,
      response: NextResponse.json(
        { error: "unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  const rateLimiter = getLimiter(slug);
  if (!rateLimiter) {
    const decision = missingRedisDecision(process.env.NODE_ENV);
    if (decision.action === "unavailable") {
      return {
        limited: true,
        response: NextResponse.json(
          { error: "rate_limit_unavailable" },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        ),
      };
    }
    return {
      limited: false,
      headers: rateLimitHeaders({
        limit: decision.limit,
        remaining: decision.remaining,
        reset: decision.reset,
      }),
    };
  }

  try {
    const result = await rateLimiter.limit(clientIp(request));
    const headers = rateLimitHeaders({
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
    });
    if (result.success) return { limited: false, headers };

    headers.set("Cache-Control", "no-store");
    headers.set("Retry-After", String(retryAfterSeconds(result.reset, Date.now())));
    return {
      limited: true,
      response: NextResponse.json({ error: "rate_limited" }, { status: 429, headers }),
    };
  } catch {
    return {
      limited: true,
      response: NextResponse.json(
        { error: "rate_limit_unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
}

export async function enforceApiRateLimit(request: Request): Promise<NextResponse | null> {
  const decision = await checkApiRateLimit(request);
  return decision.limited ? decision.response : null;
}
