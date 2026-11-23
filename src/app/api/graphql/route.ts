import { NextResponse } from "next/server";

import { projectSlug } from "@/lib/config/slug";
import { prepareGraphql, runGraphql } from "@/lib/graphql/schema";
import { PayloadTooLargeError, readLimitedJson } from "@/lib/http/limits";
import { jsonResponse } from "@/lib/http/respond";
import { checkApiRateLimit } from "@/lib/upstash/ratelimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) {
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const decision = await checkApiRateLimit(request);
  if (decision.limited) return decision.response;

  let body: unknown;
  try {
    body = await readLimitedJson(request);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return jsonResponse({ error: "payload_too_large" }, { status: 413, headers: decision.headers });
    }
    return jsonResponse({ error: "invalid_query" }, { status: 400, headers: decision.headers });
  }

  const prepared = prepareGraphql(body);
  if (!prepared) {
    return jsonResponse({ error: "invalid_query" }, { status: 400, headers: decision.headers });
  }

  const result = await runGraphql(prepared.query, prepared.variables, slug);
  return jsonResponse(result, { headers: decision.headers });
}
