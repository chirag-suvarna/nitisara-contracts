import { NextResponse } from "next/server";

import { projectSlug } from "@/lib/config/slug";
import { jsonResponse } from "@/lib/http/respond";
import { checkApiRateLimit } from "@/lib/upstash/ratelimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) {
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const decision = await checkApiRateLimit(request);
  if (decision.limited) return decision.response;

  return jsonResponse({ service: slug, version: "v1" }, { headers: decision.headers });
}
