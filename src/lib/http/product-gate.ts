import "server-only";

import { NextResponse } from "next/server";

import { projectSlug } from "@/lib/config/slug";
import { checkApiRateLimit } from "@/lib/upstash/ratelimit";

export async function productGate(request: Request): Promise<
  | { ok: true; headers: Headers }
  | { ok: false; response: NextResponse }
> {
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  const decision = await checkApiRateLimit(request);
  if (decision.limited) return { ok: false, response: decision.response };
  const headers = new Headers(decision.headers);
  headers.set("Cache-Control", "no-store");
  return { ok: true, headers };
}
