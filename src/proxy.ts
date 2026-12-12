import { NextResponse, type NextRequest } from "next/server";

import { apiGateDecision, readinessMethodResponse, shouldRefreshSupabaseSession } from "@/lib/http/api-gate";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  if (apiGateDecision(request.nextUrl.pathname, {
    secFetchSite: request.headers.get("sec-fetch-site"),
    origin: request.headers.get("origin"),
    host: request.headers.get("host"),
    protocol: request.nextUrl.protocol,
  }) === "deny") {
    return NextResponse.json(
      { error: "internal_only" },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  }
  const methodResponse = readinessMethodResponse(request.nextUrl.pathname, request.method);
  if (methodResponse) return methodResponse;
  if (!shouldRefreshSupabaseSession(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!monitoring|_next/static|_next/image|favicon.ico|api/health|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
