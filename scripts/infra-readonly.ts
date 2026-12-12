import { HeadBucketCommand } from "@aws-sdk/client-s3";

export type QualificationStatus = "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED" | "NOT APPLICABLE";

export type ProviderProbeStatuses = {
  configuration: QualificationStatus;
  environmentIdentity: QualificationStatus;
  credentials: QualificationStatus;
  connectivity: QualificationStatus;
  readOnlyMetadata: QualificationStatus;
  writeQualification: QualificationStatus;
  cleanup: QualificationStatus;
};

export type R2ReadOnlyStatuses = ProviderProbeStatuses;

export function providerProbeStatuses(overrides: Partial<ProviderProbeStatuses> = {}): ProviderProbeStatuses {
  return {
    configuration: "NOT TESTED",
    environmentIdentity: "NOT TESTED",
    credentials: "NOT TESTED",
    connectivity: "NOT TESTED",
    readOnlyMetadata: "NOT TESTED",
    writeQualification: "NOT TESTED",
    cleanup: "NOT APPLICABLE",
    ...overrides,
  };
}

export type R2ReadOnlyResult = {
  ok: boolean;
  detail: string;
  statuses: R2ReadOnlyStatuses;
};

const REQUIRED_SUPABASE_OAUTH_PROVIDERS = ["google", "azure", "apple"] as const;

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function summarizeSupabaseAuthSettings(settings: unknown): {
  valid: boolean;
  enabledOAuthProviders: string[];
  missingRequiredOAuthProviders: string[];
  smsProviderConfigured: boolean;
} {
  const authSettings = objectRecord(settings);
  const external = objectRecord(authSettings?.external);
  const smsProvider = authSettings?.sms_provider;
  const oauthSettingsValid = external !== null && REQUIRED_SUPABASE_OAUTH_PROVIDERS
    .every((provider) => external[provider] === undefined || typeof external[provider] === "boolean");
  const valid = authSettings !== null && external !== null && oauthSettingsValid
    && (smsProvider === undefined || smsProvider === null || typeof smsProvider === "string");
  const enabledOAuthProviders = valid
    ? REQUIRED_SUPABASE_OAUTH_PROVIDERS.filter((provider) => external[provider] === true)
    : [];
  return {
    valid,
    enabledOAuthProviders,
    missingRequiredOAuthProviders: REQUIRED_SUPABASE_OAUTH_PROVIDERS
      .filter((provider) => !enabledOAuthProviders.includes(provider)),
    smsProviderConfigured: typeof smsProvider === "string" && smsProvider.trim().length > 0,
  };
}

export type R2HeadBucketClient = {
  send(command: HeadBucketCommand): Promise<unknown>;
};

export function cloudflareR2EndpointHost(endpoint: string): string | null {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash
      || (url.pathname !== "" && url.pathname !== "/")
      || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/iu.test(url.hostname)) return null;
    return url.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export async function inspectR2BucketReadOnly(input: {
  endpoint: string;
  bucket: string;
  credentialsConfigured: boolean;
  headBucket: (command: HeadBucketCommand) => Promise<unknown>;
}): Promise<R2ReadOnlyResult> {
  const endpointHost = cloudflareR2EndpointHost(input.endpoint);
  const configured = endpointHost !== null && input.bucket.length > 0 && input.credentialsConfigured;
  if (!configured) {
    return {
      ok: false,
      detail: "HTTPS Cloudflare R2 endpoint, bucket, or credentials are missing or malformed",
      statuses: {
        configuration: "FAIL",
        environmentIdentity: "NOT TESTED",
        credentials: "NOT TESTED",
        connectivity: "NOT TESTED",
        readOnlyMetadata: "NOT TESTED",
        writeQualification: "NOT TESTED",
        cleanup: "NOT APPLICABLE",
      },
    };
  }

  try {
    await input.headBucket(new HeadBucketCommand({ Bucket: input.bucket }));
    return {
      ok: true,
      detail: "read-only bucket HEAD succeeded; staging identity and object write/read permissions were not tested",
      statuses: {
        configuration: "PASS",
        environmentIdentity: "NOT TESTED",
        credentials: "PASS",
        connectivity: "PASS",
        readOnlyMetadata: "PASS",
        writeQualification: "NOT TESTED",
        cleanup: "NOT APPLICABLE",
      },
    };
  } catch {
    return {
      ok: false,
      detail: "read-only bucket HEAD failed; provider response details were withheld",
      statuses: {
        configuration: "PASS",
        environmentIdentity: "NOT TESTED",
        credentials: "NOT TESTED",
        connectivity: "FAIL",
        readOnlyMetadata: "FAIL",
        writeQualification: "NOT TESTED",
        cleanup: "NOT APPLICABLE",
      },
    };
  }
}

function safeUrl(input: string): URL | null {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function exactRedisPing(url: URL, init: RequestInit): boolean {
  return url.hostname.endsWith(".upstash.io") && url.pathname === "/" && url.search === ""
    && init.method?.toUpperCase() === "POST" && init.body === '["PING"]';
}

function allowedMetadataHost(url: URL): boolean {
  if (url.hostname.endsWith(".supabase.co")) return !url.search && (url.pathname === "/auth/v1/settings" || url.pathname === "/");
  if (url.hostname.endsWith(".upstash.io")) return !url.search && url.pathname === "/";
  if (url.hostname === "api.resend.com") return !url.search && (url.pathname === "/domains" || /^\/templates\/[A-Za-z0-9_-]+$/u.test(url.pathname));
  if (url.hostname === "api.stripe.com") {
    return (url.pathname === "/v1/account" && !url.search)
      || (url.pathname === "/v1/webhook_endpoints" && url.search === "?limit=100");
  }
  if (url.hostname === "api.razorpay.com") return url.pathname === "/v1/plans" && url.search === "?count=1";
  if (url.hostname === "api-m.sandbox.paypal.com") return !url.search && /^\/v1\/notifications\/webhooks\/[A-Za-z0-9_-]+$/u.test(url.pathname);
  if (url.hostname === "sentry.io") return !url.search && /^\/api\/0\/projects\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/$/u.test(url.pathname);
  return false;
}

function exactPayPalTokenRequest(url: URL, init: RequestInit): boolean {
  return url.hostname === "api-m.sandbox.paypal.com" && url.pathname === "/v1/oauth2/token"
    && url.search === "" && init.method?.toUpperCase() === "POST"
    && init.body === "grant_type=client_credentials";
}

/** Restricts the infrastructure fetch path to metadata GETs and two non-mutating protocol calls. */
export function isAllowedReadOnlyProbeRequest(input: string | URL, init: RequestInit = {}): boolean {
  const url = safeUrl(String(input));
  if (!url || init.redirect === "follow" || init.redirect === "manual") return false;
  const method = (init.method ?? "GET").toUpperCase();
  if ((method === "GET" || method === "HEAD") && init.body === undefined) return allowedMetadataHost(url);
  return exactRedisPing(url, init) || exactPayPalTokenRequest(url, init);
}

/** Authenticated provider calls always reject redirects; a credential is never forwarded to another host. */
export async function fetchReadOnlyProbe(
  input: string | URL,
  init: RequestInit,
  fetcher: typeof fetch = fetch,
): Promise<Response | null> {
  if (!isAllowedReadOnlyProbeRequest(input, init)) return null;
  try {
    return await fetcher(input, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return null;
  }
}
