import { createBrowserClient } from "@supabase/ssr";

import { supabasePublicProps } from "@/lib/config/public-props";
import { authCookieOptions } from "./cookie-options";

export function createClient() {
  const props = supabasePublicProps(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (!props) {
    throw new Error(
      "Supabase browser client requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  }
  return createBrowserClient(props.url, props.publishableKey, {
    cookieOptions: authCookieOptions(process.env.NODE_ENV === "production"),
  });
}
