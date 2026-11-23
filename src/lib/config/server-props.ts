import { API_RATE_LIMIT } from "../http/limits";
import { mongoPoolOptions } from "../mongo/options";
import { envText, siteOrigin, type EnvProps } from "./env";
import {
  sentryBrowserOptions,
  supabasePublicProps,
  tracesSampleRate,
  turnstileHostname,
  turnstileSiteKey,
} from "./public-props";
import { projectSlug } from "./slug";

export const RATE_LIMIT_WINDOW = "1 m" as const;

export const SUPABASE_ADMIN_AUTH = {
  persistSession: false,
  autoRefreshToken: false,
} as const;

export type SupabaseAdminProps = {
  url: string;
  serviceRoleKey: string;
};

export function supabaseAdminProps(env: EnvProps): SupabaseAdminProps | null {
  const url = envText(env, "NEXT_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = envText(env, "SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

export type RedisRestProps = {
  url: string;
  token: string;
};

export function redisRestProps(env: EnvProps): RedisRestProps | null {
  const url = envText(env, "UPSTASH_REDIS_REST_URL");
  const token = envText(env, "UPSTASH_REDIS_REST_TOKEN");
  if (!url || !token) return null;
  return { url, token };
}

export type QStashClientProps = {
  token: string;
};

export function qstashClientProps(env: EnvProps): QStashClientProps | null {
  const token = envText(env, "QSTASH_TOKEN");
  if (!token) return null;
  return { token };
}

export type QStashReceiverProps = {
  currentSigningKey: string;
  nextSigningKey: string;
  origin: string;
};

export function qstashReceiverProps(env: EnvProps): QStashReceiverProps | null {
  const currentSigningKey = envText(env, "QSTASH_CURRENT_SIGNING_KEY");
  const nextSigningKey = envText(env, "QSTASH_NEXT_SIGNING_KEY");
  const origin = siteOrigin(env);
  if (!currentSigningKey || !nextSigningKey || !origin) return null;
  return { currentSigningKey, nextSigningKey, origin };
}

export type MongoTarget = {
  uri: string | null;
  database: string | null;
};

export function mongoTarget(env: EnvProps): MongoTarget {
  return {
    uri: envText(env, "MONGODB_URI"),
    database: envText(env, "MONGODB_DB"),
  };
}

export type SentryNodeOptions = {
  dsn: string;
  tracesSampleRate: number;
  environment?: string;
  release?: string;
};

export function sentryNodeOptions(env: EnvProps): SentryNodeOptions | null {
  const dsn = envText(env, "SENTRY_DSN");
  if (!dsn) return null;
  const environment = envText(env, "SENTRY_ENVIRONMENT");
  const release = envText(env, "SENTRY_RELEASE");
  return {
    dsn,
    tracesSampleRate: tracesSampleRate(env.NODE_ENV),
    ...(environment ? { environment } : {}),
    ...(release ? { release } : {}),
  };
}

export type R2ClientProps = {
  region: "auto";
  endpoint: string;
  credentials: {
    accessKeyId: string;
    secretAccessKey: string;
  };
};

export function r2ClientProps(env: EnvProps): R2ClientProps | null {
  const endpoint = envText(env, "CLOUDFLARE_R2_ENDPOINT");
  const accessKeyId = envText(env, "CLOUDFLARE_R2_ACCESS_KEY_ID");
  const secretAccessKey = envText(env, "CLOUDFLARE_R2_SECRET_ACCESS_KEY");
  if (!endpoint || !accessKeyId || !secretAccessKey) return null;
  return {
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  };
}

export function r2BucketName(env: EnvProps): string | null {
  return envText(env, "CLOUDFLARE_R2_BUCKET_NAME");
}

export type ResendEmailProps = {
  from: string;
  apiKey: string;
  templateId: string;
};

export function resendEmailProps(env: EnvProps): ResendEmailProps | null {
  const from = envText(env, "RESEND_FROM");
  const apiKey = envText(env, "RESEND_API_KEY");
  const templateId = envText(env, "RESEND_TEMPLATE_ID");
  if (!from || !apiKey || !templateId) return null;
  return { from, apiKey, templateId };
}

export function cronSecret(env: EnvProps): string | null {
  return envText(env, "CRON_SECRET");
}

export function turnstileSecret(env: EnvProps): string | null {
  return envText(env, "TURNSTILE_SECRET_KEY");
}

export type MissingRedisDecision =
  | { action: "unavailable" }
  | { action: "skip"; limit: number; remaining: number; reset: 0 };

export function missingRedisDecision(nodeEnv: string | undefined): MissingRedisDecision {
  if (nodeEnv === "production") return { action: "unavailable" };
  return { action: "skip", limit: API_RATE_LIMIT, remaining: API_RATE_LIMIT, reset: 0 };
}

export type IntegrationPlan = {
  supabasePublic: boolean;
  supabaseAdmin: boolean;
  redis: boolean;
  qstash: boolean;
  qstashReceiver: boolean;
  mongoUri: boolean;
  mongoDatabase: boolean;
  poolMax: number;
  sentryNode: boolean;
  sentryBrowser: boolean;
  tracesSampleRate: number;
  r2: boolean;
  r2Bucket: boolean;
  email: boolean;
  turnstileSecret: boolean;
  turnstileHost: string | null;
  turnstileSiteKey: boolean;
  cronSecret: boolean;
  rateLimit: "unavailable" | "skip";
  slug: string | null;
};

const SITE_KEY_ACTION = "status";

export function integrationPlan(env: EnvProps): IntegrationPlan {
  const mongo = mongoTarget(env);
  return {
    supabasePublic: supabasePublicProps(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) !== null,
    supabaseAdmin: supabaseAdminProps(env) !== null,
    redis: redisRestProps(env) !== null,
    qstash: qstashClientProps(env) !== null,
    qstashReceiver: qstashReceiverProps(env) !== null,
    mongoUri: mongo.uri !== null,
    mongoDatabase: mongo.database !== null,
    poolMax: mongoPoolOptions().maxPoolSize,
    sentryNode: sentryNodeOptions(env) !== null,
    sentryBrowser: sentryBrowserOptions(env.NEXT_PUBLIC_SENTRY_DSN, env.NODE_ENV) !== null,
    tracesSampleRate: tracesSampleRate(env.NODE_ENV),
    r2: r2ClientProps(env) !== null,
    r2Bucket: r2BucketName(env) !== null,
    email: resendEmailProps(env) !== null,
    turnstileSecret: turnstileSecret(env) !== null,
    turnstileHost: turnstileHostname(env.NEXT_PUBLIC_SITE_URL, env.NODE_ENV),
    turnstileSiteKey: turnstileSiteKey(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, SITE_KEY_ACTION) !== null,
    cronSecret: cronSecret(env) !== null,
    rateLimit: missingRedisDecision(env.NODE_ENV).action,
    slug: projectSlug(envText(env, "PROJECT_SLUG")),
  };
}
