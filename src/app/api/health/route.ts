import { NextResponse } from "next/server";

import { projectSlug } from "@/lib/config/slug";

export const dynamic = "force-dynamic";

export function GET() {
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) {
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, service: slug },
    { headers: { "Cache-Control": "no-store" } },
  );
}
