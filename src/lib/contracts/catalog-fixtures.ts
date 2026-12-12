import type { EnvProps } from "../config/env";

export type CatalogFixtureSource = "development_fixture" | "build_fixture";

/**
 * Build workers may use checked-in fixture content to render dynamic route shells.
 * At runtime, fixtures require an explicit opt-in and are never enabled in Production.
 */
export function catalogFixtureSource(env: EnvProps, nextPhase?: string): CatalogFixtureSource | null {
  if (nextPhase === "phase-production-build") return "build_fixture";
  if (env.NITISARA_CATALOG_FIXTURES !== "1") return null;
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production") return null;
  return "development_fixture";
}
