export const DEFAULT_PROJECT_SLUG = "contractgenerate";
export const PROJECT_SLUG_MAX = 40;

// Lowercase DNS label. A colon would split the Redis prefix. A space or slash would make a bad Sentry monitor slug.
const PROJECT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function projectSlug(value: string | null | undefined): string | null {
  if (value == null || value.length === 0) return DEFAULT_PROJECT_SLUG;
  if (value.length > PROJECT_SLUG_MAX || !PROJECT_SLUG_PATTERN.test(value)) return null;
  return value;
}

export function projectSlugLabel(value: string | null | undefined): string {
  const slug = projectSlug(value);
  if (!slug) return "unavailable";
  return slug.split("-").map((part) => {
    if (part === "contractgenerate") return "ContractGenerate";
    if (part === "prod") return "Production";
    if (part === "dev") return "Development";
    if (part === "stg") return "Staging";
    return part[0].toUpperCase() + part.slice(1);
  }).join(" ");
}

export function rateLimitPrefix(slug: string): string {
  return `${slug}:ratelimit`;
}

export function cronMonitorSlug(slug: string): string {
  return `${slug}-cron`;
}
