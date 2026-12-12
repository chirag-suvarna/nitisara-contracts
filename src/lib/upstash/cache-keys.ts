export type CacheEnvironment = "production" | "preview" | "development";

export function cacheEnvironment(vercelEnv: unknown, nodeEnv: unknown): CacheEnvironment {
  if (vercelEnv === "production" || vercelEnv === "preview" || vercelEnv === "development") return vercelEnv;
  return nodeEnv === "production" ? "production" : "development";
}

export function publicProductContentCacheKey(slug: string, environment: CacheEnvironment): string {
  return `nitisara:v1:${environment}:${slug}:public:product-content`;
}
