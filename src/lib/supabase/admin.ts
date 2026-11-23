import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { SUPABASE_ADMIN_AUTH, supabaseAdminProps } from "@/lib/config/server-props";

let admin: SupabaseClient | undefined;

export function createAdminClient() {
  const props = supabaseAdminProps(process.env);
  if (!props) {
    throw new Error(
      "Supabase admin client requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  if (!admin) {
    admin = createClient(props.url, props.serviceRoleKey, {
      auth: SUPABASE_ADMIN_AUTH,
    });
  }

  return admin;
}
