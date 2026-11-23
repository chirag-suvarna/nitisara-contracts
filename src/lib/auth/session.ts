import "server-only";

import { supabasePublicProps } from "@/lib/config/public-props";
import { createClient } from "@/lib/supabase/server";
import { accountDeletion } from "@/lib/mongo/account-deletion";
import { storeConfigured } from "@/lib/mongo/store";
import { recentLogin } from "./recent";

export type SessionUser = { id: string; email: string; recentLogin: boolean };

export type SessionResult = SessionUser | null | "unavailable";

export async function readSession(): Promise<SessionResult> {
  const props = supabasePublicProps(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!props) return "unavailable";
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims) return null;
    const sub = data.claims.sub;
    const email = typeof data.claims.email === "string" ? data.claims.email : "";
    if (typeof sub !== "string" || sub.length === 0 || sub.length > 80) return null;
    if (storeConfigured()) {
      const deletion = await accountDeletion(sub);
      if (!deletion.ok) return "unavailable";
      if (deletion.exists) return null;
    }
    return { id: sub, email, recentLogin: recentLogin(data.claims.amr, Date.now()) };
  } catch {
    return "unavailable";
  }
}

export async function requireSession(): Promise<
  | { ok: true; user: SessionUser }
  | { ok: false; status: 401 | 503; error: "unauthorized" | "auth_unavailable" }
> {
  const session = await readSession();
  if (session === "unavailable") return { ok: false, status: 503, error: "auth_unavailable" };
  if (!session) return { ok: false, status: 401, error: "unauthorized" };
  return { ok: true, user: session };
}
