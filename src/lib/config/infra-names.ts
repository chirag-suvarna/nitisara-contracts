import { projectSlug } from "./slug";

export const STORE_ENVIRONMENTS = ["development", "staging", "production"] as const;
export const STORE_MIGRATION_ENV_KEYS = [
  "PROJECT_SLUG",
  "MONGODB_DB",
  "MONGODB_URI",
  "CLOUDFLARE_R2_BUCKET_NAME",
  "CLOUDFLARE_R2_ENDPOINT",
  "CLOUDFLARE_R2_ACCESS_KEY_ID",
  "CLOUDFLARE_R2_SECRET_ACCESS_KEY",
] as const;
const STORE_SYNC_ARGS = new Set([
  "--apply",
  "--preflight",
  "--prepare-target",
  "--target-reviewed",
  "--maintenance-confirmed",
]);

export type StoreEnvironment = typeof STORE_ENVIRONMENTS[number];
type StoreMigrationEnv = Record<string, string | undefined>;
type LoadedStoreEnv = { env: StoreMigrationEnv };

export function projectStoreName(slug: string, environment: StoreEnvironment): string {
  return `${slug}-${environment}`;
}

export function isStoreSyncDryRun(apply: boolean, preflightOnly: boolean, prepareTarget: boolean): boolean {
  return !apply && !preflightOnly && !prepareTarget;
}

export function isStoreSyncTargetAlreadyCurrent(prepareTarget: boolean, namesMatch: boolean): boolean {
  return prepareTarget && namesMatch;
}

export function hasOnlyKnownStoreSyncArgs(args: readonly string[]): boolean {
  return args.every((argument) => STORE_SYNC_ARGS.has(argument));
}

export function isStoreSyncMissingTargetReview(apply: boolean, targetReviewed: boolean, namesMatch: boolean): boolean {
  return apply && !targetReviewed && !namesMatch;
}

export function storeCutoverMessages(migrated: boolean): [string, string] {
  return migrated
    ? [
      "PASS MongoDB and R2 data copied and verified; source stores retained; local configuration unchanged",
      "Before cutover, keep writes stopped. In Cloudflare, verify the target has r2.dev disabled and no public custom domain, and copy any required source R2 bucket-lock rules to the target. Replace temporary migration credentials with a target-bucket-scoped Object Read & Write token; set PROJECT_SLUG, MONGODB_URI, MONGODB_DB, CLOUDFLARE_R2_ENDPOINT, and CLOUDFLARE_R2_BUCKET_NAME to the target settings in .env.local and each deployment, then verify them before resuming writes.",
    ]
    : [
      "PASS MongoDB and R2 names match PROJECT_SLUG for this configured endpoint; no copy is needed",
      "Verify each deployment's PROJECT_SLUG, MongoDB URI/database, and R2 endpoint/bucket before resuming writes.",
    ];
}

export function storeCopyFailureMessage(reason?: string): string {
  return `Store copy failed${reason ? ` (${reason})` : ""}; source stores and .env.local were retained, but target stores may contain partial data. Keep writes stopped, remove only target data verified from this failed copy, and remove the empty R2 target bucket only if you verify this run created it; rerun preflight before retrying.`;
}

export function hasStoreMigrationOverrides(
  processEnv: StoreMigrationEnv,
  loadedEnvFiles: readonly LoadedStoreEnv[],
  localEnvIndex: number,
): boolean {
  return STORE_MIGRATION_ENV_KEYS.some((key) => processEnv[key] !== undefined)
    || loadedEnvFiles.slice(0, localEnvIndex).some(({ env }) => STORE_MIGRATION_ENV_KEYS.some((key) => env[key] !== undefined));
}

export function storeMigrationConfigMatches(local: StoreMigrationEnv, effective: StoreMigrationEnv): boolean {
  return STORE_MIGRATION_ENV_KEYS.every((key) => local[key] === effective[key]);
}

function closingQuote(value: string, quote: string, fromIndex = 1): number {
  const quotes = [...value.matchAll(new RegExp(quote, "g"))];
  return quotes.find((match) => {
    const index = match.index!;
    const slashes = value.slice(0, index).match(/\\*$/)![0].length;
    return index >= fromIndex && slashes % 2 === 0;
  })?.index ?? -1;
}

export function hasUniqueStoreAssignments(source: string): boolean {
  const counts = { MONGODB_DB: 0, CLOUDFLARE_R2_BUCKET_NAME: 0 };
  let multilineQuote: string | null = null;
  for (const line of source.split(/\r?\n/)) {
    if (multilineQuote) {
      if (closingQuote(line, multilineQuote, 0) !== -1) multilineQuote = null;
      continue;
    }
    const assignment = /^[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*(?:=|:[ \t])[ \t]*(.*)/.exec(line);
    if (!assignment) continue;
    const key = assignment[1];
    if (key === "MONGODB_DB") counts.MONGODB_DB += 1;
    else if (key === "CLOUDFLARE_R2_BUCKET_NAME") counts.CLOUDFLARE_R2_BUCKET_NAME += 1;
    const value = assignment[2]!;
    const quote = /^["'`]/.exec(value);
    if (quote && closingQuote(value, quote[0], quote.index + 1) === -1) multilineQuote = quote[0];
  }
  return multilineQuote === null && counts.MONGODB_DB === 1 && counts.CLOUDFLARE_R2_BUCKET_NAME === 1;
}

export function parseProjectStoreName(value: string): { slug: string; environment: StoreEnvironment } | null {
  for (const environment of STORE_ENVIRONMENTS) {
    const suffix = `-${environment}`;
    if (!value.endsWith(suffix)) continue;
    const slug = value.slice(0, -suffix.length);
    if (projectSlug(slug) === slug) return { slug, environment };
  }
  return null;
}
