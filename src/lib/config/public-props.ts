export type SupabasePublicProps = {
  url: string;
  publishableKey: string;
};

export function supabasePublicProps(
  url: string | undefined,
  publishableKey: string | undefined,
): SupabasePublicProps | null {
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export function tracesSampleRate(nodeEnv: string | undefined): number {
  return nodeEnv === "development" ? 1 : 0.1;
}

export type SentryBrowserOptions = {
  dsn: string;
  tracesSampleRate: number;
};

export function sentryBrowserOptions(
  dsn: string | undefined,
  nodeEnv: string | undefined,
): SentryBrowserOptions | null {
  if (!dsn) return null;
  return { dsn, tracesSampleRate: tracesSampleRate(nodeEnv) };
}

const TURNSTILE_ACTION = /^[A-Za-z0-9_-]{1,32}$/;
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:]+$/i;

export function turnstileAction(value: unknown): string | null {
  if (typeof value !== "string" || !TURNSTILE_ACTION.test(value)) return null;
  return value;
}

export function turnstileSiteKey(siteKey: string | null | undefined, action: string): string | null {
  if (!siteKey || !turnstileAction(action)) return null;
  return siteKey;
}

export function otpCaptchaOptions(
  siteKey: string | null,
  token: string | null,
  nodeEnv: string | undefined,
): { captchaToken?: string } | "required" | "unavailable" {
  if (!siteKey) return nodeEnv === "production" ? "unavailable" : {};
  return token && token.length <= 2048 ? { captchaToken: token } : "required";
}

export function turnstileRemoteIp(value: string): boolean {
  if (value.length < 3 || value.length > 45 || value === "unknown") return false;
  if (IPV4.test(value)) return true;
  return value.includes(":") && IPV6.test(value);
}

export function turnstileHostname(siteUrl: string | null | undefined, nodeEnv: string | undefined): string | null {
  if (!siteUrl) return null;

  try {
    const hostname = new URL(siteUrl).hostname.toLowerCase();
    if (!hostname) return null;
    if (
      nodeEnv === "production" &&
      (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1")
    ) {
      return null;
    }
    return hostname;
  } catch {
    return null;
  }
}
