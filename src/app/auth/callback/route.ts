import { NextResponse } from "next/server";

import { supabasePublicProps } from "@/lib/config/public-props";
import { safeNextUrl } from "@/lib/contracts/access";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fail = NextResponse.redirect(new URL("/?auth=error", url.origin));
  const props = supabasePublicProps(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  const code = url.searchParams.get("code");
  if (!props || !code) return fail;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail;
  } catch {
    return fail;
  }
  return NextResponse.redirect(safeNextUrl(url.searchParams.get("next"), url.origin));
}
