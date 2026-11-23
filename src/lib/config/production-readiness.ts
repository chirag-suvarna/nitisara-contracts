import { siteOrigin, type EnvProps } from "./env";
import { projectSlug } from "./slug";

const REQUIRED: ReadonlyArray<{ service: string; names: readonly string[] }> = [
  { service: "app origin", names: ["NEXT_PUBLIC_SITE_URL"] },
  { service: "Supabase Auth", names: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"] },
  { service: "Turnstile", names: ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "TURNSTILE_SECRET_KEY"] },
  { service: "MongoDB", names: ["MONGODB_URI", "MONGODB_DB"] },
  { service: "Upstash Redis", names: ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"] },
  { service: "R2 archive", names: ["CLOUDFLARE_R2_ENDPOINT", "CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY", "CLOUDFLARE_R2_BUCKET_NAME"] },
  { service: "Resend", names: ["RESEND_API_KEY", "RESEND_FROM", "RESEND_TEMPLATE_ID"] },
  { service: "Sentry", names: ["SENTRY_DSN", "NEXT_PUBLIC_SENTRY_DSN"] },
  { service: "cron", names: ["CRON_SECRET"] },
  { service: "Stripe sandbox", names: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"] },
  { service: "Razorpay sandbox", names: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "RAZORPAY_MONTHLY_PLAN_ID", "RAZORPAY_ANNUAL_PLAN_ID"] },
  { service: "PayPal sandbox", names: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID", "PAYPAL_MONTHLY_PLAN_ID", "PAYPAL_ANNUAL_PLAN_ID"] },
];

export type ReadinessGroup = { service: string; missing: string[] };

export type ProductionReadiness = {
  ready: boolean;
  groups: ReadinessGroup[];
  invalid: string[];
};

export function productionReadiness(env: EnvProps): ProductionReadiness {
  const groups = REQUIRED.map(({ service, names }) => ({
    service,
    missing: names.filter((name) => typeof env[name] !== "string" || env[name]!.length === 0),
  }));
  const invalid: string[] = [];
  const origin = siteOrigin(env);
  if (env.NEXT_PUBLIC_SITE_URL && !origin) invalid.push("NEXT_PUBLIC_SITE_URL (must be a canonical origin)");
  else if (origin && new URL(origin).protocol !== "https:") invalid.push("NEXT_PUBLIC_SITE_URL (must use HTTPS in production)");
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL ? URL.parse(env.NEXT_PUBLIC_SUPABASE_URL) : null;
  if (env.NEXT_PUBLIC_SUPABASE_URL && (!supabaseUrl || supabaseUrl.protocol !== "https:")) invalid.push("NEXT_PUBLIC_SUPABASE_URL (must use HTTPS)");
  const r2Endpoint = env.CLOUDFLARE_R2_ENDPOINT ? URL.parse(env.CLOUDFLARE_R2_ENDPOINT) : null;
  if (env.CLOUDFLARE_R2_ENDPOINT && (!r2Endpoint || r2Endpoint.protocol !== "https:")) invalid.push("CLOUDFLARE_R2_ENDPOINT (must use HTTPS)");
  if (env.MONGODB_DB && /^mongodb(?:\+srv)?:\/\//.test(env.MONGODB_DB)) invalid.push("MONGODB_DB (must be a database name, not a connection URI)");
  if (env.BILLING_MODE !== "sandbox") invalid.push("BILLING_MODE (only sandbox billing is implemented)");
  if (projectSlug(env.PROJECT_SLUG) === null) invalid.push("PROJECT_SLUG");
  if (env.STRIPE_SECRET_KEY && !/^(sk|rk)_test_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY)) invalid.push("STRIPE_SECRET_KEY (must be a Stripe test key)");
  if (env.RAZORPAY_KEY_ID && !/^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID)) invalid.push("RAZORPAY_KEY_ID (must be a Razorpay test key)");
  for (const name of ["RAZORPAY_MONTHLY_PLAN_ID", "RAZORPAY_ANNUAL_PLAN_ID"] as const) {
    if (env[name] && !/^plan_[A-Za-z0-9]{1,64}$/.test(env[name]!)) invalid.push(`${name} (invalid plan identifier)`);
  }
  for (const name of ["PAYPAL_MONTHLY_PLAN_ID", "PAYPAL_ANNUAL_PLAN_ID"] as const) {
    if (env[name] && !/^P-[A-Z0-9]{4,36}$/.test(env[name]!)) invalid.push(`${name} (invalid plan identifier)`);
  }
  const ready = groups.every((group) => group.missing.length === 0) && invalid.length === 0;
  return { ready, groups, invalid };
}
