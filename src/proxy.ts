import { NextResponse, type NextRequest } from "next/server";

import { apiGateDecision } from "@/lib/http/api-gate";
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
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!monitoring|_next/static|_next/image|favicon.ico|api/health|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
