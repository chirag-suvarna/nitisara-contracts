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

const CORE_SERVICES = new Set(["app origin", "Supabase Auth", "Turnstile", "MongoDB", "Upstash Redis", "R2 archive"]);
const OPTIONAL_SERVICE_NAMES = ["Resend", "Sentry", "cron", "Stripe sandbox", "Razorpay sandbox", "PayPal sandbox"] as const;
const OPTIONAL_VARIABLES: ReadonlyArray<{ service: string; names: readonly string[] }> = [
  { service: "QStash", names: ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"] },
];

export type OptionalIntegrationConfiguration = {
  service: string;
  status: "FAIL" | "NOT TESTED" | "NOT APPLICABLE";
  reasonCode: "optional_configuration_incomplete" | "optional_configuration_invalid" | "provider_connectivity_not_tested" | "optional_capability_not_configured";
};

export function productionReadiness(env: EnvProps): ProductionReadiness {
  const groups = REQUIRED.map(({ service, names }) => ({
    service,
    missing: names.filter((name) => typeof env[name] !== "string" || env[name]!.length === 0),
  }));
  const invalid: string[] = [];
  const origin = siteOrigin(env);
  const originUrl = origin ? new URL(origin) : null;
  const localStagingOrigin = env.NITISARA_LOCAL_STAGING === "1"
    && env.VERCEL_ENV !== "production"
    && originUrl?.protocol === "http:"
    && (originUrl.hostname === "127.0.0.1" || originUrl.hostname === "localhost");
  if (env.NEXT_PUBLIC_SITE_URL && !origin) invalid.push("NEXT_PUBLIC_SITE_URL (must be a canonical origin)");
  else if (originUrl && originUrl.protocol !== "https:" && !localStagingOrigin) {
    invalid.push("NEXT_PUBLIC_SITE_URL (must use HTTPS in production)");
  }
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL ? URL.parse(env.NEXT_PUBLIC_SUPABASE_URL) : null;
  if (env.NEXT_PUBLIC_SUPABASE_URL && (!supabaseUrl || supabaseUrl.protocol !== "https:")) invalid.push("NEXT_PUBLIC_SUPABASE_URL (must use HTTPS)");
  const r2Endpoint = env.CLOUDFLARE_R2_ENDPOINT ? URL.parse(env.CLOUDFLARE_R2_ENDPOINT) : null;
  if (env.CLOUDFLARE_R2_ENDPOINT && (!r2Endpoint || r2Endpoint.protocol !== "https:")) invalid.push("CLOUDFLARE_R2_ENDPOINT (must use HTTPS)");
  if (env.MONGODB_DB && /^mongodb(?:\+srv)?:\/\//.test(env.MONGODB_DB)) invalid.push("MONGODB_DB (must be a database name, not a connection URI)");
  if (env.BILLING_MODE !== "sandbox") invalid.push("BILLING_MODE (only sandbox billing is implemented)");
  if (projectSlug(env.PROJECT_SLUG) === null) invalid.push("PROJECT_SLUG");
  if (env.NITISARA_CATALOG_FIXTURES === "1" && (env.NODE_ENV === "production" || env.VERCEL_ENV === "production")) {
    invalid.push("NITISARA_CATALOG_FIXTURES (fixture catalogue mode is forbidden in Production)");
  }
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

/** Runtime-critical config excludes provider-backed features that fail closed when invoked. */
export function coreRuntimeReadiness(env: EnvProps): ProductionReadiness {
  const full = productionReadiness(env);
  const groups = full.groups.filter(({ service }) => CORE_SERVICES.has(service));
  const coreInvalidPrefixes = ["NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_URL", "CLOUDFLARE_R2_ENDPOINT", "MONGODB_DB", "BILLING_MODE", "PROJECT_SLUG", "NITISARA_CATALOG_FIXTURES"];
  const invalid = full.invalid.filter((entry) => coreInvalidPrefixes.some((name) => entry.startsWith(name)));
  return { ready: groups.every((group) => group.missing.length === 0) && invalid.length === 0, groups, invalid };
}

export function optionalIntegrationConfiguration(env: EnvProps): OptionalIntegrationConfiguration[] {
  const full = productionReadiness(env);
  const configuredGroups = full.groups;
  const optionalGroups = [
    ...configuredGroups.filter(({ service }) => OPTIONAL_SERVICE_NAMES.includes(service as typeof OPTIONAL_SERVICE_NAMES[number])),
    ...OPTIONAL_VARIABLES.map(({ service, names }) => ({ service, missing: names.filter((name) => typeof env[name] !== "string" || env[name]!.length === 0) })),
  ];
  return optionalGroups.map(({ service, missing }) => {
    const names = service === "QStash" ? OPTIONAL_VARIABLES[0]!.names : REQUIRED.find((item) => item.service === service)?.names ?? [];
    const invalidPrefixes: Record<string, readonly string[]> = {
      Resend: ["RESEND_"],
      Sentry: ["SENTRY_", "NEXT_PUBLIC_SENTRY_DSN"],
      cron: ["CRON_SECRET"],
      "Stripe sandbox": ["STRIPE_"],
      "Razorpay sandbox": ["RAZORPAY_"],
      "PayPal sandbox": ["PAYPAL_"],
    };
    if (full.invalid.some((entry) => (invalidPrefixes[service] ?? []).some((prefix) => entry.startsWith(prefix)))) {
      return { service, status: "FAIL", reasonCode: "optional_configuration_invalid" };
    }
    if (missing.length === names.length) return { service, status: "NOT APPLICABLE", reasonCode: "optional_capability_not_configured" };
    if (missing.length > 0) return { service, status: "FAIL", reasonCode: "optional_configuration_incomplete" };
    return { service, status: "NOT TESTED", reasonCode: "provider_connectivity_not_tested" };
  });
}
